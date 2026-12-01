import type { RecentActivityItem } from "../views/components/DashboardSections";

function isBilledWork(item: RecentActivityItem) {
  return item.kind.toUpperCase().includes("WORK") && /bill/i.test(item.label);
}

function isAutomaticInvoiceEvent(item: RecentActivityItem) {
  const kind = item.kind.toUpperCase();
  return (
    (kind === "INVOICE_ISSUED" || kind === "INVOICE_GENERATED") &&
    (/^Completed work\s*&\s*bill\b/i.test(item.label) ||
      /^Bill\s+.+\s+issued\b/i.test(item.label))
  );
}

function farmerName(item: RecentActivityItem) {
  return item.farmerName
    ?.replace(/\s+\([^)]*\)$/, "")
    .trim()
    .toLowerCase();
}

export function activityHistoryRows(items: RecentActivityItem[]) {
  const billedWorks = items.filter(isBilledWork);
  return items.flatMap((item) => {
    if (!isAutomaticInvoiceEvent(item)) return [item];

    const linkedJobId = /^ACT-WORK-(.+)$/.exec(item.id)?.[1];
    const paired = billedWorks.some((work) =>
      linkedJobId
        ? work.entityId === linkedJobId || work.id === `job-${linkedJobId}`
        : work.date === item.date &&
          work.amountPaise === item.amountPaise &&
          farmerName(work) === farmerName(item),
    );
    if (paired) return [];

    // A standalone combined billing event still belongs in Work Records.
    if (/^Completed work\s*&\s*bill\b/i.test(item.label))
      return [{ ...item, kind: "WORK_COMPLETED" }];
    return [item];
  });
}
