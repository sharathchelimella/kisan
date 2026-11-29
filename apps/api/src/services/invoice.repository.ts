import mongoose, { isValidObjectId } from "mongoose";
import { invoiceSchema, type Invoice } from "@kisan/contracts";
import {
  computeInvoiceLineBalances,
  type WorkPaymentRecordInput,
} from "@kisan/domain";
import { Business } from "../models/Business.model";
import { FarmerModel } from "../models/Farmer.model";
import { User } from "../models/User.model";
import { JobModel } from "../models/Job.model";
import { InvoiceModel } from "../models/Invoice.model";
import { ReceiptModel } from "../models/Receipt.model";
import { InvoiceConflict, type InvoiceRepository } from "./invoice.service";

function dto(
  value: unknown,
  linePayments?: WorkPaymentRecordInput[],
): Invoice {
  const record = value as Record<string, unknown> & {
    _id: { toString(): string };
    jobId: { toString(): string };
    farmerId?: { toString(): string };
    lifecycle: "ISSUED" | "VOID";
    totalPaise: number;
    paidPaise: number;
    duePaise: number;
    issuedAt: Date;
    adjustmentPaise?: number | null;
    adjustmentReason?: string | null;
    voidReason?: string | null;
    lines: {
      lineId?: string;
      serviceId: { toString(): string };
      equipmentIds?: { toString(): string }[];
      amountPaise: number;
    }[];
  };
  const computed = linePayments
    ? computeInvoiceLineBalances(
        {
          lifecycle: record.lifecycle,
          totalPaise: record.totalPaise,
          adjustmentPaise: record.adjustmentPaise ?? 0,
          paidPaise: record.paidPaise,
          duePaise: record.duePaise,
          lines: record.lines.map((l, idx) => ({
            lineId: l.lineId ?? String(idx),
            amountPaise: l.amountPaise,
          })),
        },
        linePayments,
      )
    : null;
  return invoiceSchema.parse({
    ...record,
    id: record._id.toString(),
    jobId: record.jobId.toString(),
    farmerId: record.farmerId?.toString(),
    issuedAt: record.issuedAt.toISOString(),
    adjustmentPaise: record.adjustmentPaise ?? undefined,
    adjustmentReason: record.adjustmentReason ?? undefined,
    voidReason: record.voidReason ?? undefined,
    lines: record.lines.map((line, idx) => {
      const lineBal = computed?.lines[idx];
      return {
        ...line,
        serviceId: line.serviceId.toString(),
        equipmentIds: line.equipmentIds?.map((id) => id.toString()) ?? [],
        operatingHours: (line as { operatingHours?: string | null }).operatingHours ?? undefined,
        startTime: (line as { startTime?: string | null }).startTime ?? undefined,
        endTime: (line as { endTime?: string | null }).endTime ?? undefined,
        endDate: (line as { endDate?: string | null }).endDate ?? undefined,
        endsNextDay: (line as { endsNextDay?: boolean | null }).endsNextDay ?? undefined,
        totalMinutes: (line as { totalMinutes?: number | null }).totalMinutes ?? undefined,
        ...(lineBal && {
          paidPaise: lineBal.paidPaise,
          duePaise: lineBal.duePaise,
          status: lineBal.status,
        }),
      };
    }),
  });
}

async function loadReceiptRecordsByInvoice(
  businessId: string,
  invoiceIds: unknown[],
): Promise<Map<string, WorkPaymentRecordInput[]>> {
  const byInv = new Map<string, WorkPaymentRecordInput[]>();
  if (!invoiceIds.length) return byInv;
  const receipts = await ReceiptModel.find({
    businessId,
    $or: [
      { invoiceId: { $in: invoiceIds } },
      { "allocations.invoiceId": { $in: invoiceIds } },
    ],
  }).lean();
  const idSet = new Set(invoiceIds.map((id) => String(id)));
  for (const r of receipts) {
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
      if (!idSet.has(invId)) continue;
      const list = byInv.get(invId) ?? [];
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
      byInv.set(invId, list);
    }
  }
  return byInv;
}
function literal(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export const mongoInvoices: InvoiceRepository = {
  async existing(businessId, jobId) {
    if (!isValidObjectId(jobId)) return null;
    const value = await InvoiceModel.findOne({ businessId, jobId }).lean();
    return value ? dto(value) : null;
  },
  async acceptedJob(businessId, jobId) {
    if (!isValidObjectId(jobId)) return null;
    const job = await JobModel.findOne({
      businessId,
      _id: jobId,
      state: "COMPLETED",
      invoiceId: null,
    }).lean();
    if (!job) return null;
    const [farmer, business] = await Promise.all([
      FarmerModel.findOne({ businessId, _id: job.farmerId }).lean(),
      Business.findById(businessId).lean(),
    ]);
    if (!farmer || !business) return null;
    const owner = await User.findOne({
      businessId,
      _id: business.ownerUserId,
    }).lean();
    if (!owner) return null;
    return {
      id: job._id.toString(),
      farmerId: job.farmerId.toString(),
      workDate: job.workDate,
      state: "COMPLETED",
      invoiceId: null,
      totalPaise: job.totalPaise,
      farmer: {
        name: farmer.name,
        ...(farmer.mobile && { mobile: farmer.mobile }),
        village: farmer.village,
      },
      owner: {
        name: business.name,
        address: business.address ?? business.village,
        ...(business.phone && { phone: business.phone }),
      },
      lines: job.lines.map((line) => ({
        lineId: line.lineId,
        serviceId: line.serviceId.toString(),
        equipmentIds: line.equipmentIds.map((id) => id.toString()),
        serviceNameSnapshot: line.serviceNameSnapshot,
        unit: line.unit as Invoice["lines"][number]["unit"],
        quantity: line.quantity,
        ...(line.operatingHours != null && {
          operatingHours: line.operatingHours,
        }),
        ...(line.startTime != null && { startTime: line.startTime }),
        ...(line.endTime != null && { endTime: line.endTime }),
        ...(line.endDate != null && { endDate: line.endDate }),
        ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
        ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }),
        defaultRateSnapshotPaise: line.defaultRateSnapshotPaise,
        ...(line.agreedRatePaise != null && {
          agreedRatePaise: line.agreedRatePaise,
        }),
        totalPaise: line.totalPaise,
      })),
    };
  },
  async issueAtomic(businessId, job) {
    const session = await mongoose.startSession();
    try {
      let result: Invoice | null = null;
      await session.withTransaction(async () => {
        const existing = await InvoiceModel.findOne({
          businessId,
          jobId: job.id,
        })
          .session(session)
          .lean();
        if (existing) {
          result = dto(existing);
          return;
        }
        const work = await JobModel.findOne({
          businessId,
          _id: job.id,
          state: "COMPLETED",
          invoiceId: null,
        })
          .session(session)
          .lean();
        if (!work || work.totalPaise !== job.totalPaise)
          throw new InvoiceConflict("Work changed before issuance");
        const business = await Business.findOneAndUpdate(
          { _id: businessId },
          { $inc: { nextInvoiceSequence: 1 } },
          { new: false, session },
        ).lean();
        if (!business) throw new InvoiceConflict("Business unavailable");
        const sequence = business.nextInvoiceSequence;
        const invoiceNumber = `${business.invoicePrefix}-${String(sequence).padStart(6, "0")}`;
        const [created] = await InvoiceModel.create(
          [
            {
              businessId,
              jobId: job.id,
              farmerId: job.farmerId,
              invoiceNumber,
              sequence,
              lifecycle: "ISSUED",
              issuedAt: new Date(),
              workDate: job.workDate,
              farmerSnapshot: job.farmer,
              ownerSnapshot: job.owner,
              lines: job.lines.map((line) => ({
                lineId: line.lineId,
                serviceId: line.serviceId,
                equipmentIds: line.equipmentIds,
                serviceName: line.serviceNameSnapshot,
                unit: line.unit,
                quantity: line.quantity,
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
                ratePaise:
                  line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
                amountPaise: line.totalPaise,
              })),
              totalPaise: job.totalPaise,
              paidPaise: 0,
              duePaise: job.totalPaise,
              status: "UNPAID",
              version: 1,
            },
          ],
          { session },
        );
        const updated = await JobModel.updateOne(
          { businessId, _id: job.id, state: "COMPLETED", invoiceId: null },
          { $set: { state: "BILLED", invoiceId: created._id } },
          { session },
        );
        if (updated.modifiedCount !== 1)
          throw new InvoiceConflict("Work changed before issuance");
        result = dto(created.toObject());
      });
      if (!result) throw new InvoiceConflict("Invoice was not created");
      return result;
    } catch (error) {
      const existing = await this.existing(businessId, job.id);
      if (existing) return existing;
      throw error;
    } finally {
      await session.endSession();
    }
  },
  async list(businessId, query) {
    if (query.farmerId && !isValidObjectId(query.farmerId)) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        counts: { all: 0, paid: 0, pending: 0, partial: 0 },
      };
    }
    const baseFilter: Record<string, unknown> = {
      businessId,
      ...(query.farmerId && { farmerId: query.farmerId }),
      ...(query.village &&
        query.village !== "ALL" && {
          "farmerSnapshot.village": {
            $regex: literal(query.village),
            $options: "i",
          },
        }),
      ...(query.machinery &&
        query.machinery !== "ALL" && {
          "lines.serviceName": { $regex: literal(query.machinery), $options: "i" },
        }),
      ...(query.from || query.to
        ? {
            workDate: {
              ...(query.from && { $gte: query.from }),
              ...(query.to && { $lte: query.to }),
            },
          }
        : {}),
      ...(query.q && {
        $or: [
          { invoiceNumber: { $regex: literal(query.q), $options: "i" } },
          {
            "farmerSnapshot.name": { $regex: literal(query.q), $options: "i" },
          },
          {
            "farmerSnapshot.village": {
              $regex: literal(query.q),
              $options: "i",
            },
          },
        ],
      }),
    };
    const effectiveStatus =
      query.tab === "PAID"
        ? "PAID"
        : query.tab === "PENDING"
          ? "UNPAID"
          : query.tab === "PARTIAL"
            ? "PARTIAL"
            : query.status;
    const filter: Record<string, unknown> = {
      ...baseFilter,
      ...(effectiveStatus && { status: effectiveStatus }),
    };
    const [items, total, allCount, paidCount, unpaidCount, partialCount] =
      await Promise.all([
        InvoiceModel.find(filter)
          .sort({ sequence: -1 })
          .skip((query.page - 1) * query.pageSize)
          .limit(query.pageSize)
          .lean(),
        InvoiceModel.countDocuments(filter),
        InvoiceModel.countDocuments(baseFilter),
        InvoiceModel.countDocuments({ ...baseFilter, status: "PAID" }),
        InvoiceModel.countDocuments({ ...baseFilter, status: "UNPAID" }),
        InvoiceModel.countDocuments({ ...baseFilter, status: "PARTIAL" }),
      ]);
    const receiptsMap = await loadReceiptRecordsByInvoice(
      businessId,
      items.map((item) => item._id),
    );
    return {
      items: items.map((item) =>
        dto(item, receiptsMap.get(item._id.toString()) ?? []),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
      counts: {
        all: allCount,
        paid: paidCount,
        pending: unpaidCount,
        partial: partialCount,
      },
    };
  },
  async get(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const value = await InvoiceModel.findOne({ businessId, _id: id }).lean();
    if (!value) return null;
    const receiptsMap = await loadReceiptRecordsByInvoice(businessId, [
      value._id,
    ]);
    return dto(value, receiptsMap.get(value._id.toString()) ?? []);
  },
  async void(businessId, id, reason) {
    if (!isValidObjectId(id)) return null;
    const session = await mongoose.startSession();
    try {
      let result: Invoice | null = null;
      await session.withTransaction(async () => {
        const value = await InvoiceModel.findOneAndUpdate(
          { businessId, _id: id, lifecycle: "ISSUED", paidPaise: 0 },
          {
            $set: {
              lifecycle: "VOID",
              status: "VOID",
              duePaise: 0,
              voidReason: reason,
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        ).lean();
        if (!value) return;
        await JobModel.updateOne(
          { businessId, _id: value.jobId, state: { $ne: "CANCELLED" } },
          { $set: { state: "CANCELLED" } },
          { session },
        );
        result = dto(value);
      });
      return result;
    } finally {
      await session.endSession();
    }
  },
  async adjust(businessId, id, amountPaise, reason) {
    if (!isValidObjectId(id) || amountPaise <= 0) return null;
    const session = await mongoose.startSession();
    try {
      let result: Invoice | null = null;
      await session.withTransaction(async () => {
        const value = await InvoiceModel.findOneAndUpdate(
          {
            businessId,
            _id: id,
            lifecycle: "ISSUED",
            duePaise: { $gte: amountPaise },
          },
          [
            {
              $set: {
                adjustmentPaise: {
                  $add: [{ $ifNull: ["$adjustmentPaise", 0] }, amountPaise],
                },
                adjustmentReason: reason,
                duePaise: { $subtract: ["$duePaise", amountPaise] },
                version: { $add: ["$version", 1] },
                status: {
                  $cond: [
                    { $eq: ["$duePaise", amountPaise] },
                    "PAID",
                    { $cond: [{ $gt: ["$paidPaise", 0] }, "PARTIAL", "UNPAID"] },
                  ],
                },
              },
            },
          ],
          { new: true, session },
        ).lean();
        if (value) result = dto(value);
      });
      return result;
    } finally {
      await session.endSession();
    }
  },
};
