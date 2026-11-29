import { moneyPaiseSchema, type PricingUnit } from "@kisan/contracts";
import { toSafePaise } from "./money";

const TIME_24H_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function addBusinessDays(dateStr: string, days: number): string {
  const match = DATE_YMD_RE.exec(dateStr);
  if (!match) return dateStr;
  const [, y, m, d] = match;
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d) + days));
  return dt.toISOString().slice(0, 10);
}

export function toIstTimestamp(dateStr: string, time24: string): string {
  return `${dateStr}T${time24}:00+05:30`;
}

export function formatTime12h(time24?: string): string {
  if (!time24 || !TIME_24H_RE.test(time24)) return "";
  const [hStr, mStr] = time24.split(":");
  const h24 = Number(hStr);
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${mStr} ${period}`;
}

export function toTime24h(hour12: number, minute: number, period: "AM" | "PM"): string {
  let h24 = hour12 % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function parseTime12hParts(time24?: string): {
  hour: string;
  minute: string;
  period: "AM" | "PM";
} {
  if (!time24 || !TIME_24H_RE.test(time24)) {
    return { hour: "", minute: "", period: "AM" };
  }
  const [hStr, mStr] = time24.split(":");
  const h24 = Number(hStr);
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour: String(h12).padStart(2, "0"),
    minute: mStr,
    period,
  };
}

export function formatDurationLabel(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "0 Minutes";
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const parts: string[] = [];
  if (hrs > 0) parts.push(`${hrs} ${hrs === 1 ? "Hour" : "Hours"}`);
  if (mins > 0) parts.push(`${mins} ${mins === 1 ? "Minute" : "Minutes"}`);
  return parts.join(" ");
}

export function formatBillableHoursQuantity(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0";
  if (totalMinutes % 60 === 0) return String(totalMinutes / 60);
  if ((totalMinutes * 100) % 60 === 0) return (totalMinutes / 60).toFixed(2);
  return (totalMinutes / 60).toFixed(4);
}

export type WorkDurationValidation =
  | {
      valid: true;
      totalMinutes: number;
      billableHours: number;
      billableHoursDisplay: string;
      billableHoursQuantity: string;
      operatingHoursStr: string;
      durationLabel: string;
      endDate: string;
      endsNextDay: boolean;
      startDateTime: string;
      endDateTime: string;
    }
  | {
      valid: false;
      error: string;
    };

export function calculateWorkDuration(input: {
  workDate?: string;
  startTime?: string;
  endTime?: string;
  endDate?: string;
  endsNextDay?: boolean;
}): WorkDurationValidation {
  const { workDate, startTime, endTime, endDate, endsNextDay } = input;
  if (!workDate || !DATE_YMD_RE.test(workDate)) {
    return { valid: false, error: "Please select a valid Work Date." };
  }
  if (!startTime || !TIME_24H_RE.test(startTime)) {
    return { valid: false, error: "Please select a Start Time." };
  }
  if (!endTime || !TIME_24H_RE.test(endTime)) {
    return { valid: false, error: "Please select an End Time." };
  }

  let resolvedEndDate: string;
  if (endDate) {
    if (!DATE_YMD_RE.test(endDate)) {
      return { valid: false, error: "Please select a valid End Date." };
    }
    if (endsNextDay === true && endDate <= workDate) {
      return {
        valid: false,
        error: "End Date must be after Work Date when 'Ends Next Day' is selected.",
      };
    }
    if (endsNextDay === false && endDate !== workDate) {
      return {
        valid: false,
        error: "End Date differs from Work Date; enable 'Ends Next Day'.",
      };
    }
    resolvedEndDate = endDate;
  } else {
    resolvedEndDate = endsNextDay ? addBusinessDays(workDate, 1) : workDate;
  }

  if (resolvedEndDate < workDate) {
    return { valid: false, error: "End Date cannot be earlier than Work Date." };
  }

  const maxEndDate = addBusinessDays(workDate, 7);
  if (resolvedEndDate > maxEndDate) {
    return {
      valid: false,
      error: "Work duration cannot exceed 7 days for a single record.",
    };
  }

  const [sy, sm, sd] = workDate.split("-").map(Number);
  const [ey, em, ed] = resolvedEndDate.split("-").map(Number);
  const [sh, smin] = startTime.split(":").map(Number);
  const [eh, emin] = endTime.split(":").map(Number);

  const startMs = Date.UTC(sy, sm - 1, sd, sh, smin);
  const endMs = Date.UTC(ey, em - 1, ed, eh, emin);
  const totalMinutes = Math.round((endMs - startMs) / 60_000);

  if (totalMinutes <= 0) {
    if (resolvedEndDate === workDate && endTime < startTime) {
      return {
        valid: false,
        error:
          "End Time is earlier than Start Time. Enable 'Ends Next Day' for overnight work.",
      };
    }
    return {
      valid: false,
      error: "End Time must be after Start Time (duration cannot be zero).",
    };
  }

  const billableHours = totalMinutes / 60;
  return {
    valid: true,
    totalMinutes,
    billableHours,
    billableHoursDisplay: billableHours.toFixed(2),
    billableHoursQuantity: formatBillableHoursQuantity(totalMinutes),
    operatingHoursStr: String(Math.round(billableHours * 10000) / 10000),
    durationLabel: formatDurationLabel(totalMinutes),
    endDate: resolvedEndDate,
    endsNextDay: resolvedEndDate > workDate,
    startDateTime: toIstTimestamp(workDate, startTime),
    endDateTime: toIstTimestamp(resolvedEndDate, endTime),
  };
}

export function multiplyHourlyMinutes(
  totalMinutes: number,
  ratePaise: number,
): number {
  if (!Number.isSafeInteger(totalMinutes) || totalMinutes <= 0) {
    throw new RangeError("Working duration must be positive minutes");
  }
  const safeRate = moneyPaiseSchema.parse(ratePaise);
  const numerator = BigInt(totalMinutes) * BigInt(safeRate);
  // Calculate from exact minutes before rounding once to nearest paise (ties round up).
  return toSafePaise((2n * numerator + 60n) / 120n);
}

export function getServiceSupportedUnits(service: {
  unit: PricingUnit;
  supportedUnits?: PricingUnit[];
  acreRatePaise?: number;
  hourlyRatePaise?: number;
}): PricingUnit[] {
  const units = new Set<PricingUnit>(
    service.supportedUnits?.length ? service.supportedUnits : [service.unit],
  );
  if (service.acreRatePaise !== undefined) units.add("ACRE");
  if (service.hourlyRatePaise !== undefined) units.add("HOUR");
  return Array.from(units);
}

export function resolveServiceDefaultRatePaise(
  service: {
    unit: PricingUnit;
    defaultRatePaise: number;
    acreRatePaise?: number;
    hourlyRatePaise?: number;
  },
  requestedUnit: PricingUnit,
): number | undefined {
  if (requestedUnit === "ACRE") {
    return (
      service.acreRatePaise ??
      (service.unit === "ACRE" ? service.defaultRatePaise : undefined)
    );
  }
  if (requestedUnit === "HOUR") {
    return (
      service.hourlyRatePaise ??
      (service.unit === "HOUR" ? service.defaultRatePaise : undefined)
    );
  }
  return service.unit === requestedUnit ? service.defaultRatePaise : undefined;
}

export type NormalizedWorkLineOutcome =
  | {
      ok: true;
      line: {
        lineId: string;
        serviceId: string;
        serviceNameSnapshot: string;
        equipmentIds: string[];
        unit: PricingUnit;
        quantity: string;
        operatingHours?: string;
        startTime?: string;
        endTime?: string;
        endDate?: string;
        endsNextDay?: boolean;
        startDateTime?: string;
        endDateTime?: string;
        totalMinutes?: number;
        pricingMode: "DEFAULT_RATE" | "CUSTOM_RATE" | "CUSTOM_TOTAL";
        defaultRateSnapshotPaise: number;
        agreedRatePaise?: number;
        totalPaise: number;
        reason?: string;
      };
    }
  | { ok: false; kind: "REFERENCE" | "PRICING"; message: string };

export function normalizeWorkLine(
  service: {
    id: string;
    name: string;
    unit: PricingUnit;
    defaultRatePaise: number;
    supportedUnits?: PricingUnit[];
    acreRatePaise?: number;
    hourlyRatePaise?: number;
    equipmentIds: string[];
  },
  requested: {
    unit: PricingUnit;
    quantity: string;
    equipmentIds: string[];
    operatingHours?: string;
    startTime?: string;
    endTime?: string;
    endDate?: string;
    endsNextDay?: boolean;
    pricingMode: "DEFAULT_RATE" | "CUSTOM_RATE" | "CUSTOM_TOTAL";
    agreedRatePaise?: number;
    agreedTotalPaise?: number;
    reason?: string;
  },
  workDate: string,
  lineId: string,
  multiplyFn: (qty: string, rate: number, unit: PricingUnit) => number,
): NormalizedWorkLineOutcome {
  const allowedUnits = getServiceSupportedUnits(service);
  if (!allowedUnits.includes(requested.unit)) {
    return {
      ok: false,
      kind: "REFERENCE",
      message: "Selected billing unit is not supported by this service",
    };
  }
  if (
    requested.equipmentIds.length !== service.equipmentIds.length ||
    requested.equipmentIds.some((id) => !service.equipmentIds.includes(id))
  ) {
    return {
      ok: false,
      kind: "REFERENCE",
      message: "Service or equipment unavailable",
    };
  }
  if (requested.unit === "FIXED" && requested.quantity !== "1") {
    return {
      ok: false,
      kind: "PRICING",
      message: "Fixed service quantity must be one",
    };
  }

  const unitDefaultRate = resolveServiceDefaultRatePaise(service, requested.unit);
  if (requested.pricingMode === "DEFAULT_RATE" && unitDefaultRate === undefined) {
    return {
      ok: false,
      kind: "PRICING",
      message: `No default ${requested.unit.toLowerCase()} rate configured for this service; enter a custom rate`,
    };
  }

  const rate =
    requested.pricingMode === "CUSTOM_RATE"
      ? (requested.agreedRatePaise ?? 0)
      : (unitDefaultRate ?? service.defaultRatePaise);

  if (requested.unit === "HOUR") {
    const hasStart = Boolean(requested.startTime);
    const hasEnd = Boolean(requested.endTime);
    if (hasStart !== hasEnd) {
      return {
        ok: false,
        kind: "PRICING",
        message: "Both Start Time and End Time are required for hourly work",
      };
    }
    if (hasStart && hasEnd) {
      const duration = calculateWorkDuration({
        workDate,
        startTime: requested.startTime,
        endTime: requested.endTime,
        endDate: requested.endDate,
        endsNextDay: requested.endsNextDay,
      });
      if (!duration.valid) {
        return {
          ok: false,
          kind: "PRICING",
          message: duration.error,
        };
      }
      const totalPaise =
        requested.pricingMode === "CUSTOM_TOTAL"
          ? (requested.agreedTotalPaise ?? 0)
          : multiplyHourlyMinutes(duration.totalMinutes, rate);
      return {
        ok: true,
        line: {
          lineId,
          serviceId: service.id,
          serviceNameSnapshot: service.name,
          equipmentIds: [...service.equipmentIds],
          unit: "HOUR",
          quantity: duration.billableHoursQuantity,
          operatingHours: duration.operatingHoursStr,
          startTime: requested.startTime,
          endTime: requested.endTime,
          endDate: duration.endDate,
          endsNextDay: duration.endsNextDay,
          startDateTime: duration.startDateTime,
          endDateTime: duration.endDateTime,
          totalMinutes: duration.totalMinutes,
          pricingMode: requested.pricingMode,
          defaultRateSnapshotPaise: unitDefaultRate ?? 0,
          ...(requested.pricingMode === "CUSTOM_RATE" && {
            agreedRatePaise: requested.agreedRatePaise,
          }),
          ...(requested.reason && { reason: requested.reason }),
          totalPaise,
        },
      };
    }
  }

  const totalPaise =
    requested.pricingMode === "CUSTOM_TOTAL"
      ? (requested.agreedTotalPaise ?? 0)
      : multiplyFn(requested.quantity, rate, requested.unit);

  return {
    ok: true,
    line: {
      lineId,
      serviceId: service.id,
      serviceNameSnapshot: service.name,
      equipmentIds: [...service.equipmentIds],
      unit: requested.unit,
      quantity: requested.quantity,
      ...(requested.operatingHours && {
        operatingHours: requested.operatingHours,
      }),
      pricingMode: requested.pricingMode,
      defaultRateSnapshotPaise: unitDefaultRate ?? service.defaultRatePaise,
      ...(requested.pricingMode === "CUSTOM_RATE" && {
        agreedRatePaise: requested.agreedRatePaise,
      }),
      ...(requested.reason && { reason: requested.reason }),
      totalPaise,
    },
  };
}
