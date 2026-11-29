import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import mongoose, { isValidObjectId, Types } from "mongoose";
import { AllocationModel } from "../models/Allocation.model";
import { Business } from "../models/Business.model";
import { FarmerModel } from "../models/Farmer.model";
import { InvoiceModel } from "../models/Invoice.model";
import { JobModel } from "../models/Job.model";
import { ReceiptModel } from "../models/Receipt.model";

export type FlaggedMigrationJob = {
  jobId: string;
  farmerId: string;
  workDate: string;
  totalPaise: number;
  reason: string;
};

export type UnbilledMigrationPreview = {
  businessId: string;
  legacyUnbilledCount: number;
  eligibleCount: number;
  totalEligiblePaise: number;
  items: {
    jobId: string;
    farmerId: string;
    farmerName: string;
    workDate: string;
    totalPaise: number;
  }[];
  flagged: FlaggedMigrationJob[];
};

export type UnbilledMigrationResult = {
  dryRun: boolean;
  backupPath: string | null;
  migratedCount: number;
  alreadyLinkedCount: number;
  skippedCount: number;
  flagged: FlaggedMigrationJob[];
  migrated: {
    jobId: string;
    invoiceId: string;
    invoiceNumber: string;
    amountPaise: number;
  }[];
};

export async function backupBusinessFinancialRecords(
  businessId: string,
  backupDir: string,
): Promise<string> {
  await mkdir(backupDir, { recursive: true });
  const [business, farmers, jobs, invoices, receipts, allocations] =
    await Promise.all([
      Business.findById(businessId).lean(),
      FarmerModel.find({ businessId }).lean(),
      JobModel.find({ businessId }).lean(),
      InvoiceModel.find({ businessId }).lean(),
      ReceiptModel.find({ businessId }).lean(),
      AllocationModel.find({ businessId }).lean(),
    ]);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = join(backupDir, `kisan-backup-${businessId}-${stamp}.json`);
  await writeFile(
    filePath,
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        businessId,
        business,
        farmers,
        jobs,
        invoices,
        receipts,
        allocations,
      },
      null,
      2,
    ),
    "utf8",
  );
  return filePath;
}

export async function previewUnbilledMigration(
  businessId: string,
): Promise<UnbilledMigrationPreview> {
  const candidates = await JobModel.find({
    businessId,
    state: "COMPLETED",
  })
    .sort({ workDate: 1, createdAt: 1 })
    .lean();

  const [farmers, existingInvoices] = await Promise.all([
    FarmerModel.find({
      businessId,
      _id: { $in: candidates.map((j) => j.farmerId) },
    })
      .select("_id name archivedAt")
      .lean(),
    InvoiceModel.find({
      businessId,
      jobId: { $in: candidates.map((j) => j._id) },
    })
      .select("_id jobId lifecycle invoiceNumber")
      .lean(),
  ]);

  const farmerMap = new Map(farmers.map((f) => [f._id.toString(), f]));
  const invByJobId = new Map(
    existingInvoices.map((i) => [i.jobId.toString(), i]),
  );

  const items: UnbilledMigrationPreview["items"] = [];
  const flagged: FlaggedMigrationJob[] = [];

  for (const job of candidates) {
    const jid = job._id.toString();
    const fid = job.farmerId.toString();
    const farmer = farmerMap.get(fid);
    const existingInv = invByJobId.get(jid);

    if (existingInv && existingInv.lifecycle === "VOID") {
      flagged.push({
        jobId: jid,
        farmerId: fid,
        workDate: job.workDate,
        totalPaise: job.totalPaise,
        reason: `Linked invoice ${existingInv.invoiceNumber} is VOID — requires manual review`,
      });
      continue;
    }

    if (!farmer) {
      flagged.push({
        jobId: jid,
        farmerId: fid,
        workDate: job.workDate,
        totalPaise: job.totalPaise,
        reason: "Farmer record missing — requires manual review",
      });
      continue;
    }

    if (!job.lines.length || job.totalPaise <= 0) {
      flagged.push({
        jobId: jid,
        farmerId: fid,
        workDate: job.workDate,
        totalPaise: job.totalPaise,
        reason: "Zero amount or missing service lines — requires manual review",
      });
      continue;
    }

    items.push({
      jobId: jid,
      farmerId: fid,
      farmerName: farmer.name,
      workDate: job.workDate,
      totalPaise: job.totalPaise,
    });
  }

  return {
    businessId,
    legacyUnbilledCount: candidates.length,
    eligibleCount: items.length,
    totalEligiblePaise: items.reduce((sum, item) => sum + item.totalPaise, 0),
    items,
    flagged,
  };
}

export async function executeUnbilledMigration(
  businessId: string,
  actorId: string,
  options: { backupDir?: string; dryRun?: boolean } = {},
): Promise<UnbilledMigrationResult> {
  const preview = await previewUnbilledMigration(businessId);
  if (options.dryRun) {
    return {
      dryRun: true,
      backupPath: null,
      migratedCount: 0,
      alreadyLinkedCount: 0,
      skippedCount: preview.flagged.length,
      flagged: preview.flagged,
      migrated: [],
    };
  }

  const backupPath = options.backupDir
    ? await backupBusinessFinancialRecords(businessId, options.backupDir)
    : null;

  const flagged = [...preview.flagged];
  const migrated: UnbilledMigrationResult["migrated"] = [];
  let alreadyLinkedCount = 0;

  for (const item of preview.items) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const job = await JobModel.findOne({
          businessId,
          _id: item.jobId,
          state: "COMPLETED",
        })
          .session(session)
          .lean();
        if (!job) return;

        const now = new Date();
        const existingInv = await InvoiceModel.findOne({
          businessId,
          jobId: job._id,
        })
          .session(session)
          .lean();

        if (existingInv) {
          if (existingInv.lifecycle === "VOID") {
            flagged.push({
              jobId: item.jobId,
              farmerId: item.farmerId,
              workDate: item.workDate,
              totalPaise: item.totalPaise,
              reason: `Existing invoice ${existingInv.invoiceNumber} is VOID`,
            });
            return;
          }
          await JobModel.updateOne(
            { businessId, _id: job._id, state: "COMPLETED" },
            {
              $set: { state: "BILLED", invoiceId: existingInv._id },
              $push: {
                revisions: {
                  action: "MIGRATED_AUTO_BILL",
                  reason: `Linked existing invoice ${existingInv.invoiceNumber} during migration`,
                  actorId: isValidObjectId(actorId) ? actorId : job.createdBy,
                  at: now,
                },
              },
            },
            { session },
          );
          alreadyLinkedCount += 1;
          migrated.push({
            jobId: item.jobId,
            invoiceId: existingInv._id.toString(),
            invoiceNumber: existingInv.invoiceNumber,
            amountPaise: existingInv.totalPaise,
          });
          return;
        }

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

        if (!farmer || !business) {
          flagged.push({
            jobId: item.jobId,
            farmerId: item.farmerId,
            workDate: item.workDate,
            totalPaise: item.totalPaise,
            reason: "Missing farmer or business record during transaction",
          });
          return;
        }

        const sequence = business.nextInvoiceSequence;
        const invoiceNumber = `${business.invoicePrefix}-${String(sequence).padStart(6, "0")}`;
        const invoiceId = new Types.ObjectId();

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
                lineId: line.lineId || randomUUID(),
                serviceId: line.serviceId,
                equipmentIds: line.equipmentIds,
                serviceName: line.serviceNameSnapshot,
                unit: line.unit,
                quantity: line.quantity,
                ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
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

        await JobModel.updateOne(
          { businessId, _id: job._id, state: "COMPLETED" },
          {
            $set: { state: "BILLED", invoiceId },
            $push: {
              revisions: {
                action: "MIGRATED_AUTO_BILL",
                reason: `Migrated unbilled completed work to auto-bill ${invoiceNumber}`,
                actorId: isValidObjectId(actorId) ? actorId : job.createdBy,
                at: now,
              },
            },
          },
          { session },
        );

        migrated.push({
          jobId: item.jobId,
          invoiceId: invoiceId.toString(),
          invoiceNumber,
          amountPaise: job.totalPaise,
        });
      });
    } finally {
      await session.endSession();
    }
  }

  return {
    dryRun: false,
    backupPath,
    migratedCount: migrated.length - alreadyLinkedCount,
    alreadyLinkedCount,
    skippedCount: flagged.length,
    flagged,
    migrated,
  };
}
