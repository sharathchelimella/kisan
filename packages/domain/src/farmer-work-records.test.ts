import { describe, expect, it } from "vitest";
import { farmerStatementSchema } from "@kisan/contracts";
import {
  farmerWorkRecords,
  farmerWorkBillingDisplay,
  filterFarmerWorkRecords,
  summarizeFarmerWorkRecords,
} from "./farmer-work-records";
import { multiplyHourlyMinutes } from "./work-duration";

const stamp = "2026-11-29T00:00:00.000Z";
function payment(
  receiptId: string,
  paymentDate: string,
  amountPaise: number,
  balanceAfterPaise: number,
  method: string,
) {
  return {
    receiptId,
    paymentDate,
    amountPaise,
    balanceAfterPaise,
    method,
    createdAt: `${paymentDate}T10:00:00.000Z`,
    status: "POSTED",
  };
}
function work(
  jobId: string,
  workDate: string,
  serviceName: string,
  quantity: string,
  ratePaise: number,
  paidPaise: number,
  payments: ReturnType<typeof payment>[],
) {
  const totalPaise = Number(quantity) * ratePaise;
  return {
    jobId,
    workDate,
    village: "Sample Village",
    state: "BILLED",
    invoiceId: `inv-${jobId}`,
    invoiceNumber: `KMM-${jobId}`,
    services: [serviceName],
    equipmentNames: ["Mahindra Tractor", serviceName],
    linesSummary: [
      {
        lineId: `line-${jobId}`,
        serviceName,
        equipmentNames: ["Mahindra Tractor", serviceName],
        unit: "ACRE",
        quantity,
        ratePaise,
        totalPaise,
        paidPaise,
        duePaise: totalPaise - paidPaise,
        payments,
      },
    ],
    totalPaise,
    adjustmentPaise: 0,
    paidPaise,
    duePaise: totalPaise - paidPaise,
    status:
      paidPaise === totalPaise ? "PAID" : paidPaise ? "PARTIAL" : "UNPAID",
    payments,
  };
}

const sample = farmerStatementSchema.parse({
  farmer: {
    id: "sample-farmer",
    name: "Sample Farmer",
    village: "Sample Village",
    createdAt: stamp,
    updatedAt: stamp,
  },
  ownerSnapshot: { name: "Kisan Machinery Manager" },
  kpis: {
    completedWorks: 4,
    totalAmountPaise: 1_760_000,
    totalPaidPaise: 1_010_000,
    pendingAmountPaise: 750_000,
  },
  works: [
    work("101", "2026-11-20", "Rotavator", "4", 150_000, 350_000, [
      payment("REC-001", "2026-11-22", 200_000, 400_000, "CASH"),
      payment("REC-002", "2026-11-25", 100_000, 300_000, "UPI"),
      payment("REC-003", "2026-11-28", 50_000, 250_000, "CASH"),
    ]),
    work("102", "2026-11-24", "Ploughing", "3", 120_000, 360_000, [
      payment("REC-004", "2026-11-26", 360_000, 0, "CASH"),
    ]),
    work("103", "2026-11-27", "Cultivator", "5", 100_000, 0, []),
    work("104", "2025-12-15", "Rotavator", "2", 150_000, 300_000, [
      payment("REC-005", "2025-12-17", 100_000, 200_000, "CASH"),
      payment("REC-006", "2026-01-05", 200_000, 0, "UPI"),
    ]),
  ],
  payments: [],
  ledger: [],
  summary: {
    totalBilledPaise: 1_760_000,
    totalAdjustmentsPaise: 0,
    totalPaidPaise: 1_010_000,
    pendingAmountPaise: 750_000,
  },
});

describe("farmer work wise account", () => {
  it("labels acre, exact-minute hourly and trip billing without changing stored prices", () => {
    const acre = farmerWorkRecords(sample)[0];
    expect(farmerWorkBillingDisplay(acre)).toEqual({
      quantityLabel: "Total Acres",
      quantityValue: "4 Acres",
      rateLabel: "Rate per Acre",
      rateUnit: "Acre",
    });
    expect(
      farmerWorkBillingDisplay({
        ...acre,
        unit: "HOUR",
        quantity: "3.50",
        totalMinutes: 210,
      }),
    ).toEqual({
      quantityLabel: "Total Hours",
      quantityValue: "3 Hours 30 Minutes",
      rateLabel: "Rate per Hour",
      rateUnit: "Hour",
    });
    expect(
      farmerWorkBillingDisplay({
        ...acre,
        unit: "HOUR",
        quantity: "3.50",
        totalMinutes: undefined,
      }).quantityValue,
    ).toBe("3.50 Hours");
    expect(
      farmerWorkBillingDisplay({ ...acre, unit: "TRIP", quantity: "3" }),
    ).toEqual({
      quantityLabel: "Total Trips",
      quantityValue: "3 Trips",
      rateLabel: "Rate per Trip",
      rateUnit: "Trip",
    });
    expect(multiplyHourlyMinutes(210, 80_000)).toBe(280_000);
  });

  it("reconciles four separate works and keeps later-year payments with the original work", () => {
    const records = farmerWorkRecords(sample);
    expect(summarizeFarmerWorkRecords(records)).toEqual({
      recordCount: 4,
      completedWorks: 4,
      totalPaise: 1_760_000,
      paidPaise: 1_010_000,
      pendingPaise: 750_000,
    });
    expect(records.filter((r) => r.serviceName === "Rotavator")).toHaveLength(
      2,
    );
    const oldWork = filterFarmerWorkRecords(records, { year: "2025" });
    expect(summarizeFarmerWorkRecords(oldWork)).toMatchObject({
      recordCount: 1,
      totalPaise: 300_000,
      paidPaise: 300_000,
      pendingPaise: 0,
    });
    expect(oldWork[0].payments.map((p) => p.paymentDate)).toContain(
      "2026-01-05",
    );
  });

  it("combines year, work type and status filters without changing lifetime totals", () => {
    const records = farmerWorkRecords(sample);
    expect(
      summarizeFarmerWorkRecords(
        filterFarmerWorkRecords(records, { year: "2026" }),
      ),
    ).toMatchObject({
      recordCount: 3,
      totalPaise: 1_460_000,
      paidPaise: 710_000,
      pendingPaise: 750_000,
    });
    expect(
      filterFarmerWorkRecords(records, {
        year: "2026",
        service: "Rotavator",
        status: "PARTIAL",
      }).map((r) => r.jobId),
    ).toEqual(["101"]);
    expect(
      filterFarmerWorkRecords(records, { status: "UNPAID" }).map(
        (r) => r.jobId,
      ),
    ).toEqual(["103"]);
  });

  it("keeps separate service allocations and flags ambiguous payments", () => {
    const multi = farmerStatementSchema.parse({
      ...sample,
      works: [
        {
          ...sample.works[0],
          jobId: "multi",
          invoiceId: "inv-multi",
          totalPaise: 810_000,
          paidPaise: 450_000,
          duePaise: 360_000,
          linesSummary: [
            {
              ...sample.works[0].linesSummary[0],
              lineId: "plough",
              serviceName: "Ploughing",
              totalPaise: 360_000,
              paidPaise: 0,
              duePaise: 360_000,
              payments: [],
            },
            {
              ...sample.works[0].linesSummary[0],
              lineId: "rotavator",
              serviceName: "Rotavator",
              totalPaise: 450_000,
              paidPaise: 450_000,
              duePaise: 0,
              payments: [payment("REC-007", "2026-11-22", 450_000, 0, "UPI")],
            },
          ],
        },
      ],
      kpis: {
        completedWorks: 1,
        totalAmountPaise: 810_000,
        totalPaidPaise: 450_000,
        pendingAmountPaise: 360_000,
      },
    });
    const records = farmerWorkRecords(multi);
    expect(records).toHaveLength(2);
    expect(summarizeFarmerWorkRecords(records).completedWorks).toBe(1);
    expect(records.find((r) => r.lineId === "rotavator")).toMatchObject({
      paidPaise: 450_000,
      pendingPaise: 0,
      status: "PAID",
    });
    expect(records.find((r) => r.lineId === "plough")).toMatchObject({
      paidPaise: 0,
      pendingPaise: 360_000,
      status: "UNPAID",
    });
    const ambiguous = farmerStatementSchema.parse({
      ...multi,
      works: [
        {
          ...multi.works[0],
          linesSummary: multi.works[0].linesSummary.map((line) => ({
            ...line,
            reconciliationRequired: true,
          })),
        },
      ],
    });
    expect(
      summarizeFarmerWorkRecords(farmerWorkRecords(ambiguous)).pendingPaise,
    ).toBeNull();
  });
});
