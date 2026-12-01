import { describe, expect, it } from "vitest";
import type { Farmer } from "@kisan/contracts";
import type { DueItem } from "../services/payments";
import { buildPaymentsOverview } from "./payments-overview";

describe("payments overview", () => {
  it("counts payable services once and reconciles open-bill amounts", () => {
    const farmers = [
      { id: "farmer-a", name: "Asha", village: "North", mobile: "9876543210" },
      { id: "farmer-b", name: "Bala", village: "South" },
    ] as Farmer[];
    const dues = [
      {
        invoiceId: "bill-a",
        farmerId: "farmer-a",
        farmerName: "Asha",
        village: "North",
        totalPaise: 1100000,
        paidPaise: 500000,
        duePaise: 600000,
        lines: [
          {
            lineId: "one",
            amountPaise: 300000,
            paidPaise: 0,
            duePaise: 300000,
          },
          {
            lineId: "two",
            amountPaise: 600000,
            paidPaise: 100000,
            duePaise: 300000,
          },
          {
            lineId: "settled",
            amountPaise: 200000,
            paidPaise: 200000,
            duePaise: 0,
          },
        ],
      },
      {
        invoiceId: "bill-paid",
        farmerId: "farmer-a",
        farmerName: "Asha",
        village: "North",
        totalPaise: 200000,
        paidPaise: 200000,
        duePaise: 0,
      },
    ] as DueItem[];
    const result = buildPaymentsOverview(farmers, dues);
    expect(result).toMatchObject({
      totalOutstandingPaise: 600000,
      farmersWithDues: 1,
      unpaidWorks: 1,
      partiallyPaidWorks: 1,
    });
    expect(result.farmers[0]).toMatchObject({
      farmerId: "farmer-a",
      works: 2,
      totalPaise: 900000,
      paidPaise: 300000,
      pendingPaise: 600000,
    });
    expect(result.farmers[1]).toMatchObject({ farmerId: "farmer-b", works: 0 });
  });
});
