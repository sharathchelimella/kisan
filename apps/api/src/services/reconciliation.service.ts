import {
  aggregateReport,
  computeDashboardMetrics,
  istDateString,
  type DashboardSource,
  type ReportSource,
} from "@kisan/domain";

export type LedgerInvoice = {
  id: string;
  totalPaise: number;
  adjustmentPaise?: number;
  paidPaise: number;
  duePaise: number;
  lifecycle: "ISSUED" | "VOID";
  status: "UNPAID" | "PARTIAL" | "PAID" | "VOID";
  lineAmountsPaise: number[];
};
export type LedgerReceipt = {
  id: string;
  invoiceId?: string;
  amountPaise: number;
  status: "POSTED" | "REVERSED";
};
export type LedgerAllocation = {
  id: string;
  invoiceId: string;
  receiptId: string;
  amountPaise: number;
  reversed: boolean;
};
export type ReconciliationIssue = {
  code: string;
  invoiceId?: string;
  receiptId?: string;
  allocationId?: string;
};

export function reconcileLedger(
  invoices: LedgerInvoice[],
  receipts: LedgerReceipt[],
  allocations: LedgerAllocation[],
): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];
  const byInvoice = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const byReceipt = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  const allocsByReceipt = new Map<string, LedgerAllocation[]>();
  const paidByInvoice = new Map<string, number>();
  for (const allocation of allocations) {
    const receipt = byReceipt.get(allocation.receiptId);
    if (!byInvoice.has(allocation.invoiceId) || !receipt) {
      issues.push({ code: "ORPHAN_ALLOCATION", allocationId: allocation.id });
      continue;
    }
    const arr = allocsByReceipt.get(allocation.receiptId) ?? [];
    arr.push(allocation);
    allocsByReceipt.set(allocation.receiptId, arr);
    if ((receipt.status === "REVERSED") !== allocation.reversed)
      issues.push({
        code: "REVERSAL_MISMATCH",
        allocationId: allocation.id,
        receiptId: receipt.id,
      });
    if (!allocation.reversed && receipt.status === "POSTED")
      paidByInvoice.set(
        allocation.invoiceId,
        (paidByInvoice.get(allocation.invoiceId) ?? 0) + allocation.amountPaise,
      );
  }
  for (const receipt of receipts) {
    const recAllocs = allocsByReceipt.get(receipt.id) ?? [];
    if (!recAllocs.length) {
      issues.push({
        code: "RECEIPT_ALLOCATION_MISSING",
        receiptId: receipt.id,
      });
      continue;
    }
    const allocSum = recAllocs.reduce((sum, a) => sum + a.amountPaise, 0);
    if (allocSum !== receipt.amountPaise) {
      issues.push({
        code: "ALLOCATION_MISMATCH",
        receiptId: receipt.id,
      });
    }
  }
  for (const invoice of invoices) {
    const total = invoice.lineAmountsPaise.reduce(
      (sum, amount) => sum + amount,
      0,
    );
    if (!Number.isSafeInteger(total) || total !== invoice.totalPaise)
      issues.push({ code: "INVOICE_LINE_TOTAL", invoiceId: invoice.id });
    const adjustment = invoice.adjustmentPaise ?? 0;
    const netTotal = Math.max(0, invoice.totalPaise - adjustment);
    const paid = paidByInvoice.get(invoice.id) ?? 0;
    if (
      invoice.lifecycle !== "VOID" &&
      (!Number.isSafeInteger(paid) ||
        paid !== invoice.paidPaise ||
        invoice.duePaise !== Math.max(0, netTotal - paid) ||
        paid < 0 ||
        paid > netTotal)
    )
      issues.push({ code: "INVOICE_BALANCE", invoiceId: invoice.id });
    const expectedStatus =
      invoice.lifecycle === "VOID"
        ? "VOID"
        : paid === 0 && netTotal > 0
          ? "UNPAID"
          : paid >= netTotal
            ? "PAID"
            : "PARTIAL";
    if (
      invoice.status !== expectedStatus ||
      (invoice.lifecycle === "VOID" && paid !== 0)
    )
      issues.push({ code: "INVOICE_STATUS", invoiceId: invoice.id });
  }
  return issues;
}

export type ModuleReconciliationIssue = {
  code: string;
  detail: string;
};

export type ModuleReconciliationResult = {
  ok: boolean;
  issues: ModuleReconciliationIssue[];
  summary: {
    farmersCount: number;
    activeFarmersCount: number;
    equipmentCount: number;
    activeEquipmentCount: number;
    completedJobs: number;
    workValuePaise: number;
    collectedPaise: number;
    pendingPaise: number;
    fleetUtilizationPct?: number;
  };
};

export function reconcileModules(
  source: DashboardSource,
  period: { from: string; to: string; asOf: string },
): ModuleReconciliationResult {
  const issues: ModuleReconciliationIssue[] = [];
  const dashboard = computeDashboardMetrics(period, source);

  const equipmentNames = Object.fromEntries(
    source.equipment.map((e) => [e.id, e.name]),
  );
  const farmerVillages = Object.fromEntries(
    source.farmers.map((f) => [f.id, f.village]),
  );
  const reportSource: ReportSource = {
    jobs: source.jobs.map((job) => ({
      id: job.id,
      farmerId: job.farmerId,
      workDate: job.workDate,
      village: job.village,
      state: job.state,
      invoiceId: job.invoiceId ?? null,
      lines: job.lines.map((line) => ({
        lineId: line.lineId,
        serviceId: line.serviceId,
        serviceName: line.serviceNameSnapshot,
        amountPaise: line.totalPaise,
        equipmentIds: line.equipmentIds,
        operatingHours: line.operatingHours,
        unit: line.unit,
        quantity: line.quantity,
      })),
    })),
    invoices: source.invoices.map((inv) => ({
      id: inv.id,
      farmerId: inv.farmerId ?? "",
      issuedDate: istDateString(inv.issuedAt),
      village: inv.farmerSnapshot.village,
      lifecycle: inv.lifecycle,
      totalPaise: inv.totalPaise,
      ...(inv.adjustmentPaise && { adjustmentPaise: inv.adjustmentPaise }),
      lines: inv.lines.map((line) => ({
        lineId: line.lineId,
        serviceId: line.serviceId,
        serviceName: line.serviceName,
        amountPaise: line.amountPaise,
        equipmentIds: line.equipmentIds,
        unit: line.unit,
        quantity: line.quantity,
      })),
    })),
    receipts: source.receipts.map((r) => ({
      id: r.id,
      ...(r.invoiceId && { invoiceId: r.invoiceId }),
      ...(r.allocations && { allocations: r.allocations }),
      farmerId: r.farmerId,
      paymentDate: r.paymentDate,
      createdDate: istDateString(r.createdAt),
      amountPaise: r.amountPaise,
      method: r.method,
      status: r.status,
      reversedDate: r.reversedAt ? istDateString(r.reversedAt) : undefined,
    })),
    equipmentNames,
    equipment: source.equipment,
    farmerVillages,
    farmerNames: Object.fromEntries(source.farmers.map((f) => [f.id, f.name])),
  };

  const report = aggregateReport(
    {
      from: period.from,
      to: period.to,
      asOf: period.asOf,
      groupBy: "month",
    },
    reportSource,
  );

  const activeFarmers = source.farmers.filter((f) => !f.archivedAt);
  if (dashboard.farmerCount !== activeFarmers.length) {
    issues.push({
      code: "FARMER_COUNT_MISMATCH",
      detail: `Dashboard farmerCount=${dashboard.farmerCount} vs Farmers active=${activeFarmers.length}`,
    });
  }

  const machineryStats = dashboard.machineryStats ?? [];
  if (
    dashboard.totalEquipmentCount !== source.equipment.length ||
    machineryStats.length !== source.equipment.length
  ) {
    issues.push({
      code: "EQUIPMENT_COUNT_MISMATCH",
      detail: `Dashboard equipment=${machineryStats.length} vs Catalog=${source.equipment.length}`,
    });
  }

  if (dashboard.completedJobCount !== report.summary.workCount) {
    issues.push({
      code: "COMPLETED_JOBS_MISMATCH",
      detail: `Dashboard completedJobCount=${dashboard.completedJobCount} vs Report=${report.summary.workCount}`,
    });
  }

  if (dashboard.workValuePaise !== report.summary.workValuePaise) {
    issues.push({
      code: "WORK_VALUE_MISMATCH",
      detail: `Dashboard workValuePaise=${dashboard.workValuePaise} vs Report=${report.summary.workValuePaise}`,
    });
  }

  if (dashboard.collectionsPaise !== report.summary.collectionsPaise) {
    issues.push({
      code: "COLLECTIONS_MISMATCH",
      detail: `Dashboard collectionsPaise=${dashboard.collectionsPaise} vs Report=${report.summary.collectionsPaise}`,
    });
  }

  if (dashboard.outstandingPaise !== report.summary.outstandingPaise) {
    issues.push({
      code: "OUTSTANDING_BALANCE_MISMATCH",
      detail: `Dashboard outstandingPaise=${dashboard.outstandingPaise} vs Report=${report.summary.outstandingPaise}`,
    });
  }

  if (
    dashboard.machineryUtilizationPct !== report.analytics?.fleetUtilizationPct
  ) {
    issues.push({
      code: "FLEET_UTILIZATION_MISMATCH",
      detail: `Dashboard machineryUtilizationPct=${String(dashboard.machineryUtilizationPct)} vs Report=${String(report.analytics?.fleetUtilizationPct)}`,
    });
  }

  const reportEqMap = new Map(report.equipment.map((e) => [e.equipmentId, e]));
  for (const stat of machineryStats) {
    const eqId = stat.equipmentId;
    if (!eqId) {
      issues.push({
        code: "EQUIPMENT_ID_MISSING",
        detail: `Missing equipmentId on dashboard row ${stat.name}`,
      });
      continue;
    }
    const rep = reportEqMap.get(eqId);
    if (!rep) {
      issues.push({
        code: "EQUIPMENT_ANALYTICS_MISSING",
        detail: `Missing report equipment row for ${eqId}`,
      });
      continue;
    }
    if (
      (rep.completedJobs ?? 0) !== stat.worksCount ||
      (rep.associatedWorkPaise ?? rep.workValuePaise) !==
        (stat.associatedWorkPaise ?? 0) ||
      rep.utilizationPct !== stat.utilizationPct
    ) {
      issues.push({
        code: "EQUIPMENT_UTILIZATION_MISMATCH",
        detail: `Equipment ${eqId} dashboard/report mismatch`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    summary: {
      farmersCount: source.farmers.length,
      activeFarmersCount: activeFarmers.length,
      equipmentCount: source.equipment.length,
      activeEquipmentCount: dashboard.activeEquipmentCount ?? 0,
      completedJobs: dashboard.completedJobCount,
      workValuePaise: dashboard.workValuePaise,
      collectedPaise: dashboard.collectionsPaise,
      pendingPaise: dashboard.outstandingPaise,
      fleetUtilizationPct: dashboard.machineryUtilizationPct,
    },
  };
}
