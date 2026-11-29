import type {
  Invoice,
  Job,
  PricingUnit,
  Receipt,
} from "@kisan/contracts";
import type {
  DashboardEquipmentInput,
  DashboardFarmerInput,
  DashboardSource,
} from "@kisan/domain";
import { FarmerModel } from "../models/Farmer.model";
import { EquipmentModel } from "../models/Equipment.model";
import { JobModel } from "../models/Job.model";
import { InvoiceModel } from "../models/Invoice.model";
import { ReceiptModel } from "../models/Receipt.model";

export async function loadBusinessAnalyticsSource(
  businessId: string,
  options?: {
    farmerId?: string;
    jobFrom?: string;
    jobTo?: string;
  },
): Promise<DashboardSource> {
  const jobFilter: Record<string, unknown> = {
    businessId,
    ...(options?.farmerId && { farmerId: options.farmerId }),
    ...(options?.jobFrom || options?.jobTo
      ? {
          workDate: {
            ...(options.jobFrom && { $gte: options.jobFrom }),
            ...(options.jobTo && { $lte: options.jobTo }),
          },
        }
      : {}),
  };

  const [farmersRaw, equipmentRaw, jobsRaw, invoicesRaw, receiptsRaw] =
    await Promise.all([
      FarmerModel.find({ businessId })
        .select("name village archivedAt createdAt")
        .lean(),
      EquipmentModel.find({ businessId }).sort({ name: 1, _id: 1 }).lean(),
      JobModel.find(jobFilter).lean(),
      InvoiceModel.find({
        businessId,
        ...(options?.farmerId && { farmerId: options.farmerId }),
      }).lean(),
      ReceiptModel.find({
        businessId,
        ...(options?.farmerId && { farmerId: options.farmerId }),
      }).lean(),
    ]);

  const farmers: DashboardFarmerInput[] = farmersRaw.map((f) => ({
    id: f._id.toString(),
    name: f.name,
    village: f.village,
    archivedAt: f.archivedAt?.toISOString(),
    createdAt: f.createdAt?.toISOString(),
  }));

  const equipment: DashboardEquipmentInput[] = equipmentRaw.map((e) => ({
    id: e._id.toString(),
    name: e.name,
    kind: e.kind,
    displayIcon: e.displayIcon ?? undefined,
    serialOrRegistration: e.serialOrRegistration ?? undefined,
    serialNumber: e.serialNumber ?? undefined,
    active: e.active,
    brand: e.brand ?? undefined,
    model: e.model ?? undefined,
    purchaseDate: e.purchaseDate ?? undefined,
    purchaseCostPaise: e.purchaseCostPaise ?? undefined,
    status: (e.status as DashboardEquipmentInput["status"]) ?? undefined,
    notes: e.notes ?? undefined,
    lastServiceDate: e.lastServiceDate ?? undefined,
    nextMaintenanceDate: e.nextMaintenanceDate ?? undefined,
    horsepower: e.horsepower ?? undefined,
    driveType: e.driveType ?? undefined,
    implementSize: e.implementSize ?? undefined,
    capacity: e.capacity ?? undefined,
    photoDataUrl: e.photoDataUrl ?? undefined,
    availabilityRecords: e.availabilityRecords ?? undefined,
    createdAt: e.createdAt?.toISOString(),
    updatedAt: e.updatedAt?.toISOString(),
  }));

  const jobs: Job[] = jobsRaw.map((j) => ({
    id: j._id.toString(),
    farmerId: j.farmerId.toString(),
    workDate: j.workDate,
    village: j.village,
    fieldLocation: j.fieldLocation ?? undefined,
    notes: j.notes ?? undefined,
    state: j.state as Job["state"],
    lines: j.lines.map((line) => ({
      lineId: line.lineId,
      serviceId: line.serviceId.toString(),
      serviceNameSnapshot: line.serviceNameSnapshot,
      equipmentIds: line.equipmentIds.map((id) => id.toString()),
      unit: line.unit as PricingUnit,
      quantity: line.quantity,
      ...(line.operatingHours != null && {
        operatingHours: line.operatingHours,
      }),
      ...(line.startTime != null && { startTime: line.startTime }),
      ...(line.endTime != null && { endTime: line.endTime }),
      ...(line.endDate != null && { endDate: line.endDate }),
      ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
      ...(line.startDateTime != null && { startDateTime: line.startDateTime }),
      ...(line.endDateTime != null && { endDateTime: line.endDateTime }),
      ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }),
      pricingMode: line.pricingMode as Job["lines"][number]["pricingMode"],
      defaultRateSnapshotPaise: line.defaultRateSnapshotPaise,
      ...(line.agreedRatePaise != null && {
        agreedRatePaise: line.agreedRatePaise,
      }),
      ...(line.reason != null && { reason: line.reason }),
      totalPaise: line.totalPaise,
    })),
    totalPaise: j.totalPaise,
    invoiceId: j.invoiceId?.toString() ?? null,
    completedAt: j.completedAt?.toISOString(),
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
  }));

  const invoices: Invoice[] = invoicesRaw.map((inv) => ({
    id: inv._id.toString(),
    jobId: inv.jobId.toString(),
    farmerId: inv.farmerId?.toString(),
    invoiceNumber: inv.invoiceNumber,
    sequence: inv.sequence,
    lifecycle: inv.lifecycle as Invoice["lifecycle"],
    issuedAt: inv.issuedAt.toISOString(),
    workDate: inv.workDate,
    farmerSnapshot: {
      name: inv.farmerSnapshot?.name ?? "Farmer",
      ...(inv.farmerSnapshot?.mobile && { mobile: inv.farmerSnapshot.mobile }),
      village: inv.farmerSnapshot?.village ?? "",
    },
    ownerSnapshot: {
      name: inv.ownerSnapshot?.name ?? "",
      ...(inv.ownerSnapshot?.phone && { phone: inv.ownerSnapshot.phone }),
      ...(inv.ownerSnapshot?.address && {
        address: inv.ownerSnapshot.address,
      }),
    },
    lines: inv.lines.map((line) => ({
      lineId: line.lineId ?? "",
      serviceId: line.serviceId?.toString() ?? "",
      equipmentIds: line.equipmentIds?.map((id) => id.toString()) ?? [],
      serviceName: line.serviceName ?? "",
      unit: (line.unit as PricingUnit) ?? "FIXED",
      quantity: line.quantity ?? "1",
      ...(line.ratePaise != null && { ratePaise: line.ratePaise }),
      amountPaise: line.amountPaise ?? 0,
    })),
    totalPaise: inv.totalPaise,
    ...(inv.adjustmentPaise ? { adjustmentPaise: inv.adjustmentPaise } : {}),
    ...(inv.adjustmentReason && { adjustmentReason: inv.adjustmentReason }),
    paidPaise: inv.paidPaise,
    duePaise: inv.duePaise,
    status: inv.status as Invoice["status"],
    version: inv.version,
    voidReason: inv.voidReason ?? undefined,
  }));

  const receipts: Receipt[] = receiptsRaw.map((r) => ({
    id: r._id.toString(),
    ...(r.invoiceId && { invoiceId: r.invoiceId.toString() }),
    farmerId: r.farmerId.toString(),
    amountPaise: r.amountPaise,
    method: r.method as Receipt["method"],
    paymentDate: r.paymentDate,
    ...(r.note != null && { note: r.note }),
    ...(r.reference != null && { reference: r.reference }),
    ...(r.allocations?.length
      ? {
          allocations: r.allocations.map((a) => ({
            invoiceId: a.invoiceId.toString(),
            ...(a.invoiceNumber && { invoiceNumber: a.invoiceNumber }),
            ...(a.jobId && { jobId: a.jobId.toString() }),
            ...(a.lineId && { lineId: a.lineId }),
            ...(a.serviceName && { serviceName: a.serviceName }),
            amountPaise: a.amountPaise,
          })),
        }
      : {}),
    status: r.status as Receipt["status"],
    ...(r.reversalReason != null && { reversalReason: r.reversalReason }),
    ...(r.reversedAt && { reversedAt: r.reversedAt.toISOString() }),
    createdAt: r.createdAt.toISOString(),
  }));

  return { farmers, equipment, jobs, invoices, receipts };
}
