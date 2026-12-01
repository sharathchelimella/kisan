import {
  API_PREFIX,
  AUTH_REQUEST_HEADER,
  type FarmerReceiptInput,
  type Receipt,
  type ReceiptInput,
  type InvoiceBalance,
} from "@kisan/contracts";
import { formatDurationLabel, formatTime12h } from "@kisan/domain";
import { demoDb } from "../mocks/demo-db";
import { emitDataSync } from "./sync";

export type WorkPaymentHistoryEntry = {
  receiptId: string;
  reference?: string;
  paymentDate: string;
  createdAt: string;
  method: "CASH" | "UPI" | "BANK" | "OTHER";
  amountPaise: number;
  balanceAfterPaise: number;
  status: "POSTED" | "REVERSED";
  lineId?: string;
  serviceName?: string;
  note?: string;
  reversalReason?: string;
};

export type DueLineItem = {
  lineId: string;
  serviceId: string;
  serviceName: string;
  equipmentIds: string[];
  equipmentNames: string[];
  machineryLabel: string;
  unit: string;
  quantity: string;
  operatingHours?: string;
  startTime?: string;
  endTime?: string;
  endDate?: string;
  endsNextDay?: boolean;
  totalMinutes?: number;
  ratePaise: number;
  amountPaise: number;
  paidPaise: number;
  duePaise: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  previousPayments: WorkPaymentHistoryEntry[];
};

export type DueItem = InvoiceBalance & {
  jobId?: string;
  farmerId: string;
  farmerName: string;
  village: string;
  workDate: string;
  workDescription?: string;
  machineryTools?: string;
  areaLabel?: string;
  lines?: DueLineItem[];
  previousPayments?: WorkPaymentHistoryEntry[];
  hasUnattributedPayments?: boolean;
  estimatedEquipmentDuePaise?: number;
};

export type PaymentQuery = {
  q?: string;
  status?: string;
  farmerId?: string;
  equipmentId?: string;
  method?: string;
  dateRange?: string;
  page: number;
  pageSize: number;
};

export interface OutstandingFarmerItem {
  farmerId: string;
  farmerName: string;
  village: string;
  outstandingPaise: number;
  pendingBillsCount: number;
  invoices: string[];
}

export interface PaymentKpiSummary {
  totalWorkPaise: number;
  totalPaidPaise: number;
  pendingPaise: number;
  totalBills: number;
  paidBills: number;
  pendingBills: number;
  collectionPercent: number;
  pendingPercent: number;
}

export type PaymentResult = {
  receipt: Receipt;
  invoice: InvoiceBalance;
  invoices?: InvoiceBalance[];
};

export interface PaymentClient {
  dues(query: PaymentQuery): Promise<{
    items: DueItem[];
    total: number;
    totalDuePaise: number;
    page: number;
    pageSize: number;
  }>;
  receipts(query: PaymentQuery): Promise<{
    items: (Receipt & {
      farmerName?: string;
      invoiceNumber?: string;
      workDescription?: string;
      paymentType?: "Full" | "Partial";
    })[];
    total: number;
    page: number;
    pageSize: number;
  }>;
  post(input: ReceiptInput, key: string): Promise<PaymentResult>;
  postFarmer?(input: FarmerReceiptInput, key: string): Promise<PaymentResult>;
  reverse(id: string, reason: string): Promise<PaymentResult>;
  get(id: string): Promise<Receipt | null>;
  summary?(): Promise<PaymentKpiSummary>;
  outstandingBalances?(): Promise<OutstandingFarmerItem[]>;
}

const http: PaymentClient = {
  async dues(query) {
    const res = await fetch(
      `${API_PREFIX}/payments/dues?${new URLSearchParams(
        Object.entries(query)
          .filter(([, value]) => value !== undefined && value !== "")
          .map(([key, value]) => [key, String(value)]),
      )}`,
    );
    if (!res.ok) throw new Error("Dues unavailable");
    return (await res.json()).data;
  },
  async receipts(query) {
    const res = await fetch(
      `${API_PREFIX}/payments/receipts?${new URLSearchParams(
        Object.entries(query)
          .filter(([, value]) => value !== undefined && value !== "")
          .map(([key, value]) => [key, String(value)]),
      )}`,
    );
    if (!res.ok) throw new Error("Receipts unavailable");
    return (await res.json()).data;
  },
  async post(input, key) {
    const res = await fetch(`${API_PREFIX}/payments/receipts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [AUTH_REQUEST_HEADER]: "1",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error("Payment rejected");
    const result = (await res.json()).data as PaymentResult;
    emitDataSync("payments");
    emitDataSync("invoices");
    return result;
  },
  async postFarmer(input, key) {
    const res = await fetch(`${API_PREFIX}/payments/farmer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [AUTH_REQUEST_HEADER]: "1",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(body?.error?.message || "Farmer payment rejected");
    }
    const result = (await res.json()).data as PaymentResult;
    emitDataSync("payments");
    emitDataSync("invoices");
    return result;
  },
  async reverse(id, reason) {
    const res = await fetch(
      `${API_PREFIX}/payments/receipts/${encodeURIComponent(id)}/reverse`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [AUTH_REQUEST_HEADER]: "1",
        },
        body: JSON.stringify({ reason }),
      },
    );
    if (!res.ok) throw new Error("Reversal rejected");
    const result = (await res.json()).data as PaymentResult;
    emitDataSync("payments");
    emitDataSync("invoices");
    return result;
  },
  async get(id) {
    const res = await fetch(
      `${API_PREFIX}/payments/receipts/${encodeURIComponent(id)}`,
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Receipt unavailable");
    return (await res.json()).data;
  },
  async summary() {
    const res = await fetch(`${API_PREFIX}/payments/summary`);
    if (!res.ok) throw new Error("Payment summary unavailable");
    return (await res.json()).data;
  },
  async outstandingBalances() {
    const res = await fetch(`${API_PREFIX}/payments/outstanding`);
    if (!res.ok) throw new Error("Outstanding balances unavailable");
    return (await res.json()).data;
  },
};

export const demoPaymentsClient: PaymentClient = {
  async summary() {
    return demoDb.payments.summary();
  },
  async outstandingBalances() {
    return demoDb.payments.outstandingBalances();
  },
  async dues(query) {
    return demoDb.payments.dues(query);
  },
  async receipts(query) {
    return demoDb.payments.receipts(query);
  },
  async post(input, key) {
    return demoDb.payments.post(input, key);
  },
  async postFarmer(input, key) {
    return demoDb.payments.postFarmer(input, key);
  },
  async reverse(id, reason) {
    return demoDb.payments.reverse(id, reason);
  },
  async get(id) {
    return demoDb.payments.get(id);
  },
};

export const paymentClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demoPaymentsClient
    : http;

export type SelectedWorkOption = {
  key: string;
  invoice: DueItem;
  line?: DueLineItem;
  invoiceId: string;
  invoiceNumber: string;
  jobId?: string;
  lineId?: string;
  farmerId: string;
  farmerName: string;
  village: string;
  serviceName: string;
  tractorName?: string;
  implementName?: string;
  machineryLabel: string;
  workDate: string;
  formattedDate: string;
  quantityLabel: string;
  rateLabel?: string;
  ratePaise?: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  previousPayments: WorkPaymentHistoryEntry[];
};

function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatUnitLabel(unit: string, quantity: string): string {
  const num = parseFloat(quantity);
  const singular = num === 1;
  switch (unit) {
    case "ACRE":
      return `${quantity} ${singular ? "Acre" : "Acres"}`;
    case "HOUR":
      return `${quantity} ${singular ? "Hour" : "Hours"}`;
    case "TRIP":
      return `${quantity} ${singular ? "Trip" : "Trips"}`;
    default:
      return `${quantity} ${unit}`;
  }
}

function unitShortName(unit: string): string {
  switch (unit) {
    case "ACRE":
      return "Acre";
    case "HOUR":
      return "Hour";
    case "TRIP":
      return "Trip";
    default:
      return unit;
  }
}

function splitTractorAndImplement(
  names: string[],
  fallbackServiceName: string,
): { tractorName?: string; implementName?: string; machineryLabel: string } {
  if (names.length > 0) {
    const tractor =
      names.find((n) => /tractor/i.test(n)) ??
      (names.length >= 2 ? names[0] : undefined);
    const others = names.filter((n) => n !== tractor);
    return {
      tractorName: tractor,
      implementName: others.length > 0 ? others.join(", ") : undefined,
      machineryLabel: names.join(" + "),
    };
  }
  const parts = fallbackServiceName
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      tractorName: parts[0],
      implementName: parts.slice(1).join(" + "),
      machineryLabel: fallbackServiceName,
    };
  }
  return {
    tractorName: /tractor/i.test(fallbackServiceName)
      ? fallbackServiceName
      : undefined,
    implementName: /tractor/i.test(fallbackServiceName)
      ? undefined
      : fallbackServiceName,
    machineryLabel: fallbackServiceName,
  };
}

export function buildWorkOptionsFromDues(
  dues: DueItem[],
): SelectedWorkOption[] {
  const options: SelectedWorkOption[] = [];
  for (const inv of dues) {
    const formattedDate = formatDisplayDate(inv.workDate);
    if (inv.lines && inv.lines.length > 0) {
      for (const line of inv.lines) {
        const machineInfo = splitTractorAndImplement(
          line.equipmentNames,
          line.serviceName,
        );
        const qtyLabel =
          line.unit === "FIXED"
            ? "Fixed Job"
            : line.unit === "HOUR" && line.totalMinutes
              ? `${formatDurationLabel(line.totalMinutes)} (${line.quantity} Hrs)${
                  line.startTime && line.endTime
                    ? ` · ${formatTime12h(line.startTime)}–${formatTime12h(line.endTime)}${line.endsNextDay ? " Next Day" : ""}`
                    : ""
                }`
              : formatUnitLabel(line.unit, line.quantity);
        const rateLabel =
          line.unit === "FIXED"
            ? `₹${Math.round(line.ratePaise / 100).toLocaleString("en-IN")} Fixed`
            : `₹${Math.round(line.ratePaise / 100).toLocaleString("en-IN")} per ${unitShortName(line.unit)}`;
        options.push({
          key: `${inv.invoiceId}::${line.lineId}`,
          invoice: inv,
          line,
          invoiceId: inv.invoiceId,
          invoiceNumber: inv.invoiceNumber,
          jobId: inv.jobId,
          lineId: line.lineId,
          farmerId: inv.farmerId,
          farmerName: inv.farmerName,
          village: inv.village,
          serviceName: line.serviceName,
          tractorName: machineInfo.tractorName,
          implementName: machineInfo.implementName,
          machineryLabel: machineInfo.machineryLabel,
          workDate: inv.workDate,
          formattedDate,
          quantityLabel: qtyLabel,
          rateLabel,
          ratePaise: line.ratePaise,
          totalPaise: line.amountPaise,
          paidPaise: line.paidPaise,
          duePaise: line.duePaise,
          status: line.status,
          previousPayments: line.previousPayments ?? [],
        });
      }
    } else {
      const status: SelectedWorkOption["status"] =
        inv.duePaise === 0 ? "PAID" : inv.paidPaise > 0 ? "PARTIAL" : "UNPAID";
      const serviceName = inv.workDescription || `Bill #${inv.invoiceNumber}`;
      const machineInfo = splitTractorAndImplement(
        inv.machineryTools
          ? inv.machineryTools.split("+").map((s) => s.trim())
          : [],
        serviceName,
      );
      options.push({
        key: inv.invoiceId,
        invoice: inv,
        invoiceId: inv.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        jobId: inv.jobId,
        farmerId: inv.farmerId,
        farmerName: inv.farmerName,
        village: inv.village,
        serviceName,
        tractorName: machineInfo.tractorName,
        implementName: machineInfo.implementName,
        machineryLabel: inv.machineryTools || machineInfo.machineryLabel,
        workDate: inv.workDate,
        formattedDate,
        quantityLabel: inv.areaLabel || "Work Record",
        totalPaise: inv.totalPaise,
        paidPaise: inv.paidPaise,
        duePaise: inv.duePaise,
        status,
        previousPayments: inv.previousPayments ?? [],
      });
    }
  }
  return options;
}
