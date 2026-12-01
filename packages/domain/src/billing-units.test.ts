import { describe, expect, it } from "vitest";
import {
  farmerWorkBillingDisplay,
  multiplyRate,
  normalizeWorkLine,
} from "./index";
import type { PricingUnit } from "@kisan/contracts";

const workDate = "2026-11-30";

function savedLine(name: string, defaultUnit: PricingUnit, unit: PricingUnit) {
  const rate = unit === "HOUR" ? 80_000 : unit === "TRIP" ? 200_000 : 100_000;
  const service = {
    id: name,
    name,
    unit: defaultUnit,
    defaultRatePaise: defaultUnit === "TRIP" ? 200_000 : 100_000,
    supportedUnits:
      defaultUnit === "TRIP"
        ? (["TRIP", "HOUR"] as PricingUnit[])
        : (["ACRE", "HOUR"] as PricingUnit[]),
    hourlyRatePaise: 80_000,
    equipmentIds: ["tractor", name],
  };
  const saved = normalizeWorkLine(
    service,
    {
      unit,
      quantity: unit === "HOUR" ? "3.5" : unit === "TRIP" ? "3" : "5",
      equipmentIds: service.equipmentIds,
      ...(unit === "HOUR" && { startTime: "09:00", endTime: "12:30" }),
      pricingMode: "CUSTOM_RATE",
      agreedRatePaise: rate,
    },
    workDate,
    `${name}-${unit}`,
    multiplyRate,
  );
  expect(saved.ok).toBe(true);
  if (!saved.ok) throw new Error(saved.message);
  return saved.line;
}

describe("saved billing unit across machinery combinations", () => {
  it.each([
    ["Cultivator", "ACRE", "ACRE", "5 Acres", "Rate per Acre", 500_000],
    [
      "Cultivator",
      "ACRE",
      "HOUR",
      "3 Hours 30 Minutes",
      "Rate per Hour",
      280_000,
    ],
    ["Rotavator", "ACRE", "ACRE", "5 Acres", "Rate per Acre", 500_000],
    [
      "Rotavator",
      "ACRE",
      "HOUR",
      "3 Hours 30 Minutes",
      "Rate per Hour",
      280_000,
    ],
    ["Trolley", "TRIP", "TRIP", "3 Trips", "Rate per Trip", 600_000],
    ["Trolley", "TRIP", "HOUR", "3 Hours 30 Minutes", "Rate per Hour", 280_000],
  ] as const)(
    "%s billed by %s as %s",
    (name, defaultUnit, unit, quantity, rateLabel, totalPaise) => {
      const line = savedLine(name, defaultUnit, unit);
      const billing = farmerWorkBillingDisplay(line);
      expect(line.unit).toBe(unit);
      expect(billing.quantityValue).toBe(quantity);
      expect(billing.rateLabel).toBe(rateLabel);
      expect(line.agreedRatePaise).toBe(
        unit === "HOUR" ? 80_000 : unit === "TRIP" ? 200_000 : 100_000,
      );
      expect(line.totalPaise).toBe(totalPaise);
    },
  );
});
