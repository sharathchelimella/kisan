import {
  farmerSchema,
  farmerStatementSchema,
  normalizeFarmerPhone,
  normalizeFarmerText,
  type CorrectJobInput,
  type Equipment,
  type EquipmentInput,
  type Farmer,
  type FarmerInput,
  type FarmerMatches,
  type FarmerPage,
  type FarmerQuery,
  type FarmerReceiptInput,
  type FarmerStatement,
  type FarmerSummary,
  type Invoice,
  type InvoiceBalance,
  type Job,
  type JobInput,
  type JobLine,
  type JobPage,
  type JobQuery,
  type JobRecord,
  type Receipt,
  type ReceiptInput,
  type RecentActivityItem,
  type Service,
  type ServiceInput,
  type CatalogQuery,
  type Dashboard,
  type Report,
  type ReportQuery,
  calculateEquipmentAnalytics,
  equipmentImagePath,
} from "@kisan/contracts";
import {
  aggregateReport,
  allocateFarmerPaymentOldestFirst,
  computeDashboardMetrics,
  computeInvoiceLineBalances,
  deriveStatus,
  farmerWorkBillingDisplay,
  istDateString,
  multiplyRate,
  normalizeWorkLine,
  reportCsv,
  sumPaise,
  type DashboardSource,
  type ReportSource,
  type WorkPaymentRecordInput,
} from "@kisan/domain";
import { demoSession } from "./auth";
import { demoFarmers } from "./fixtures";
import { emitDataSync } from "../services/sync";

export interface DemoAllocation {
  id: string;
  invoiceId: string;
  jobId?: string;
  lineId?: string;
  serviceName?: string;
  receiptId: string;
  amountPaise: number;
  reversedAt?: string;
}

export interface DemoExtendedInvoice extends Invoice {
  workSummary: string;
  machineryType: string;
  farmerPhone: string;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function initialWorkDates() {
  const today = istDateString(new Date());
  const ym = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  if (day >= 28) {
    return {
      d1: `${ym}-20`,
      d2: `${ym}-22`,
      d3: `${ym}-24`,
      d4: `${ym}-26`,
      d5: `${ym}-28`,
    };
  }
  const monthStart = `${ym}-01`;
  const clamp = (offset: number) => {
    if (day <= offset) return monthStart;
    return addDaysIso(today, -offset);
  };
  return {
    d1: clamp(8),
    d2: clamp(6),
    d3: clamp(4),
    d4: clamp(2),
    d5: today,
  };
}

function createInitialState() {
  const { d1, d2, d3, d4, d5 } = initialWorkDates();
  const farmers: Farmer[] = demoFarmers.map((f) => ({
    ...f,
    status: "ACTIVE",
  }));

  const equipment: Equipment[] = [
    {
      id: "DEMO-tractor",
      name: "DEMO Tractor",
      kind: "TRACTOR",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-TS-01",
    },
    {
      id: "DEMO-rotavator",
      name: "DEMO Rotavator",
      kind: "ROTAVATOR",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-ROT-02",
    },
    {
      id: "DEMO-trolley",
      name: "DEMO Trolley",
      kind: "TROLLEY",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-TRL-03",
    },
    {
      id: "DEMO-plough",
      name: "DEMO Plough",
      kind: "PLOUGH",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-PLG-04",
    },
    {
      id: "DEMO-cultivator",
      name: "DEMO Cultivator",
      kind: "CULTIVATOR",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-CUL-05",
    },
    {
      id: "DEMO-harrow",
      name: "DEMO Disc Harrow",
      kind: "HARROW",
      active: true,
      status: "ACTIVE",
      serialOrRegistration: "DEMO-HRW-06",
    },
  ];

  const services: Service[] = [
    {
      id: "DEMO-service-3",
      name: "Tractor + Rotavator",
      unit: "ACRE",
      defaultRatePaise: 150000,
      supportedUnits: ["ACRE", "HOUR"],
      hourlyRatePaise: 80000,
      equipmentIds: ["DEMO-tractor", "DEMO-rotavator"],
      active: true,
    },
    {
      id: "DEMO-service-4",
      name: "Tractor + Plough",
      unit: "ACRE",
      defaultRatePaise: 120000,
      supportedUnits: ["ACRE", "HOUR"],
      hourlyRatePaise: 80000,
      equipmentIds: ["DEMO-tractor", "DEMO-plough"],
      active: true,
    },
    {
      id: "DEMO-service-5",
      name: "Tractor + Cultivator",
      unit: "ACRE",
      defaultRatePaise: 100000,
      supportedUnits: ["ACRE", "HOUR"],
      hourlyRatePaise: 75000,
      equipmentIds: ["DEMO-tractor", "DEMO-cultivator"],
      active: true,
    },
    {
      id: "DEMO-service-6",
      name: "Tractor (General Work)",
      unit: "HOUR",
      defaultRatePaise: 80000,
      supportedUnits: ["HOUR"],
      equipmentIds: ["DEMO-tractor"],
      active: true,
    },
    {
      id: "DEMO-service-7",
      name: "Tractor + Trailer",
      unit: "TRIP",
      defaultRatePaise: 200000,
      equipmentIds: ["DEMO-tractor", "DEMO-trolley"],
      active: true,
    },
    {
      id: "DEMO-service-8",
      name: "Tractor + Disc Harrow",
      unit: "ACRE",
      defaultRatePaise: 140000,
      supportedUnits: ["ACRE", "HOUR"],
      hourlyRatePaise: 80000,
      equipmentIds: ["DEMO-tractor", "DEMO-harrow"],
      active: true,
    },
    {
      id: "DEMO-service-1",
      name: "DEMO Field preparation",
      unit: "ACRE",
      defaultRatePaise: 170000,
      equipmentIds: ["DEMO-tractor", "DEMO-rotavator"],
      active: true,
    },
    {
      id: "DEMO-service-2",
      name: "DEMO Trolley trip",
      unit: "TRIP",
      defaultRatePaise: 50000,
      equipmentIds: ["DEMO-tractor", "DEMO-trolley"],
      active: true,
    },
  ];

  // Section 15 fixture for farmers[0] (DEMO Ravi Kumar):
  // 5 completed & automatically billed works (4+3+5+2 = 14 service-acres, 3 trips):
  // ₹6,000 + ₹3,600 + ₹5,000 + ₹6,000 + ₹3,000 = ₹23,600; 5 payments = ₹14,000; Pending = ₹9,600.
  const jobs: (Job & {
    revisions?: JobRecord["revisions"];
    invoiceNumber?: string;
  })[] = [
    {
      id: "DEMO-work-1001",
      driverId: "DEMO-driver-1",
      farmerId: farmers[0].id,
      workDate: d1,
      village: farmers[0].village,
      state: "BILLED",
      lines: [
        {
          lineId: "DEMO-line-1",
          serviceId: "DEMO-service-3",
          serviceNameSnapshot: "Tractor + Rotavator",
          equipmentIds: ["DEMO-tractor", "DEMO-rotavator"],
          unit: "ACRE",
          quantity: "4",
          operatingHours: "4",
          pricingMode: "DEFAULT_RATE",
          defaultRateSnapshotPaise: 150000,
          totalPaise: 600000,
        },
      ],
      totalPaise: 600000,
      invoiceId: "DEMO-invoice-1",
      invoiceNumber: "KMM-000001",
      completedAt: `${d1}T10:00:00.000Z`,
      createdAt: `${d1}T10:00:00.000Z`,
      updatedAt: `${d1}T10:00:00.000Z`,
      revisions: [],
    },
    {
      id: "DEMO-work-1002",
      driverId: "DEMO-driver-2",
      farmerId: farmers[0].id,
      workDate: d2,
      village: farmers[0].village,
      state: "BILLED",
      lines: [
        {
          lineId: "DEMO-line-2",
          serviceId: "DEMO-service-4",
          serviceNameSnapshot: "Tractor + Plough",
          equipmentIds: ["DEMO-tractor", "DEMO-plough"],
          unit: "ACRE",
          quantity: "3",
          operatingHours: "3",
          pricingMode: "DEFAULT_RATE",
          defaultRateSnapshotPaise: 120000,
          totalPaise: 360000,
        },
      ],
      totalPaise: 360000,
      invoiceId: "DEMO-invoice-2",
      invoiceNumber: "KMM-000002",
      completedAt: `${d2}T10:00:00.000Z`,
      createdAt: `${d2}T10:00:00.000Z`,
      updatedAt: `${d2}T10:00:00.000Z`,
      revisions: [],
    },
    {
      id: "DEMO-work-1003",
      farmerId: farmers[0].id,
      workDate: d3,
      village: farmers[0].village,
      state: "BILLED",
      lines: [
        {
          lineId: "DEMO-line-3",
          serviceId: "DEMO-service-5",
          serviceNameSnapshot: "Tractor + Cultivator",
          equipmentIds: ["DEMO-tractor", "DEMO-cultivator"],
          unit: "ACRE",
          quantity: "5",
          operatingHours: "4",
          pricingMode: "DEFAULT_RATE",
          defaultRateSnapshotPaise: 100000,
          totalPaise: 500000,
        },
      ],
      totalPaise: 500000,
      invoiceId: "DEMO-invoice-3",
      invoiceNumber: "KMM-000003",
      completedAt: `${d3}T10:00:00.000Z`,
      createdAt: `${d3}T10:00:00.000Z`,
      updatedAt: `${d3}T10:00:00.000Z`,
      revisions: [],
    },
    {
      id: "DEMO-work-1004",
      farmerId: farmers[0].id,
      workDate: d4,
      village: farmers[0].village,
      state: "BILLED",
      lines: [
        {
          lineId: "DEMO-line-4",
          serviceId: "DEMO-service-7",
          serviceNameSnapshot: "Tractor + Trailer",
          equipmentIds: ["DEMO-tractor", "DEMO-trolley"],
          unit: "TRIP",
          quantity: "3",
          operatingHours: "3",
          pricingMode: "DEFAULT_RATE",
          defaultRateSnapshotPaise: 200000,
          totalPaise: 600000,
        },
      ],
      totalPaise: 600000,
      invoiceId: "DEMO-invoice-4",
      invoiceNumber: "KMM-000004",
      completedAt: `${d4}T10:00:00.000Z`,
      createdAt: `${d4}T10:00:00.000Z`,
      updatedAt: `${d4}T10:00:00.000Z`,
      revisions: [],
    },
    {
      id: "DEMO-work-1005",
      farmerId: farmers[0].id,
      workDate: d5,
      village: farmers[0].village,
      state: "BILLED",
      lines: [
        {
          lineId: "DEMO-line-5",
          serviceId: "DEMO-service-8",
          serviceNameSnapshot: "Tractor + Disc Harrow",
          equipmentIds: ["DEMO-tractor", "DEMO-harrow"],
          unit: "ACRE",
          quantity: "2",
          operatingHours: "2",
          pricingMode: "CUSTOM_RATE",
          defaultRateSnapshotPaise: 140000,
          agreedRatePaise: 150000,
          totalPaise: 300000,
        },
      ],
      totalPaise: 300000,
      invoiceId: "DEMO-invoice-5",
      invoiceNumber: "KMM-000005",
      completedAt: `${d5}T10:00:00.000Z`,
      createdAt: `${d5}T10:00:00.000Z`,
      updatedAt: `${d5}T10:00:00.000Z`,
      revisions: [],
    },
  ];

  const makeInv = (
    idx: number,
    job: (typeof jobs)[number],
    paidPaise: number,
  ): DemoExtendedInvoice => {
    const num = `KMM-${String(idx).padStart(6, "0")}`;
    const duePaise = job.totalPaise - paidPaise;
    return {
      id: `DEMO-invoice-${idx}`,
      jobId: job.id,
      farmerId: job.farmerId,
      invoiceNumber: num,
      sequence: idx,
      lifecycle: "ISSUED",
      issuedAt: job.completedAt ?? job.createdAt,
      workDate: job.workDate,
      farmerSnapshot: {
        name: farmers[0].name,
        mobile: farmers[0].mobile,
        village: farmers[0].village,
      },
      ownerSnapshot: {
        name: demoSession.business.name,
        phone: demoSession.business.phone || "9848012345",
        address: demoSession.business.village,
      },
      lines: job.lines.map((line) => ({
        lineId: line.lineId,
        serviceId: line.serviceId,
        equipmentIds: line.equipmentIds,
        serviceName: line.serviceNameSnapshot,
        unit: line.unit,
        quantity: line.quantity,
        ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
        amountPaise: line.totalPaise,
      })),
      totalPaise: job.totalPaise,
      adjustmentPaise: 0,
      paidPaise,
      duePaise,
      status: paidPaise === 0 ? "UNPAID" : duePaise === 0 ? "PAID" : "PARTIAL",
      version: 1,
      workSummary: job.lines.map((l) => l.serviceNameSnapshot).join(" + "),
      machineryType: "Tractor",
      farmerPhone: farmers[0].mobile || "9876543210",
    };
  };

  const invoices: DemoExtendedInvoice[] = [
    makeInv(1, jobs[0], 600000),
    makeInv(2, jobs[1], 360000),
    makeInv(3, jobs[2], 240000),
    makeInv(4, jobs[3], 200000),
    makeInv(5, jobs[4], 0),
  ];

  const fixturePayments: {
    id: string;
    invoiceId: string;
    invoiceNumber: string;
    jobId: string;
    lineId: string;
    serviceName: string;
    amountPaise: number;
    method: Receipt["method"];
    date: string;
    ref: string;
  }[] = [
    {
      id: "DEMO-rec-1",
      invoiceId: "DEMO-invoice-1",
      invoiceNumber: "KMM-000001",
      jobId: "DEMO-work-1001",
      lineId: "DEMO-line-1",
      serviceName: "Tractor + Rotavator",
      amountPaise: 400000,
      method: "UPI",
      date: d1,
      ref: "REC-0001",
    },
    {
      id: "DEMO-rec-2",
      invoiceId: "DEMO-invoice-1",
      invoiceNumber: "KMM-000001",
      jobId: "DEMO-work-1001",
      lineId: "DEMO-line-1",
      serviceName: "Tractor + Rotavator",
      amountPaise: 200000,
      method: "CASH",
      date: d2,
      ref: "REC-0002",
    },
    {
      id: "DEMO-rec-3",
      invoiceId: "DEMO-invoice-2",
      invoiceNumber: "KMM-000002",
      jobId: "DEMO-work-1002",
      lineId: "DEMO-line-2",
      serviceName: "Tractor + Plough",
      amountPaise: 360000,
      method: "BANK",
      date: d3,
      ref: "REC-0003",
    },
    {
      id: "DEMO-rec-4",
      invoiceId: "DEMO-invoice-3",
      invoiceNumber: "KMM-000003",
      jobId: "DEMO-work-1003",
      lineId: "DEMO-line-3",
      serviceName: "Tractor + Cultivator",
      amountPaise: 240000,
      method: "UPI",
      date: d4,
      ref: "REC-0004",
    },
    {
      id: "DEMO-rec-5",
      invoiceId: "DEMO-invoice-4",
      invoiceNumber: "KMM-000004",
      jobId: "DEMO-work-1004",
      lineId: "DEMO-line-4",
      serviceName: "Tractor + Trailer",
      amountPaise: 200000,
      method: "CASH",
      date: d5,
      ref: "REC-0005",
    },
  ];

  const receipts: Receipt[] = fixturePayments.map((p, idx) => ({
    id: p.id,
    invoiceId: p.invoiceId,
    farmerId: farmers[0].id,
    amountPaise: p.amountPaise,
    method: p.method,
    paymentDate: p.date,
    reference: p.ref,
    allocations: [
      {
        invoiceId: p.invoiceId,
        invoiceNumber: p.invoiceNumber,
        jobId: p.jobId,
        lineId: p.lineId,
        serviceName: p.serviceName,
        amountPaise: p.amountPaise,
      },
    ],
    status: "POSTED",
    createdAt: `${p.date}T12:${String(idx).padStart(2, "0")}:00.000Z`,
  }));

  const allocations: DemoAllocation[] = fixturePayments.map((p, idx) => ({
    id: `DEMO-alloc-${idx + 1}`,
    invoiceId: p.invoiceId,
    jobId: p.jobId,
    lineId: p.lineId,
    serviceName: p.serviceName,
    receiptId: p.id,
    amountPaise: p.amountPaise,
  }));

  return {
    farmers,
    equipment,
    services,
    jobs,
    invoices,
    receipts,
    allocations,
    extraActivities: [] as RecentActivityItem[],
    jobIdempotency: new Map<string, { fingerprint: string; job: Job }>(),
    idempotency: new Map<
      string,
      { receipt: Receipt; invoice: InvoiceBalance; invoices?: InvoiceBalance[] }
    >(),
    nextSeq: {
      farmer: 3,
      equipment: 7,
      service: 9,
      work: 1006,
      invoice: 6,
      receipt: 6,
    },
  };
}

let state = createInitialState();

export function resetDemoDb() {
  state = createInitialState();
}

function recordActivity(item: RecentActivityItem) {
  state.extraActivities.unshift(item);
}

function receiptRecordsForInvoice(invoiceId: string): WorkPaymentRecordInput[] {
  const list: WorkPaymentRecordInput[] = [];
  for (const r of state.receipts) {
    const allocs = r.allocations?.length
      ? r.allocations
      : r.invoiceId
        ? [{ invoiceId: r.invoiceId, amountPaise: r.amountPaise }]
        : [];
    for (const a of allocs) {
      if (a.invoiceId !== invoiceId) continue;
      list.push({
        receiptId: r.id,
        reference: r.reference,
        paymentDate: r.paymentDate,
        createdAt: r.createdAt,
        method: r.method,
        amountPaise: a.amountPaise,
        lineId: a.lineId,
        serviceName: a.serviceName,
        status: r.status,
        note: r.note,
        reversalReason: r.reversalReason,
      });
    }
  }
  return list;
}

function enrichDemoInvoice(inv: DemoExtendedInvoice): DemoExtendedInvoice {
  const computed = computeInvoiceLineBalances(
    {
      lifecycle: inv.lifecycle,
      totalPaise: inv.totalPaise,
      adjustmentPaise: inv.adjustmentPaise ?? 0,
      paidPaise: inv.paidPaise,
      duePaise: inv.duePaise,
      lines: inv.lines.map((l) => ({
        lineId: l.lineId,
        amountPaise: l.amountPaise,
      })),
    },
    receiptRecordsForInvoice(inv.id),
  );
  return {
    ...inv,
    lines: inv.lines.map((l, idx) => ({
      ...l,
      paidPaise: computed.lines[idx]?.paidPaise ?? 0,
      duePaise: computed.lines[idx]?.duePaise ?? 0,
      status: computed.lines[idx]?.status ?? "UNPAID",
    })),
  };
}

function recalculateInvoiceBalances(invoice: DemoExtendedInvoice) {
  if (invoice.lifecycle === "VOID") {
    invoice.paidPaise = 0;
    invoice.duePaise = 0;
    invoice.status = "VOID";
    return;
  }
  const postedAllocations = state.allocations.filter(
    (a) => a.invoiceId === invoice.id && !a.reversedAt,
  );
  const paid = postedAllocations.reduce((sum, a) => sum + a.amountPaise, 0);
  const adj = invoice.adjustmentPaise ?? 0;
  invoice.paidPaise = paid;
  invoice.duePaise = Math.max(0, invoice.totalPaise - adj - paid);
  invoice.status = deriveStatus(invoice.totalPaise, paid, "ISSUED", adj);
}

function enrichFarmer(farmer: Farmer): Farmer {
  const farmerJobs = state.jobs.filter(
    (j) =>
      j.farmerId === farmer.id &&
      (j.state === "COMPLETED" || j.state === "BILLED"),
  );
  const issuedInvoices = state.invoices.filter(
    (inv) => inv.farmerId === farmer.id && inv.lifecycle === "ISSUED",
  );
  const netAmountPaise = issuedInvoices.reduce(
    (sum, inv) =>
      sum + Math.max(0, inv.totalPaise - (inv.adjustmentPaise ?? 0)),
    0,
  );
  const paidAmountPaise = issuedInvoices.reduce(
    (sum, inv) => sum + inv.paidPaise,
    0,
  );
  const pendingAmountPaise = issuedInvoices.reduce(
    (sum, inv) => sum + inv.duePaise,
    0,
  );

  return farmerSchema.parse({
    ...farmer,
    totalWorks: farmerJobs.length,
    totalAmountPaise: netAmountPaise,
    paidAmountPaise,
    pendingAmountPaise,
    status: farmer.archivedAt ? "ARCHIVED" : "ACTIVE",
  });
}

function formatMachinerySummary(equipmentIds: string[]): string {
  const names = [...new Set(equipmentIds)]
    .map((id) => state.equipment.find((e) => e.id === id)?.name)
    .filter(Boolean) as string[];
  return names.join(" + ") || "Tractor";
}

function parsePaymentFilter(
  dateRange: string | undefined,
  dateStr: string,
): boolean {
  if (!dateRange || dateRange === "ALL") return true;
  const iso = dateStr.slice(0, 10);
  const today = istDateString(new Date());
  if (dateRange === "TODAY") return iso === today;
  if (dateRange === "WEEK") return iso >= addDaysIso(today, -6) && iso <= today;
  if (dateRange === "MONTH")
    return iso >= `${today.slice(0, 7)}-01` && iso <= today;
  return true;
}

export const demoDb = {
  getAnalyticsSource(): DashboardSource {
    return {
      farmers: state.farmers.map((f) => ({
        id: f.id,
        name: f.name,
        village: f.village,
        archivedAt: f.archivedAt,
        createdAt: f.createdAt,
      })),
      equipment: state.equipment.map((e) => ({ ...e })),
      jobs: state.jobs.map((j) => ({ ...j })),
      invoices: state.invoices.map((inv) => ({
        ...inv,
        adjustmentPaise: inv.adjustmentPaise ?? 0,
      })),
      receipts: state.receipts.map((r) => ({
        ...r,
        allocations: r.allocations,
      })),
    };
  },

  getReportSource(): ReportSource {
    const equipmentNames = Object.fromEntries(
      state.equipment.map((item) => [item.id, item.name]),
    );
    const farmerVillages = Object.fromEntries(
      state.farmers.map((f) => [f.id, f.village]),
    );
    const farmerNames = Object.fromEntries(
      state.farmers.map((f) => [f.id, f.name]),
    );
    return {
      jobs: state.jobs.map((job) => ({
        id: job.id,
        farmerId: job.farmerId,
        workDate: job.workDate,
        village: job.village,
        state: job.state,
        invoiceId: job.invoiceId,
        lines: job.lines.map((line) => ({
          serviceId: line.serviceId,
          serviceName: line.serviceNameSnapshot,
          amountPaise: line.totalPaise,
          equipmentIds: line.equipmentIds,
          operatingHours: line.operatingHours,
          unit: line.unit,
          quantity: line.quantity,
        })),
      })),
      invoices: state.invoices.map((inv) => ({
        id: inv.id,
        jobId: inv.jobId,
        workDate: inv.workDate,
        farmerId: inv.farmerId ?? "",
        issuedDate: istDateString(inv.issuedAt),
        village: inv.farmerSnapshot.village,
        lifecycle: inv.lifecycle,
        totalPaise: inv.totalPaise,
        adjustmentPaise: inv.adjustmentPaise ?? 0,
        lines: inv.lines.map((line) => ({
          lineId: line.lineId,
          serviceId: line.serviceId,
          serviceName: line.serviceName,
          amountPaise: line.amountPaise,
          equipmentIds: line.equipmentIds,
          unit: line.unit,
          quantity: line.quantity,
        })),
      })),
      receipts: state.receipts.map((r) => ({
        id: r.id,
        invoiceId: r.invoiceId,
        farmerId: r.farmerId,
        paymentDate: r.paymentDate,
        createdDate: istDateString(r.createdAt),
        amountPaise: r.amountPaise,
        method: r.method,
        status: r.status,
        reversedDate: r.reversedAt ? istDateString(r.reversedAt) : undefined,
        allocations: r.allocations,
      })),
      equipmentNames,
      equipment: state.equipment.map((e) => ({ ...e })),
      farmerVillages,
      farmerNames,
      businessName: demoSession.business.name,
      activeFarmerIds: state.farmers
        .filter((farmer) => !farmer.archivedAt)
        .map((farmer) => farmer.id),
    };
  },

  dashboard(query: Pick<Dashboard, "from" | "to" | "asOf">): Dashboard {
    const result = computeDashboardMetrics(query, this.getAnalyticsSource());
    if (state.extraActivities.length > 0) {
      const merged = [...result.recentActivity, ...state.extraActivities]
        .filter((item) => item.date >= query.from && item.date <= query.to)
        .sort((a, b) =>
          (b.timestamp ?? b.date).localeCompare(a.timestamp ?? a.date),
        )
        .slice(0, 20);
      result.recentActivity = merged;
    }
    return result;
  },

  report(query: ReportQuery): Report {
    return aggregateReport(query, this.getReportSource());
  },

  reportCsv(query: ReportQuery): string {
    return reportCsv(this.report(query));
  },

  reportOptions() {
    return {
      farmers: state.farmers
        .filter((f) => !f.archivedAt)
        .map((f) => ({ id: f.id, name: f.name, village: f.village })),
      equipment: state.equipment.map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        active: e.active,
        status: e.status,
      })),
      services: state.services.map((s) => ({ id: s.id, name: s.name })),
    };
  },

  farmers: {
    summary(): FarmerSummary {
      const active = state.farmers.filter((f) => !f.archivedAt);
      const activeIds = new Set(active.map((f) => f.id));
      const totalWorkCount = state.jobs.filter(
        (j) =>
          activeIds.has(j.farmerId) &&
          (j.state === "COMPLETED" || j.state === "BILLED"),
      ).length;
      const issuedInvoices = state.invoices.filter(
        (inv) =>
          inv.lifecycle === "ISSUED" &&
          (!inv.farmerId || activeIds.has(inv.farmerId)),
      );
      const totalAmountPaise = issuedInvoices.reduce(
        (sum, inv) =>
          sum + Math.max(0, inv.totalPaise - (inv.adjustmentPaise ?? 0)),
        0,
      );
      const pendingAmountPaise = issuedInvoices.reduce(
        (sum, inv) => sum + inv.duePaise,
        0,
      );
      const villages = [...new Set(active.map((f) => f.village))].sort();
      return {
        totalFarmers: active.length,
        totalWorkCount,
        totalAmountPaise,
        pendingAmountPaise,
        villages,
      };
    },

    list(query: FarmerQuery): FarmerPage {
      const wantArchived = query.archived === "true";
      const search = normalizeFarmerText(query.q ?? "");
      const phoneSearch = normalizeFarmerPhone(query.q);
      const villageFilter = query.village
        ? normalizeFarmerText(query.village)
        : "";

      const filtered = state.farmers
        .filter((f) => Boolean(f.archivedAt) === wantArchived)
        .filter(
          (f) =>
            !villageFilter || normalizeFarmerText(f.village) === villageFilter,
        )
        .filter((f) => {
          if (!search) return true;
          return (
            normalizeFarmerText(f.name).includes(search) ||
            normalizeFarmerText(f.village).includes(search) ||
            (Boolean(phoneSearch) &&
              (normalizeFarmerPhone(f.mobile) ?? "").includes(phoneSearch))
          );
        })
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(enrichFarmer);

      const start = (query.page - 1) * query.pageSize;
      return {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
        summary: this.summary(),
      };
    },

    get(id: string): Farmer | null {
      const found = state.farmers.find((f) => f.id === id);
      return found ? enrichFarmer(found) : null;
    },

    statement(id: string): FarmerStatement | null {
      const farmer = this.get(id);
      if (!farmer) return null;
      const eqMap = new Map(state.equipment.map((e) => [e.id, e.name]));
      const farmerJobs = state.jobs
        .filter((j) => j.farmerId === id)
        .sort(
          (a, b) =>
            a.workDate.localeCompare(b.workDate) ||
            a.createdAt.localeCompare(b.createdAt),
        );
      const farmerInvoices = state.invoices
        .filter((inv) => inv.farmerId === id)
        .sort(
          (a, b) =>
            a.workDate.localeCompare(b.workDate) || a.sequence - b.sequence,
        );
      const invById = new Map(farmerInvoices.map((inv) => [inv.id, inv]));
      const farmerReceipts = state.receipts
        .filter((r) => r.farmerId === id)
        .sort(
          (a, b) =>
            a.paymentDate.localeCompare(b.paymentDate) ||
            a.createdAt.localeCompare(b.createdAt),
        );

      const completedJobs = farmerJobs.filter(
        (j) => j.state === "COMPLETED" || j.state === "BILLED",
      );
      const issuedInvoices = farmerInvoices.filter(
        (inv) => inv.lifecycle === "ISSUED",
      );
      const totalBilledPaise = issuedInvoices.reduce(
        (s, i) => s + i.totalPaise,
        0,
      );
      const totalAdjustmentsPaise = issuedInvoices.reduce(
        (s, i) => s + (i.adjustmentPaise ?? 0),
        0,
      );
      const netAmountPaise = issuedInvoices.reduce(
        (s, i) => s + Math.max(0, i.totalPaise - (i.adjustmentPaise ?? 0)),
        0,
      );
      const totalPaidPaise = issuedInvoices.reduce(
        (s, i) => s + i.paidPaise,
        0,
      );
      const pendingAmountPaise = issuedInvoices.reduce(
        (s, i) => s + i.duePaise,
        0,
      );

      const works = completedJobs.map((job) => {
        const inv = job.invoiceId ? invById.get(job.invoiceId) : undefined;
        const computedLines = inv
          ? computeInvoiceLineBalances(
              {
                lifecycle: inv.lifecycle,
                totalPaise: inv.totalPaise,
                adjustmentPaise: inv.adjustmentPaise ?? 0,
                paidPaise: inv.paidPaise,
                duePaise: inv.duePaise,
                lines: inv.lines.map((l) => ({
                  lineId: l.lineId,
                  amountPaise: l.amountPaise,
                })),
              },
              receiptRecordsForInvoice(inv.id),
            )
          : null;
        const equipmentNames = [
          ...new Set(
            job.lines.flatMap((l) =>
              l.equipmentIds.map((eid) => eqMap.get(eid)).filter(Boolean),
            ),
          ),
        ] as string[];
        return {
          jobId: job.id,
          workDate: job.workDate,
          village: job.village,
          ...(job.fieldLocation && { fieldLocation: job.fieldLocation }),
          ...(job.notes && { notes: job.notes }),
          state: job.state,
          invoiceId: job.invoiceId,
          invoiceNumber: inv?.invoiceNumber,
          services: job.lines.map((l) => l.serviceNameSnapshot),
          equipmentNames,
          linesSummary: job.lines.map((l, idx) => {
            const lb = computedLines?.lines[idx];
            const lineEq = l.equipmentIds
              .map((eid) => eqMap.get(eid))
              .filter(Boolean) as string[];
            return {
              lineId: l.lineId,
              serviceName: l.serviceNameSnapshot,
              equipmentNames: lineEq,
              unit: l.unit,
              quantity: l.quantity,
              ...(l.operatingHours != null && {
                operatingHours: l.operatingHours,
              }),
              ...(l.startTime != null && { startTime: l.startTime }),
              ...(l.endTime != null && { endTime: l.endTime }),
              ...(l.endDate != null && { endDate: l.endDate }),
              ...(l.endsNextDay != null && { endsNextDay: l.endsNextDay }),
              ...(l.totalMinutes != null && { totalMinutes: l.totalMinutes }),
              ratePaise: l.agreedRatePaise ?? l.defaultRateSnapshotPaise,
              totalPaise: l.totalPaise,
              ...(lb && {
                paidPaise: lb.paidPaise,
                duePaise: lb.duePaise,
                status: lb.status,
                payments: lb.previousPayments,
                unattributedPayments:
                  job.lines.length > 1
                    ? (computedLines?.workPayments ?? []).filter(
                        (payment) => !payment.lineId,
                      )
                    : [],
                reconciliationRequired:
                  computedLines?.hasUnattributedPayments ||
                  (job.lines.length > 1 && (inv?.adjustmentPaise ?? 0) > 0),
              }),
            };
          }),
          totalPaise: inv?.totalPaise ?? job.totalPaise,
          adjustmentPaise: inv?.adjustmentPaise ?? 0,
          paidPaise: inv?.paidPaise ?? 0,
          duePaise: inv?.duePaise ?? job.totalPaise,
          status: inv?.status ?? "UNPAID",
          payments: computedLines?.workPayments ?? [],
        };
      });

      const payments = farmerReceipts.map((rec) => {
        const allocs = rec.allocations?.length
          ? rec.allocations.map((a) => ({
              invoiceId: a.invoiceId,
              invoiceNumber:
                a.invoiceNumber ?? invById.get(a.invoiceId)?.invoiceNumber,
              ...(a.jobId && { jobId: a.jobId }),
              ...(a.lineId && { lineId: a.lineId }),
              ...(a.serviceName && { serviceName: a.serviceName }),
              amountPaise: a.amountPaise,
            }))
          : rec.invoiceId
            ? [
                {
                  invoiceId: rec.invoiceId,
                  invoiceNumber: invById.get(rec.invoiceId)?.invoiceNumber,
                  amountPaise: rec.amountPaise,
                },
              ]
            : [];
        const invLabel =
          allocs.length > 1
            ? `${allocs.length} Bills (${allocs
                .map((a) => a.invoiceNumber)
                .filter(Boolean)
                .join(", ")})`
            : allocs[0]?.invoiceNumber;
        return {
          id: rec.id,
          paymentDate: rec.paymentDate,
          createdAt: rec.createdAt,
          method: rec.method,
          amountPaise: rec.amountPaise,
          status: rec.status,
          ...(rec.invoiceId ? { invoiceId: rec.invoiceId } : {}),
          invoiceNumber: invLabel,
          ...(allocs.length ? { allocations: allocs } : {}),
          ...(rec.reference ? { reference: rec.reference } : {}),
          ...(rec.note ? { note: rec.note } : {}),
          ...(rec.reversalReason ? { reversalReason: rec.reversalReason } : {}),
        };
      });

      type RawEntry = {
        id: string;
        date: string;
        timestamp: string;
        order: number;
        type:
          | "WORK_BILLED"
          | "PAYMENT"
          | "PAYMENT_REVERSAL"
          | "ADJUSTMENT"
          | "INVOICE_VOID";
        reference: string;
        description: string;
        debitPaise: number;
        creditPaise: number;
      };
      const rawEntries: RawEntry[] = [];
      for (const inv of farmerInvoices) {
        const svcDesc = inv.lines.map((l) => l.serviceName).join(", ");
        rawEntries.push({
          id: `inv-${inv.id}`,
          date: inv.workDate,
          timestamp: inv.issuedAt,
          order: 1,
          type: "WORK_BILLED",
          reference: inv.invoiceNumber,
          description: svcDesc || "Completed Work",
          debitPaise: inv.totalPaise,
          creditPaise: 0,
        });
        if ((inv.adjustmentPaise ?? 0) > 0) {
          const adjAt = inv.issuedAt;
          rawEntries.push({
            id: `adj-${inv.id}`,
            date: adjAt.slice(0, 10),
            timestamp: adjAt,
            order: 3,
            type: "ADJUSTMENT",
            reference: inv.invoiceNumber,
            description: inv.adjustmentReason || "Credit adjustment",
            debitPaise: 0,
            creditPaise: inv.adjustmentPaise ?? 0,
          });
        }
        if (inv.lifecycle === "VOID") {
          const voidAt = inv.issuedAt;
          rawEntries.push({
            id: `void-${inv.id}`,
            date: voidAt.slice(0, 10),
            timestamp: voidAt,
            order: 4,
            type: "INVOICE_VOID",
            reference: inv.invoiceNumber,
            description: inv.voidReason
              ? `Voided: ${inv.voidReason}`
              : "Cancelled / Voided",
            debitPaise: 0,
            creditPaise: inv.totalPaise,
          });
        }
      }
      for (const p of payments) {
        const refLabel = p.reference || p.invoiceNumber || "Payment";
        rawEntries.push({
          id: `pay-${p.id}`,
          date: p.paymentDate,
          timestamp: p.createdAt,
          order: 2,
          type: "PAYMENT",
          reference: refLabel,
          description: `${p.method}${p.invoiceNumber ? ` — ${p.invoiceNumber}` : ""}`,
          debitPaise: 0,
          creditPaise: p.amountPaise,
        });
        if (p.status === "REVERSED") {
          const revRec = farmerReceipts.find((r) => r.id === p.id);
          const revAt = revRec?.reversedAt ?? revRec?.createdAt ?? p.createdAt;
          rawEntries.push({
            id: `rev-${p.id}`,
            date: revAt.slice(0, 10),
            timestamp: revAt,
            order: 5,
            type: "PAYMENT_REVERSAL",
            reference: refLabel,
            description: p.reversalReason
              ? `Payment Reversed: ${p.reversalReason}`
              : "Payment Reversed",
            debitPaise: p.amountPaise,
            creditPaise: 0,
          });
        }
      }
      rawEntries.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.order - b.order ||
          a.timestamp.localeCompare(b.timestamp) ||
          a.id.localeCompare(b.id),
      );
      let running = 0;
      const ledger = rawEntries.map((entry) => {
        running += entry.debitPaise - entry.creditPaise;
        return {
          id: entry.id,
          date: entry.date,
          timestamp: entry.timestamp,
          type: entry.type,
          reference: entry.reference,
          description: entry.description,
          debitPaise: entry.debitPaise,
          creditPaise: entry.creditPaise,
          runningBalancePaise: running,
        };
      });

      return farmerStatementSchema.parse({
        farmer,
        ownerSnapshot: {
          name: demoSession.business.name,
          phone: demoSession.business.phone || "9848012345",
          address: demoSession.business.village,
        },
        kpis: {
          completedWorks: completedJobs.length,
          totalAmountPaise: netAmountPaise,
          totalPaidPaise,
          pendingAmountPaise,
        },
        works,
        payments,
        ledger,
        summary: {
          totalBilledPaise,
          totalAdjustmentsPaise,
          totalPaidPaise,
          pendingAmountPaise,
        },
      });
    },

    save(input: FarmerInput, id?: string): Farmer {
      const now = new Date().toISOString();
      if (id) {
        const idx = state.farmers.findIndex((f) => f.id === id);
        if (idx === -1) throw new Error("404");
        const updated: Farmer = {
          ...state.farmers[idx],
          ...input,
          updatedAt: now,
        };
        state.farmers[idx] = updated;
        for (const inv of state.invoices) {
          if (inv.farmerId === id) {
            inv.farmerSnapshot = {
              name: updated.name,
              village: updated.village,
              mobile: updated.mobile,
            };
          }
        }
        emitDataSync("farmers");
        return enrichFarmer(updated);
      }

      const created: Farmer = {
        id: `DEMO-farmer-${state.nextSeq.farmer++}`,
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      state.farmers.push(created);
      recordActivity({
        id: `ACT-FARMER-${created.id}`,
        kind: "FARMER_REGISTERED",
        date: istDateString(now),
        timestamp: now,
        label: `New farmer registered: ${created.name}`,
        amountPaise: 0,
        farmerName: `${created.name} (${created.village})`,
        reference: created.id,
        status: "ACTIVE",
        entityId: created.id,
        entityType: "FARMER",
      });
      emitDataSync("farmers");
      return enrichFarmer(created);
    },

    archive(id: string): Farmer {
      const idx = state.farmers.findIndex((f) => f.id === id);
      if (idx === -1) throw new Error("404");
      const now = new Date().toISOString();
      state.farmers[idx] = {
        ...state.farmers[idx],
        archivedAt: now,
        updatedAt: now,
      };
      emitDataSync("farmers");
      return enrichFarmer(state.farmers[idx]);
    },

    delete(id: string): { success: boolean } {
      const hasRecords =
        state.jobs.some((j) => j.farmerId === id) ||
        state.invoices.some((i) => i.farmerId === id) ||
        state.receipts.some((r) => r.farmerId === id);
      if (hasRecords) {
        this.archive(id);
        return { success: true };
      }
      state.farmers = state.farmers.filter((f) => f.id !== id);
      emitDataSync("farmers");
      return { success: true };
    },

    matches(input: FarmerMatches): Farmer[] {
      const nameNorm = normalizeFarmerText(input.name);
      const villageNorm = normalizeFarmerText(input.village);
      const mobileNorm = normalizeFarmerPhone(input.mobile);
      return state.farmers
        .filter((f) => !f.archivedAt && f.id !== input.excludeId)
        .filter((f) => {
          const sameNameVillage =
            normalizeFarmerText(f.name) === nameNorm &&
            normalizeFarmerText(f.village) === villageNorm;
          const sameMobile =
            Boolean(mobileNorm) &&
            normalizeFarmerPhone(f.mobile) === mobileNorm;
          return sameNameVillage || sameMobile;
        })
        .map(enrichFarmer);
    },
  },

  catalog: {
    equipmentList(query: CatalogQuery) {
      const filtered = state.equipment
        .filter((item) =>
          query.active === "all"
            ? true
            : query.active === "true"
              ? item.active
              : !item.active,
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      const start = (query.page - 1) * query.pageSize;
      return {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    serviceList(query: CatalogQuery) {
      const filtered = state.services
        .filter((item) =>
          query.active === "all"
            ? true
            : query.active === "true"
              ? item.active
              : !item.active,
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      const start = (query.page - 1) * query.pageSize;
      return {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    saveEquipment(input: EquipmentInput, id?: string): Equipment {
      const now = new Date().toISOString();
      const normalizedStatus =
        input.status ?? (input.active ? "ACTIVE" : "INACTIVE");
      const active = normalizedStatus !== "INACTIVE" && input.active;
      if (id) {
        const idx = state.equipment.findIndex((item) => item.id === id);
        if (idx === -1) throw new Error("404");
        const prev = state.equipment[idx];
        const updated: Equipment = {
          ...prev,
          ...input,
          active,
          status: normalizedStatus,
        };
        state.equipment[idx] = updated;
        if (
          prev.status !== updated.status &&
          updated.status === "MAINTENANCE"
        ) {
          recordActivity({
            id: `ACT-MAINT-${updated.id}-${Date.now()}`,
            kind: "MAINTENANCE_LOGGED",
            date: istDateString(now),
            timestamp: now,
            label: `${updated.name} moved to Maintenance`,
            amountPaise: 0,
            farmerName: updated.kind,
            reference: updated.serialOrRegistration || updated.id,
            status: "MAINTENANCE",
            entityId: updated.id,
            entityType: "EQUIPMENT",
          });
        }
        emitDataSync("equipment");
        return updated;
      }

      const created: Equipment = {
        ...input,
        id: `DEMO-eq-${state.nextSeq.equipment++}`,
        active,
        status: normalizedStatus,
      };
      state.equipment.push(created);
      recordActivity({
        id: `ACT-EQ-${created.id}`,
        kind: "MACHINERY_ADDED",
        date: istDateString(now),
        timestamp: now,
        label: `Machinery added: ${created.name}`,
        amountPaise: 0,
        farmerName: created.kind,
        reference: created.serialOrRegistration || created.id,
        status: created.active ? "ACTIVE" : "INACTIVE",
        entityId: created.id,
        entityType: "EQUIPMENT",
      });
      emitDataSync("equipment");
      return created;
    },

    saveService(input: ServiceInput, id?: string): Service {
      const validIds = new Set(state.equipment.map((e) => e.id));
      if (!input.equipmentIds.every((eqId) => validIds.has(eqId))) {
        throw new Error("422");
      }
      if (id) {
        const idx = state.services.findIndex((item) => item.id === id);
        if (idx === -1) throw new Error("404");
        const updated: Service = { ...state.services[idx], ...input };
        state.services[idx] = updated;
        emitDataSync("services");
        return updated;
      }
      const created: Service = {
        ...input,
        id: `DEMO-service-${state.nextSeq.service++}`,
      };
      state.services.push(created);
      emitDataSync("services");
      return created;
    },

    getEquipment(id: string): Equipment | null {
      return state.equipment.find((e) => e.id === id) ?? null;
    },

    analytics(from?: string, to?: string) {
      const filteredJobs = state.jobs.filter(
        (job) => (!from || job.workDate >= from) && (!to || job.workDate <= to),
      );
      return calculateEquipmentAnalytics(
        state.equipment,
        filteredJobs,
        from,
        to,
        Object.fromEntries(
          state.farmers.map((farmer) => [farmer.id, farmer.name]),
        ),
      );
    },
  },

  jobs: {
    eligibleFarmers() {
      return state.farmers
        .filter((f) => !f.archivedAt)
        .map(enrichFarmer)
        .map(
          ({ id, name, village, mobile, pendingAmountPaise, totalWorks }) => ({
            id,
            name,
            village,
            mobile,
            pendingAmountPaise,
            totalWorks,
          }),
        );
    },

    eligibleServices() {
      const eqById = new Map(state.equipment.map((e) => [e.id, e]));
      return state.services
        .filter((srv) => {
          if (!srv.active) return false;
          return srv.equipmentIds.every((eqId) => {
            const eq = eqById.get(eqId);
            return Boolean(eq && eq.active && eq.status !== "INACTIVE");
          });
        })
        .map(
          ({
            id,
            name,
            unit,
            defaultRatePaise,
            supportedUnits,
            acreRatePaise,
            hourlyRatePaise,
            equipmentIds,
          }) => ({
            id,
            name,
            unit,
            defaultRatePaise,
            ...(supportedUnits?.length && { supportedUnits }),
            ...(acreRatePaise !== undefined && { acreRatePaise }),
            ...(hourlyRatePaise !== undefined && { hourlyRatePaise }),
            equipmentIds,
          }),
        );
    },

    save(input: JobInput, idempotencyKey?: string): Job {
      const key = idempotencyKey?.trim();
      const fingerprint = key ? JSON.stringify(input) : undefined;
      if (key) {
        const existing = state.jobIdempotency.get(key);
        if (existing) {
          if (existing.fingerprint !== fingerprint) {
            throw new Error(
              "Idempotency key reused with different work details",
            );
          }
          return existing.job;
        }
      }

      const farmer = state.farmers.find((f) => f.id === input.farmerId);
      if (!farmer) throw new Error("Farmer unavailable");
      const lines = input.lines.map((requested) => {
        const service = state.services.find(
          (s) => s.id === requested.serviceId,
        );
        if (!service || !service.active) throw new Error("Service unavailable");
        const outcome = normalizeWorkLine(
          service,
          requested,
          input.workDate,
          `DEMO-line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          multiplyRate,
        );
        if (!outcome.ok) throw new Error(outcome.message);
        return outcome.line;
      });
      const now = new Date().toISOString();
      const totalPaise = sumPaise(lines.map((line) => line.totalPaise));
      const jobId = `DEMO-work-${state.nextSeq.work++}`;

      if (input.state === "COMPLETED") {
        const sequence = state.nextSeq.invoice++;
        const prefix = demoSession.business.invoicePrefix || "KMM";
        const invoiceNumber = `${prefix}-${String(sequence).padStart(6, "0")}`;
        const invoiceId = `DEMO-invoice-${sequence}`;
        const allEquip = lines.flatMap((l) => l.equipmentIds);
        const firstEq = state.equipment.find((e) => e.id === allEquip[0]);

        const invoice: DemoExtendedInvoice = {
          id: invoiceId,
          jobId,
          farmerId: farmer.id,
          invoiceNumber,
          sequence,
          lifecycle: "ISSUED",
          issuedAt: now,
          workDate: input.workDate,
          farmerSnapshot: {
            name: farmer.name,
            mobile: farmer.mobile,
            village: farmer.village,
          },
          ownerSnapshot: {
            name: demoSession.business.name,
            phone: demoSession.business.phone || "9848012345",
            address: demoSession.business.village,
          },
          lines: lines.map((line) => ({
            lineId: line.lineId,
            serviceId: line.serviceId,
            equipmentIds: line.equipmentIds,
            serviceName: line.serviceNameSnapshot,
            unit: line.unit,
            quantity: line.quantity,
            ...(line.operatingHours != null && {
              operatingHours: line.operatingHours,
            }),
            ...(line.startTime != null && { startTime: line.startTime }),
            ...(line.endTime != null && { endTime: line.endTime }),
            ...(line.endDate != null && { endDate: line.endDate }),
            ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
            ...(line.totalMinutes != null && {
              totalMinutes: line.totalMinutes,
            }),
            ratePaise:
              (line as { agreedRatePaise?: number }).agreedRatePaise ??
              line.defaultRateSnapshotPaise,
            amountPaise: line.totalPaise,
          })),
          totalPaise,
          adjustmentPaise: 0,
          paidPaise: 0,
          duePaise: totalPaise,
          status: totalPaise === 0 ? "PAID" : "UNPAID",
          version: 1,
          workSummary: lines.map((l) => l.serviceNameSnapshot).join(" + "),
          machineryType: firstEq?.kind ?? "Tractor",
          farmerPhone: farmer.mobile ?? "",
        };
        state.invoices.unshift(invoice);

        const updatedFarmerPendingPaise = state.invoices
          .filter(
            (inv) => inv.farmerId === farmer.id && inv.lifecycle === "ISSUED",
          )
          .reduce((sum, inv) => sum + inv.duePaise, 0);

        const job: Job & { revisions?: JobRecord["revisions"] } = {
          ...input,
          id: jobId,
          state: "BILLED",
          lines,
          totalPaise,
          invoiceId,
          invoiceNumber,
          updatedFarmerPendingPaise,
          completedAt: now,
          createdAt: now,
          updatedAt: now,
          revisions: [],
        };
        state.jobs.push(job);
        recordActivity({
          id: `ACT-WORK-${job.id}`,
          kind: "INVOICE_ISSUED",
          date: input.workDate,
          timestamp: now,
          label: `Completed work & bill ${invoiceNumber}`,
          amountPaise: totalPaise,
          farmerName: `${farmer.name} (${farmer.village})`,
          reference: invoiceNumber,
          status: invoice.status,
          entityId: invoiceId,
          entityType: "INVOICE",
        });
        if (key && fingerprint) {
          state.jobIdempotency.set(key, { fingerprint, job });
        }
        emitDataSync("jobs");
        emitDataSync("invoices");
        return job;
      }

      const draftJob: Job & { revisions?: JobRecord["revisions"] } = {
        ...input,
        id: jobId,
        state: "DRAFT",
        lines,
        totalPaise,
        invoiceId: null,
        createdAt: now,
        updatedAt: now,
        revisions: [],
      };
      state.jobs.push(draftJob);
      if (key && fingerprint) {
        state.jobIdempotency.set(key, { fingerprint, job: draftJob });
      }
      emitDataSync("jobs");
      return draftJob;
    },

    list(query: JobQuery): JobPage {
      const search = query.q?.toLowerCase();
      const farmerNames = new Map(state.farmers.map((f) => [f.id, f.name]));
      const eqMap = new Map(state.equipment.map((e) => [e.id, e.name]));
      const invById = new Map(state.invoices.map((i) => [i.id, i]));
      const filtered = state.jobs.filter(
        (job) =>
          (!query.farmerId || job.farmerId === query.farmerId) &&
          (!query.from || job.workDate >= query.from) &&
          (!query.to || job.workDate <= query.to) &&
          (!query.village ||
            job.village.toLowerCase().includes(query.village.toLowerCase())) &&
          (!query.serviceId ||
            job.lines.some((line) => line.serviceId === query.serviceId)) &&
          (!query.equipmentId ||
            job.lines.some((line) =>
              line.equipmentIds.includes(query.equipmentId!),
            )) &&
          (!query.state || job.state === query.state) &&
          (!search ||
            job.id.toLowerCase().includes(search) ||
            job.village.toLowerCase().includes(search) ||
            (farmerNames.get(job.farmerId) ?? "")
              .toLowerCase()
              .includes(search)),
      );
      filtered.sort(
        (a, b) =>
          (a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id)) *
          (query.sort === "oldest" ? 1 : -1),
      );
      return {
        items: filtered
          .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
          .map((job) => {
            const inv = job.invoiceId ? invById.get(job.invoiceId) : undefined;
            const equipmentNames = [
              ...new Set(
                job.lines.flatMap((l) =>
                  l.equipmentIds.map((eid) => eqMap.get(eid)).filter(Boolean),
                ),
              ),
            ] as string[];
            return {
              id: job.id,
              farmerId: job.farmerId,
              farmerName: farmerNames.get(job.farmerId) ?? "—",
              workDate: job.workDate,
              village: job.village,
              state: job.state,
              totalPaise: job.totalPaise,
              invoiceId: job.invoiceId,
              ...(inv?.invoiceNumber
                ? { invoiceNumber: inv.invoiceNumber }
                : {}),
              createdAt: job.createdAt,
              updatedAt: job.updatedAt,
              services: job.lines.map((line) => line.serviceNameSnapshot),
              equipmentNames,
              linesSummary: job.lines.map((line) => ({
                serviceName: line.serviceNameSnapshot,
                unit: line.unit,
                quantity: line.quantity,
                ...(line.operatingHours != null && {
                  operatingHours: line.operatingHours,
                }),
                ...(line.startTime != null && { startTime: line.startTime }),
                ...(line.endTime != null && { endTime: line.endTime }),
                ...(line.endDate != null && { endDate: line.endDate }),
                ...(line.endsNextDay != null && {
                  endsNextDay: line.endsNextDay,
                }),
                ...(line.totalMinutes != null && {
                  totalMinutes: line.totalMinutes,
                }),
                ratePaise:
                  line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
                totalPaise: line.totalPaise,
                equipmentIds: line.equipmentIds,
              })),
              ...(inv && {
                paidPaise: inv.paidPaise,
                duePaise: inv.duePaise,
                invoiceStatus: inv.status,
              }),
            };
          }),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    get(id: string): JobRecord | null {
      const job = state.jobs.find((value) => value.id === id);
      if (!job) return null;
      const inv = job.invoiceId
        ? state.invoices.find((i) => i.id === job.invoiceId)
        : undefined;
      return {
        ...job,
        ...(inv?.invoiceNumber ? { invoiceNumber: inv.invoiceNumber } : {}),
        revisions: job.revisions ?? [],
      };
    },

    complete(id: string): JobRecord {
      const job = state.jobs.find(
        (value) =>
          value.id === id && value.state === "DRAFT" && !value.invoiceId,
      );
      if (!job) throw new Error("Only draft work can be marked completed");
      const farmer = state.farmers.find((f) => f.id === job.farmerId);
      if (!farmer) throw new Error("Farmer unavailable");
      const sequence = state.nextSeq.invoice++;
      const prefix = demoSession.business.invoicePrefix || "KMM";
      const invoiceNumber = `${prefix}-${String(sequence).padStart(6, "0")}`;
      const invoiceId = `DEMO-invoice-${sequence}`;
      const now = new Date().toISOString();
      const firstEq = state.equipment.find(
        (e) => e.id === job.lines[0]?.equipmentIds[0],
      );
      const invoice: DemoExtendedInvoice = {
        id: invoiceId,
        jobId: job.id,
        farmerId: farmer.id,
        invoiceNumber,
        sequence,
        lifecycle: "ISSUED",
        issuedAt: now,
        workDate: job.workDate,
        farmerSnapshot: {
          name: farmer.name,
          mobile: farmer.mobile,
          village: farmer.village,
        },
        ownerSnapshot: {
          name: demoSession.business.name,
          phone: demoSession.business.phone || "9848012345",
          address: demoSession.business.village,
        },
        lines: job.lines.map((line) => ({
          lineId: line.lineId,
          serviceId: line.serviceId,
          equipmentIds: line.equipmentIds,
          serviceName: line.serviceNameSnapshot,
          unit: line.unit,
          quantity: line.quantity,
          ...(line.operatingHours != null && {
            operatingHours: line.operatingHours,
          }),
          ...(line.startTime != null && { startTime: line.startTime }),
          ...(line.endTime != null && { endTime: line.endTime }),
          ...(line.endDate != null && { endDate: line.endDate }),
          ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
          ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }),
          ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
          amountPaise: line.totalPaise,
        })),
        totalPaise: job.totalPaise,
        adjustmentPaise: 0,
        paidPaise: 0,
        duePaise: job.totalPaise,
        status: job.totalPaise === 0 ? "PAID" : "UNPAID",
        version: 1,
        workSummary: job.lines.map((l) => l.serviceNameSnapshot).join(" + "),
        machineryType: firstEq?.kind ?? "Tractor",
        farmerPhone: farmer.mobile ?? "",
      };
      state.invoices.unshift(invoice);
      job.state = "BILLED";
      job.invoiceId = invoiceId;
      job.invoiceNumber = invoiceNumber;
      job.completedAt = now;
      job.updatedAt = now;
      job.revisions = [
        ...(job.revisions ?? []),
        {
          action: "COMPLETED",
          reason: "Work marked completed and auto-billed",
          actorId: demoSession.owner.id,
          at: now,
        },
      ];
      emitDataSync("jobs");
      emitDataSync("invoices");
      return { ...job, revisions: job.revisions };
    },

    correct(id: string, input: CorrectJobInput): JobRecord {
      const job = state.jobs.find((value) => value.id === id);
      if (!job || job.state === "CANCELLED") {
        throw new Error("Work record cannot be edited");
      }
      const linkedInv = job.invoiceId
        ? state.invoices.find(
            (inv) => inv.id === job.invoiceId && inv.lifecycle === "ISSUED",
          )
        : undefined;
      if (job.invoiceId && (!linkedInv || linkedInv.paidPaise > 0)) {
        throw new Error(
          "Paid bills cannot be edited directly; reverse payments or adjust the bill",
        );
      }

      let nextLines: JobLine[] | undefined;
      let nextTotalPaise: number | undefined;
      if (input.lines) {
        nextLines = input.lines.map((line) => {
          const service = state.services.find((s) => s.id === line.serviceId);
          if (!service || !service.active)
            throw new Error("Service unavailable");
          const outcome = normalizeWorkLine(
            service,
            line,
            input.workDate ?? job.workDate,
            `DEMO-line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            multiplyRate,
          );
          if (!outcome.ok) throw new Error(outcome.message);
          return outcome.line;
        });
        nextTotalPaise = sumPaise(nextLines.map((l) => l.totalPaise));
      }

      const now = new Date().toISOString();
      if (linkedInv) {
        const newTotal = nextTotalPaise ?? job.totalPaise;
        const adj = linkedInv.adjustmentPaise ?? 0;
        if (adj > newTotal) {
          throw new Error(
            "Corrected total cannot be lower than credit adjustment",
          );
        }
        linkedInv.workDate = input.workDate ?? job.workDate;
        if (nextLines) {
          linkedInv.lines = nextLines.map((line) => ({
            lineId: line.lineId,
            serviceId: line.serviceId,
            equipmentIds: line.equipmentIds,
            serviceName: line.serviceNameSnapshot,
            unit: line.unit,
            quantity: line.quantity,
            ...(line.operatingHours != null && {
              operatingHours: line.operatingHours,
            }),
            ...(line.startTime != null && { startTime: line.startTime }),
            ...(line.endTime != null && { endTime: line.endTime }),
            ...(line.endDate != null && { endDate: line.endDate }),
            ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
            ...(line.totalMinutes != null && {
              totalMinutes: line.totalMinutes,
            }),
            ratePaise:
              (line as { agreedRatePaise?: number }).agreedRatePaise ??
              line.defaultRateSnapshotPaise,
            amountPaise: line.totalPaise,
          }));
          linkedInv.workSummary = nextLines
            .map((l) => l.serviceNameSnapshot)
            .join(" + ");
        }
        linkedInv.totalPaise = newTotal;
        linkedInv.version += 1;
        recalculateInvoiceBalances(linkedInv);
      }

      if (input.workDate) job.workDate = input.workDate;
      if (input.village) job.village = input.village;
      if (input.fieldLocation !== undefined)
        job.fieldLocation = input.fieldLocation;
      if (input.notes !== undefined) job.notes = input.notes;
      if (nextLines && nextTotalPaise !== undefined) {
        job.lines = nextLines;
        job.totalPaise = nextTotalPaise;
      }
      job.updatedAt = now;
      job.revisions = [
        ...(job.revisions ?? []),
        {
          action: "CORRECTED",
          reason: input.reason,
          actorId: demoSession.owner.id,
          at: now,
        },
      ];
      emitDataSync("jobs");
      if (linkedInv) emitDataSync("invoices");
      return { ...job, revisions: job.revisions };
    },

    cancel(id: string, reason: string): JobRecord {
      const job = state.jobs.find((value) => value.id === id);
      if (!job || job.state === "CANCELLED") {
        throw new Error("Cannot cancel work record");
      }
      const now = new Date().toISOString();
      if (job.invoiceId) {
        const inv = state.invoices.find(
          (item) => item.id === job.invoiceId && item.lifecycle === "ISSUED",
        );
        if (!inv || inv.paidPaise > 0) {
          throw new Error(
            "Cannot cancel work after payments have been collected; reverse payments first",
          );
        }
        inv.lifecycle = "VOID";
        inv.voidReason = reason;
        inv.version += 1;
        recalculateInvoiceBalances(inv);
        emitDataSync("invoices");
      }
      job.state = "CANCELLED";
      job.updatedAt = now;
      job.revisions = [
        ...(job.revisions ?? []),
        {
          action: "CANCELLED",
          reason,
          actorId: demoSession.owner.id,
          at: now,
        },
      ];
      emitDataSync("jobs");
      return { ...job, revisions: job.revisions };
    },
  },

  invoices: {
    list(query: {
      tab?: "ALL" | "PAID" | "PENDING" | "PARTIAL";
      q?: string;
      farmerId?: string;
      status?: string;
      dateRange?: string;
      machinery?: string;
      village?: string;
      page: number;
      pageSize: number;
    }) {
      const base = state.invoices
        .filter((inv) => {
          if (query.farmerId && inv.farmerId !== query.farmerId) return false;
          if (query.village && inv.farmerSnapshot.village !== query.village)
            return false;
          if (query.machinery && query.machinery !== "ALL") {
            const matchMachinery =
              inv.machineryType
                .toLowerCase()
                .includes(query.machinery.toLowerCase()) ||
              inv.lines.some((l) =>
                l.serviceName
                  .toLowerCase()
                  .includes(query.machinery!.toLowerCase()),
              );
            if (!matchMachinery) return false;
          }
          if (
            query.dateRange &&
            !parsePaymentFilter(query.dateRange, inv.workDate)
          ) {
            return false;
          }
          if (query.q) {
            const q = query.q.toLowerCase();
            const matches =
              inv.invoiceNumber.toLowerCase().includes(q) ||
              inv.farmerSnapshot.name.toLowerCase().includes(q) ||
              inv.farmerSnapshot.village.toLowerCase().includes(q) ||
              inv.workSummary.toLowerCase().includes(q);
            if (!matches) return false;
          }
          return true;
        })
        .sort((a, b) => b.sequence - a.sequence);

      const counts = {
        all: base.length,
        paid: base.filter((i) => i.status === "PAID").length,
        pending: base.filter((i) => i.status === "UNPAID").length,
        partial: base.filter((i) => i.status === "PARTIAL").length,
      };

      const filtered = base.filter((inv) => {
        if (
          query.status &&
          query.status !== "ALL" &&
          inv.status !== query.status
        )
          return false;
        if (query.tab === "PAID") return inv.status === "PAID";
        if (query.tab === "PENDING") return inv.status === "UNPAID";
        if (query.tab === "PARTIAL") return inv.status === "PARTIAL";
        return true;
      });

      const pageSize = query.pageSize || 8;
      const page = query.page || 1;
      return {
        items: filtered
          .slice((page - 1) * pageSize, page * pageSize)
          .map(enrichDemoInvoice),
        total: filtered.length,
        page,
        pageSize,
        counts,
      };
    },

    get(id: string): DemoExtendedInvoice | null {
      const found = state.invoices.find(
        (i) => i.id === id || i.invoiceNumber === id,
      );
      return found ? enrichDemoInvoice(found) : null;
    },

    issue(jobId: string): DemoExtendedInvoice {
      const existing = state.invoices.find(
        (item) => item.jobId === jobId && item.lifecycle === "ISSUED",
      );
      if (existing) return existing;
      const job = state.jobs.find(
        (item) =>
          item.id === jobId &&
          (item.state === "COMPLETED" || item.state === "DRAFT"),
      );
      if (!job) throw new Error("Completed job unavailable");
      const farmer = state.farmers.find((item) => item.id === job.farmerId);
      if (!farmer) throw new Error("Farmer unavailable");

      const sequence = state.nextSeq.invoice++;
      const prefix = demoSession.business.invoicePrefix || "KMM";
      const allEquip = job.lines.flatMap((l) => l.equipmentIds);
      const firstEq = state.equipment.find((e) => e.id === allEquip[0]);
      const now = new Date().toISOString();

      const invoice: DemoExtendedInvoice = {
        id: `DEMO-invoice-${sequence}`,
        jobId,
        farmerId: job.farmerId,
        invoiceNumber: `${prefix}-${String(sequence).padStart(6, "0")}`,
        sequence,
        lifecycle: "ISSUED",
        issuedAt: now,
        workDate: job.workDate,
        farmerSnapshot: {
          name: farmer.name,
          mobile: farmer.mobile,
          village: farmer.village,
        },
        ownerSnapshot: {
          name: demoSession.business.name,
          phone: demoSession.business.phone || "9848012345",
          address: demoSession.business.village,
        },
        lines: job.lines.map((line) => ({
          lineId: line.lineId,
          serviceId: line.serviceId,
          equipmentIds: line.equipmentIds,
          serviceName: line.serviceNameSnapshot,
          unit: line.unit,
          quantity: line.quantity,
          ...(line.operatingHours != null && {
            operatingHours: line.operatingHours,
          }),
          ...(line.startTime != null && { startTime: line.startTime }),
          ...(line.endTime != null && { endTime: line.endTime }),
          ...(line.endDate != null && { endDate: line.endDate }),
          ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
          ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }),
          ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise,
          amountPaise: line.totalPaise,
        })),
        totalPaise: job.totalPaise,
        adjustmentPaise: 0,
        paidPaise: 0,
        duePaise: job.totalPaise,
        status: job.totalPaise === 0 ? "PAID" : "UNPAID",
        version: 1,
        workSummary: job.lines.map((l) => l.serviceNameSnapshot).join(" + "),
        machineryType: firstEq?.kind ?? "Tractor",
        farmerPhone: farmer.mobile ?? "",
      };

      state.invoices.unshift(invoice);
      job.state = "BILLED";
      job.invoiceId = invoice.id;
      job.completedAt = job.completedAt ?? now;
      job.updatedAt = now;
      emitDataSync("invoices");
      emitDataSync("jobs");
      return invoice;
    },

    adjust(
      id: string,
      amountPaise: number,
      reason: string,
    ): DemoExtendedInvoice {
      const invoice = state.invoices.find(
        (item) => item.id === id && item.lifecycle === "ISSUED",
      );
      if (!invoice || amountPaise <= 0 || amountPaise > invoice.duePaise) {
        throw new Error("Adjustment exceeds outstanding bill balance");
      }
      invoice.adjustmentPaise = (invoice.adjustmentPaise ?? 0) + amountPaise;
      invoice.adjustmentReason = reason;
      invoice.version += 1;
      recalculateInvoiceBalances(invoice);

      const now = new Date().toISOString();
      recordActivity({
        id: `ACT-ADJ-${invoice.id}-${Date.now()}`,
        kind: "INVOICE_ISSUED",
        date: istDateString(now),
        timestamp: now,
        label: `Credit adjustment on ${invoice.invoiceNumber}`,
        amountPaise,
        farmerName: invoice.farmerSnapshot.name,
        reference: invoice.invoiceNumber,
        status: invoice.status,
        entityId: invoice.id,
        entityType: "INVOICE",
      });
      emitDataSync("invoices");
      emitDataSync("payments");
      return invoice;
    },

    void(id: string, reason: string): DemoExtendedInvoice {
      const invoice = state.invoices.find(
        (item) =>
          item.id === id && item.lifecycle === "ISSUED" && item.paidPaise === 0,
      );
      if (!invoice) throw new Error("Cannot void invoice");
      invoice.lifecycle = "VOID";
      invoice.voidReason = reason;
      invoice.version += 1;
      recalculateInvoiceBalances(invoice);

      const now = new Date().toISOString();
      const linkedJob = state.jobs.find((j) => j.id === invoice.jobId);
      if (linkedJob && linkedJob.state !== "CANCELLED") {
        linkedJob.state = "CANCELLED";
        linkedJob.updatedAt = now;
        linkedJob.revisions = [
          ...(linkedJob.revisions ?? []),
          {
            action: "CANCELLED",
            reason,
            actorId: demoSession.owner.id,
            at: now,
          },
        ];
      }
      recordActivity({
        id: `ACT-VOID-${invoice.id}`,
        kind: "INVOICE_VOIDED",
        date: istDateString(now),
        timestamp: now,
        label: `Invoice ${invoice.invoiceNumber} voided`,
        amountPaise: invoice.totalPaise,
        farmerName: invoice.farmerSnapshot.name,
        reference: invoice.invoiceNumber,
        status: "VOID",
        entityId: invoice.id,
        entityType: "INVOICE",
      });
      emitDataSync("invoices");
      emitDataSync("jobs");
      return invoice;
    },
  },

  payments: {
    summary() {
      const issued = state.invoices.filter((i) => i.lifecycle === "ISSUED");
      const totalWorkPaise = issued.reduce(
        (sum, i) => sum + Math.max(0, i.totalPaise - (i.adjustmentPaise ?? 0)),
        0,
      );
      const totalPaidPaise = issued.reduce((sum, i) => sum + i.paidPaise, 0);
      const pendingPaise = issued.reduce((sum, i) => sum + i.duePaise, 0);
      const totalBills = issued.length;
      const paidBills = issued.filter((i) => i.status === "PAID").length;
      const pendingBills = totalBills - paidBills;
      const collectionPercent =
        totalWorkPaise > 0
          ? Number(((100 * totalPaidPaise) / totalWorkPaise).toFixed(1))
          : 0;
      const pendingPercent =
        totalWorkPaise > 0
          ? Number(((100 * pendingPaise) / totalWorkPaise).toFixed(1))
          : 0;
      return {
        totalWorkPaise,
        totalPaidPaise,
        pendingPaise,
        totalBills,
        paidBills,
        pendingBills,
        collectionPercent,
        pendingPercent,
      };
    },

    outstandingBalances() {
      const map = new Map<
        string,
        {
          farmerId: string;
          farmerName: string;
          village: string;
          outstandingPaise: number;
          pendingBillsCount: number;
          invoices: string[];
        }
      >();
      for (const inv of state.invoices) {
        if (inv.lifecycle !== "ISSUED" || inv.duePaise <= 0) continue;
        const fid = inv.farmerId ?? "";
        const prev = map.get(fid) ?? {
          farmerId: fid,
          farmerName: inv.farmerSnapshot.name,
          village: inv.farmerSnapshot.village,
          outstandingPaise: 0,
          pendingBillsCount: 0,
          invoices: [],
        };
        prev.outstandingPaise += inv.duePaise;
        prev.pendingBillsCount += 1;
        prev.invoices.push(inv.invoiceNumber);
        map.set(fid, prev);
      }
      return [...map.values()].sort(
        (a, b) => b.outstandingPaise - a.outstandingPaise,
      );
    },

    dues(query: {
      q?: string;
      status?: string;
      farmerId?: string;
      equipmentId?: string;
      page: number;
      pageSize: number;
    }) {
      const issued = state.invoices
        .filter((inv) => inv.lifecycle === "ISSUED")
        .filter((inv) => !query.farmerId || inv.farmerId === query.farmerId)
        .filter(
          (inv) =>
            !query.status ||
            query.status === "ALL" ||
            inv.status === query.status,
        )
        .filter(
          (inv) =>
            !query.equipmentId ||
            inv.lines.some((l) => l.equipmentIds.includes(query.equipmentId!)),
        )
        .filter((inv) => {
          if (!query.q) return true;
          const q = query.q.toLowerCase();
          return (
            inv.invoiceNumber.toLowerCase().includes(q) ||
            inv.farmerSnapshot.name.toLowerCase().includes(q) ||
            inv.farmerSnapshot.village.toLowerCase().includes(q)
          );
        })
        .sort((a, b) => b.sequence - a.sequence);

      const totalDuePaise = issued.reduce((sum, i) => sum + i.duePaise, 0);
      const start = (query.page - 1) * query.pageSize;
      const items = issued.slice(start, start + query.pageSize).map((inv) => {
        const eqIds = inv.lines.flatMap((l) => l.equipmentIds);
        const area = inv.lines
          .map((l) => farmerWorkBillingDisplay(l).quantityValue)
          .join(", ");
        const computed = computeInvoiceLineBalances(
          {
            lifecycle: inv.lifecycle,
            totalPaise: inv.totalPaise,
            adjustmentPaise: inv.adjustmentPaise ?? 0,
            paidPaise: inv.paidPaise,
            duePaise: inv.duePaise,
            lines: inv.lines.map((l) => ({
              lineId: l.lineId,
              amountPaise: l.amountPaise,
            })),
          },
          receiptRecordsForInvoice(inv.id),
        );
        const detailedLines = inv.lines.map((line, idx) => {
          const lineBal = computed.lines[idx];
          const eqNames = [
            ...new Set(
              line.equipmentIds
                .map((id) => state.equipment.find((e) => e.id === id)?.name)
                .filter(Boolean),
            ),
          ] as string[];
          return {
            lineId: line.lineId,
            serviceId: line.serviceId,
            serviceName: line.serviceName,
            equipmentIds: line.equipmentIds,
            equipmentNames: eqNames,
            machineryLabel:
              eqNames.join(" + ") || line.serviceName || "Tractor",
            unit: line.unit,
            quantity: line.quantity,
            ...(line.operatingHours != null && {
              operatingHours: line.operatingHours,
            }),
            ...(line.startTime != null && { startTime: line.startTime }),
            ...(line.endTime != null && { endTime: line.endTime }),
            ...(line.endDate != null && { endDate: line.endDate }),
            ...(line.endsNextDay != null && { endsNextDay: line.endsNextDay }),
            ...(line.totalMinutes != null && {
              totalMinutes: line.totalMinutes,
            }),
            ratePaise: line.ratePaise ?? line.amountPaise,
            amountPaise: line.amountPaise,
            paidPaise: lineBal?.paidPaise ?? 0,
            duePaise: lineBal?.duePaise ?? 0,
            status: lineBal?.status ?? "UNPAID",
            previousPayments: lineBal?.previousPayments ?? [],
          };
        });
        return {
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          jobId: inv.jobId,
          totalPaise: inv.totalPaise,
          ...(inv.adjustmentPaise
            ? { adjustmentPaise: inv.adjustmentPaise }
            : {}),
          paidPaise: inv.paidPaise,
          duePaise: inv.duePaise,
          status: inv.status,
          farmerId: inv.farmerId ?? "",
          farmerName: inv.farmerSnapshot.name,
          village: inv.farmerSnapshot.village,
          workDate: inv.workDate,
          workDescription: inv.workSummary,
          machineryTools: formatMachinerySummary(eqIds),
          areaLabel: area,
          lines: detailedLines,
          previousPayments: computed.workPayments,
          ...(computed.hasUnattributedPayments && {
            hasUnattributedPayments: true,
          }),
        };
      });

      return {
        items,
        total: issued.length,
        totalDuePaise,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    receipts(query: {
      q?: string;
      farmerId?: string;
      method?: string;
      dateRange?: string;
      page: number;
      pageSize: number;
    }) {
      const invById = new Map(state.invoices.map((i) => [i.id, i]));
      const farmerById = new Map(state.farmers.map((f) => [f.id, f]));
      const filtered = state.receipts
        .map((r) => {
          const allocs = r.allocations?.length
            ? r.allocations
            : r.invoiceId
              ? [{ invoiceId: r.invoiceId, amountPaise: r.amountPaise }]
              : [];
          const touchedInvs = allocs
            .map((a) => invById.get(a.invoiceId))
            .filter((x): x is DemoExtendedInvoice => Boolean(x));
          const primaryInv =
            touchedInvs[0] ??
            (r.invoiceId ? invById.get(r.invoiceId) : undefined);
          const farmer = farmerById.get(r.farmerId);
          const invoiceNumber =
            allocs.length > 1
              ? [
                  ...new Set(
                    allocs.map(
                      (a) =>
                        a.invoiceNumber ??
                        invById.get(a.invoiceId)?.invoiceNumber ??
                        a.invoiceId,
                    ),
                  ),
                ].join(", ")
              : (allocs[0]?.invoiceNumber ??
                primaryInv?.invoiceNumber ??
                r.invoiceId ??
                "—");
          const explicitServices = (r.allocations ?? [])
            .map((a) => a.serviceName)
            .filter((s): s is string => Boolean(s));
          const workDescription =
            [
              ...new Set(
                explicitServices.length
                  ? explicitServices
                  : touchedInvs.map((inv) => inv.workSummary),
              ),
            ].join(", ") || "Farm Machinery Work";
          const allPaid =
            touchedInvs.length > 0 &&
            touchedInvs.every((inv) => inv.duePaise === 0);
          return {
            ...r,
            farmerName:
              farmer?.name ?? primaryInv?.farmerSnapshot.name ?? "Farmer",
            invoiceNumber,
            workDescription,
            paymentType: (allPaid ||
            (primaryInv &&
              allocs.length <= 1 &&
              r.amountPaise >= primaryInv.totalPaise)
              ? "Full"
              : "Partial") as "Full" | "Partial",
          };
        })
        .filter((r) => !query.farmerId || r.farmerId === query.farmerId)
        .filter(
          (r) =>
            !query.method ||
            query.method === "ALL" ||
            r.method === query.method,
        )
        .filter(
          (r) =>
            !query.dateRange ||
            parsePaymentFilter(query.dateRange, r.paymentDate),
        )
        .filter((r) => {
          if (!query.q) return true;
          const q = query.q.toLowerCase();
          return (
            r.farmerName.toLowerCase().includes(q) ||
            r.invoiceNumber.toLowerCase().includes(q) ||
            (r.reference ?? "").toLowerCase().includes(q)
          );
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const start = (query.page - 1) * query.pageSize;
      return {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    post(input: ReceiptInput, key: string) {
      const existing = state.idempotency.get(key);
      if (existing) return existing;

      const inv = state.invoices.find(
        (i) => i.id === input.invoiceId && i.lifecycle === "ISSUED",
      );
      if (!inv || input.amountPaise <= 0 || input.amountPaise > inv.duePaise) {
        throw new Error("Payment exceeds due amount or invoice is unavailable");
      }

      let resolvedLineId = input.lineId;
      let resolvedServiceName: string | undefined;
      if (input.lineId) {
        const line = inv.lines.find((l) => l.lineId === input.lineId);
        if (!line) {
          throw new Error("Selected work service not found on invoice");
        }
        resolvedServiceName = line.serviceName;
        const linePaid =
          inv.lines.length <= 1
            ? inv.paidPaise
            : state.allocations
                .filter(
                  (a) =>
                    a.invoiceId === inv.id &&
                    !a.reversedAt &&
                    a.lineId === input.lineId,
                )
                .reduce((s, a) => s + a.amountPaise, 0);
        if (linePaid + input.amountPaise > line.amountPaise) {
          throw new Error(
            "Payment amount exceeds selected work pending balance",
          );
        }
      } else if (inv.lines.length === 1) {
        resolvedLineId = inv.lines[0].lineId;
        resolvedServiceName = inv.lines[0].serviceName;
      }

      const seq = state.nextSeq.receipt++;
      const now = new Date().toISOString();
      const receipt: Receipt = {
        id: `DEMO-rec-${seq}`,
        invoiceId: inv.id,
        farmerId: inv.farmerId ?? "",
        amountPaise: input.amountPaise,
        method: input.method,
        paymentDate: input.paymentDate,
        note: input.note,
        reference: input.reference || `REC-${String(seq).padStart(4, "0")}`,
        allocations: [
          {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            jobId: inv.jobId,
            ...(resolvedLineId && { lineId: resolvedLineId }),
            ...(resolvedServiceName && { serviceName: resolvedServiceName }),
            amountPaise: input.amountPaise,
          },
        ],
        status: "POSTED",
        createdAt: now,
      };
      const allocation: DemoAllocation = {
        id: `DEMO-alloc-${seq}`,
        invoiceId: inv.id,
        jobId: inv.jobId,
        ...(resolvedLineId && { lineId: resolvedLineId }),
        ...(resolvedServiceName && { serviceName: resolvedServiceName }),
        receiptId: receipt.id,
        amountPaise: input.amountPaise,
      };

      state.receipts.unshift(receipt);
      state.allocations.push(allocation);
      recalculateInvoiceBalances(inv);

      const bal: InvoiceBalance = {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalPaise: inv.totalPaise,
        ...(inv.adjustmentPaise
          ? { adjustmentPaise: inv.adjustmentPaise }
          : {}),
        paidPaise: inv.paidPaise,
        duePaise: inv.duePaise,
        status: inv.status,
      };
      const result = { receipt, invoice: bal, invoices: [bal] };
      state.idempotency.set(key, result);
      emitDataSync("payments");
      emitDataSync("invoices");
      return result;
    },

    postFarmer(input: FarmerReceiptInput, key: string) {
      const existing = state.idempotency.get(key);
      if (existing) return existing;

      const farmer = state.farmers.find((f) => f.id === input.farmerId);
      if (!farmer) throw new Error("Farmer unavailable");

      const openInvoices = state.invoices
        .filter(
          (inv) =>
            inv.farmerId === input.farmerId &&
            inv.lifecycle === "ISSUED" &&
            inv.duePaise > 0,
        )
        .sort(
          (a, b) =>
            a.workDate.localeCompare(b.workDate) || a.sequence - b.sequence,
        );

      const totalDue = openInvoices.reduce((s, inv) => s + inv.duePaise, 0);
      if (input.amountPaise <= 0 || totalDue < input.amountPaise) {
        throw new Error("Payment amount exceeds farmer pending balance");
      }

      let allocationsToApply: {
        invoiceId: string;
        invoiceNumber: string;
        jobId: string;
        lineId?: string;
        serviceName?: string;
        amountPaise: number;
      }[] = [];

      const openMap = new Map(openInvoices.map((inv) => [inv.id, inv]));

      if (input.allocationMode === "MANUAL") {
        const requested = input.allocations ?? [];
        const sumReq = requested.reduce((s, a) => s + a.amountPaise, 0);
        if (!requested.length || sumReq !== input.amountPaise) {
          throw new Error("Manual allocations must equal payment amount");
        }
        const seen = new Set<string>();
        const sumByInvoice = new Map<string, number>();
        for (const req of requested) {
          const keyPair = `${req.invoiceId}::${req.lineId ?? "__INV__"}`;
          if (seen.has(keyPair)) {
            throw new Error("Duplicate work or bill in allocation");
          }
          seen.add(keyPair);
          const target = openMap.get(req.invoiceId);
          if (!target) {
            throw new Error("Allocated work or invoice is not eligible");
          }
          const nextInvTotal =
            (sumByInvoice.get(req.invoiceId) ?? 0) + req.amountPaise;
          if (nextInvTotal > target.duePaise) {
            throw new Error("Allocated amount exceeds invoice pending balance");
          }
          sumByInvoice.set(req.invoiceId, nextInvTotal);

          let lineId = req.lineId;
          let serviceName = req.serviceName;
          if (lineId) {
            const targetLine = target.lines.find((l) => l.lineId === lineId);
            if (!targetLine) {
              throw new Error("Allocated service line not found on invoice");
            }
            serviceName = targetLine.serviceName;
            const existingLinePaid =
              target.lines.length <= 1
                ? target.paidPaise
                : state.allocations
                    .filter(
                      (a) =>
                        a.invoiceId === req.invoiceId &&
                        !a.reversedAt &&
                        a.lineId === lineId,
                    )
                    .reduce((s, a) => s + a.amountPaise, 0);
            if (existingLinePaid + req.amountPaise > targetLine.amountPaise) {
              throw new Error(
                "Allocated amount exceeds service pending balance",
              );
            }
          } else if (target.lines.length === 1) {
            lineId = target.lines[0].lineId;
            serviceName = target.lines[0].serviceName;
          }

          allocationsToApply.push({
            invoiceId: target.id,
            invoiceNumber: target.invoiceNumber,
            jobId: target.jobId,
            ...(lineId && { lineId }),
            ...(serviceName && { serviceName }),
            amountPaise: req.amountPaise,
          });
        }
      } else {
        allocationsToApply = allocateFarmerPaymentOldestFirst(
          input.amountPaise,
          openInvoices.map((inv) => ({
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            workDate: inv.workDate,
            duePaise: inv.duePaise,
          })),
        )
          .filter((item) => item.allocatedPaise > 0)
          .map((item) => {
            const target = openMap.get(item.invoiceId)!;
            const soleLine =
              target.lines.length === 1 ? target.lines[0] : undefined;
            return {
              invoiceId: item.invoiceId,
              invoiceNumber: item.invoiceNumber,
              jobId: target.jobId,
              ...(soleLine && {
                lineId: soleLine.lineId,
                serviceName: soleLine.serviceName,
              }),
              amountPaise: item.allocatedPaise,
            };
          });
      }

      if (!allocationsToApply.length) {
        throw new Error("No open invoices available for allocation");
      }

      const seq = state.nextSeq.receipt++;
      const now = new Date().toISOString();
      const receipt: Receipt = {
        id: `DEMO-rec-${seq}`,
        ...(allocationsToApply.length === 1
          ? { invoiceId: allocationsToApply[0].invoiceId }
          : {}),
        farmerId: input.farmerId,
        amountPaise: input.amountPaise,
        method: input.method,
        paymentDate: input.paymentDate,
        note: input.note,
        reference: input.reference || `REC-${String(seq).padStart(4, "0")}`,
        allocations: allocationsToApply,
        status: "POSTED",
        createdAt: now,
      };
      state.receipts.unshift(receipt);

      const touchedIds = new Set<string>();
      for (let i = 0; i < allocationsToApply.length; i++) {
        const alloc = allocationsToApply[i];
        state.allocations.push({
          id: `DEMO-alloc-${seq}-${i + 1}`,
          invoiceId: alloc.invoiceId,
          jobId: alloc.jobId,
          ...(alloc.lineId && { lineId: alloc.lineId }),
          ...(alloc.serviceName && { serviceName: alloc.serviceName }),
          receiptId: receipt.id,
          amountPaise: alloc.amountPaise,
        });
        touchedIds.add(alloc.invoiceId);
      }

      const balances: InvoiceBalance[] = [];
      for (const invId of touchedIds) {
        const inv = openMap.get(invId)!;
        recalculateInvoiceBalances(inv);
        balances.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          totalPaise: inv.totalPaise,
          ...(inv.adjustmentPaise
            ? { adjustmentPaise: inv.adjustmentPaise }
            : {}),
          paidPaise: inv.paidPaise,
          duePaise: inv.duePaise,
          status: inv.status,
        });
      }

      const result = {
        receipt,
        invoice: balances[0],
        invoices: balances,
      };
      state.idempotency.set(key, result);
      emitDataSync("payments");
      emitDataSync("invoices");
      return result;
    },

    reverse(id: string, reason: string) {
      const receipt = state.receipts.find(
        (r) => r.id === id && r.status === "POSTED",
      );
      if (!receipt) throw new Error("Receipt not found or already reversed");
      const now = new Date().toISOString();
      receipt.status = "REVERSED";
      receipt.reversalReason = reason;
      receipt.reversedAt = now;

      const touchedInvoiceIds = new Set<string>();
      for (const alloc of state.allocations) {
        if (alloc.receiptId === receipt.id && !alloc.reversedAt) {
          alloc.reversedAt = now;
          touchedInvoiceIds.add(alloc.invoiceId);
        }
      }
      if (receipt.invoiceId) touchedInvoiceIds.add(receipt.invoiceId);

      const balances: InvoiceBalance[] = [];
      for (const invId of touchedInvoiceIds) {
        const inv = state.invoices.find((i) => i.id === invId);
        if (!inv) continue;
        recalculateInvoiceBalances(inv);
        balances.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          totalPaise: inv.totalPaise,
          ...(inv.adjustmentPaise
            ? { adjustmentPaise: inv.adjustmentPaise }
            : {}),
          paidPaise: inv.paidPaise,
          duePaise: inv.duePaise,
          status: inv.status,
        });
      }
      if (!balances.length) throw new Error("Linked invoice missing");

      const firstInv = state.invoices.find(
        (i) => i.id === balances[0].invoiceId,
      )!;
      recordActivity({
        id: `ACT-REV-${receipt.id}`,
        kind: "PAYMENT_REVERSED",
        date: istDateString(now),
        timestamp: now,
        label: `Payment reversed (${balances.map((b) => b.invoiceNumber).join(", ")})`,
        amountPaise: receipt.amountPaise,
        farmerName: firstInv.farmerSnapshot.name,
        reference: receipt.reference || receipt.id,
        status: "REVERSED",
        entityId: receipt.id,
        entityType: "PAYMENT",
      });

      emitDataSync("payments");
      emitDataSync("invoices");
      return {
        receipt,
        invoice: balances[0],
        invoices: balances,
      };
    },

    get(id: string): Receipt | null {
      return state.receipts.find((r) => r.id === id) ?? null;
    },
  },
};

export { equipmentImagePath };
