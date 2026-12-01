import { isValidObjectId } from "mongoose";
import {
  farmerSchema,
  farmerStatementSchema,
  normalizeFarmerPhone,
  normalizeFarmerText,
  type Farmer,
  type FarmerInput,
  type FarmerPatch,
  type FarmerQuery,
  type FarmerMatches,
  type FarmerPage,
  type FarmerStatement,
  type FarmerSummary,
} from "@kisan/contracts";
import {
  computeInvoiceLineBalances,
  type WorkPaymentRecordInput,
} from "@kisan/domain";
import { Business } from "../models/Business.model";
import { EquipmentModel } from "../models/Equipment.model";
import { FarmerModel } from "../models/Farmer.model";
import { JobModel } from "../models/Job.model";
import { InvoiceModel } from "../models/Invoice.model";
import { ReceiptModel } from "../models/Receipt.model";

export interface FarmerRepository {
  list(businessId: string, query: FarmerQuery): Promise<FarmerPage>;
  summary(businessId: string): Promise<FarmerSummary>;
  get(businessId: string, id: string): Promise<Farmer | null>;
  statement?(businessId: string, id: string): Promise<FarmerStatement | null>;
  create(businessId: string, input: FarmerInput): Promise<Farmer>;
  update(
    businessId: string,
    id: string,
    input: FarmerPatch,
  ): Promise<Farmer | null>;
  archive(businessId: string, id: string): Promise<Farmer | null>;
  delete?(businessId: string, id: string): Promise<{ success: boolean }>;
  matches(businessId: string, input: FarmerMatches): Promise<Farmer[]>;
}

function literal(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function fields(input: FarmerPatch) {
  return {
    ...input,
    ...(input.name !== undefined && {
      normalizedName: normalizeFarmerText(input.name),
    }),
    ...(input.village !== undefined && {
      normalizedVillage: normalizeFarmerText(input.village),
    }),
    ...(input.mobile !== undefined && {
      normalizedMobile: normalizeFarmerPhone(input.mobile),
    }),
  };
}
type RecordDto = {
  name: string;
  village: string;
  mobile?: string | null;
  notes?: string | null;
  _id: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
  archivedAt?: Date | null;
};
function dto(record: RecordDto): Farmer {
  return farmerSchema.parse({
    name: record.name,
    village: record.village,
    mobile: record.mobile ?? undefined,
    notes: record.notes ?? undefined,
    id: record._id.toString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    archivedAt: record.archivedAt?.toISOString(),
  });
}

export const mongoFarmers: FarmerRepository = {
  async list(businessId, query) {
    const search = literal(normalizeFarmerText(query.q ?? ""));
    const phone = normalizeFarmerPhone(query.q);
    const filter = {
      businessId,
      archivedAt: { $exists: query.archived === "true" },
      ...(query.village && {
        normalizedVillage: normalizeFarmerText(query.village),
      }),
      ...(search && {
        $or: [
          { normalizedName: { $regex: search } },
          { normalizedVillage: { $regex: search } },
          ...(phone && /^\d+$/.test(phone)
            ? [{ normalizedMobile: { $regex: literal(phone) } }]
            : []),
        ],
      }),
    };
    const [records, total] = await Promise.all([
      FarmerModel.find(filter)
        .sort({ normalizedName: 1, _id: 1 })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean(),
      FarmerModel.countDocuments(filter),
    ]);

    const farmerIds = records.map((r) => r._id);
    const [jobs, invoices] = await Promise.all([
      JobModel.find({
        businessId,
        farmerId: { $in: farmerIds },
        state: { $in: ["COMPLETED", "BILLED"] },
      })
        .select("farmerId totalPaise state invoiceId")
        .lean(),
      InvoiceModel.find({
        businessId,
        farmerId: { $in: farmerIds },
        lifecycle: "ISSUED",
      })
        .select("farmerId totalPaise adjustmentPaise paidPaise duePaise")
        .lean(),
    ]);

    const workMap = new Map<string, number>();
    for (const j of jobs) {
      const fid = j.farmerId.toString();
      workMap.set(fid, (workMap.get(fid) ?? 0) + 1);
    }

    const finMap = new Map<string, { total: number; paid: number; due: number }>();
    for (const inv of invoices) {
      const fid = inv.farmerId.toString();
      const prev = finMap.get(fid) ?? { total: 0, paid: 0, due: 0 };
      const netTotal = Math.max(
        0,
        (inv.totalPaise || 0) - (inv.adjustmentPaise || 0),
      );
      finMap.set(fid, {
        total: prev.total + netTotal,
        paid: prev.paid + (inv.paidPaise || 0),
        due: prev.due + (inv.duePaise || 0),
      });
    }

    const items = records.map((rec) => {
      const d = dto(rec);
      const fid = rec._id.toString();
      const fin = finMap.get(fid);
      d.totalWorks = workMap.get(fid) ?? 0;
      d.totalAmountPaise = fin?.total ?? 0;
      d.paidAmountPaise = fin?.paid ?? 0;
      d.pendingAmountPaise = fin?.due ?? 0;
      d.status = rec.archivedAt ? "ARCHIVED" : "ACTIVE";
      return d;
    });

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      summary: await this.summary(businessId),
    };
  },
  async summary(businessId) {
    const [totalFarmers, jobsCount, invoices, villages] = await Promise.all([
      FarmerModel.countDocuments({
        businessId,
        archivedAt: { $exists: false },
      }),
      JobModel.countDocuments({
        businessId,
        state: { $in: ["COMPLETED", "BILLED"] },
      }),
      InvoiceModel.aggregate([
        { $match: { businessId, lifecycle: "ISSUED" } },
        {
          $group: {
            _id: null,
            totalAmountPaise: {
              $sum: {
                $max: [
                  0,
                  {
                    $subtract: [
                      "$totalPaise",
                      { $ifNull: ["$adjustmentPaise", 0] },
                    ],
                  },
                ],
              },
            },
            pendingAmountPaise: { $sum: "$duePaise" },
          },
        },
      ]),
      FarmerModel.distinct("village", {
        businessId,
        archivedAt: { $exists: false },
      }),
    ]);

    const agg = invoices[0] || { totalAmountPaise: 0, pendingAmountPaise: 0 };
    return {
      totalFarmers,
      totalWorkCount: jobsCount,
      totalAmountPaise: agg.totalAmountPaise,
      pendingAmountPaise: agg.pendingAmountPaise,
      villages: (villages as string[]).filter(Boolean).sort(),
    };
  },
  async delete(businessId, id) {
    if (!isValidObjectId(id)) return { success: false };
    const [hasJobs, hasInvoices, hasReceipts] = await Promise.all([
      JobModel.exists({ businessId, farmerId: id }),
      InvoiceModel.exists({ businessId, farmerId: id }),
      ReceiptModel.exists({ businessId, farmerId: id }),
    ]);
    if (hasJobs || hasInvoices || hasReceipts) {
      await FarmerModel.updateOne(
        { businessId, _id: id },
        { $set: { archivedAt: new Date() } },
      );
      return { success: true };
    }
    await FarmerModel.deleteOne({ businessId, _id: id });
    return { success: true };
  },
  async get(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await FarmerModel.findOne({ businessId, _id: id }).lean();
    if (!record) return null;
    const d = dto(record);
    const [completedCount, invoices] = await Promise.all([
      JobModel.countDocuments({
        businessId,
        farmerId: record._id,
        state: { $in: ["COMPLETED", "BILLED"] },
      }),
      InvoiceModel.find({
        businessId,
        farmerId: record._id,
        lifecycle: "ISSUED",
      })
        .select("_id totalPaise adjustmentPaise paidPaise duePaise")
        .lean(),
    ]);
    d.totalWorks = completedCount;
    d.totalAmountPaise = invoices.reduce(
      (sum, i) =>
        sum + Math.max(0, (i.totalPaise || 0) - (i.adjustmentPaise || 0)),
      0,
    );
    d.paidAmountPaise = invoices.reduce(
      (sum, i) => sum + (i.paidPaise || 0),
      0,
    );
    d.pendingAmountPaise = invoices.reduce(
      (sum, i) => sum + (i.duePaise || 0),
      0,
    );
    d.status = record.archivedAt ? "ARCHIVED" : "ACTIVE";
    return d;
  },
  async statement(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await FarmerModel.findOne({ businessId, _id: id }).lean();
    if (!record) return null;
    const d = dto(record);
    d.status = record.archivedAt ? "ARCHIVED" : "ACTIVE";

    const [business, jobs, invoices, receipts] = await Promise.all([
      Business.findById(businessId).lean(),
      JobModel.find({ businessId, farmerId: record._id })
        .sort({ workDate: 1, createdAt: 1 })
        .lean(),
      InvoiceModel.find({ businessId, farmerId: record._id })
        .sort({ workDate: 1, sequence: 1 })
        .lean(),
      ReceiptModel.find({ businessId, farmerId: record._id })
        .sort({ paymentDate: 1, createdAt: 1 })
        .lean(),
    ]);

    const eqIds = [
      ...new Set(jobs.flatMap((j) => j.lines.flatMap((l) => l.equipmentIds))),
    ];
    const eqDocs = eqIds.length
      ? await EquipmentModel.find({ businessId, _id: { $in: eqIds } })
          .select("name")
          .lean()
      : [];
    const eqMap = new Map(eqDocs.map((e) => [e._id.toString(), e.name]));
    const invById = new Map(invoices.map((i) => [i._id.toString(), i]));

    const completedJobs = jobs.filter(
      (j) => j.state === "COMPLETED" || j.state === "BILLED",
    );
    const issuedInvoices = invoices.filter((i) => i.lifecycle === "ISSUED");
    const totalBilledPaise = issuedInvoices.reduce(
      (s, i) => s + (i.totalPaise || 0),
      0,
    );
    const totalAdjustmentsPaise = issuedInvoices.reduce(
      (s, i) => s + (i.adjustmentPaise || 0),
      0,
    );
    const netAmountPaise = issuedInvoices.reduce(
      (s, i) => s + Math.max(0, (i.totalPaise || 0) - (i.adjustmentPaise || 0)),
      0,
    );
    const totalPaidPaise = issuedInvoices.reduce(
      (s, i) => s + (i.paidPaise || 0),
      0,
    );
    const pendingAmountPaise = issuedInvoices.reduce(
      (s, i) => s + (i.duePaise || 0),
      0,
    );

    d.totalWorks = completedJobs.length;
    d.totalAmountPaise = netAmountPaise;
    d.paidAmountPaise = totalPaidPaise;
    d.pendingAmountPaise = pendingAmountPaise;

    const invPaymentRecords = new Map<string, WorkPaymentRecordInput[]>();
    for (const rec of receipts) {
      const allocs = rec.allocations?.length
        ? rec.allocations
        : rec.invoiceId
          ? [
              {
                invoiceId: rec.invoiceId,
                amountPaise: rec.amountPaise,
                lineId: undefined as string | undefined,
                serviceName: undefined as string | undefined,
              },
            ]
          : [];
      for (const a of allocs) {
        const invId = a.invoiceId.toString();
        const list = invPaymentRecords.get(invId) ?? [];
        list.push({
          receiptId: rec._id.toString(),
          reference: rec.reference ?? undefined,
          paymentDate: rec.paymentDate,
          createdAt: rec.createdAt.toISOString(),
          method: rec.method as WorkPaymentRecordInput["method"],
          amountPaise: a.amountPaise,
          lineId: a.lineId ?? undefined,
          serviceName: a.serviceName ?? undefined,
          status: rec.status as WorkPaymentRecordInput["status"],
          note: rec.note ?? undefined,
          reversalReason: rec.reversalReason ?? undefined,
        });
        invPaymentRecords.set(invId, list);
      }
    }

    const works = completedJobs.map((job) => {
      const inv = job.invoiceId
        ? invById.get(job.invoiceId.toString())
        : undefined;
      const computedLines = inv
        ? computeInvoiceLineBalances(
            {
              lifecycle: inv.lifecycle as "ISSUED" | "VOID",
              totalPaise: inv.totalPaise,
              adjustmentPaise: inv.adjustmentPaise ?? 0,
              paidPaise: inv.paidPaise,
              duePaise: inv.duePaise,
              lines: inv.lines.map((l, idx) => ({
                lineId: l.lineId ?? String(idx),
                amountPaise: l.amountPaise ?? 0,
              })),
            },
            invPaymentRecords.get(inv._id.toString()) ?? [],
          )
        : null;
      const equipmentNames = [
        ...new Set(
          job.lines.flatMap((l) =>
            l.equipmentIds.map((eid) => eqMap.get(eid.toString())).filter(Boolean),
          ),
        ),
      ] as string[];
      return {
        jobId: job._id.toString(),
        workDate: job.workDate,
        village: job.village,
        ...(job.fieldLocation && { fieldLocation: job.fieldLocation }),
        ...(job.notes && { notes: job.notes }),
        state: job.state,
        invoiceId: job.invoiceId ? job.invoiceId.toString() : null,
        invoiceNumber: inv?.invoiceNumber,
        services: job.lines.map((l) => l.serviceNameSnapshot),
        equipmentNames,
        linesSummary: job.lines.map((l, idx) => {
          const lb = computedLines?.lines[idx];
          const lineEq = l.equipmentIds
            .map((eid) => eqMap.get(eid.toString()))
            .filter(Boolean) as string[];
          return {
            lineId: l.lineId,
            serviceName: l.serviceNameSnapshot,
            equipmentNames: lineEq,
            unit: l.unit,
            quantity: l.quantity,
            ...(l.operatingHours != null && {
              operatingHours: l.operatingHours,
            }),
            ...(l.startTime != null && { startTime: l.startTime }),
            ...(l.endTime != null && { endTime: l.endTime }),
            ...(l.endDate != null && { endDate: l.endDate }),
            ...(l.endsNextDay != null && { endsNextDay: l.endsNextDay }),
            ...(l.totalMinutes != null && { totalMinutes: l.totalMinutes }),
            ratePaise: l.agreedRatePaise ?? l.defaultRateSnapshotPaise,
            totalPaise: l.totalPaise,
            ...(lb && {
              paidPaise: lb.paidPaise,
              duePaise: lb.duePaise,
              status: lb.status,
              payments: lb.previousPayments,
              unattributedPayments: job.lines.length > 1
                ? (computedLines?.workPayments ?? []).filter((payment) => !payment.lineId)
                : [],
              reconciliationRequired: computedLines?.hasUnattributedPayments ||
                (job.lines.length > 1 && (inv?.adjustmentPaise ?? 0) > 0),
            }),
          };
        }),
        totalPaise: inv?.totalPaise ?? job.totalPaise,
        adjustmentPaise: inv?.adjustmentPaise ?? 0,
        paidPaise: inv?.paidPaise ?? 0,
        duePaise: inv?.duePaise ?? job.totalPaise,
        status: inv?.status ?? "UNPAID",
        payments: computedLines?.workPayments ?? [],
      };
    });

    const payments = receipts.map((rec) => {
      const allocs = rec.allocations?.length
        ? rec.allocations.map((a) => ({
            invoiceId: a.invoiceId.toString(),
            invoiceNumber:
              a.invoiceNumber ??
              invById.get(a.invoiceId.toString())?.invoiceNumber,
            ...(a.jobId && { jobId: a.jobId.toString() }),
            ...(a.lineId && { lineId: a.lineId }),
            ...(a.serviceName && { serviceName: a.serviceName }),
            amountPaise: a.amountPaise,
          }))
        : rec.invoiceId
          ? [
              {
                invoiceId: rec.invoiceId.toString(),
                invoiceNumber: invById.get(rec.invoiceId.toString())?.invoiceNumber,
                amountPaise: rec.amountPaise,
              },
            ]
          : [];
      return {
        id: rec._id.toString(),
        paymentDate: rec.paymentDate,
        createdAt: rec.createdAt.toISOString(),
        method: rec.method,
        amountPaise: rec.amountPaise,
        status: rec.status as "POSTED" | "REVERSED",
        ...(rec.invoiceId ? { invoiceId: rec.invoiceId.toString() } : {}),
        invoiceNumber:
          allocs.length > 1
            ? `${allocs.length} Bills (${allocs.map((a) => a.invoiceNumber).filter(Boolean).join(", ")})`
            : allocs[0]?.invoiceNumber,
        ...(allocs.length ? { allocations: allocs } : {}),
        ...(rec.reference ? { reference: rec.reference } : {}),
        ...(rec.note ? { note: rec.note } : {}),
        ...(rec.reversalReason ? { reversalReason: rec.reversalReason } : {}),
      };
    });

    type RawEntry = {
      id: string;
      date: string;
      timestamp: string;
      order: number;
      type:
        | "WORK_BILLED"
        | "PAYMENT"
        | "PAYMENT_REVERSAL"
        | "ADJUSTMENT"
        | "INVOICE_VOID";
      reference: string;
      description: string;
      debitPaise: number;
      creditPaise: number;
    };
    const rawEntries: RawEntry[] = [];
    for (const inv of invoices) {
      const svcDesc = inv.lines.map((l) => l.serviceName).join(", ");
      rawEntries.push({
        id: `inv-${inv._id.toString()}`,
        date: inv.workDate,
        timestamp: inv.issuedAt.toISOString(),
        order: 1,
        type: "WORK_BILLED",
        reference: inv.invoiceNumber,
        description: svcDesc || "Completed Work",
        debitPaise: inv.totalPaise,
        creditPaise: 0,
      });
      if ((inv.adjustmentPaise ?? 0) > 0) {
        const adjAt = inv.updatedAt ?? inv.issuedAt;
        rawEntries.push({
          id: `adj-${inv._id.toString()}`,
          date: adjAt.toISOString().slice(0, 10),
          timestamp: adjAt.toISOString(),
          order: 3,
          type: "ADJUSTMENT",
          reference: inv.invoiceNumber,
          description: inv.adjustmentReason || "Credit adjustment",
          debitPaise: 0,
          creditPaise: inv.adjustmentPaise ?? 0,
        });
      }
      if (inv.lifecycle === "VOID") {
        const voidAt = inv.updatedAt ?? inv.issuedAt;
        rawEntries.push({
          id: `void-${inv._id.toString()}`,
          date: voidAt.toISOString().slice(0, 10),
          timestamp: voidAt.toISOString(),
          order: 4,
          type: "INVOICE_VOID",
          reference: inv.invoiceNumber,
          description: inv.voidReason
            ? `Voided: ${inv.voidReason}`
            : "Cancelled / Voided",
          debitPaise: 0,
          creditPaise: inv.totalPaise,
        });
      }
    }
    for (const p of payments) {
      const refLabel = p.reference || p.invoiceNumber || "Payment";
      rawEntries.push({
        id: `pay-${p.id}`,
        date: p.paymentDate,
        timestamp: p.createdAt,
        order: 2,
        type: "PAYMENT",
        reference: refLabel,
        description: `${p.method}${p.invoiceNumber ? ` — ${p.invoiceNumber}` : ""}`,
        debitPaise: 0,
        creditPaise: p.amountPaise,
      });
      if (p.status === "REVERSED") {
        const revRec = receipts.find((r) => r._id.toString() === p.id);
        const revAt = revRec?.reversedAt ?? revRec?.createdAt ?? new Date();
        rawEntries.push({
          id: `rev-${p.id}`,
          date: revAt.toISOString().slice(0, 10),
          timestamp: revAt.toISOString(),
          order: 5,
          type: "PAYMENT_REVERSAL",
          reference: refLabel,
          description: p.reversalReason
            ? `Payment Reversed: ${p.reversalReason}`
            : "Payment Reversed",
          debitPaise: p.amountPaise,
          creditPaise: 0,
        });
      }
    }
    rawEntries.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.order - b.order ||
        a.timestamp.localeCompare(b.timestamp) ||
        a.id.localeCompare(b.id),
    );
    let running = 0;
    const ledger = rawEntries.map((entry) => {
      running += entry.debitPaise - entry.creditPaise;
      return {
        id: entry.id,
        date: entry.date,
        timestamp: entry.timestamp,
        type: entry.type,
        reference: entry.reference,
        description: entry.description,
        debitPaise: entry.debitPaise,
        creditPaise: entry.creditPaise,
        runningBalancePaise: running,
      };
    });

    return farmerStatementSchema.parse({
      farmer: d,
      ownerSnapshot: {
        name: business?.name ?? "Kisan Machinery Manager",
        phone: business?.phone ?? undefined,
        address: business?.address ?? business?.village ?? undefined,
      },
      kpis: {
        completedWorks: completedJobs.length,
        totalAmountPaise: netAmountPaise,
        totalPaidPaise,
        pendingAmountPaise,
      },
      works,
      payments,
      ledger,
      summary: {
        totalBilledPaise,
        totalAdjustmentsPaise,
        totalPaidPaise,
        pendingAmountPaise,
      },
    });
  },
  async create(businessId, input) {
    return dto(
      (await FarmerModel.create({ ...fields(input), businessId })).toObject(),
    );
  },
  async update(businessId, id, input) {
    if (!isValidObjectId(id)) return null;
    const record = await FarmerModel.findOneAndUpdate(
      { businessId, _id: id, archivedAt: { $exists: false } },
      { $set: fields(input) },
      { new: true, runValidators: true },
    ).lean();
    return record && dto(record);
  },
  async archive(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await FarmerModel.findOneAndUpdate(
      { businessId, _id: id, archivedAt: { $exists: false } },
      { $set: { archivedAt: new Date() } },
      { new: true },
    ).lean();
    return record ? dto(record) : this.get(businessId, id);
  },
  async matches(businessId, input) {
    const phone = normalizeFarmerPhone(input.mobile);
    const records = await FarmerModel.find({
      businessId,
      ...(input.excludeId &&
        isValidObjectId(input.excludeId) && { _id: { $ne: input.excludeId } }),
      $or: [
        {
          normalizedName: normalizeFarmerText(input.name),
          normalizedVillage: normalizeFarmerText(input.village),
        },
        ...(phone ? [{ normalizedMobile: phone }] : []),
      ],
    })
      .sort({ _id: 1 })
      .limit(10)
      .lean();
    return records.map(dto);
  },
};
