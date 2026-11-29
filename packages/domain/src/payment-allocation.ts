import type { Invoice, PaymentMethod } from "@kisan/contracts";
import { deriveStatus } from "./status";

// Split due across invoice lines, then across the equipment in each line.
// Integer remainders go to the final line/equipment for deterministic totals.
export function equipmentDue(
  invoice: Pick<Invoice, "lifecycle" | "duePaise" | "totalPaise" | "lines">,
  equipmentId: string,
) {
  if (invoice.lifecycle === "VOID" || invoice.duePaise === 0) return 0;
  const total = BigInt(invoice.totalPaise);
  let assigned = 0;
  let result = 0;
  invoice.lines.forEach((line, index) => {
    const lineDue =
      index === invoice.lines.length - 1
        ? invoice.duePaise - assigned
        : total === 0n
          ? 0
          : Number(
              (BigInt(invoice.duePaise) * BigInt(line.amountPaise)) / total,
            );
    assigned += lineDue;
    const ids = [...new Set(line.equipmentIds)].sort();
    if (!ids.length) return;
    const each = Math.floor(lineDue / ids.length);
    ids.forEach((id, position) => {
      if (id === equipmentId)
        result +=
          position === ids.length - 1
            ? lineDue - each * (ids.length - 1)
            : each;
    });
  });
  return result;
}

export type PendingInvoiceForAllocation = {
  invoiceId: string;
  invoiceNumber: string;
  workDate: string;
  duePaise: number;
};

export type PlannedAllocation = {
  invoiceId: string;
  invoiceNumber: string;
  allocatedPaise: number;
  remainingDuePaise: number;
  resultingStatus: "PAID" | "PARTIAL" | "UNPAID";
};

/**
 * Allocates a lump-sum farmer payment across outstanding invoices oldest-first.
 */
export function allocateFarmerPaymentOldestFirst(
  amountPaise: number,
  invoices: PendingInvoiceForAllocation[],
): PlannedAllocation[] {
  const ordered = [...invoices]
    .filter((inv) => inv.duePaise > 0)
    .sort(
      (a, b) =>
        a.workDate.localeCompare(b.workDate) ||
        a.invoiceNumber.localeCompare(b.invoiceNumber),
    );
  let remaining = Math.max(0, Math.round(amountPaise));
  return ordered.map((inv) => {
    const allocatedPaise = Math.min(remaining, inv.duePaise);
    remaining -= allocatedPaise;
    const remainingDuePaise = inv.duePaise - allocatedPaise;
    const resultingStatus: PlannedAllocation["resultingStatus"] =
      remainingDuePaise === 0
        ? "PAID"
        : allocatedPaise > 0
          ? "PARTIAL"
          : "UNPAID";
    return {
      invoiceId: inv.invoiceId,
      invoiceNumber: inv.invoiceNumber,
      allocatedPaise,
      remainingDuePaise,
      resultingStatus,
    };
  });
}

export type WorkPaymentRecordInput = {
  receiptId: string;
  reference?: string;
  paymentDate: string;
  createdAt: string;
  method: PaymentMethod;
  amountPaise: number;
  lineId?: string;
  serviceName?: string;
  status: "POSTED" | "REVERSED";
  note?: string;
  reversalReason?: string;
};

export type ComputedWorkPaymentEntry = {
  receiptId: string;
  reference?: string;
  paymentDate: string;
  createdAt: string;
  method: PaymentMethod;
  amountPaise: number;
  balanceAfterPaise: number;
  status: "POSTED" | "REVERSED";
  lineId?: string;
  serviceName?: string;
  note?: string;
  reversalReason?: string;
};

export type ComputedInvoiceLineBalance = {
  lineId: string;
  amountPaise: number;
  paidPaise: number;
  duePaise: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  previousPayments: ComputedWorkPaymentEntry[];
};

export function computeInvoiceLineBalances(
  invoice: {
    lifecycle: "ISSUED" | "VOID";
    totalPaise: number;
    adjustmentPaise?: number;
    paidPaise: number;
    duePaise: number;
    lines: { lineId: string; amountPaise: number }[];
  },
  records: WorkPaymentRecordInput[],
): {
  lines: ComputedInvoiceLineBalance[];
  hasUnattributedPayments: boolean;
  workPayments: ComputedWorkPaymentEntry[];
} {
  const sorted = [...records].sort(
    (a, b) =>
      a.paymentDate.localeCompare(b.paymentDate) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.receiptId.localeCompare(b.receiptId),
  );

  const isSingleLine = invoice.lines.length <= 1;
  const netInvoiceTotal = Math.max(
    0,
    invoice.totalPaise - (invoice.adjustmentPaise ?? 0),
  );

  // Build invoice/work-level chronological payment list
  let invCumulative = 0;
  const workPayments: ComputedWorkPaymentEntry[] = sorted.map((rec) => {
    if (rec.status === "POSTED") {
      invCumulative += rec.amountPaise;
    }
    return {
      ...rec,
      balanceAfterPaise:
        invoice.lifecycle === "VOID"
          ? 0
          : Math.max(0, netInvoiceTotal - invCumulative),
    };
  });

  const postedRecords = sorted.filter((r) => r.status === "POSTED");
  const explicitPaidByLine = new Map<string, number>();
  for (const r of postedRecords) {
    if (r.lineId) {
      explicitPaidByLine.set(
        r.lineId,
        (explicitPaidByLine.get(r.lineId) ?? 0) + r.amountPaise,
      );
    }
  }
  const sumExplicitPaid = Array.from(explicitPaidByLine.values()).reduce(
    (s, v) => s + v,
    0,
  );
  const hasUnattributedPayments =
    !isSingleLine && invoice.paidPaise > sumExplicitPaid;

  const lines: ComputedInvoiceLineBalance[] = invoice.lines.map((line) => {
    const matchingRecords = isSingleLine
      ? sorted
      : sorted.filter((r) => r.lineId === line.lineId);

    let lineCumulative = 0;
    const previousPayments: ComputedWorkPaymentEntry[] = matchingRecords.map(
      (rec) => {
        if (rec.status === "POSTED") {
          lineCumulative += rec.amountPaise;
        }
        return {
          ...rec,
          balanceAfterPaise:
            invoice.lifecycle === "VOID"
              ? 0
              : Math.max(0, line.amountPaise - lineCumulative),
        };
      },
    );

    const paidPaise = isSingleLine
      ? Math.min(line.amountPaise, invoice.paidPaise)
      : Math.min(line.amountPaise, explicitPaidByLine.get(line.lineId) ?? 0);

    const lineGrossRemaining = Math.max(0, line.amountPaise - paidPaise);
    const duePaise =
      invoice.lifecycle === "VOID"
        ? 0
        : isSingleLine
          ? Math.max(0, invoice.duePaise)
          : Math.min(lineGrossRemaining, Math.max(0, invoice.duePaise));

    const derived = deriveStatus(
      line.amountPaise,
      paidPaise,
      invoice.lifecycle,
      duePaise === 0 && paidPaise < line.amountPaise
        ? line.amountPaise - paidPaise
        : 0,
    );
    const status: ComputedInvoiceLineBalance["status"] =
      derived === "VOID" || duePaise === 0 ? "PAID" : derived;

    return {
      lineId: line.lineId,
      amountPaise: line.amountPaise,
      paidPaise,
      duePaise,
      status,
      previousPayments,
    };
  });

  return { lines, hasUnattributedPayments, workPayments };
}
