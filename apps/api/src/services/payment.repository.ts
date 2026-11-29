import mongoose, { isValidObjectId } from "mongoose";
import {
  invoiceBalanceSchema,
  receiptSchema,
  type Invoice,
  type Receipt,
  type InvoiceBalance,
} from "@kisan/contracts";
import {
  allocateFarmerPaymentOldestFirst,
  computeInvoiceLineBalances,
  equipmentDue,
  formatDurationLabel,
  type WorkPaymentRecordInput,
} from "@kisan/domain";
import { EquipmentModel } from "../models/Equipment.model";
import { InvoiceModel } from "../models/Invoice.model";
import { ReceiptModel } from "../models/Receipt.model";
import { AllocationModel } from "../models/Allocation.model";
import {
  PaymentConflict,
  PaymentUnavailable,
  type PaymentRepository,
} from "./payment.service";

function balance(value: {
  _id: { toString(): string };
  invoiceNumber: string;
  totalPaise: number;
  adjustmentPaise?: number | null;
  paidPaise: number;
  duePaise: number;
  status: string;
}): InvoiceBalance {
  return invoiceBalanceSchema.parse({
    invoiceId: value._id.toString(),
    invoiceNumber: value.invoiceNumber,
    totalPaise: value.totalPaise,
    ...(value.adjustmentPaise ? { adjustmentPaise: value.adjustmentPaise } : {}),
    paidPaise: value.paidPaise,
    duePaise: value.duePaise,
    status: value.status,
  });
}
function receipt(value: {
  _id: { toString(): string };
  invoiceId?: { toString(): string } | null;
  farmerId: { toString(): string };
  amountPaise: number;
  method: string;
  paymentDate: string;
  note?: string | null;
  reference?: string | null;
  allocations?:
    | {
        invoiceId: { toString(): string };
        invoiceNumber?: string | null;
        jobId?: { toString(): string } | null;
        lineId?: string | null;
        serviceName?: string | null;
        amountPaise: number;
      }[]
    | null;
  status: string;
  reversalReason?: string | null;
  reversedAt?: Date | null;
  createdAt: Date;
}): Receipt {
  return receiptSchema.parse({
    id: value._id.toString(),
    ...(value.invoiceId && { invoiceId: value.invoiceId.toString() }),
    farmerId: value.farmerId.toString(),
    amountPaise: value.amountPaise,
    method: value.method,
    paymentDate: value.paymentDate,
    note: value.note ?? undefined,
    reference: value.reference ?? undefined,
    ...(value.allocations?.length
      ? {
          allocations: value.allocations.map((a) => ({
            invoiceId: a.invoiceId.toString(),
            invoiceNumber: a.invoiceNumber ?? undefined,
            ...(a.jobId && { jobId: a.jobId.toString() }),
            ...(a.lineId && { lineId: a.lineId }),
            ...(a.serviceName && { serviceName: a.serviceName }),
            amountPaise: a.amountPaise,
          })),
        }
      : {}),
    status: value.status,
    reversalReason: value.reversalReason ?? undefined,
    reversedAt: value.reversedAt?.toISOString(),
    createdAt: value.createdAt.toISOString(),
  });
}
function literal(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export const mongoPayments: PaymentRepository = {
  async existing(businessId, key) {
    const found = await ReceiptModel.findOne({
      businessId,
      idempotencyKey: key,
    }).lean();
    if (!found) return null;
    const invIds = found.allocations?.length
      ? found.allocations.map((a) => a.invoiceId)
      : found.invoiceId
        ? [found.invoiceId]
        : [];
    const invoices = await InvoiceModel.find({
      businessId,
      _id: { $in: invIds },
    }).lean();
    if (!invoices.length) throw new PaymentUnavailable("Invoice unavailable");
    const balances = invoices.map(balance);
    return {
      fingerprint: found.requestFingerprint,
      result: { receipt: receipt(found), invoice: balances[0], invoices: balances },
    };
  },
  async postAtomic(businessId, actorId, key, fingerprint, input) {
    const session = await mongoose.startSession();
    try {
      let result: { receipt: Receipt; invoice: InvoiceBalance; invoices?: InvoiceBalance[] } | null = null;
      await session.withTransaction(async () => {
        const previous = await ReceiptModel.findOne({
          businessId,
          idempotencyKey: key,
        })
          .session(session)
          .lean();
        if (previous) {
          if (previous.requestFingerprint !== fingerprint)
            throw new PaymentConflict(
              "Idempotency key reused with different payment",
            );
          const invIds = previous.allocations?.length
            ? previous.allocations.map((a) => a.invoiceId)
            : previous.invoiceId
              ? [previous.invoiceId]
              : [];
          const invDocs = await InvoiceModel.find({
            businessId,
            _id: { $in: invIds },
          })
            .session(session)
            .lean();
          if (!invDocs.length) throw new PaymentUnavailable("Invoice unavailable");
          const balances = invDocs.map(balance);
          result = {
            receipt: receipt(previous),
            invoice: balances[0],
            invoices: balances,
          };
          return;
        }
        const currentInvoice = await InvoiceModel.findOne({
          businessId,
          _id: input.invoiceId,
          lifecycle: "ISSUED",
          duePaise: { $gte: input.amountPaise },
          farmerId: { $exists: true },
        })
          .session(session)
          .lean();
        if (!currentInvoice) {
          throw new PaymentConflict(
            "Invoice unavailable or amount exceeds due",
          );
        }

        let resolvedLineId = input.lineId;
        let resolvedServiceName: string | undefined;
        if (input.lineId) {
          const targetLine = currentInvoice.lines.find(
            (l) => l.lineId === input.lineId,
          );
          if (!targetLine) {
            throw new PaymentConflict(
              "Selected work service not found on invoice",
            );
          }
          resolvedServiceName = targetLine.serviceName ?? undefined;
          const activeLineAllocs = await AllocationModel.find({
            businessId,
            invoiceId: currentInvoice._id,
            lineId: input.lineId,
            reversedAt: { $exists: false },
          })
            .session(session)
            .lean();
          const linePaid =
            currentInvoice.lines.length <= 1
              ? currentInvoice.paidPaise
              : activeLineAllocs.reduce((s, a) => s + (a.amountPaise || 0), 0);
          if (linePaid + input.amountPaise > (targetLine.amountPaise ?? 0)) {
            throw new PaymentConflict(
              "Payment amount exceeds selected work pending balance",
            );
          }
        } else if (currentInvoice.lines.length === 1) {
          resolvedLineId = currentInvoice.lines[0].lineId ?? undefined;
          resolvedServiceName =
            currentInvoice.lines[0].serviceName ?? undefined;
        }

        const invoice = await InvoiceModel.findOneAndUpdate(
          {
            businessId,
            _id: input.invoiceId,
            version: currentInvoice.version,
            lifecycle: "ISSUED",
            duePaise: { $gte: input.amountPaise },
            farmerId: { $exists: true },
          },
          [
            {
              $set: {
                paidPaise: { $add: ["$paidPaise", input.amountPaise] },
                duePaise: { $subtract: ["$duePaise", input.amountPaise] },
                version: { $add: ["$version", 1] },
                status: {
                  $cond: [
                    { $eq: ["$duePaise", input.amountPaise] },
                    "PAID",
                    "PARTIAL",
                  ],
                },
              },
            },
          ],
          { new: true, session },
        ).lean();
        if (!invoice)
          throw new PaymentConflict(
            "Invoice balance changed concurrently or amount exceeds due",
          );
        const [created] = await ReceiptModel.create(
          [
            {
              businessId,
              invoiceId: invoice._id,
              farmerId: invoice.farmerId,
              amountPaise: input.amountPaise,
              method: input.method,
              paymentDate: input.paymentDate,
              note: input.note,
              reference: input.reference,
              allocations: [
                {
                  invoiceId: invoice._id,
                  invoiceNumber: invoice.invoiceNumber,
                  jobId: invoice.jobId,
                  ...(resolvedLineId && { lineId: resolvedLineId }),
                  ...(resolvedServiceName && {
                    serviceName: resolvedServiceName,
                  }),
                  amountPaise: input.amountPaise,
                },
              ],
              status: "POSTED",
              idempotencyKey: key,
              requestFingerprint: fingerprint,
              createdBy: actorId,
            },
          ],
          { session },
        );
        await AllocationModel.create(
          [
            {
              businessId,
              invoiceId: invoice._id,
              jobId: invoice.jobId,
              ...(resolvedLineId && { lineId: resolvedLineId }),
              ...(resolvedServiceName && { serviceName: resolvedServiceName }),
              receiptId: created._id,
              amountPaise: input.amountPaise,
            },
          ],
          { session },
        );
        const bal = balance(invoice);
        result = { receipt: receipt(created), invoice: bal, invoices: [bal] };
      });
      if (!result) throw new PaymentConflict("Payment not posted");
      return result;
    } catch (error) {
      const previous = await this.existing(businessId, key);
      if (previous) {
        if (previous.fingerprint !== fingerprint)
          throw new PaymentConflict(
            "Idempotency key reused with different payment",
          );
        return previous.result;
      }
      throw error;
    } finally {
      await session.endSession();
    }
  },
  async postFarmerAtomic(businessId, actorId, key, fingerprint, input) {
    if (!isValidObjectId(input.farmerId)) {
      throw new PaymentUnavailable("Farmer unavailable");
    }
    const session = await mongoose.startSession();
    try {
      let result: {
        receipt: Receipt;
        invoice: InvoiceBalance;
        invoices: InvoiceBalance[];
      } | null = null;
      await session.withTransaction(async () => {
        const previous = await ReceiptModel.findOne({
          businessId,
          idempotencyKey: key,
        })
          .session(session)
          .lean();
        if (previous) {
          if (previous.requestFingerprint !== fingerprint) {
            throw new PaymentConflict(
              "Idempotency key reused with different payment",
            );
          }
          const invIds = previous.allocations?.length
            ? previous.allocations.map((a) => a.invoiceId)
            : previous.invoiceId
              ? [previous.invoiceId]
              : [];
          const invDocs = await InvoiceModel.find({
            businessId,
            _id: { $in: invIds },
          })
            .session(session)
            .lean();
          const balances = invDocs.map(balance);
          result = {
            receipt: receipt(previous),
            invoice: balances[0],
            invoices: balances,
          };
          return;
        }

        const openInvoices = await InvoiceModel.find({
          businessId,
          farmerId: input.farmerId,
          lifecycle: "ISSUED",
          duePaise: { $gt: 0 },
        })
          .sort({ workDate: 1, sequence: 1 })
          .session(session)
          .lean();

        const totalDue = openInvoices.reduce(
          (sum, inv) => sum + (inv.duePaise || 0),
          0,
        );
        if (totalDue < input.amountPaise) {
          throw new PaymentConflict(
            "Payment amount exceeds farmer pending balance",
          );
        }

        let allocationsToApply: {
          invoiceId: string;
          invoiceNumber: string;
          jobId: unknown;
          lineId?: string;
          serviceName?: string;
          amountPaise: number;
        }[] = [];

        const openMap = new Map(
          openInvoices.map((inv) => [inv._id.toString(), inv]),
        );

        if (input.allocationMode === "MANUAL") {
          const requested = input.allocations ?? [];
          const sumReq = requested.reduce((s, a) => s + a.amountPaise, 0);
          if (!requested.length || sumReq !== input.amountPaise) {
            throw new PaymentConflict(
              "Manual allocations must equal the payment amount",
            );
          }
          const activeAllocs = await AllocationModel.find({
            businessId,
            invoiceId: { $in: openInvoices.map((i) => i._id) },
            reversedAt: { $exists: false },
          })
            .session(session)
            .lean();
          const seen = new Set<string>();
          const sumByInvoice = new Map<string, number>();
          for (const reqAlloc of requested) {
            const keyPair = `${reqAlloc.invoiceId}::${reqAlloc.lineId ?? "__INV__"}`;
            if (seen.has(keyPair)) {
              throw new PaymentConflict("Duplicate work or bill in allocation");
            }
            seen.add(keyPair);
            const target = openMap.get(reqAlloc.invoiceId);
            if (!target) {
              throw new PaymentConflict(
                "Allocated work or invoice is not eligible",
              );
            }
            const nextInvTotal =
              (sumByInvoice.get(reqAlloc.invoiceId) ?? 0) + reqAlloc.amountPaise;
            if (nextInvTotal > target.duePaise) {
              throw new PaymentConflict(
                "Allocated amount exceeds invoice pending balance",
              );
            }
            sumByInvoice.set(reqAlloc.invoiceId, nextInvTotal);

            let lineId = reqAlloc.lineId;
            let serviceName = reqAlloc.serviceName;
            if (lineId) {
              const targetLine = target.lines.find((l) => l.lineId === lineId);
              if (!targetLine) {
                throw new PaymentConflict(
                  "Allocated service line not found on invoice",
                );
              }
              serviceName = targetLine.serviceName ?? serviceName;
              const existingLinePaid =
                target.lines.length <= 1
                  ? target.paidPaise
                  : activeAllocs
                      .filter(
                        (a) =>
                          a.invoiceId.toString() === reqAlloc.invoiceId &&
                          a.lineId === lineId,
                      )
                      .reduce((s, a) => s + (a.amountPaise || 0), 0);
              if (
                existingLinePaid + reqAlloc.amountPaise >
                (targetLine.amountPaise ?? 0)
              ) {
                throw new PaymentConflict(
                  "Allocated amount exceeds service pending balance",
                );
              }
            } else if (target.lines.length === 1) {
              lineId = target.lines[0].lineId ?? undefined;
              serviceName = target.lines[0].serviceName ?? serviceName;
            }

            allocationsToApply.push({
              invoiceId: target._id.toString(),
              invoiceNumber: target.invoiceNumber,
              jobId: target.jobId,
              ...(lineId && { lineId }),
              ...(serviceName && { serviceName }),
              amountPaise: reqAlloc.amountPaise,
            });
          }
        } else {
          allocationsToApply = allocateFarmerPaymentOldestFirst(
            input.amountPaise,
            openInvoices.map((inv) => ({
              invoiceId: inv._id.toString(),
              invoiceNumber: inv.invoiceNumber,
              workDate: inv.workDate,
              duePaise: inv.duePaise,
            })),
          )
            .filter((item) => item.allocatedPaise > 0)
            .map((item) => {
              const target = openMap.get(item.invoiceId);
              const soleLine =
                target && target.lines.length === 1
                  ? target.lines[0]
                  : undefined;
              return {
                invoiceId: item.invoiceId,
                invoiceNumber: item.invoiceNumber,
                jobId: target?.jobId,
                ...(soleLine?.lineId && { lineId: soleLine.lineId }),
                ...(soleLine?.serviceName && {
                  serviceName: soleLine.serviceName,
                }),
                amountPaise: item.allocatedPaise,
              };
            });
        }

        if (!allocationsToApply.length) {
          throw new PaymentConflict("No invoices available for allocation");
        }

        const totalByInvoice = new Map<string, number>();
        for (const alloc of allocationsToApply) {
          totalByInvoice.set(
            alloc.invoiceId,
            (totalByInvoice.get(alloc.invoiceId) ?? 0) + alloc.amountPaise,
          );
        }

        const updatedBalances: InvoiceBalance[] = [];
        for (const [invoiceId, invoicePayPaise] of totalByInvoice.entries()) {
          const target = openMap.get(invoiceId);
          const updatedInv = await InvoiceModel.findOneAndUpdate(
            {
              businessId,
              _id: invoiceId,
              ...(target && { version: target.version }),
              lifecycle: "ISSUED",
              duePaise: { $gte: invoicePayPaise },
            },
            [
              {
                $set: {
                  paidPaise: { $add: ["$paidPaise", invoicePayPaise] },
                  duePaise: { $subtract: ["$duePaise", invoicePayPaise] },
                  version: { $add: ["$version", 1] },
                  status: {
                    $cond: [
                      { $eq: ["$duePaise", invoicePayPaise] },
                      "PAID",
                      "PARTIAL",
                    ],
                  },
                },
              },
            ],
            { new: true, session },
          ).lean();
          if (!updatedInv) {
            throw new PaymentConflict(
              "Invoice balance changed during payment allocation",
            );
          }
          updatedBalances.push(balance(updatedInv));
        }

        const [created] = await ReceiptModel.create(
          [
            {
              businessId,
              invoiceId: allocationsToApply[0].invoiceId,
              farmerId: input.farmerId,
              amountPaise: input.amountPaise,
              method: input.method,
              paymentDate: input.paymentDate,
              note: input.note,
              reference: input.reference,
              allocations: allocationsToApply,
              status: "POSTED",
              idempotencyKey: key,
              requestFingerprint: fingerprint,
              createdBy: actorId,
            },
          ],
          { session },
        );

        await AllocationModel.insertMany(
          allocationsToApply.map((alloc) => ({
            businessId,
            invoiceId: alloc.invoiceId,
            ...(alloc.jobId ? { jobId: alloc.jobId } : {}),
            ...(alloc.lineId ? { lineId: alloc.lineId } : {}),
            ...(alloc.serviceName ? { serviceName: alloc.serviceName } : {}),
            receiptId: created._id,
            amountPaise: alloc.amountPaise,
          })),
          { session },
        );

        result = {
          receipt: receipt(created),
          invoice: updatedBalances[0],
          invoices: updatedBalances,
        };
      });
      if (!result) throw new PaymentConflict("Farmer payment not posted");
      return result;
    } catch (error) {
      const previous = await this.existing(businessId, key);
      if (previous) {
        if (previous.fingerprint !== fingerprint) {
          throw new PaymentConflict(
            "Idempotency key reused with different payment",
          );
        }
        return previous.result;
      }
      throw error;
    } finally {
      await session.endSession();
    }
  },
  async reverseAtomic(businessId, actorId, id, reason) {
    if (!isValidObjectId(id)) return null;
    const session = await mongoose.startSession();
    try {
      let result: {
        receipt: Receipt;
        invoice: InvoiceBalance;
        invoices?: InvoiceBalance[];
      } | null = null;
      await session.withTransaction(async () => {
        const original = await ReceiptModel.findOneAndUpdate(
          { businessId, _id: id, status: "POSTED" },
          {
            $set: {
              status: "REVERSED",
              reversalReason: reason,
              reversedAt: new Date(),
              reversedBy: actorId,
            },
          },
          { new: true, session },
        ).lean();
        if (!original) return;
        const activeAllocations = await AllocationModel.find({
          businessId,
          receiptId: id,
          reversedAt: { $exists: false },
        })
          .session(session)
          .lean();
        await AllocationModel.updateMany(
          { businessId, receiptId: id, reversedAt: { $exists: false } },
          { $set: { reversedAt: new Date() } },
          { session },
        );
        const allocsToReverse = activeAllocations.length
          ? activeAllocations.map((a) => ({
              invoiceId: a.invoiceId.toString(),
              amountPaise: a.amountPaise,
            }))
          : original.invoiceId
            ? [
                {
                  invoiceId: original.invoiceId.toString(),
                  amountPaise: original.amountPaise,
                },
              ]
            : [];
        const reversalByInvoice = new Map<string, number>();
        for (const alloc of allocsToReverse) {
          reversalByInvoice.set(
            alloc.invoiceId,
            (reversalByInvoice.get(alloc.invoiceId) ?? 0) + alloc.amountPaise,
          );
        }
        const updatedBalances: InvoiceBalance[] = [];
        for (const [invoiceId, reversePaise] of reversalByInvoice.entries()) {
          const invoice = await InvoiceModel.findOneAndUpdate(
            {
              businessId,
              _id: invoiceId,
              lifecycle: "ISSUED",
              paidPaise: { $gte: reversePaise },
            },
            [
              {
                $set: {
                  paidPaise: { $subtract: ["$paidPaise", reversePaise] },
                  duePaise: { $add: ["$duePaise", reversePaise] },
                  version: { $add: ["$version", 1] },
                  status: {
                    $cond: [
                      { $eq: ["$paidPaise", reversePaise] },
                      "UNPAID",
                      "PARTIAL",
                    ],
                  },
                },
              },
            ],
            { new: true, session },
          ).lean();
          if (!invoice) throw new PaymentConflict("Invoice balance unavailable");
          updatedBalances.push(balance(invoice));
        }
        result = {
          receipt: receipt(original),
          invoice: updatedBalances[0],
          invoices: updatedBalances,
        };
      });
      return result;
    } finally {
      await session.endSession();
    }
  },
  async receipts(businessId, query) {
    if (query.farmerId && !isValidObjectId(query.farmerId))
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
      };
    const matchingInvoices = query.q
      ? await InvoiceModel.find({
          businessId,
          $or: [
            { invoiceNumber: { $regex: literal(query.q), $options: "i" } },
            {
              "farmerSnapshot.name": {
                $regex: literal(query.q),
                $options: "i",
              },
            },
          ],
        })
          .select("_id")
          .lean()
      : [];
    const filter: Record<string, unknown> = {
      businessId,
      ...(query.farmerId && { farmerId: query.farmerId }),
      ...(query.method && { method: query.method }),
      ...(query.from || query.to
        ? {
            paymentDate: {
              ...(query.from && { $gte: query.from }),
              ...(query.to && { $lte: query.to }),
            },
          }
        : {}),
      ...(query.q && {
        $or: [
          { reference: { $regex: literal(query.q), $options: "i" } },
          { note: { $regex: literal(query.q), $options: "i" } },
          ...(matchingInvoices.length
            ? [{ invoiceId: { $in: matchingInvoices.map((i) => i._id) } }]
            : []),
        ],
      }),
    };
    const [items, total] = await Promise.all([
      ReceiptModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean(),
      ReceiptModel.countDocuments(filter),
    ]);
    const invoiceIds = [
      ...new Set(
        items.flatMap((i) =>
          i.allocations?.length
            ? i.allocations.map((a) => a.invoiceId)
            : i.invoiceId
              ? [i.invoiceId]
              : [],
        ),
      ),
    ];
    const invDocs = await InvoiceModel.find({
      businessId,
      _id: { $in: invoiceIds },
    })
      .select("invoiceNumber farmerSnapshot lines duePaise")
      .lean();
    const invMap = new Map(invDocs.map((inv) => [inv._id.toString(), inv]));
    return {
      items: items.map((item) => {
        const parsed = receipt(item);
        const allocInvs = parsed.allocations?.length
          ? parsed.allocations.map((a) => invMap.get(a.invoiceId)).filter(Boolean)
          : parsed.invoiceId
            ? [invMap.get(parsed.invoiceId)].filter(Boolean)
            : [];
        const primaryInv = allocInvs[0];
        const joinedNumbers = parsed.allocations?.length
          ? [
              ...new Set(
                parsed.allocations.map(
                  (a) =>
                    a.invoiceNumber ||
                    invMap.get(a.invoiceId)?.invoiceNumber ||
                    a.invoiceId,
                ),
              ),
            ].join(", ")
          : primaryInv?.invoiceNumber;
        const explicitServices = (parsed.allocations ?? [])
          .map((a) => a.serviceName)
          .filter((s): s is string => Boolean(s));
        const fallbackServices = allocInvs.flatMap(
          (inv) => inv?.lines?.map((l) => l.serviceName) ?? [],
        );
        return {
          ...parsed,
          farmerName: primaryInv?.farmerSnapshot?.name ?? undefined,
          invoiceNumber: joinedNumbers,
          workDescription: [
            ...new Set(
              explicitServices.length ? explicitServices : fallbackServices,
            ),
          ].join(", "),
          paymentType: (primaryInv &&
          allocInvs.every((inv) => (inv?.duePaise ?? 0) === 0)
            ? "Full"
            : "Partial") as "Full" | "Partial",
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  },
  async get(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const found = await ReceiptModel.findOne({ businessId, _id: id }).lean();
    if (!found) return null;
    const invIds = found.allocations?.length
      ? found.allocations.map((a) => a.invoiceId)
      : found.invoiceId
        ? [found.invoiceId]
        : [];
    const invDocs = await InvoiceModel.find({
      businessId,
      _id: { $in: invIds },
    })
      .select("invoiceNumber farmerSnapshot lines duePaise")
      .lean();
    const inv = invDocs[0];
    const parsed = receipt(found);
    const explicitServices = (parsed.allocations ?? [])
      .map((a) => a.serviceName)
      .filter((s): s is string => Boolean(s));
    const fallbackServices = invDocs.flatMap(
      (d) => d.lines?.map((l) => l.serviceName) ?? [],
    );
    return {
      ...parsed,
      farmerName: inv?.farmerSnapshot?.name ?? undefined,
      invoiceNumber: parsed.allocations?.length
        ? [
            ...new Set(
              parsed.allocations.map((a) => a.invoiceNumber || a.invoiceId),
            ),
          ].join(", ")
        : inv?.invoiceNumber,
      workDescription: [
        ...new Set(
          explicitServices.length ? explicitServices : fallbackServices,
        ),
      ].join(", "),
      paymentType: (inv && invDocs.every((d) => d.duePaise === 0)
        ? "Full"
        : "Partial") as "Full" | "Partial",
    };
  },
  async summary(businessId) {
    const invoices = await InvoiceModel.find({
      businessId,
      lifecycle: "ISSUED",
    })
      .select("totalPaise adjustmentPaise paidPaise duePaise status")
      .lean();
    const totalWorkPaise = invoices.reduce(
      (s, i) => s + Math.max(0, (i.totalPaise || 0) - (i.adjustmentPaise || 0)),
      0,
    );
    const totalPaidPaise = invoices.reduce((s, i) => s + (i.paidPaise || 0), 0);
    const pendingPaise = invoices.reduce((s, i) => s + (i.duePaise || 0), 0);
    const totalBills = invoices.length;
    const paidBills = invoices.filter((i) => i.status === "PAID").length;
    const pendingBills = totalBills - paidBills;
    const collectionPercent =
      totalWorkPaise > 0
        ? Math.round((totalPaidPaise / totalWorkPaise) * 1000) / 10
        : 0;
    const pendingPercent =
      totalWorkPaise > 0
        ? Math.round((100 - collectionPercent) * 10) / 10
        : 0;
    return {
      totalWorkPaise,
      totalPaidPaise,
      pendingPaise,
      totalBills,
      paidBills,
      pendingBills,
      collectionPercent,
      pendingPercent,
    };
  },
  async outstanding(businessId) {
    const invoices = await InvoiceModel.find({
      businessId,
      lifecycle: "ISSUED",
      duePaise: { $gt: 0 },
    })
      .select("farmerId farmerSnapshot duePaise invoiceNumber")
      .lean();
    const byFarmer = new Map<
      string,
      {
        farmerId: string;
        farmerName: string;
        village: string;
        outstandingPaise: number;
        pendingBillsCount: number;
        invoices: string[];
      }
    >();
    for (const inv of invoices) {
      const fid = inv.farmerId.toString();
      const prev = byFarmer.get(fid) ?? {
        farmerId: fid,
        farmerName: inv.farmerSnapshot?.name ?? "Farmer",
        village: inv.farmerSnapshot?.village ?? "",
        outstandingPaise: 0,
        pendingBillsCount: 0,
        invoices: [],
      };
      prev.outstandingPaise += inv.duePaise || 0;
      prev.pendingBillsCount += 1;
      prev.invoices.push(inv.invoiceNumber);
      byFarmer.set(fid, prev);
    }
    return [...byFarmer.values()].sort(
      (a, b) => b.outstandingPaise - a.outstandingPaise,
    );
  },
  async dues(businessId, query) {
    if (
      (query.farmerId && !isValidObjectId(query.farmerId)) ||
      (query.equipmentId && !isValidObjectId(query.equipmentId))
    )
      return {
        items: [],
        total: 0,
        totalDuePaise: 0,
        page: query.page,
        pageSize: query.pageSize,
      };
    const filter: Record<string, unknown> = {
      businessId,
      lifecycle: "ISSUED",
      ...(query.status && { status: query.status }),
      ...(query.farmerId && { farmerId: query.farmerId }),
      ...(query.from || query.to
        ? {
            workDate: {
              ...(query.from && { $gte: query.from }),
              ...(query.to && { $lte: query.to }),
            },
          }
        : {}),
      ...(query.equipmentId && { "lines.equipmentIds": query.equipmentId }),
      ...(query.q && {
        $or: [
          { invoiceNumber: { $regex: literal(query.q), $options: "i" } },
          {
            "farmerSnapshot.name": { $regex: literal(query.q), $options: "i" },
          },
        ],
      }),
    };
    const all = await InvoiceModel.find(filter).sort({ sequence: -1 }).lean();
    const allIds = all.map((v) => v._id);
    const [equipDocs, linkedReceipts] = await Promise.all([
      EquipmentModel.find({ businessId }).select("name kind").lean(),
      allIds.length
        ? ReceiptModel.find({
            businessId,
            $or: [
              { invoiceId: { $in: allIds } },
              { "allocations.invoiceId": { $in: allIds } },
            ],
          })
            .sort({ paymentDate: 1, createdAt: 1 })
            .lean()
        : Promise.resolve([]),
    ]);
    const eqMap = new Map(equipDocs.map((e) => [e._id.toString(), e.name]));
    const recsByInvoice = new Map<string, WorkPaymentRecordInput[]>();
    const allIdStrings = new Set(allIds.map((id) => id.toString()));
    for (const r of linkedReceipts) {
      const allocs = r.allocations?.length
        ? r.allocations
        : r.invoiceId
          ? [
              {
                invoiceId: r.invoiceId,
                amountPaise: r.amountPaise,
                lineId: undefined as string | undefined,
                serviceName: undefined as string | undefined,
              },
            ]
          : [];
      for (const a of allocs) {
        const invId = a.invoiceId.toString();
        if (!allIdStrings.has(invId)) continue;
        const list = recsByInvoice.get(invId) ?? [];
        list.push({
          receiptId: r._id.toString(),
          reference: r.reference ?? undefined,
          paymentDate: r.paymentDate,
          createdAt: r.createdAt.toISOString(),
          method: r.method as WorkPaymentRecordInput["method"],
          amountPaise: a.amountPaise,
          lineId: a.lineId ?? undefined,
          serviceName: a.serviceName ?? undefined,
          status: r.status as WorkPaymentRecordInput["status"],
          note: r.note ?? undefined,
          reversalReason: r.reversalReason ?? undefined,
        });
        recsByInvoice.set(invId, list);
      }
    }

    const items = all
      .map((value) => {
        const lineComputed = computeInvoiceLineBalances(
          {
            lifecycle: value.lifecycle as "ISSUED" | "VOID",
            totalPaise: value.totalPaise,
            adjustmentPaise: value.adjustmentPaise ?? 0,
            paidPaise: value.paidPaise,
            duePaise: value.duePaise,
            lines: value.lines.map((line, idx) => ({
              lineId: line.lineId ?? String(idx),
              amountPaise: line.amountPaise ?? 0,
            })),
          },
          recsByInvoice.get(value._id.toString()) ?? [],
        );
        const detailedLines = value.lines.map((line, idx) => {
          const lineBal = lineComputed.lines[idx];
          const eqIds = line.equipmentIds?.map((id) => id.toString()) ?? [];
          const eqNames = [
            ...new Set(eqIds.map((id) => eqMap.get(id)).filter(Boolean)),
          ] as string[];
          return {
            lineId: line.lineId ?? String(idx),
            serviceId: line.serviceId?.toString() ?? "",
            serviceName: line.serviceName ?? "Work Service",
            equipmentIds: eqIds,
            equipmentNames: eqNames,
            machineryLabel: eqNames.join(" + ") || line.serviceName || "Tractor",
            unit: line.unit ?? "FIXED",
            quantity: line.quantity ?? "1",
            ...(line.operatingHours != null && {
              operatingHours: line.operatingHours,
            }),
            ...(line.startTime != null && { startTime: line.startTime }),
            ...(line.endTime != null && { endTime: line.endTime }),
            ...(line.endDate != null && { endDate: line.endDate }),
            ...(line.endsNextDay != null && {
              endsNextDay: line.endsNextDay,
            }),
            ...(line.totalMinutes != null && {
              totalMinutes: line.totalMinutes,
            }),
            ratePaise: line.ratePaise ?? line.amountPaise ?? 0,
            amountPaise: line.amountPaise ?? 0,
            paidPaise: lineBal?.paidPaise ?? 0,
            duePaise: lineBal?.duePaise ?? 0,
            status: lineBal?.status ?? "UNPAID",
            previousPayments: lineBal?.previousPayments ?? [],
          };
        });
        const allEqNames = [
          ...new Set(detailedLines.flatMap((l) => l.equipmentNames)),
        ];
        const estimatedEquipmentDuePaise = query.equipmentId
          ? equipmentDue(
              {
                lifecycle: value.lifecycle as Invoice["lifecycle"],
                duePaise: value.duePaise,
                totalPaise: value.totalPaise,
                lines: value.lines.map((line) => ({
                  lineId: line.lineId ?? "",
                  serviceId: line.serviceId?.toString() ?? "",
                  serviceName: line.serviceName ?? "",
                  unit: line.unit as Invoice["lines"][number]["unit"],
                  quantity: line.quantity ?? "1",
                  amountPaise: line.amountPaise ?? 0,
                  equipmentIds:
                    line.equipmentIds?.map((id) => id.toString()) ?? [],
                })),
              },
              query.equipmentId,
            )
          : undefined;
        return {
          ...balance(value),
          jobId: value.jobId.toString(),
          farmerId: value.farmerId?.toString() ?? "",
          farmerName: value.farmerSnapshot?.name ?? "",
          village: value.farmerSnapshot?.village ?? "",
          workDate: value.workDate,
          workDescription:
            detailedLines.map((l) => l.serviceName).join(" + ") ||
            "Machinery Work",
          machineryTools: allEqNames.join(" + ") || undefined,
          areaLabel: detailedLines
            .map((l) =>
              l.unit === "HOUR" && l.totalMinutes
                ? `${formatDurationLabel(l.totalMinutes)} (${l.quantity} Hours)`
                : `${l.quantity} ${l.unit}`,
            )
            .join(", "),
          lines: detailedLines,
          previousPayments: lineComputed.workPayments,
          ...(lineComputed.hasUnattributedPayments && {
            hasUnattributedPayments: true,
          }),
          ...(estimatedEquipmentDuePaise !== undefined && {
            estimatedEquipmentDuePaise,
          }),
        };
      })
      .filter(
        (value) => !query.equipmentId || value.estimatedEquipmentDuePaise! > 0,
      );
    return {
      items: items.slice(
        (query.page - 1) * query.pageSize,
        query.page * query.pageSize,
      ),
      total: items.length,
      page: query.page,
      pageSize: query.pageSize,
      totalDuePaise: items.reduce(
        (sum, item) =>
          sum +
          (query.equipmentId
            ? item.estimatedEquipmentDuePaise!
            : item.duePaise),
        0,
      ),
    };
  },
};
