import { parseRupees, sumPaise } from "@kisan/domain";
import type { SelectedWorkOption } from "../services/payments";

export type EnteredAllocation = {
  work: SelectedWorkOption;
  amountPaise: number;
};

export function validatePaymentEntries(
  works: SelectedWorkOption[],
  rawAmounts: Record<string, string>,
  invoiceDueById: Record<string, number>,
) {
  const errors: Record<string, string> = {};
  const allocations: EnteredAllocation[] = [];

  for (const work of works) {
    const raw = rawAmounts[work.key]?.trim() ?? "";
    if (!raw) continue;
    let amountPaise: number;
    try {
      amountPaise = parseRupees(raw);
    } catch {
      errors[work.key] = "Enter a valid amount with up to two decimal places.";
      continue;
    }
    if (amountPaise === 0) continue;
    if (amountPaise > work.duePaise) {
      errors[work.key] = "Amount cannot exceed this work's pending balance.";
      continue;
    }
    allocations.push({ work, amountPaise });
  }

  const amountsByInvoice = new Map<string, number>();
  for (const allocation of allocations) {
    const id = allocation.work.invoiceId;
    amountsByInvoice.set(
      id,
      (amountsByInvoice.get(id) ?? 0) + allocation.amountPaise,
    );
  }
  for (const [invoiceId, amount] of amountsByInvoice) {
    if (amount <= (invoiceDueById[invoiceId] ?? 0)) continue;
    for (const allocation of allocations) {
      if (allocation.work.invoiceId === invoiceId) {
        errors[allocation.work.key] =
          "Combined amounts exceed this work bill's remaining balance.";
      }
    }
  }

  return {
    allocations,
    errors,
    totalPaise: sumPaise(allocations.map((entry) => entry.amountPaise)),
  };
}
