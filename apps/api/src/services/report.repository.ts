import { istDateString } from "@kisan/domain";
import type { ReportReadRepository } from "./report.service";
import { loadBusinessAnalyticsSource } from "./business-analytics";
import { Business } from "../models/Business.model";

export const mongoReports: ReportReadRepository = {
  async read(businessId, query) {
    const [source, business] = await Promise.all([
      loadBusinessAnalyticsSource(businessId, {
        ...(query.farmerId && { farmerId: query.farmerId }),
        jobFrom: query.from,
        jobTo: query.to,
      }),
      Business.findById(businessId).select("name").lean(),
    ]);
    return {
      businessName: business?.name ?? "Kisan Machinery Manager",
      jobs: source.jobs.map((job) => ({
        id: job.id,
        farmerId: job.farmerId,
        workDate: job.workDate,
        village: job.village,
        state: job.state,
        invoiceId: job.invoiceId,
        lines: job.lines.map((line) => ({
          serviceId: line.serviceId,
          serviceName: line.serviceNameSnapshot,
          amountPaise: line.totalPaise,
          equipmentIds: line.equipmentIds,
          operatingHours: line.operatingHours,
          unit: line.unit,
          quantity: line.quantity,
        })),
      })),
      invoices: source.invoices
        .filter((invoice) => istDateString(invoice.issuedAt) <= query.asOf)
        .map((invoice) => ({
          id: invoice.id,
          jobId: invoice.jobId,
          workDate: invoice.workDate,
          farmerId: invoice.farmerId ?? "",
          issuedDate: istDateString(invoice.issuedAt),
          village: invoice.farmerSnapshot.village,
          lifecycle: invoice.lifecycle,
          totalPaise: invoice.totalPaise,
          ...(invoice.adjustmentPaise && {
            adjustmentPaise: invoice.adjustmentPaise,
          }),
          lines: invoice.lines.map((line) => ({
            ...(line.lineId && { lineId: line.lineId }),
            serviceId: line.serviceId,
            serviceName: line.serviceName,
            amountPaise: line.amountPaise,
            equipmentIds: line.equipmentIds,
            unit: line.unit,
            quantity: line.quantity,
          })),
        })),
      receipts: source.receipts.map((receipt) => ({
        id: receipt.id,
        ...(receipt.invoiceId && { invoiceId: receipt.invoiceId }),
        ...(receipt.allocations && { allocations: receipt.allocations }),
        farmerId: receipt.farmerId,
        paymentDate: receipt.paymentDate,
        createdDate: istDateString(receipt.createdAt),
        amountPaise: receipt.amountPaise,
        method: receipt.method,
        status: receipt.status,
        reversedDate: receipt.reversedAt
          ? istDateString(receipt.reversedAt)
          : undefined,
      })),
      equipment: source.equipment,
      equipmentNames: Object.fromEntries(
        source.equipment.map((item) => [item.id, item.name]),
      ),
      farmerVillages: Object.fromEntries(
        source.farmers.map((f) => [f.id, f.village]),
      ),
      farmerNames: Object.fromEntries(
        source.farmers.map((f) => [f.id, f.name]),
      ),
      activeFarmerIds: source.farmers
        .filter((f) => !f.archivedAt)
        .map((f) => f.id),
    };
  },
};
