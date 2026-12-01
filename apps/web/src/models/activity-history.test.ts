import { describe, expect, it } from "vitest";
import type { RecentActivityItem } from "../views/components/DashboardSections";
import { activityHistoryRows } from "./activity-history";

const common = {
  date: "2026-11-30",
  farmerName: "Ravi Kumar",
  amountPaise: 600000,
};

describe("activity history display", () => {
  it("shows one work event for an automatic work and invoice pair", () => {
    const rows: RecentActivityItem[] = [
      {
        ...common,
        id: "job-job-1",
        entityId: "job-1",
        kind: "WORK_COMPLETED",
        label: "Work recorded and billed for Ravi Kumar – Tractor + Rotavator",
      },
      {
        ...common,
        id: "ACT-WORK-job-1",
        entityId: "invoice-1",
        kind: "INVOICE_ISSUED",
        farmerName: "Ravi Kumar (Madhapur)",
        label: "Completed work & bill KMM-000001",
      },
    ];
    expect(activityHistoryRows(rows)).toEqual([rows[0]]);
  });

  it("classifies an unpaired combined event as work and retains distinct invoice changes", () => {
    const rows: RecentActivityItem[] = [
      {
        ...common,
        id: "ACT-WORK-job-2",
        kind: "INVOICE_ISSUED",
        label: "Completed work & bill KMM-000002",
      },
      {
        ...common,
        id: "ACT-ADJ-invoice-2",
        kind: "INVOICE_ISSUED",
        label: "Credit adjustment on KMM-000002",
      },
    ];
    expect(activityHistoryRows(rows)).toEqual([
      { ...rows[0], kind: "WORK_COMPLETED" },
      rows[1],
    ]);
  });
});
