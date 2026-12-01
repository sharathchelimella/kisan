import { randomUUID } from "node:crypto";
import mongoose, { isValidObjectId, Types } from "mongoose";
import {
  jobRecordSchema,
  jobSummarySchema,
  type CorrectJobInput,
  type JobLine,
  type JobPage,
  type JobQuery,
  type JobRecord,
} from "@kisan/contracts";
import {
  deriveStatus,
  multiplyRate,
  normalizeWorkLine,
  sumPaise,
} from "@kisan/domain";
import { JobModel } from "../models/Job.model";
import { FarmerModel } from "../models/Farmer.model";
import { InvoiceModel } from "../models/Invoice.model";
import { EquipmentModel } from "../models/Equipment.model";
import { ServiceModel } from "../models/Service.model";
import { Business } from "../models/Business.model";
import { User } from "../models/User.model";

export interface JobReadRepository {
  list(businessId: string, query: JobQuery): Promise<JobPage>;
  get(businessId: string, id: string): Promise<JobRecord | null>;
  complete?(
    businessId: string,
    id: string,
    actorId: string,
  ): Promise<JobRecord | null>;
  correct?(
    businessId: string,
    id: string,
    actorId: string,
    input: CorrectJobInput,
  ): Promise<JobRecord | null>;
  cancel(
    businessId: string,
    id: string,
    actorId: string,
    reason: string,
  ): Promise<JobRecord | null>;
}
function escape(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
type DatabaseJob = {
  _id: { toString(): string };
  farmerId: { toString(): string };
  driverId?: { toString(): string } | null;
  invoiceId?: { toString(): string } | null;
  lines: {
    serviceId: { toString(): string };
    equipmentIds: { toString(): string }[];
    serviceNameSnapshot: string;
    unit?: string;
    quantity?: string;
    operatingHours?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    endDate?: string | null;
    endsNextDay?: boolean | null;
    startDateTime?: string | null;
    endDateTime?: string | null;
    totalMinutes?: number | null;
    agreedRatePaise?: number | null;
    defaultRateSnapshotPaise?: number;
    totalPaise?: number;
    reason?: string | null;
  }[];
  revisions?: { actorId: { toString(): string }; at: Date }[];
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
function recordDto(value: DatabaseJob, invoiceNumber?: string): JobRecord {
  return jobRecordSchema.parse({
    ...value,
    id: value._id.toString(),
    farmerId: value.farmerId.toString(),
    driverId: value.driverId?.toString() ?? null,
    invoiceId: value.invoiceId?.toString() ?? null,
    ...(invoiceNumber && { invoiceNumber }),
    lines: value.lines.map((line) => ({
      ...line,
      serviceId: line.serviceId.toString(),
      equipmentIds: line.equipmentIds.map((id) => id.toString()),
      operatingHours: line.operatingHours ?? undefined,
      startTime: line.startTime ?? undefined,
      endTime: line.endTime ?? undefined,
      endDate: line.endDate ?? undefined,
      endsNextDay: line.endsNextDay ?? undefined,
      startDateTime: line.startDateTime ?? undefined,
      endDateTime: line.endDateTime ?? undefined,
      totalMinutes: line.totalMinutes ?? undefined,
      agreedRatePaise: line.agreedRatePaise ?? undefined,
      reason: line.reason ?? undefined,
    })),
    revisions: (value.revisions ?? []).map((entry) => ({
      ...entry,
      actorId: entry.actorId.toString(),
      at: entry.at.toISOString(),
    })),
    completedAt: value.completedAt?.toISOString(),
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  });
}
export const mongoJobReads: JobReadRepository = {
  async list(businessId, query) {
    const search = query.q?.trim();
    const farmerIds = search
      ? await FarmerModel.find({
          businessId,
          name: { $regex: escape(search), $options: "i" },
        }).distinct("_id")
      : [];
    const filter: Record<string, unknown> = {
      businessId,
      ...(query.farmerId && { farmerId: query.farmerId }),
      ...(query.from || query.to
        ? {
            workDate: {
              ...(query.from && { $gte: query.from }),
              ...(query.to && { $lte: query.to }),
            },
          }
        : {}),
      ...(query.village && {
        village: { $regex: escape(query.village), $options: "i" },
      }),
      ...(query.serviceId && { "lines.serviceId": query.serviceId }),
      ...(query.equipmentId && { "lines.equipmentIds": query.equipmentId }),
      ...(query.state && { state: query.state }),
      ...(search && {
        $or: [
          { village: { $regex: escape(search), $options: "i" } },
          { farmerId: { $in: farmerIds } },
          ...(isValidObjectId(search) ? [{ _id: search }] : []),
        ],
      }),
    };
    const [jobs, total] = await Promise.all([
      JobModel.find(filter)
        .sort({
          workDate: query.sort === "oldest" ? 1 : -1,
          _id: query.sort === "oldest" ? 1 : -1,
        })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean(),
      JobModel.countDocuments(filter),
    ]);
    const invoiceIds = jobs.map((j) => j.invoiceId).filter(Boolean);
    const equipmentIds = [
      ...new Set(jobs.flatMap((j) => j.lines.flatMap((l) => l.equipmentIds))),
    ];
    const [names, invDocs, eqDocs] = await Promise.all([
      FarmerModel.find({
        businessId,
        _id: { $in: jobs.map((job) => job.farmerId) },
      })
        .select("name")
        .lean(),
      invoiceIds.length
        ? InvoiceModel.find({ businessId, _id: { $in: invoiceIds } })
            .select("invoiceNumber paidPaise duePaise status")
            .lean()
        : [],
      equipmentIds.length
        ? EquipmentModel.find({ businessId, _id: { $in: equipmentIds } })
            .select("name")
            .lean()
        : [],
    ]);
    const farmerNames = new Map(
      names.map((value) => [value._id.toString(), value.name]),
    );
    const invMap = new Map(
      invDocs.map((inv) => [inv._id.toString(), inv]),
    );
    const eqMap = new Map(eqDocs.map((e) => [e._id.toString(), e.name]));

    return {
      items: jobs.map((value) => {
        const inv = value.invoiceId
          ? invMap.get(value.invoiceId.toString())
          : undefined;
        const eqNames = [
          ...new Set(
            value.lines.flatMap((l) =>
              l.equipmentIds.map((id) => eqMap.get(id.toString())).filter(Boolean),
            ),
          ),
        ] as string[];
        return jobSummarySchema.parse({
          ...recordDto(value, inv?.invoiceNumber),
          farmerName: farmerNames.get(value.farmerId.toString()) ?? "—",
          services: value.lines.map((line) => line.serviceNameSnapshot),
          equipmentNames: eqNames,
          linesSummary: value.lines.map((line) => ({
            serviceName: line.serviceNameSnapshot,
            unit: line.unit ?? "FIXED",
            quantity: line.quantity ?? "1",
            ...(line.operatingHours != null && {
              operatingHours: line.operatingHours,
            }),
            ...(line.startTime != null && { startTime: line.startTime }),
            ...(line.endTime != null && { endTime: line.endTime }),
            ...(line.endDate != null && { endDate: line.endDate }),
            ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
            ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }),
            ratePaise:
              line.agreedRatePaise ?? line.defaultRateSnapshotPaise ?? 0,
            totalPaise: line.totalPaise ?? 0,
            equipmentIds: line.equipmentIds.map((id) => id.toString()),
          })),
          ...(inv && {
            paidPaise: inv.paidPaise,
            duePaise: inv.duePaise,
            invoiceStatus: inv.status,
          }),
        });
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  },
  async get(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const value = await JobModel.findOne({ businessId, _id: id }).lean();
    if (!value) return null;
    const inv = value.invoiceId
      ? await InvoiceModel.findOne({ businessId, _id: value.invoiceId })
          .select("invoiceNumber")
          .lean()
      : null;
    return recordDto(value, inv?.invoiceNumber);
  },
  async complete(businessId, id, actorId) {
    if (!isValidObjectId(id)) return null;
    const session = await mongoose.startSession();
    try {
      let updated: JobRecord | null = null;
      await session.withTransaction(async () => {
        const job = await JobModel.findOne({
          businessId,
          _id: id,
          state: "DRAFT",
          invoiceId: null,
        })
          .session(session)
          .lean();
        if (!job) return;
        const [farmer, business] = await Promise.all([
          FarmerModel.findOne({ businessId, _id: job.farmerId })
            .session(session)
            .lean(),
          Business.findOneAndUpdate(
            { _id: businessId },
            { $inc: { nextInvoiceSequence: 1 } },
            { new: false, session },
          ).lean(),
        ]);
        if (!farmer || !business) return;
        const owner = await User.findOne({
          businessId,
          _id: business.ownerUserId,
        })
          .session(session)
          .lean();
        if (!owner) return;
        const sequence = business.nextInvoiceSequence;
        const invoiceNumber = `${business.invoicePrefix}-${String(sequence).padStart(6, "0")}`;
        const invoiceId = new Types.ObjectId();
        const now = new Date();
        await InvoiceModel.create(
          [
            {
              _id: invoiceId,
              businessId,
              jobId: job._id,
              farmerId: farmer._id,
              invoiceNumber,
              sequence,
              lifecycle: "ISSUED",
              issuedAt: now,
              workDate: job.workDate,
              farmerSnapshot: {
                name: farmer.name,
                ...(farmer.mobile && { mobile: farmer.mobile }),
                village: farmer.village,
              },
              ownerSnapshot: {
                name: business.name,
                address: business.address ?? business.village,
                ...(business.phone && { phone: business.phone }),
              },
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
              adjustmentPaise: 0,
              paidPaise: 0,
              duePaise: job.totalPaise,
              status: "UNPAID",
              version: 1,
            },
          ],
          { session },
        );
        const res = await JobModel.findOneAndUpdate(
          { businessId, _id: id, state: "DRAFT", invoiceId: null },
          {
            $set: { state: "BILLED", invoiceId, completedAt: now },
            $push: {
              revisions: {
                action: "COMPLETED",
                reason: "Work marked completed and auto-billed",
                actorId,
                at: now,
              },
            },
          },
          { new: true, session },
        ).lean();
        if (res) updated = recordDto(res, invoiceNumber);
      });
      return updated;
    } finally {
      await session.endSession();
    }
  },
  async correct(businessId, id, actorId, input) {
    if (!isValidObjectId(id)) return null;
    const session = await mongoose.startSession();
    try {
      let updated: JobRecord | null = null;
      await session.withTransaction(async () => {
        const job = await JobModel.findOne({ businessId, _id: id })
          .session(session)
          .lean();
        if (!job || job.state === "CANCELLED") return;

        let nextLines: JobLine[] | undefined;
        let nextTotalPaise: number | undefined;
        if (input.lines) {
          nextLines = [];
          for (const requested of input.lines) {
            const service = await ServiceModel.findOne({
              _id: requested.serviceId,
              businessId,
              active: true,
            })
              .session(session)
              .lean();
            const serviceEqs = service
              ? service.equipmentIds.map((eid) => eid.toString())
              : [];
            if (!service) {
              return;
            }
            const normalized = normalizeWorkLine(
              {
                id: service._id.toString(),
                name: service.name,
                unit: service.unit as JobLine["unit"],
                defaultRatePaise: service.defaultRatePaise,
                ...(service.supportedUnits?.length && {
                  supportedUnits: service.supportedUnits as JobLine["unit"][],
                }),
                ...(service.acreRatePaise != null && {
                  acreRatePaise: service.acreRatePaise,
                }),
                ...(service.hourlyRatePaise != null && {
                  hourlyRatePaise: service.hourlyRatePaise,
                }),
                equipmentIds: serviceEqs,
              },
              requested,
              input.workDate ?? job.workDate,
              randomUUID(),
              multiplyRate,
            );
            if (!normalized.ok) {
              return;
            }
            nextLines.push(normalized.line);
          }
          nextTotalPaise = sumPaise(nextLines.map((l) => l.totalPaise));
        }

        let invoiceNumber: string | undefined;
        if (job.invoiceId) {
          const existingInv = await InvoiceModel.findOne({
            businessId,
            _id: job.invoiceId,
            lifecycle: "ISSUED",
          })
            .session(session)
            .lean();
          if (!existingInv || existingInv.paidPaise > 0) return;

          const newTotal = nextTotalPaise ?? job.totalPaise;
          const adj = existingInv.adjustmentPaise ?? 0;
          if (adj > newTotal) return;
          const newDue = Math.max(0, newTotal - adj);
          const newStatus = deriveStatus(newTotal, 0, "ISSUED", adj);

          const invSet: Record<string, unknown> = {
            workDate: input.workDate ?? job.workDate,
            totalPaise: newTotal,
            duePaise: newDue,
            status: newStatus,
          };
          if (nextLines) {
            invSet.lines = nextLines.map((line) => ({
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
              ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
              amountPaise: line.totalPaise,
            }));
          }
          const updatedInv = await InvoiceModel.findOneAndUpdate(
            {
              businessId,
              _id: job.invoiceId,
              lifecycle: "ISSUED",
              paidPaise: 0,
            },
            { $set: invSet, $inc: { version: 1 } },
            { new: true, session },
          ).lean();
          if (!updatedInv) return;
          invoiceNumber = updatedInv.invoiceNumber;
        }

        const now = new Date();
        const res = await JobModel.findOneAndUpdate(
          {
            businessId,
            _id: id,
            state: { $in: ["DRAFT", "COMPLETED", "BILLED"] },
          },
          {
            $set: {
              ...(input.workDate && { workDate: input.workDate }),
              ...(input.village && { village: input.village }),
              ...(input.fieldLocation !== undefined && {
                fieldLocation: input.fieldLocation,
              }),
              ...(input.notes !== undefined && { notes: input.notes }),
              ...(nextLines && {
                lines: nextLines,
                totalPaise: nextTotalPaise,
              }),
            },
            $push: {
              revisions: {
                action: "CORRECTED",
                reason: input.reason,
                actorId,
                at: now,
              },
            },
          },
          { new: true, session },
        ).lean();
        if (res) updated = recordDto(res, invoiceNumber);
      });
      return updated;
    } finally {
      await session.endSession();
    }
  },
  async cancel(businessId, id, actorId, reason) {
    if (!isValidObjectId(id)) return null;
    const session = await mongoose.startSession();
    try {
      let updated: JobRecord | null = null;
      await session.withTransaction(async () => {
        const job = await JobModel.findOne({ businessId, _id: id })
          .session(session)
          .lean();
        if (!job || job.state === "CANCELLED") return;
        const now = new Date();
        if (job.invoiceId) {
          const inv = await InvoiceModel.findOneAndUpdate(
            {
              businessId,
              _id: job.invoiceId,
              lifecycle: "ISSUED",
              paidPaise: 0,
            },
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
          if (!inv) return;
        }
        const value = await JobModel.findOneAndUpdate(
          {
            businessId,
            _id: id,
            state: { $in: ["DRAFT", "COMPLETED", "BILLED"] },
          },
          {
            $set: { state: "CANCELLED" },
            $push: {
              revisions: { action: "CANCELLED", reason, actorId, at: now },
            },
          },
          { new: true, session },
        ).lean();
        if (value) updated = recordDto(value);
      });
      return updated;
    } finally {
      await session.endSession();
    }
  },
};
