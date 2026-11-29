import {
  moneyPaiseSchema,
  type InvoiceLifecycle,
  type InvoiceStatus,
} from "@kisan/contracts";

export function deriveStatus(
  totalPaise: number,
  paidPaise: number,
  lifecycle: InvoiceLifecycle,
  adjustmentPaise = 0,
): InvoiceStatus {
  moneyPaiseSchema.parse(totalPaise);
  moneyPaiseSchema.parse(paidPaise);
  moneyPaiseSchema.parse(adjustmentPaise);
  const netTotal = Math.max(0, totalPaise - adjustmentPaise);
  if (paidPaise > netTotal)
    throw new RangeError("Paid amount exceeds net invoice total");
  if (lifecycle === "VOID") return "VOID";
  if (paidPaise === 0 && (netTotal > 0 || totalPaise === 0)) return "UNPAID";
  return paidPaise >= netTotal ? "PAID" : "PARTIAL";
}
