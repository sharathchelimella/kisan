import type { Farmer } from "@kisan/contracts";
import type { DueItem } from "../services/payments";

export type FarmerBalance = {
  farmerId: string;
  name: string;
  mobile?: string;
  village: string;
  works: number;
  totalPaise: number;
  paidPaise: number;
  pendingPaise: number;
};

export function buildPaymentsOverview(farmers: Farmer[], dues: DueItem[]) {
  const balances = new Map<string, FarmerBalance>();
  for (const farmer of farmers) {
    balances.set(farmer.id, {
      farmerId: farmer.id,
      name: farmer.name,
      mobile: farmer.mobile,
      village: farmer.village,
      works: 0,
      totalPaise: 0,
      paidPaise: 0,
      pendingPaise: 0,
    });
  }

  let totalOutstandingPaise = 0;
  let unpaidWorks = 0;
  let partiallyPaidWorks = 0;
  for (const invoice of dues) {
    if (invoice.duePaise <= 0) continue;
    let balance = balances.get(invoice.farmerId);
    if (!balance) {
      balance = {
        farmerId: invoice.farmerId,
        name: invoice.farmerName,
        village: invoice.village,
        works: 0,
        totalPaise: 0,
        paidPaise: 0,
        pendingPaise: 0,
      };
      balances.set(invoice.farmerId, balance);
    }
    const linesWithDue =
      invoice.lines?.filter((line) => line.duePaise > 0) ?? [];
    const payableLines = linesWithDue.length ? linesWithDue : [null];
    const grossPaise = linesWithDue.reduce(
      (sum, line) => sum + line.amountPaise,
      0,
    );
    const appliedPaise = linesWithDue.reduce(
      (sum, line) => sum + line.paidPaise,
      0,
    );
    if (linesWithDue.length && grossPaise - appliedPaise >= invoice.duePaise) {
      const allLinePaidPaise = (invoice.lines ?? []).reduce(
        (sum, line) => sum + line.paidPaise,
        0,
      );
      const unapportionedCreditPaise = Math.max(
        0,
        invoice.paidPaise - allLinePaidPaise,
      );
      const reductionPaise = Math.max(
        0,
        grossPaise - appliedPaise - invoice.duePaise,
      );
      const creditForPayableWorksPaise = Math.min(
        reductionPaise,
        unapportionedCreditPaise,
      );
      // Historical bill-level credits lack a service ID. Count them once at
      // the farmer level, and treat any remaining reduction as an adjustment.
      balance.totalPaise +=
        grossPaise - (reductionPaise - creditForPayableWorksPaise);
      balance.paidPaise += appliedPaise + creditForPayableWorksPaise;
    } else {
      balance.totalPaise += invoice.totalPaise - (invoice.adjustmentPaise ?? 0);
      balance.paidPaise += invoice.paidPaise;
    }
    balance.pendingPaise += invoice.duePaise;
    totalOutstandingPaise += invoice.duePaise;
    balance.works += payableLines.length;
    for (const line of payableLines) {
      if ((line?.paidPaise ?? invoice.paidPaise) > 0) partiallyPaidWorks++;
      else unpaidWorks++;
    }
  }

  return {
    farmers: [...balances.values()].sort(
      (a, b) => b.pendingPaise - a.pendingPaise || a.name.localeCompare(b.name),
    ),
    totalOutstandingPaise,
    farmersWithDues: [...balances.values()].filter(
      (farmer) => farmer.pendingPaise > 0,
    ).length,
    unpaidWorks,
    partiallyPaidWorks,
  };
}
