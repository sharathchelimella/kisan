import {
  calculateEquipmentAnalytics,
  calculateFleetUtilization,
  equipmentImagePath,
  type Equipment,
  type Job,
  type PricingUnit,
  type Report,
  type ReportQuery,
  type PaymentMethod,
} from "@kisan/contracts";
import { deriveStatus } from "./status";

export type ReportLine = {
  lineId?: string;
  serviceId: string;
  serviceName: string;
  amountPaise: number;
  equipmentIds: string[];
  operatingHours?: string;
  unit?: PricingUnit;
  quantity?: string;
};
export type ReportJob = {
  id: string;
  farmerId: string;
  workDate: string;
  village?: string;
  state?: Job["state"];
  invoiceId?: string | null;
  lines: ReportLine[];
};
export type ReportInvoice = {
  id: string;
  jobId?: string;
  workDate?: string;
  farmerId: string;
  issuedDate: string;
  village?: string;
  lifecycle: "ISSUED" | "VOID";
  totalPaise: number;
  adjustmentPaise?: number;
  lines: ReportLine[];
};
export type ReportReceipt = {
  id: string;
  invoiceId?: string;
  farmerId: string;
  paymentDate: string;
  createdDate: string;
  amountPaise: number;
  method: PaymentMethod;
  status: "POSTED" | "REVERSED";
  reversedDate?: string;
  allocations?: { invoiceId: string; lineId?: string; amountPaise: number }[];
};
export type ReportSource = {
  businessName?: string;
  jobs: ReportJob[];
  invoices: ReportInvoice[];
  receipts: ReportReceipt[];
  equipmentNames?: Record<string, string>;
  equipment?: Equipment[];
  farmerVillages?: Record<string, string>;
  farmerNames?: Record<string, string>;
  activeFarmerIds?: string[];
};

const sum = (numbers: number[]) =>
  numbers.reduce((total, number) => total + number, 0);
function split(amount: number, weights: number[]) {
  const total = sum(weights);
  let assigned = 0;
  return weights.map((weight, index) => {
    const share =
      index === weights.length - 1
        ? amount - assigned
        : total
          ? Number((BigInt(amount) * BigInt(weight)) / BigInt(total))
          : 0;
    assigned += share;
    return share;
  });
}
export function lineShares(amount: number, lines: ReportLine[]) {
  return split(
    amount,
    lines.map((line) => line.amountPaise),
  );
}
export function equipmentShare(
  amount: number,
  lines: ReportLine[],
  equipmentId: string,
) {
  return sum(
    lines.map((line, index) => {
      const ids = [...new Set(line.equipmentIds)].sort();
      if (!ids.includes(equipmentId)) return 0;
      return lineShares(amount, lines)[index];
    }),
  );
}
function lineMatchesFilters(
  line: ReportLine,
  query: Pick<
    ReportQuery,
    "serviceId" | "equipmentId" | "tractorId" | "implementId"
  >,
) {
  if (query.serviceId && line.serviceId !== query.serviceId) return false;
  if (query.equipmentId && !line.equipmentIds.includes(query.equipmentId))
    return false;
  if (query.tractorId && !line.equipmentIds.includes(query.tractorId))
    return false;
  if (query.implementId && !line.equipmentIds.includes(query.implementId))
    return false;
  return true;
}
function selectedAmount(
  amount: number,
  lines: ReportLine[],
  query: Pick<
    ReportQuery,
    "serviceId" | "equipmentId" | "tractorId" | "implementId"
  >,
) {
  const shares = lineShares(amount, lines);
  return sum(
    lines.map((line, index) => {
      if (!lineMatchesFilters(line, query)) return 0;
      return query.equipmentId
        ? equipmentShare(shares[index], [line], query.equipmentId)
        : shares[index];
    }),
  );
}
function normalizeText(value?: string) {
  return value?.trim().toLocaleLowerCase("en-IN") ?? "";
}
function bucket(date: string, groupBy: ReportQuery["groupBy"]) {
  if (groupBy === "day") return date;
  if (groupBy === "year") return `${date.slice(0, 4)}-01-01`;
  if (groupBy === "month") return `${date.slice(0, 7)}-01`;
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function buckets(query: ReportQuery) {
  const result: string[] = [];
  const cursor = new Date(`${query.from}T00:00:00Z`);
  const end = new Date(`${query.to}T00:00:00Z`);
  if (query.groupBy === "month") cursor.setUTCDate(1);
  if (query.groupBy === "year") {
    cursor.setUTCMonth(0);
    cursor.setUTCDate(1);
  }
  for (
    ;
    cursor <= end;
    query.groupBy === "month" || query.groupBy === "year"
      ? query.groupBy === "year"
        ? cursor.setUTCFullYear(cursor.getUTCFullYear() + 1)
        : cursor.setUTCMonth(cursor.getUTCMonth() + 1)
      : cursor.setUTCDate(
          cursor.getUTCDate() + (query.groupBy === "week" ? 7 : 1),
        )
  ) {
    const key = bucket(cursor.toISOString().slice(0, 10), query.groupBy);
    if (!result.includes(key)) result.push(key);
  }
  return result;
}
export function aggregateReport(
  query: ReportQuery,
  source: ReportSource,
): Report {
  const invoiceMap = new Map(
    source.invoices.map((invoice) => [invoice.id, invoice]),
  );
  const villageFilter = normalizeText(query.village);
  const matchesVillage = (village: string | undefined, farmerId: string) => {
    if (!villageFilter) return true;
    const candidate = normalizeText(
      village ?? source.farmerVillages?.[farmerId],
    );
    return candidate === villageFilter;
  };
  const matchingJobs = source.jobs.filter((job) => {
    if (query.farmerId && job.farmerId !== query.farmerId) return false;
    if (!matchesVillage(job.village, job.farmerId)) return false;
    if (job.workDate < query.from || job.workDate > query.to) return false;
    if (query.workStatus) {
      if (job.state && job.state !== query.workStatus) return false;
    } else if (
      job.state &&
      job.state !== "COMPLETED" &&
      job.state !== "BILLED"
    ) {
      return false;
    }
    return true;
  });
  const workRows = matchingJobs.flatMap((job) =>
    job.lines
      .filter((line) => lineMatchesFilters(line, query))
      .map((line) => ({
        job,
        line,
        amount: query.equipmentId
          ? equipmentShare(line.amountPaise, [line], query.equipmentId)
          : line.amountPaise,
      })),
  );
  const asOfReceipts = source.receipts.filter(
    (receipt) =>
      receipt.paymentDate <= query.asOf &&
      receipt.createdDate <= query.asOf &&
      (receipt.status === "POSTED" ||
        (receipt.status === "REVERSED" &&
          receipt.reversedDate &&
          receipt.reversedDate > query.asOf)),
  );
  const issuedInvoices = source.invoices.filter(
    (invoice) =>
      invoice.lifecycle === "ISSUED" &&
      (!query.farmerId || invoice.farmerId === query.farmerId) &&
      matchesVillage(invoice.village, invoice.farmerId),
  );
  const asOfInvoiceInfo = new Map<
    string,
    {
      due: number;
      derivedStatus: ReturnType<typeof deriveStatus>;
      lineDues: number[];
    }
  >();
  const receiptAllocationsFor = (receipt: ReportReceipt) =>
    receipt.allocations && receipt.allocations.length > 0
      ? receipt.allocations
      : receipt.invoiceId
        ? [{ invoiceId: receipt.invoiceId, amountPaise: receipt.amountPaise }]
        : [];
  const paidByInvoiceAsOf = new Map<string, number>();
  const explicitLinePaidAsOf = new Map<string, Map<string, number>>();
  for (const r of asOfReceipts) {
    for (const alloc of receiptAllocationsFor(r)) {
      paidByInvoiceAsOf.set(
        alloc.invoiceId,
        (paidByInvoiceAsOf.get(alloc.invoiceId) ?? 0) + alloc.amountPaise,
      );
      if (alloc.lineId) {
        const lineMap =
          explicitLinePaidAsOf.get(alloc.invoiceId) ??
          new Map<string, number>();
        lineMap.set(
          alloc.lineId,
          (lineMap.get(alloc.lineId) ?? 0) + alloc.amountPaise,
        );
        explicitLinePaidAsOf.set(alloc.invoiceId, lineMap);
      }
    }
  }
  for (const invoice of source.invoices) {
    const netTotal = Math.max(
      0,
      invoice.totalPaise - (invoice.adjustmentPaise ?? 0),
    );
    const paid = paidByInvoiceAsOf.get(invoice.id) ?? 0;
    const boundedPaid = Math.min(netTotal, Math.max(0, paid));
    const due =
      invoice.lifecycle === "VOID" ? 0 : Math.max(0, netTotal - boundedPaid);
    const linePaidMap = explicitLinePaidAsOf.get(invoice.id);
    let lineDues: number[];
    if (invoice.lifecycle === "VOID" || due === 0) {
      lineDues = invoice.lines.map(() => 0);
    } else if (linePaidMap && linePaidMap.size > 0) {
      const rawRem = invoice.lines.map((line) =>
        Math.max(
          0,
          line.amountPaise -
            (line.lineId ? (linePaidMap.get(line.lineId) ?? 0) : 0),
        ),
      );
      const matchedExplicitSum = sum(
        invoice.lines.map((line) =>
          line.lineId ? (linePaidMap.get(line.lineId) ?? 0) : 0,
        ),
      );
      const unattributed = Math.max(
        0,
        boundedPaid + (invoice.adjustmentPaise ?? 0) - matchedExplicitSum,
      );
      if (unattributed === 0 && sum(rawRem) === due) {
        lineDues = rawRem;
      } else {
        const unattributedSplit = split(unattributed, rawRem);
        lineDues = rawRem.map((rem, idx) =>
          Math.max(0, rem - unattributedSplit[idx]),
        );
      }
    } else {
      lineDues = lineShares(due, invoice.lines);
    }
    asOfInvoiceInfo.set(invoice.id, {
      due,
      derivedStatus: deriveStatus(
        invoice.totalPaise,
        boundedPaid,
        invoice.lifecycle,
        invoice.adjustmentPaise ?? 0,
      ),
      lineDues,
    });
  }
  const invoiceMatchesStatus = (invoice: ReportInvoice) => {
    if (!query.invoiceStatus) return invoice.lifecycle === "ISSUED";
    const info = asOfInvoiceInfo.get(invoice.id);
    return info?.derivedStatus === query.invoiceStatus;
  };
  const selectedInvoiceDueAmount = (
    invoice: ReportInvoice,
    due: number,
    q: Pick<
      ReportQuery,
      "serviceId" | "equipmentId" | "tractorId" | "implementId"
    >,
  ) => {
    const info = asOfInvoiceInfo.get(invoice.id);
    if (!info) return selectedAmount(due, invoice.lines, q);
    return sum(
      invoice.lines.map((line, idx) => {
        if (!lineMatchesFilters(line, q)) return 0;
        const lDue = info.lineDues[idx] ?? 0;
        return q.equipmentId
          ? equipmentShare(lDue, [line], q.equipmentId)
          : lDue;
      }),
    );
  };

  const validReceipts = source.receipts.filter((receipt) => {
    if (
      receipt.status !== "POSTED" ||
      receipt.paymentDate < query.from ||
      receipt.paymentDate > query.to
    )
      return false;
    if (query.farmerId && receipt.farmerId !== query.farmerId) return false;
    if (query.paymentMethod && receipt.method !== query.paymentMethod)
      return false;
    const allocs = receiptAllocationsFor(receipt);
    const villageCandidate = allocs[0]
      ? invoiceMap.get(allocs[0].invoiceId)?.village
      : undefined;
    return matchesVillage(villageCandidate, receipt.farmerId);
  });
  const receiptRows = validReceipts
    .flatMap((receipt) =>
      receiptAllocationsFor(receipt).map((alloc) => {
        const invoice = invoiceMap.get(alloc.invoiceId);
        if (!invoice || !invoiceMatchesStatus(invoice))
          return { receipt, invoice, amount: 0 };
        const targetedLine = alloc.lineId
          ? invoice.lines.find((l) => l.lineId === alloc.lineId)
          : undefined;
        const amount = targetedLine
          ? selectedAmount(alloc.amountPaise, [targetedLine], query)
          : selectedAmount(alloc.amountPaise, invoice.lines, query);
        return { receipt, invoice, amount };
      }),
    )
    .filter((row) => row.amount > 0);
  const dueRows = issuedInvoices
    .filter(
      (invoice) =>
        invoice.issuedDate <= query.asOf && invoiceMatchesStatus(invoice),
    )
    .map((invoice) => {
      const due = asOfInvoiceInfo.get(invoice.id)?.due ?? 0;
      const amount = selectedInvoiceDueAmount(invoice, due, query);
      return { invoice, due, amount };
    })
    .filter((row) => row.amount > 0);

  const series = buckets(query).map((date) => ({
    date,
    workValuePaise: sum(
      workRows
        .filter((row) => bucket(row.job.workDate, query.groupBy) === date)
        .map((row) => row.amount),
    ),
    collectionsPaise: sum(
      receiptRows
        .filter(
          (row) => bucket(row.receipt.paymentDate, query.groupBy) === date,
        )
        .map((row) => row.amount),
    ),
  }));
  const serviceIds = [...new Set(workRows.map((row) => row.line.serviceId))];
  const services = serviceIds.map((serviceId) => {
    const rows = workRows.filter((row) => row.line.serviceId === serviceId);
    return {
      serviceId,
      serviceName: rows[0].line.serviceName,
      workValuePaise: sum(rows.map((row) => row.amount)),
      estimatedOutstandingPaise: sum(
        dueRows.map((row) =>
          selectedInvoiceDueAmount(row.invoice, row.due, {
            ...query,
            serviceId,
          }),
        ),
      ),
      workCount: new Set(rows.map((row) => row.job.id)).size,
      serviceAcres: sum(
        rows
          .filter((row) => row.line.unit === "ACRE")
          .map((row) => Number(row.line.quantity ?? 0)),
      ),
      billableHours: sum(
        rows
          .filter((row) => row.line.unit === "HOUR")
          .map((row) => Number(row.line.quantity ?? 0)),
      ),
      trips: sum(
        rows
          .filter((row) => row.line.unit === "TRIP")
          .map((row) => Number(row.line.quantity ?? 0)),
      ),
    };
  });

  const catalogById = new Map(
    (source.equipment ?? []).map((item) => [item.id, item]),
  );
  const discoveredIds = [
    ...new Set([
      ...(source.equipment ?? []).map((item) => item.id),
      ...workRows.flatMap((row) => row.line.equipmentIds),
      ...receiptRows.flatMap(
        (row) =>
          row.invoice?.lines
            .filter(
              (line) => !query.serviceId || line.serviceId === query.serviceId,
            )
            .flatMap((line) => line.equipmentIds) ?? [],
      ),
      ...dueRows.flatMap((row) =>
        row.invoice.lines
          .filter(
            (line) => !query.serviceId || line.serviceId === query.serviceId,
          )
          .flatMap((line) => line.equipmentIds),
      ),
    ]),
  ];
  const syntheticEquipment: Equipment[] = discoveredIds.map((id) => {
    const found = catalogById.get(id);
    if (found) return found;
    return {
      id,
      name: source.equipmentNames?.[id] ?? id,
      kind: "CUSTOM",
      active: true,
    };
  });
  const syntheticJobs: Job[] = matchingJobs
    .map((job): Job | null => {
      const lines = job.lines.filter((line) => lineMatchesFilters(line, query));
      if (!lines.length) return null;
      return {
        id: job.id,
        farmerId: job.farmerId,
        workDate: job.workDate,
        village: job.village ?? source.farmerVillages?.[job.farmerId] ?? "—",
        state: job.state ?? "COMPLETED",
        invoiceId: job.invoiceId ?? null,
        totalPaise: sum(lines.map((line) => line.amountPaise)),
        createdAt: `${job.workDate}T00:00:00.000Z`,
        updatedAt: `${job.workDate}T00:00:00.000Z`,
        lines: lines.map((line, index) => ({
          lineId: `${job.id}-l-${index}`,
          serviceId: line.serviceId,
          serviceNameSnapshot: line.serviceName,
          equipmentIds: line.equipmentIds,
          unit: line.unit ?? "FIXED",
          quantity: line.quantity ?? "1",
          ...(line.operatingHours !== undefined && {
            operatingHours: line.operatingHours,
          }),
          pricingMode: "DEFAULT_RATE" as const,
          defaultRateSnapshotPaise: line.amountPaise,
          totalPaise: line.amountPaise,
        })),
      };
    })
    .filter((item): item is Job => item !== null);
  const analytics = calculateEquipmentAnalytics(
    syntheticEquipment,
    syntheticJobs,
    query.from,
    query.to,
  );
  const fleet = calculateFleetUtilization(
    source.equipment ?? syntheticEquipment,
    analytics.byId,
  );

  const equipment = discoveredIds
    .filter((id) => {
      if (query.equipmentId && id !== query.equipmentId) return false;
      if (query.tractorId && query.implementId) {
        return id === query.tractorId || id === query.implementId;
      }
      if (query.tractorId && id !== query.tractorId) return false;
      if (query.implementId && id !== query.implementId) return false;
      return true;
    })
    .map((equipmentId) => {
      const asset = catalogById.get(equipmentId);
      const eqWork = analytics.byId[equipmentId];
      const name =
        asset?.name ?? source.equipmentNames?.[equipmentId] ?? undefined;
      return {
        equipmentId,
        equipmentName: name,
        ...(asset && {
          kind: asset.kind,
          active: asset.active,
          status: asset.status ?? (asset.active ? "ACTIVE" : "INACTIVE"),
          image: equipmentImagePath(asset.kind, asset.photoDataUrl),
          isOwnerPhoto: Boolean(asset.photoDataUrl),
        }),
        ...(eqWork && {
          completedJobs: eqWork.completedJobs,
          operatingHours: Math.round(eqWork.operatingHours * 10) / 10,
          operatingHoursComplete: eqWork.operatingHoursComplete,
          availableHours: eqWork.availableHours,
          utilizationPct: eqWork.utilizationPct,
          serviceAcres: Math.round(eqWork.serviceAcres * 10) / 10,
          trips: Math.round(eqWork.trips * 10) / 10,
          associatedWorkPaise: eqWork.associatedWorkPaise,
          trend: eqWork.trend,
          partners: eqWork.partners.map((p) => ({
            ...p,
            equipmentName:
              catalogById.get(p.equipmentId)?.name ??
              source.equipmentNames?.[p.equipmentId],
            kind: catalogById.get(p.equipmentId)?.kind,
          })),
        }),
        workValuePaise: eqWork?.associatedWorkPaise ?? 0,
        collectionsPaise: sum(
          receiptRows.map((row) =>
            row.invoice
              ? selectedAmount(row.amount, row.invoice.lines, {
                  serviceId: query.serviceId,
                  equipmentId,
                })
              : 0,
          ),
        ),
        estimatedOutstandingPaise: sum(
          dueRows.map((row) =>
            selectedInvoiceDueAmount(row.invoice, row.due, {
              serviceId: query.serviceId,
              equipmentId,
            }),
          ),
        ),
      };
    });
  const methods: PaymentMethod[] = ["CASH", "UPI", "BANK", "OTHER"];
  const collectionsByMethod = methods.map((method) => ({
    method,
    collectionsPaise: sum(
      receiptRows
        .filter((row) => row.receipt.method === method)
        .map((row) => row.amount),
    ),
  }));
  const workCount = new Set(workRows.map((row) => row.job.id)).size;
  const activeFarmerIds = new Set<string>([
    ...workRows.map((row) => row.job.farmerId),
    ...receiptRows.map((row) => row.receipt.farmerId),
  ]);
  const paymentDurations = receiptRows
    .map((row) => {
      if (!row.invoice) return null;
      const diff = Math.round(
        (Date.parse(row.receipt.paymentDate) -
          Date.parse(row.invoice.issuedDate)) /
          86_400_000,
      );
      return Number.isFinite(diff) ? Math.max(0, diff) : null;
    })
    .filter((value): value is number => value !== null);
  const avgPaymentDays = paymentDurations.length
    ? Math.round(
        (paymentDurations.reduce((a, b) => a + b, 0) /
          paymentDurations.length) *
          10,
      ) / 10
    : undefined;
  const workValuePaise = sum(workRows.map((row) => row.amount));
  const collectionsPaise = sum(receiptRows.map((row) => row.amount));
  const outstandingPaise = sum(dueRows.map((row) => row.amount));
  const collectionDenominator =
    workValuePaise || collectionsPaise + outstandingPaise;
  const collectedPct =
    collectionDenominator > 0
      ? Math.round((collectionsPaise / collectionDenominator) * 1000) / 10
      : undefined;
  const pendingPct =
    collectionDenominator > 0
      ? Math.round(
          (100 -
            Math.min(100, (collectionsPaise / collectionDenominator) * 100)) *
            10,
        ) / 10
      : undefined;

  // Farmer-wise financial breakdown under active filters
  const farmerIds = new Set<string>([
    ...workRows.map((r) => r.job.farmerId),
    ...receiptRows.map((r) => r.receipt.farmerId),
    ...dueRows.map((r) => r.invoice.farmerId),
  ]);
  const farmers = [...farmerIds]
    .filter(Boolean)
    .map((fId) => {
      const fWorkRows = workRows.filter((r) => r.job.farmerId === fId);
      const fReceiptRows = receiptRows.filter(
        (r) => r.receipt.farmerId === fId,
      );
      const fDueRows = dueRows.filter((r) => r.invoice.farmerId === fId);
      return {
        farmerId: fId,
        farmerName: source.farmerNames?.[fId] ?? fId,
        village: source.farmerVillages?.[fId],
        completedJobs: new Set(fWorkRows.map((r) => r.job.id)).size,
        workValuePaise: sum(fWorkRows.map((r) => r.amount)),
        collectionsPaise: sum(fReceiptRows.map((r) => r.amount)),
        outstandingPaise: sum(fDueRows.map((r) => r.amount)),
      };
    })
    .sort(
      (a, b) =>
        b.workValuePaise - a.workValuePaise ||
        b.outstandingPaise - a.outstandingPaise,
    );

  const workRecords = workRows
    .map(({ job, line, amount }) => ({
      jobId: job.id,
      farmerId: job.farmerId,
      farmerName: source.farmerNames?.[job.farmerId] ?? job.farmerId,
      village: job.village ?? source.farmerVillages?.[job.farmerId] ?? "",
      workDate: job.workDate,
      serviceId: line.serviceId,
      serviceName: line.serviceName,
      equipmentNames: [...new Set(line.equipmentIds)].map(
        (id) => source.equipmentNames?.[id] ?? id,
      ),
      unit: line.unit ?? "FIXED",
      quantity: line.quantity ?? "1",
      ...(line.operatingHours !== undefined && {
        operatingHours: Number(line.operatingHours),
      }),
      amountPaise: amount,
      ...(job.invoiceId && { invoiceId: job.invoiceId }),
    }))
    .sort((a, b) => b.workDate.localeCompare(a.workDate));
  const villageNames = [
    ...new Set(workRecords.map((row) => row.village).filter(Boolean)),
  ];
  const villages = villageNames
    .map((village) => {
      const records = workRecords.filter((row) => row.village === village);
      const jobs = new Set(records.map((row) => row.jobId));
      const value = sum(records.map((row) => row.amountPaise));
      return {
        village,
        activeFarmers: new Set(
          (
            source.activeFarmerIds ?? [
              ...new Set(records.map((row) => row.farmerId)),
            ]
          ).filter(
            (id) =>
              (!query.farmerId || id === query.farmerId) &&
              source.farmerVillages?.[id] === village,
          ),
        ).size,
        completedJobs: jobs.size,
        workValuePaise: value,
        avgWorkValuePaise: jobs.size ? Math.round(value / jobs.size) : 0,
      };
    })
    .sort((a, b) => b.workValuePaise - a.workValuePaise);

  const cohort = issuedInvoices.filter(
    (invoice) =>
      invoice.issuedDate >= query.from &&
      invoice.issuedDate <= query.to &&
      invoice.issuedDate <= query.asOf &&
      invoiceMatchesStatus(invoice),
  );
  const cohortIds = new Set(cohort.map((invoice) => invoice.id));
  const cohortBilled = sum(
    cohort.map((invoice) =>
      selectedAmount(
        Math.max(0, invoice.totalPaise - (invoice.adjustmentPaise ?? 0)),
        invoice.lines,
        query,
      ),
    ),
  );
  const cohortDues = dueRows.filter((row) => cohortIds.has(row.invoice.id));
  const cohortOutstanding = sum(cohortDues.map((row) => row.amount));
  const cohortCollected = Math.max(0, cohortBilled - cohortOutstanding);
  const ageGroups = [
    { label: "0–30 days", min: 0, max: 30 },
    { label: "31–60 days", min: 31, max: 60 },
    { label: "61–90 days", min: 61, max: 90 },
    { label: "Above 90 days", min: 91, max: Infinity },
  ];
  const aging = ageGroups.map((group) => {
    const rows = cohortDues.filter(({ invoice }) => {
      const days = Math.max(
        0,
        Math.floor(
          (Date.parse(query.asOf) - Date.parse(invoice.issuedDate)) /
            86_400_000,
        ),
      );
      return days >= group.min && days <= group.max;
    });
    return {
      label: group.label,
      count: rows.length,
      amountPaise: sum(rows.map((row) => row.amount)),
    };
  });
  const outstandingFarmerIds = [
    ...new Set(cohortDues.map((row) => row.invoice.farmerId).filter(Boolean)),
  ];
  const outstandingFarmers = outstandingFarmerIds
    .map((farmerId) => {
      const rows = cohortDues.filter(
        (row) => row.invoice.farmerId === farmerId,
      );
      return {
        farmerId,
        farmerName: source.farmerNames?.[farmerId] ?? farmerId,
        village:
          source.farmerVillages?.[farmerId] ?? rows[0]?.invoice.village ?? "",
        outstandingWorks: new Set(
          rows.map((row) => row.invoice.jobId ?? row.invoice.id),
        ).size,
        oldestOutstandingWork: rows
          .map((row) => row.invoice.workDate ?? row.invoice.issuedDate)
          .sort()[0],
        pendingPaise: sum(rows.map((row) => row.amount)),
      };
    })
    .sort((a, b) => b.pendingPaise - a.pendingPaise);
  let weightedDays = 0;
  let weightedPaise = 0;
  for (const receipt of asOfReceipts) {
    for (const alloc of receiptAllocationsFor(receipt)) {
      const invoice = invoiceMap.get(alloc.invoiceId);
      if (!invoice || !cohortIds.has(invoice.id)) continue;
      const line = alloc.lineId
        ? invoice.lines.find((item) => item.lineId === alloc.lineId)
        : undefined;
      const amount = selectedAmount(
        alloc.amountPaise,
        line ? [line] : invoice.lines,
        query,
      );
      if (!amount) continue;
      const days = Math.max(
        0,
        Math.round(
          (Date.parse(receipt.paymentDate) - Date.parse(invoice.issuedDate)) /
            86_400_000,
        ),
      );
      weightedDays += amount * days;
      weightedPaise += amount;
    }
  }

  return {
    businessName: source.businessName ?? "Kisan Machinery Manager",
    query,
    summary: {
      workValuePaise,
      collectionsPaise,
      outstandingPaise,
      workCount,
    },
    analytics: {
      activeFarmerCount: activeFarmerIds.size,
      ...(fleet.utilizationPct !== undefined && {
        fleetUtilizationPct: fleet.utilizationPct,
      }),
      totalOperatingHours: analytics.businessOperatingHours,
      totalAvailableHours: fleet.availableHours,
      configuredEquipmentCount: fleet.configuredCount,
      ...(avgPaymentDays !== undefined && { avgPaymentDays }),
      ...(collectedPct !== undefined && { collectedPct }),
      ...(pendingPct !== undefined && { pendingPct }),
    },
    series,
    services,
    equipment,
    farmers,
    collectionsByMethod,
    workRecords,
    villages,
    collectionAnalysis: {
      billedPaise: cohortBilled,
      collectedPaise: cohortCollected,
      outstandingPaise: cohortOutstanding,
      ...(cohortBilled > 0 && {
        collectionRatePct:
          Math.round((cohortCollected / cohortBilled) * 1000) / 10,
      }),
      ...(weightedPaise > 0 && {
        weightedAvgPaymentDays:
          Math.round((weightedDays / weightedPaise) * 10) / 10,
      }),
      farmersWithOutstanding: outstandingFarmers.length,
      aging,
      farmers: outstandingFarmers,
    },
  };
}
