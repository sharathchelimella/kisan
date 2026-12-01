import { describe, expect, it } from "vitest";
import type { SelectedWorkOption } from "../services/payments";
import { validatePaymentEntries } from "./payment-entry";

function work(key: string, invoiceId: string, duePaise: number) {
  return { key, invoiceId, duePaise } as SelectedWorkOption;
}

describe("manual work payment entry", () => {
  const works = [
    work("harrow", "bill-a", 300000),
    work("trolley", "bill-b", 400000),
    work("cultivator", "bill-c", 260000),
  ];
  const invoiceDues = { "bill-a": 300000, "bill-b": 400000, "bill-c": 260000 };

  it("sums only entered work amounts in integer paise", () => {
    const result = validatePaymentEntries(
      works,
      { harrow: "1000", trolley: "2000", cultivator: "500" },
      invoiceDues,
    );
    expect(result.totalPaise).toBe(350000);
    expect(result.allocations.map(({ amountPaise }) => amountPaise)).toEqual([
      100000, 200000, 50000,
    ]);
    expect(result.errors).toEqual({});
  });

  it("rejects invalid and excessive individual amounts", () => {
    const result = validatePaymentEntries(
      works,
      { harrow: "-1", trolley: "4000.001", cultivator: "2601" },
      invoiceDues,
    );
    expect(Object.keys(result.errors)).toEqual([
      "harrow",
      "trolley",
      "cultivator",
    ]);
    expect(result.totalPaise).toBe(0);
  });

  it("checks combined entries against one invoice's remaining balance", () => {
    const result = validatePaymentEntries(
      [work("line-1", "bill-a", 300000), work("line-2", "bill-a", 300000)],
      { "line-1": "2000", "line-2": "2000" },
      { "bill-a": 300000 },
    );
    expect(result.errors["line-1"]).toMatch(/combined amounts/i);
    expect(result.errors["line-2"]).toMatch(/combined amounts/i);
  });
});
