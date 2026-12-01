import { createHash, randomUUID } from "node:crypto";
import mongoose, { isValidObjectId, Types } from "mongoose";
import {
  jobInputSchema,
  jobSchema,
  type Job,
  type JobInput,
  type JobLine,
  type JobFarmerSummary,
  type JobServiceSummary,
} from "@kisan/contracts";
import { multiplyRate, normalizeWorkLine, sumPaise } from "@kisan/domain";
import { Business } from "../models/Business.model";
import { FarmerModel } from "../models/Farmer.model";
import { InvoiceModel } from "../models/Invoice.model";
import { JobModel } from "../models/Job.model";
import { User } from "../models/User.model";
import { DriverModel } from "../models/Driver.model";

export interface JobPorts {
  farmer(businessId: string, id: string): Promise<JobFarmerSummary | null>;
  driver?(businessId: string, id: string): Promise<boolean>;
  service(businessId: string, id: string): Promise<JobServiceSummary | null>;
  existingByKey?(
    businessId: string,
    key: string,
  ): Promise<{ fingerprint: string; job: Job } | null>;
  save(
    businessId: string,
    actorId: string,
    job: Omit<Job, "id" | "createdAt" | "updatedAt">,
    idempotency?: { key: string; fingerprint: string },
  ): Promise<Job>;
}
export class JobReferenceError extends Error {}
export class JobPricingError extends Error {}
export class JobConflictError extends Error {}

function jobFingerprint(input: JobInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

function serializeJobDoc(record: Record<string, unknown> & {
  _id: { toString(): string };
  farmerId: { toString(): string };
  driverId?: { toString(): string } | null;
  invoiceId?: { toString(): string } | null;
  lines: Iterable<{
    serviceId: { toString(): string };
    equipmentIds: Iterable<{ toString(): string }>;
    [key: string]: unknown;
  }>;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}, extras?: { invoiceNumber?: string; updatedFarmerPendingPaise?: number }): Job {
  return jobSchema.parse({
    ...record,
    id: record._id.toString(),
    farmerId: record.farmerId.toString(),
    driverId: record.driverId?.toString() ?? null,
    invoiceId: record.invoiceId?.toString() ?? null,
    lines: Array.from(record.lines, (line) => ({
      ...line,
      serviceId: line.serviceId.toString(),
      equipmentIds: Array.from(line.equipmentIds, (id) => id.toString()),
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
    ...(extras?.invoiceNumber && { invoiceNumber: extras.invoiceNumber }),
    ...(extras?.updatedFarmerPendingPaise !== undefined && {
      updatedFarmerPendingPaise: extras.updatedFarmerPendingPaise,
    }),
    completedAt: record.completedAt?.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

export function createJobService(ports: JobPorts) {
  return async (
    businessId: string,
    actorId: string,
    raw: unknown,
    idempotencyKey?: string,
  ) => {
    const input: JobInput = jobInputSchema.parse(raw);
    const trimmedKey = idempotencyKey?.trim() || undefined;
    if (trimmedKey && !/^[A-Za-z0-9_-]{8,100}$/.test(trimmedKey)) {
      throw new JobConflictError("Valid Idempotency-Key required");
    }
    const fingerprint = trimmedKey ? jobFingerprint(input) : undefined;
    if (trimmedKey && ports.existingByKey) {
      const prev = await ports.existingByKey(businessId, trimmedKey);
      if (prev) {
        if (prev.fingerprint !== fingerprint) {
          throw new JobConflictError(
            "Idempotency key reused with different work details",
          );
        }
        return prev.job;
      }
    }
    const farmer = await ports.farmer(businessId, input.farmerId);
    if (!farmer) throw new JobReferenceError("Farmer unavailable");
    if (input.driverId && !(await ports.driver?.(businessId, input.driverId))) throw new JobReferenceError("Driver unavailable");
    const lines: JobLine[] = [];
    for (const requested of input.lines) {
      const service = await ports.service(businessId, requested.serviceId);
      if (!service) {
        throw new JobReferenceError("Service or equipment unavailable");
      }
      const outcome = normalizeWorkLine(
        service,
        requested,
        input.workDate,
        randomUUID(),
        multiplyRate,
      );
      if (!outcome.ok) {
        if (outcome.kind === "REFERENCE") {
          throw new JobReferenceError(outcome.message);
        }
        throw new JobPricingError(outcome.message);
      }
      lines.push(outcome.line);
    }
    const now = new Date().toISOString();
    return ports.save(
      businessId,
      actorId,
      {
        farmerId: farmer.id,
        ...(input.driverId && { driverId: input.driverId }),
        workDate: input.workDate,
        village: input.village,
        fieldLocation: input.fieldLocation,
        notes: input.notes,
        state: input.state,
        lines,
        totalPaise: sumPaise(lines.map((line) => line.totalPaise)),
        invoiceId: null,
        ...(input.state === "COMPLETED" && { completedAt: now }),
      },
      trimmedKey && fingerprint
        ? { key: trimmedKey, fingerprint }
        : undefined,
    );
  };
}

export const mongoJobPorts: JobPorts = {
  async driver(businessId, id) {
    return isValidObjectId(id) && Boolean(await DriverModel.exists({ _id: id, businessId, status: "ACTIVE" }));
  },
  async farmer(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await FarmerModel.findOne({
      _id: id,
      businessId,
      archivedAt: { $exists: false },
    }).lean();
    return (
      record && {
        id: record._id.toString(),
        name: record.name,
        village: record.village,
      }
    );
  },
  async service(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const { ServiceModel } = await import("../models/Service.model");
    const record = await ServiceModel.findOne({
      _id: id,
      businessId,
      active: true,
    }).lean();
    if (record) {
      const { EquipmentModel } = await import("../models/Equipment.model");
      const available = await EquipmentModel.countDocuments({
        businessId,
        _id: { $in: record.equipmentIds },
        active: true,
        status: { $nin: ["INACTIVE", "MAINTENANCE"] },
      });
      if (available !== record.equipmentIds.length) return null;
    }
    return (
      record && {
        id: record._id.toString(),
        name: record.name,
        unit: record.unit as JobServiceSummary["unit"],
        defaultRatePaise: record.defaultRatePaise,
        ...(record.supportedUnits?.length && {
          supportedUnits: record.supportedUnits as JobServiceSummary["unit"][],
        }),
        ...(record.acreRatePaise != null && {
          acreRatePaise: record.acreRatePaise,
        }),
        ...(record.hourlyRatePaise != null && {
          hourlyRatePaise: record.hourlyRatePaise,
        }),
        equipmentIds: record.equipmentIds.map((value) => value.toString()),
      }
    );
  },
  async existingByKey(businessId, key) {
    const existing = await JobModel.findOne({
      businessId,
      idempotencyKey: key,
    }).lean();
    if (!existing) return null;
    const inv = existing.invoiceId
      ? await InvoiceModel.findOne({ businessId, _id: existing.invoiceId })
          .select("invoiceNumber")
          .lean()
      : null;
    const openInvoices = await InvoiceModel.find({
      businessId,
      farmerId: existing.farmerId,
      lifecycle: "ISSUED",
    })
      .select("duePaise")
      .lean();
    const pending = openInvoices.reduce((s, i) => s + (i.duePaise || 0), 0);
    return {
      fingerprint: existing.requestFingerprint ?? "",
      job: serializeJobDoc(
        existing as unknown as Parameters<typeof serializeJobDoc>[0],
        {
          invoiceNumber: inv?.invoiceNumber,
          updatedFarmerPendingPaise: pending,
        },
      ),
    };
  },
  async save(businessId, actorId, input, idempotency) {
    if (input.state !== "COMPLETED") {
      try {
        const record = await JobModel.create({
          ...input,
          businessId,
          createdBy: actorId,
          ...(idempotency && {
            idempotencyKey: idempotency.key,
            requestFingerprint: idempotency.fingerprint,
          }),
        });
        return serializeJobDoc(
          record.toObject() as unknown as Parameters<typeof serializeJobDoc>[0],
        );
      } catch (error) {
        if (idempotency?.key) {
          const existing = await this.existingByKey!(businessId, idempotency.key);
          if (existing) {
            if (existing.fingerprint !== idempotency.fingerprint) {
              throw new JobConflictError(
                "Idempotency key reused with different work details",
              );
            }
            return existing.job;
          }
        }
        throw error;
      }
    }

    const session = await mongoose.startSession();
    try {
      let savedJob: Job | null = null;
      await session.withTransaction(async () => {
        if (idempotency?.key) {
          const prev = await JobModel.findOne({
            businessId,
            idempotencyKey: idempotency.key,
          })
            .session(session)
            .lean();
          if (prev) {
            if (prev.requestFingerprint !== idempotency.fingerprint) {
              throw new JobConflictError(
                "Idempotency key reused with different work details",
              );
            }
            const prevInv = prev.invoiceId
              ? await InvoiceModel.findOne({ businessId, _id: prev.invoiceId })
                  .session(session)
                  .select("invoiceNumber")
                  .lean()
              : null;
            savedJob = serializeJobDoc(
              prev as unknown as Parameters<typeof serializeJobDoc>[0],
              { invoiceNumber: prevInv?.invoiceNumber },
            );
            return;
          }
        }

        const [farmer, business] = await Promise.all([
          FarmerModel.findOne({
            businessId,
            _id: input.farmerId,
            archivedAt: { $exists: false },
          })
            .session(session)
            .lean(),
          Business.findOneAndUpdate(
            { _id: businessId },
            { $inc: { nextInvoiceSequence: 1 } },
            { new: false, session },
          ).lean(),
        ]);
        if (!farmer) throw new JobReferenceError("Farmer unavailable");
        if (!business) throw new JobConflictError("Business unavailable");

        const owner = await User.findOne({
          businessId,
          _id: business.ownerUserId,
        })
          .session(session)
          .lean();
        if (!owner) throw new JobConflictError("Business owner unavailable");

        const sequence = business.nextInvoiceSequence;
        const invoiceNumber = `${business.invoicePrefix}-${String(sequence).padStart(6, "0")}`;
        const jobId = new Types.ObjectId();
        const invoiceId = new Types.ObjectId();
        const issuedAt = new Date();

        const [createdJob] = await JobModel.create(
          [
            {
              _id: jobId,
              ...input,
              state: "BILLED",
              invoiceId,
              businessId,
              createdBy: actorId,
              ...(idempotency && {
                idempotencyKey: idempotency.key,
                requestFingerprint: idempotency.fingerprint,
              }),
            },
          ],
          { session },
        );

        await InvoiceModel.create(
          [
            {
              _id: invoiceId,
              businessId,
              jobId,
              farmerId: farmer._id,
              invoiceNumber,
              sequence,
              lifecycle: "ISSUED",
              issuedAt,
              workDate: input.workDate,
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
              lines: input.lines.map((line) => ({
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
              totalPaise: input.totalPaise,
              adjustmentPaise: 0,
              paidPaise: 0,
              duePaise: input.totalPaise,
              status: "UNPAID",
              version: 1,
            },
          ],
          { session },
        );

        const openInvoices = await InvoiceModel.find({
          businessId,
          farmerId: farmer._id,
          lifecycle: "ISSUED",
        })
          .session(session)
          .select("duePaise")
          .lean();
        const updatedFarmerPendingPaise = openInvoices.reduce(
          (sum, inv) => sum + (inv.duePaise || 0),
          0,
        );

        savedJob = serializeJobDoc(
          createdJob.toObject() as unknown as Parameters<typeof serializeJobDoc>[0],
          { invoiceNumber, updatedFarmerPendingPaise },
        );
      });
      if (!savedJob) throw new JobConflictError("Work billing transaction failed");
      return savedJob;
    } catch (error) {
      if (idempotency?.key) {
        const existing = await this.existingByKey!(businessId, idempotency.key);
        if (existing) {
          if (existing.fingerprint !== idempotency.fingerprint) {
            throw new JobConflictError(
              "Idempotency key reused with different work details",
            );
          }
          return existing.job;
        }
      }
      throw error;
    } finally {
      await session.endSession();
    }
  },
};
