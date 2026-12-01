import {
  calculateEquipmentAnalytics,
  calculateFleetUtilization,
  equipmentImagePath,
  type Dashboard,
  type Equipment,
  type Invoice,
  type Job,
  type Receipt,
  type RecentActivityItem,
} from "@kisan/contracts";

export type DashboardFarmerInput = {
  id: string;
  name: string;
  village: string;
  archivedAt?: string;
  createdAt?: string;
};

export type DashboardEquipmentInput = Equipment & {
  createdAt?: string;
  updatedAt?: string;
};

export type DashboardSource = {
  farmers: DashboardFarmerInput[];
  equipment: DashboardEquipmentInput[];
  jobs: Job[];
  invoices: Invoice[];
  receipts: Receipt[];
};

const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);

export function istDateString(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return typeof input === "string" ? input.slice(0, 10) : "";
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function monthBuckets(endDate: string, count: number) {
  const [y, m] = endDate.slice(0, 7).split("-").map(Number);
  const result: { key: string; label: string }[] = [];
  const multiYear = count > 12;
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - offset, 1));
    const key = d.toISOString().slice(0, 7);
    const shortMonth = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      timeZone: "UTC",
    }).format(d);
    const label = multiYear
      ? `${shortMonth} '${String(d.getUTCFullYear()).slice(-2)}`
      : shortMonth;
    result.push({ key, label });
  }
  return result;
}

function previousWindow(from: string, to: string): [string, string] {
  const startMs = Date.parse(`${from}T00:00:00Z`);
  const endMs = Date.parse(`${to}T00:00:00Z`);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  const prevEnd = new Date(startMs - 86_400_000);
  const prevStart = new Date(startMs - spanDays * 86_400_000);
  return [
    prevStart.toISOString().slice(0, 10),
    prevEnd.toISOString().slice(0, 10),
  ];
}

function growthPct(current: number, previous: number): number | undefined {
  if (previous <= 0) return undefined;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computeDashboardMetrics(
  period: Pick<Dashboard, "from" | "to" | "asOf">,
  source: DashboardSource,
): Dashboard {
  const { from, to, asOf } = period;
  const activeFarmers = source.farmers.filter((f) => !f.archivedAt);
  const farmerById = new Map(source.farmers.map((f) => [f.id, f]));

  const completedJobs = source.jobs.filter(
    (job) => job.state === "COMPLETED" || job.state === "BILLED",
  );
  const periodJobs = completedJobs.filter(
    (job) => job.workDate >= from && job.workDate <= to,
  );
  const workValuePaise = sum(periodJobs.map((job) => job.totalPaise));
  const completedJobCount = periodJobs.length;

  const postedReceipts = source.receipts.filter(
    (receipt) => receipt.status === "POSTED",
  );
  const periodReceipts = postedReceipts.filter(
    (receipt) => receipt.paymentDate >= from && receipt.paymentDate <= to,
  );
  const collectionsPaise = sum(periodReceipts.map((r) => r.amountPaise));

  const issuedInvoices = source.invoices.filter(
    (invoice) => invoice.lifecycle === "ISSUED",
  );

  const asOfEndIso = `${asOf}T18:29:59.999Z`;
  const asOfValidReceipts = source.receipts.filter((receipt) => {
    const createdDate = istDateString(receipt.createdAt);
    if (receipt.paymentDate > asOf || createdDate > asOf) return false;
    if (receipt.status === "POSTED") return true;
    return Boolean(
      receipt.status === "REVERSED" &&
      receipt.reversedAt &&
      receipt.reversedAt > asOfEndIso,
    );
  });

  const paidByInvoiceAsOf = new Map<string, number>();
  for (const r of asOfValidReceipts) {
    if (r.allocations && r.allocations.length > 0) {
      for (const alloc of r.allocations) {
        paidByInvoiceAsOf.set(
          alloc.invoiceId,
          (paidByInvoiceAsOf.get(alloc.invoiceId) ?? 0) + alloc.amountPaise,
        );
      }
    } else if (r.invoiceId) {
      paidByInvoiceAsOf.set(
        r.invoiceId,
        (paidByInvoiceAsOf.get(r.invoiceId) ?? 0) + r.amountPaise,
      );
    }
  }

  const asOfInvoices = issuedInvoices.filter(
    (inv) => istDateString(inv.issuedAt) <= asOf,
  );
  let outstandingPaise = 0;
  const farmerPendingMap = new Map<
    string,
    {
      farmerId: string;
      farmerName: string;
      village: string;
      services: Set<string>;
      pendingBillsCount: number;
      unpaidJobIds: Set<string>;
      totalPaise: number;
      paidPaise: number;
      pendingPaise: number;
    }
  >();

  for (const inv of asOfInvoices) {
    const netTotal = Math.max(0, inv.totalPaise - (inv.adjustmentPaise ?? 0));
    const paid = Math.min(
      netTotal,
      Math.max(0, paidByInvoiceAsOf.get(inv.id) ?? 0),
    );
    const due = Math.max(0, netTotal - paid);
    outstandingPaise += due;
    if (due > 0 && inv.farmerId) {
      const farmer = farmerById.get(inv.farmerId);
      const entry = farmerPendingMap.get(inv.farmerId) ?? {
        farmerId: inv.farmerId,
        farmerName: farmer?.name ?? inv.farmerSnapshot.name,
        village: farmer?.village ?? inv.farmerSnapshot.village,
        services: new Set<string>(),
        pendingBillsCount: 0,
        unpaidJobIds: new Set<string>(),
        totalPaise: 0,
        paidPaise: 0,
        pendingPaise: 0,
      };
      entry.pendingBillsCount += 1;
      entry.unpaidJobIds.add(inv.jobId);
      entry.totalPaise += netTotal;
      entry.paidPaise += paid;
      entry.pendingPaise += due;
      for (const line of inv.lines) {
        if (line.serviceName) entry.services.add(line.serviceName);
      }
      farmerPendingMap.set(inv.farmerId, entry);
    }
  }

  const pendingPaymentsTopFarmers = [...farmerPendingMap.values()]
    .filter((entry) => entry.pendingPaise > 0)
    .sort((a, b) => b.pendingPaise - a.pendingPaise)
    .slice(0, 6)
    .map((entry) => {
      const workNames = [...entry.services].slice(0, 2).join(", ");
      return {
        farmerId: entry.farmerId,
        farmerName: entry.farmerName,
        village: entry.village,
        pendingBillsCount: entry.pendingBillsCount,
        unpaidWorksCount: entry.unpaidJobIds.size,
        works:
          entry.pendingBillsCount === 1
            ? workNames || "1 Pending Bill"
            : `${entry.pendingBillsCount} Bills${workNames ? ` · ${workNames}` : ""}`,
        totalPaise: entry.totalPaise,
        paidPaise: entry.paidPaise,
        pendingPaise: entry.pendingPaise,
      };
    });

  // Dynamic equipment utilization for registered active equipment
  const activeEquipment = source.equipment.filter((eq) => eq.active);
  const equipmentAnalytics = calculateEquipmentAnalytics(
    activeEquipment,
    periodJobs,
    from,
    to,
  );
  const fleet = calculateFleetUtilization(
    activeEquipment,
    equipmentAnalytics.byId,
  );
  const machineryStats = activeEquipment
    .map((eq) => {
      const stats = equipmentAnalytics.byId[eq.id];
      return {
        equipmentId: eq.id,
        name: eq.name,
        kind: eq.kind,
        utilizationPct: stats?.utilizationPct,
        worksCount: stats?.completedJobs ?? 0,
        operatingHours: stats ? Math.round(stats.operatingHours * 10) / 10 : 0,
        availableHours: stats?.availableHours,
        operatingHoursComplete: stats?.operatingHoursComplete ?? true,
        associatedWorkPaise: stats?.associatedWorkPaise ?? 0,
        status: eq.status ?? (eq.active ? "ACTIVE" : "INACTIVE"),
        image: equipmentImagePath(eq.kind, eq.photoDataUrl),
        isOwnerPhoto: Boolean(eq.photoDataUrl),
      };
    })
    .sort((a, b) => {
      const aScore =
        (a.worksCount > 0 ? 1 : 0) * 10 + (a.kind === "TRACTOR" ? 2 : 0);
      const bScore =
        (b.worksCount > 0 ? 1 : 0) * 10 + (b.kind === "TRACTOR" ? 2 : 0);
      return (
        bScore - aScore ||
        b.worksCount - a.worksCount ||
        a.name.localeCompare(b.name)
      );
    });

  // Previous period comparison
  const [prevFrom, prevTo] = previousWindow(from, to);
  const prevJobs = completedJobs.filter(
    (job) => job.workDate >= prevFrom && job.workDate <= prevTo,
  );
  const prevWorkValue = sum(prevJobs.map((j) => j.totalPaise));
  const prevCollections = sum(
    postedReceipts
      .filter((r) => r.paymentDate >= prevFrom && r.paymentDate <= prevTo)
      .map((r) => r.amountPaise),
  );
  const prevEquipmentAnalytics = calculateEquipmentAnalytics(
    activeEquipment,
    prevJobs,
    prevFrom,
    prevTo,
  );
  const prevFleet = calculateFleetUtilization(
    activeEquipment,
    prevEquipmentAnalytics.byId,
  );
  const prevEndIso = `${prevTo}T18:29:59.999Z`;
  const prevAsOfReceipts = source.receipts.filter((receipt) => {
    const createdDate = istDateString(receipt.createdAt);
    if (receipt.paymentDate > prevTo || createdDate > prevTo) return false;
    if (receipt.status === "POSTED") return true;
    return Boolean(
      receipt.status === "REVERSED" &&
      receipt.reversedAt &&
      receipt.reversedAt > prevEndIso,
    );
  });
  const prevPaidMap = new Map<string, number>();
  for (const r of prevAsOfReceipts) {
    if (r.allocations && r.allocations.length > 0) {
      for (const alloc of r.allocations) {
        prevPaidMap.set(
          alloc.invoiceId,
          (prevPaidMap.get(alloc.invoiceId) ?? 0) + alloc.amountPaise,
        );
      }
    } else if (r.invoiceId) {
      prevPaidMap.set(
        r.invoiceId,
        (prevPaidMap.get(r.invoiceId) ?? 0) + r.amountPaise,
      );
    }
  }
  const prevOutstanding = sum(
    issuedInvoices
      .filter((inv) => istDateString(inv.issuedAt) <= prevTo)
      .map((inv) => {
        const netTotal = Math.max(
          0,
          inv.totalPaise - (inv.adjustmentPaise ?? 0),
        );
        return Math.max(
          0,
          netTotal - Math.min(netTotal, prevPaidMap.get(inv.id) ?? 0),
        );
      }),
  );

  // 6M & 12M trends ending at `to`
  const makeTrend = (monthsCount: number) =>
    monthBuckets(to, monthsCount).map(({ key, label }) => ({
      month: label,
      revenuePaise: sum(
        completedJobs
          .filter((j) => j.workDate.slice(0, 7) === key)
          .map((j) => j.totalPaise),
      ),
      collectedPaise: sum(
        postedReceipts
          .filter((r) => r.paymentDate.slice(0, 7) === key)
          .map((r) => r.amountPaise),
      ),
    }));

  // Real activity feed across modules
  type RawActivity = RecentActivityItem & { sortKey: string };
  const rawActivities: RawActivity[] = [];
  const issuedInvoiceJobIds = new Set(
    source.invoices
      .filter((invoice) => invoice.lifecycle === "ISSUED")
      .map((invoice) => invoice.jobId),
  );
  const completedJobIds = new Set(completedJobs.map((job) => job.id));
  const equipmentById = new Map(
    source.equipment.map((item) => [item.id, item]),
  );

  for (const job of source.jobs) {
    if (job.state === "CANCELLED") continue;
    const farmer = farmerById.get(job.farmerId);
    const serviceLabel = job.lines[0]?.serviceNameSnapshot ?? "Machinery work";
    const machineryLabel = [
      ...new Set(job.lines.flatMap((line) => line.equipmentIds)),
    ]
      .map((id) => equipmentById.get(id)?.name)
      .filter(Boolean)
      .join(" + ");
    const billed = job.state !== "DRAFT" && issuedInvoiceJobIds.has(job.id);
    const stamp =
      job.completedAt ?? job.createdAt ?? `${job.workDate}T10:00:00.000Z`;
    rawActivities.push({
      id: `job-${job.id}`,
      kind: job.state === "DRAFT" ? "WORK_RECORDED" : "WORK_COMPLETED",
      date: job.workDate,
      timestamp: job.workDate,
      label: billed
        ? `Work recorded and billed for ${farmer?.name ?? "Farmer"} – ${machineryLabel || serviceLabel}`
        : `${job.state === "DRAFT" ? "Work drafted" : "Work completed"} for ${farmer?.name ?? "Farmer"} – ${machineryLabel || serviceLabel}`,
      amountPaise: job.totalPaise,
      farmerName: farmer?.name,
      reference: job.id.slice(-8),
      status: job.state,
      entityId: job.id,
      entityType: "JOB",
      sortKey: `${job.workDate}T${stamp.slice(11)}`,
    });
  }

  for (const inv of source.invoices) {
    if (inv.lifecycle === "ISSUED" && completedJobIds.has(inv.jobId)) continue;
    const invDate = istDateString(inv.issuedAt);
    rawActivities.push({
      id: `inv-${inv.id}`,
      kind: inv.lifecycle === "VOID" ? "INVOICE_VOIDED" : "INVOICE_GENERATED",
      date: invDate,
      timestamp: invDate,
      label:
        inv.lifecycle === "VOID"
          ? `Bill ${inv.invoiceNumber} voided (${inv.farmerSnapshot.name})`
          : `Bill ${inv.invoiceNumber} issued for ${inv.farmerSnapshot.name}`,
      amountPaise: inv.totalPaise,
      farmerName: inv.farmerSnapshot.name,
      reference: inv.invoiceNumber,
      status: inv.status,
      entityId: inv.id,
      entityType: "INVOICE",
      sortKey: inv.issuedAt,
    });
  }

  const invoiceById = new Map(source.invoices.map((inv) => [inv.id, inv]));
  for (const r of source.receipts) {
    const farmer = farmerById.get(r.farmerId);
    const primaryInvId = r.invoiceId ?? r.allocations?.[0]?.invoiceId;
    const inv = primaryInvId ? invoiceById.get(primaryInvId) : undefined;
    const farmerName = farmer?.name ?? inv?.farmerSnapshot.name ?? "Farmer";
    rawActivities.push({
      id: `rec-${r.id}`,
      kind: "PAYMENT_RECEIVED",
      date: r.paymentDate,
      timestamp: r.paymentDate,
      label: `Payment received from ${farmerName} (${r.method})`,
      amountPaise: r.amountPaise,
      farmerName,
      reference: r.reference ?? inv?.invoiceNumber,
      status: "POSTED",
      entityId: r.id,
      entityType: "PAYMENT",
      sortKey: r.createdAt || `${r.paymentDate}T12:00:00.000Z`,
    });
    if (r.status === "REVERSED" && r.reversedAt) {
      const revDate = istDateString(r.reversedAt);
      rawActivities.push({
        id: `rev-${r.id}`,
        kind: "PAYMENT_REVERSED",
        date: revDate,
        timestamp: revDate,
        label: `Payment reversed for ${farmerName}${r.reversalReason ? ` (${r.reversalReason})` : ""}`,
        amountPaise: r.amountPaise,
        farmerName,
        reference: r.reference ?? inv?.invoiceNumber,
        status: "REVERSED",
        entityId: r.id,
        entityType: "PAYMENT",
        sortKey: r.reversedAt,
      });
    }
  }

  for (const farmer of activeFarmers) {
    if (!farmer.createdAt) continue;
    const fDate = istDateString(farmer.createdAt);
    rawActivities.push({
      id: `farmer-${farmer.id}`,
      kind: "FARMER_REGISTERED",
      date: fDate,
      timestamp: fDate,
      label: `Farmer registered: ${farmer.name} (${farmer.village})`,
      amountPaise: 0,
      farmerName: farmer.name,
      reference: farmer.village,
      status: "ACTIVE",
      entityId: farmer.id,
      entityType: "FARMER",
      sortKey: farmer.createdAt,
    });
  }

  for (const eq of source.equipment) {
    if (eq.createdAt) {
      const eDate = istDateString(eq.createdAt);
      rawActivities.push({
        id: `eq-${eq.id}`,
        kind: "EQUIPMENT_REGISTERED",
        date: eDate,
        timestamp: eDate,
        label: `Equipment registered: ${eq.name}`,
        amountPaise: 0,
        reference: eq.serialOrRegistration ?? eq.kind,
        status: eq.status ?? (eq.active ? "ACTIVE" : "INACTIVE"),
        entityId: eq.id,
        entityType: "EQUIPMENT",
        sortKey: eq.createdAt,
      });
    }
    if (eq.lastServiceDate) {
      rawActivities.push({
        id: `maint-${eq.id}-${eq.lastServiceDate}`,
        kind: "MAINTENANCE_RECORDED",
        date: eq.lastServiceDate,
        timestamp: eq.lastServiceDate,
        label: `Maintenance recorded for ${eq.name}`,
        amountPaise: 0,
        reference: eq.kind,
        status: eq.status ?? "ACTIVE",
        entityId: eq.id,
        entityType: "EQUIPMENT",
        sortKey: `${eq.lastServiceDate}T09:00:00.000Z`,
      });
    }
  }

  const recentActivity: RecentActivityItem[] = rawActivities
    .filter((entry) => entry.date >= from && entry.date <= to)
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .slice(0, 20)
    .map((entry) => {
      const { sortKey, ...rest } = entry;
      void sortKey;
      return rest;
    });

  const activeFarmerIds = new Set(periodJobs.map((j) => j.farmerId));
  const collectionBase = workValuePaise || collectionsPaise + outstandingPaise;
  const collectedPct =
    collectionBase > 0
      ? Math.round((collectionsPaise / collectionBase) * 1000) / 10
      : 0;
  const pendingPct =
    collectionBase > 0
      ? Math.round(
          (100 - Math.min(100, (collectionsPaise / collectionBase) * 100)) * 10,
        ) / 10
      : 0;

  return {
    from,
    to,
    asOf,
    workValuePaise,
    collectionsPaise,
    outstandingPaise,
    totalEquipmentCount: source.equipment.length,
    activeEquipmentCount: activeEquipment.length,
    pendingFarmersCount: farmerPendingMap.size,
    farmerCount: activeFarmers.length,
    completedJobCount,
    todayWorkPaise: sum(
      completedJobs.filter((j) => j.workDate === asOf).map((j) => j.totalPaise),
    ),
    todayCollectionsPaise: sum(
      postedReceipts
        .filter((r) => r.paymentDate === asOf)
        .map((r) => r.amountPaise),
    ),
    recentActivity,
    revenueGrowthPct: growthPct(workValuePaise, prevWorkValue),
    collectedGrowthPct: growthPct(collectionsPaise, prevCollections),
    pendingGrowthPct: growthPct(outstandingPaise, prevOutstanding),
    machineryGrowthPct:
      fleet.utilizationPct !== undefined &&
      prevFleet.utilizationPct !== undefined
        ? Math.round((fleet.utilizationPct - prevFleet.utilizationPct) * 10) /
          10
        : undefined,
    collectedPct,
    pendingPct,
    worksGrowthPct: growthPct(completedJobCount, prevJobs.length),
    activeFarmerCount: activeFarmerIds.size,
    machineryUtilizationPct: fleet.utilizationPct,
    monthlyTrend: makeTrend(6),
    monthlyTrend12: makeTrend(12),
    machineryStats,
    pendingPaymentsTopFarmers,
    paymentBreakdown: {
      collectedPaise: collectionsPaise,
      pendingPaise: outstandingPaise,
      collectedPct,
      avgPaymentDays: 0,
    },
    todayOverview: {
      todayWorkPaise: sum(
        completedJobs
          .filter((j) => j.workDate === asOf)
          .map((j) => j.totalPaise),
      ),
      todayCollectionsPaise: sum(
        postedReceipts
          .filter((r) => r.paymentDate === asOf)
          .map((r) => r.amountPaise),
      ),
      scheduledJobs: source.jobs.filter((j) => j.state === "DRAFT").length,
      pendingJobs: 0,
    },
  };
}
