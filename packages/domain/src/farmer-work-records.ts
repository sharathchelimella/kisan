import type { FarmerStatement } from "@kisan/contracts";
import { formatDurationLabel } from "./work-duration";

type StatementWork = FarmerStatement["works"][number];
type StatementLine = StatementWork["linesSummary"][number];

export type FarmerWorkRecord = {
  key: string;
  jobId: string;
  lineId?: string;
  workDate: string;
  serviceName: string;
  equipmentNames: string[];
  village: string;
  fieldLocation?: string;
  notes?: string;
  unit: string;
  quantity: string;
  operatingHours?: string;
  startTime?: string;
  endTime?: string;
  endDate?: string;
  totalMinutes?: number;
  ratePaise: number;
  totalPaise: number;
  paidPaise: number;
  pendingPaise: number | null;
  status: "PAID" | "PARTIAL" | "UNPAID" | "RECONCILIATION" | "VOID";
  canCollect: boolean;
  invoiceId: string | null;
  invoiceNumber?: string;
  payments: NonNullable<StatementLine["payments"]>;
  unattributedPayments: NonNullable<StatementLine["unattributedPayments"]>;
};

export function farmerWorkRecords(
  statement: FarmerStatement,
): FarmerWorkRecord[] {
  return statement.works.flatMap((work) => {
    const multipleLines = work.linesSummary.length > 1;
    return work.linesSummary.map((line, index) => {
      const voided = work.status === "VOID";
      const requiresReconciliation = Boolean(line.reconciliationRequired);
      const totalPaise = voided
        ? 0
        : multipleLines
          ? line.totalPaise
          : Math.max(0, work.totalPaise - work.adjustmentPaise);
      const paidPaise = voided
        ? 0
        : multipleLines
          ? (line.paidPaise ?? 0)
          : work.paidPaise;
      const pendingPaise = voided
        ? 0
        : requiresReconciliation
          ? null
          : multipleLines
            ? Math.max(0, totalPaise - paidPaise)
            : work.duePaise;
      const status = voided
        ? "VOID"
        : requiresReconciliation
          ? "RECONCILIATION"
          : pendingPaise === 0
            ? "PAID"
            : paidPaise > 0
              ? "PARTIAL"
              : "UNPAID";
      return {
        key: `${work.jobId}:${line.lineId ?? index}`,
        jobId: work.jobId,
        ...(line.lineId && { lineId: line.lineId }),
        workDate: work.workDate,
        serviceName: line.serviceName,
        equipmentNames: line.equipmentNames?.length
          ? line.equipmentNames
          : work.equipmentNames,
        village: work.village ?? statement.farmer.village,
        ...(work.fieldLocation && { fieldLocation: work.fieldLocation }),
        ...(work.notes && { notes: work.notes }),
        unit: line.unit,
        quantity: line.quantity,
        ...(line.operatingHours && { operatingHours: line.operatingHours }),
        ...(line.startTime && { startTime: line.startTime }),
        ...(line.endTime && { endTime: line.endTime }),
        ...(line.endDate && { endDate: line.endDate }),
        ...(line.totalMinutes && { totalMinutes: line.totalMinutes }),
        ratePaise: line.ratePaise,
        totalPaise,
        paidPaise,
        pendingPaise,
        status,
        canCollect:
          !voided &&
          Boolean(work.invoiceId) &&
          (!multipleLines || Boolean(line.lineId)),
        invoiceId: work.invoiceId,
        ...(work.invoiceNumber && { invoiceNumber: work.invoiceNumber }),
        payments: line.payments ?? (multipleLines ? [] : (work.payments ?? [])),
        unattributedPayments: line.unattributedPayments ?? [],
      } satisfies FarmerWorkRecord;
    });
  });
}

export function farmerWorkBillingDisplay(
  record: Pick<FarmerWorkRecord, "unit" | "quantity" | "totalMinutes">,
) {
  switch (record.unit.toUpperCase()) {
    case "ACRE":
      return {
        quantityLabel: "Total Acres",
        quantityValue: `${record.quantity} Acres`,
        rateLabel: "Rate per Acre",
        rateUnit: "Acre",
      };
    case "HOUR":
      return {
        quantityLabel: "Total Hours",
        quantityValue: record.totalMinutes
          ? formatDurationLabel(record.totalMinutes)
          : `${record.quantity} Hours`,
        rateLabel: "Rate per Hour",
        rateUnit: "Hour",
      };
    case "TRIP":
      return {
        quantityLabel: "Total Trips",
        quantityValue: `${record.quantity} Trips`,
        rateLabel: "Rate per Trip",
        rateUnit: "Trip",
      };
    case "FIXED":
      return {
        quantityLabel: "Billing Quantity",
        quantityValue: `${record.quantity} Job`,
        rateLabel: "Rate per Job",
        rateUnit: "Job",
      };
    default:
      return {
        quantityLabel: "Billing Quantity",
        quantityValue: [record.quantity, record.unit.toLowerCase()]
          .filter(Boolean)
          .join(" "),
        rateLabel: record.unit
          ? `Rate per ${record.unit.toLowerCase()}`
          : "Rate",
        rateUnit: record.unit.toLowerCase(),
      };
  }
}

export type FarmerWorkFilter = {
  year?: string;
  service?: string;
  status?: "PAID" | "PARTIAL" | "UNPAID";
};

export function filterFarmerWorkRecords(
  records: FarmerWorkRecord[],
  filter: FarmerWorkFilter,
) {
  return records.filter(
    (record) =>
      (!filter.year || record.workDate.startsWith(`${filter.year}-`)) &&
      (!filter.service || record.serviceName === filter.service) &&
      (!filter.status || record.status === filter.status),
  );
}

export function summarizeFarmerWorkRecords(records: FarmerWorkRecord[]) {
  return {
    recordCount: records.length,
    completedWorks: new Set(records.map((record) => record.jobId)).size,
    totalPaise: records.reduce((sum, record) => sum + record.totalPaise, 0),
    paidPaise: records.reduce((sum, record) => sum + record.paidPaise, 0),
    pendingPaise: records.some((record) => record.pendingPaise === null)
      ? null
      : records.reduce((sum, record) => sum + (record.pendingPaise ?? 0), 0),
  };
}
