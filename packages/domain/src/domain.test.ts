import { expect, it } from "vitest";
import {
  allocateFarmerPaymentOldestFirst,
  calculateWorkDuration,
  deriveStatus,
  formatDurationLabel,
  formatTime12h,
  multiplyHourlyMinutes,
  multiplyRate,
  parseRupees,
  resolveServiceDefaultRatePaise,
  sumPaise,
} from "./index";

it("parses and sums integer paise without losing precision", () => {
  expect(sumPaise([parseRupees("0.1"), parseRupees("0.20")])).toBe(30);
  expect(() => parseRupees("0.001")).toThrow();
  expect(() => sumPaise([Number.MAX_SAFE_INTEGER, 1])).toThrow();
});

it("rounds once and enforces integral trips", () => {
  expect(multiplyRate("3.5", 170_000, "ACRE")).toBe(595_000);
  expect(multiplyRate("0.29", 50, "HOUR")).toBe(15);
  expect(multiplyRate("2", 50_000, "TRIP")).toBe(100_000);
  expect(() => multiplyRate("2.5", 50_000, "TRIP")).toThrow();
  expect(() => multiplyRate("0", 50_000, "ACRE")).toThrow();
});

it("derives unpaid, partial, paid, void and adjustment-aware statuses", () => {
  expect(deriveStatus(750_000, 0, "ISSUED")).toBe("UNPAID");
  expect(deriveStatus(750_000, 300_000, "ISSUED")).toBe("PARTIAL");
  expect(deriveStatus(750_000, 750_000, "ISSUED")).toBe("PAID");
  expect(deriveStatus(750_000, 500_000, "ISSUED", 250_000)).toBe("PAID");
  expect(deriveStatus(750_000, 0, "VOID")).toBe("VOID");
  expect(deriveStatus(0, 0, "ISSUED")).toBe("UNPAID");
  expect(() => deriveStatus(750_000, 750_001, "ISSUED")).toThrow();
});

it("allocates lump-sum farmer payments oldest-first cleanly", () => {
  const plan = allocateFarmerPaymentOldestFirst(500_000, [
    {
      invoiceId: "inv-3",
      invoiceNumber: "KMM-000003",
      workDate: "2026-11-24",
      duePaise: 260_000,
    },
    {
      invoiceId: "inv-4",
      invoiceNumber: "KMM-000004",
      workDate: "2026-11-26",
      duePaise: 400_000,
    },
    {
      invoiceId: "inv-5",
      invoiceNumber: "KMM-000005",
      workDate: "2026-11-28",
      duePaise: 300_000,
    },
  ]);
  expect(plan).toEqual([
    {
      invoiceId: "inv-3",
      invoiceNumber: "KMM-000003",
      allocatedPaise: 260_000,
      remainingDuePaise: 0,
      resultingStatus: "PAID",
    },
    {
      invoiceId: "inv-4",
      invoiceNumber: "KMM-000004",
      allocatedPaise: 240_000,
      remainingDuePaise: 160_000,
      resultingStatus: "PARTIAL",
    },
    {
      invoiceId: "inv-5",
      invoiceNumber: "KMM-000005",
      allocatedPaise: 0,
      remainingDuePaise: 300_000,
      resultingStatus: "UNPAID",
    },
  ]);
});

it("calculates dynamic Acres and Hours durations, overnight boundaries, and exact minute pricing", () => {
  // 1. Acres: 3.50 Acres × ₹1,500 = ₹5,250
  expect(multiplyRate("3.50", 150_000, "ACRE")).toBe(525_000);

  // 2. Hours: 09:00 AM – 12:30 PM @ ₹800/Hr -> 3h 30m (3.50 hrs) = ₹2,800
  const d1 = calculateWorkDuration({
    workDate: "2026-11-29",
    startTime: "09:00",
    endTime: "12:30",
  });
  expect(d1.valid).toBe(true);
  if (d1.valid) {
    expect(d1.totalMinutes).toBe(210);
    expect(d1.durationLabel).toBe("3 Hours 30 Minutes");
    expect(d1.billableHoursDisplay).toBe("3.50");
    expect(multiplyHourlyMinutes(d1.totalMinutes, 80_000)).toBe(280_000);
  }

  // 3. Hours: 10:00 AM – 10:45 AM @ ₹800/Hr -> 45 mins (0.75 hrs) = ₹600
  const d2 = calculateWorkDuration({
    workDate: "2026-11-29",
    startTime: "10:00",
    endTime: "10:45",
  });
  expect(d2.valid).toBe(true);
  if (d2.valid) {
    expect(d2.totalMinutes).toBe(45);
    expect(d2.durationLabel).toBe("45 Minutes");
    expect(d2.billableHoursDisplay).toBe("0.75");
    expect(multiplyHourlyMinutes(d2.totalMinutes, 80_000)).toBe(60_000);
  }

  // 4. Hours: 08:15 AM – 11:45 AM @ ₹1,000/Hr -> 3h 30m = ₹3,500
  const d3 = calculateWorkDuration({
    workDate: "2026-11-29",
    startTime: "08:15",
    endTime: "11:45",
  });
  expect(d3.valid).toBe(true);
  if (d3.valid) {
    expect(d3.totalMinutes).toBe(210);
    expect(multiplyHourlyMinutes(d3.totalMinutes, 100_000)).toBe(350_000);
  }

  // 5. Overnight Hours: 10:00 PM – 02:00 AM without endsNextDay fails; with endsNextDay passes = 4 Hours = ₹3,200
  const invalidOvernight = calculateWorkDuration({
    workDate: "2026-11-29",
    startTime: "22:00",
    endTime: "02:00",
    endsNextDay: false,
  });
  expect(invalidOvernight.valid).toBe(false);

  const validOvernight = calculateWorkDuration({
    workDate: "2026-11-29",
    startTime: "22:00",
    endTime: "02:00",
    endsNextDay: true,
  });
  expect(validOvernight.valid).toBe(true);
  if (validOvernight.valid) {
    expect(validOvernight.endDate).toBe("2026-11-30");
    expect(validOvernight.totalMinutes).toBe(240);
    expect(validOvernight.durationLabel).toBe("4 Hours");
    expect(multiplyHourlyMinutes(validOvernight.totalMinutes, 80_000)).toBe(320_000);
  }

  // Zero duration rejected & unrounded minute precision (20 min @ ₹900 = ₹300 exact)
  expect(
    calculateWorkDuration({
      workDate: "2026-11-29",
      startTime: "09:00",
      endTime: "09:00",
      endsNextDay: false,
    }).valid,
  ).toBe(false);
  expect(multiplyHourlyMinutes(20, 90_000)).toBe(30_000);
  expect(formatDurationLabel(210)).toBe("3 Hours 30 Minutes");
  expect(formatTime12h("22:00")).toBe("10:00 PM");
  expect(formatTime12h("02:00")).toBe("02:00 AM");

  // Never reuse acre default rate as hourly default rate
  expect(
    resolveServiceDefaultRatePaise(
      { unit: "ACRE", defaultRatePaise: 150_000 },
      "HOUR",
    ),
  ).toBeUndefined();
  expect(
    resolveServiceDefaultRatePaise(
      { unit: "ACRE", defaultRatePaise: 150_000, hourlyRatePaise: 80_000 },
      "HOUR",
    ),
  ).toBe(80_000);
});
