import { type AddressInfo } from "node:net";
import type { Server } from "node:http";
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  farmerWorkRecords,
  farmerWorkBillingDisplay,
  filterFarmerWorkRecords,
  summarizeFarmerWorkRecords,
  istDateString,
} from "@kisan/domain";
import { issueRegistrationCode } from "../services/auth.crypto";
import { createAuthService } from "../services/auth.service";
import {
  initializeAuthCollections,
  mongoAuthRepository,
} from "../services/auth.repository";
import { createApp } from "../app";
import { FarmerModel } from "../models/Farmer.model";
import { EquipmentModel } from "../models/Equipment.model";
import { ServiceModel } from "../models/Service.model";
import { JobModel } from "../models/Job.model";
import { InvoiceModel } from "../models/Invoice.model";
import { ReceiptModel } from "../models/Receipt.model";
import { AllocationModel } from "../models/Allocation.model";
import { mkdtempSync, existsSync as fileExistsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  reconcileBusiness,
  reconcileBusinessModules,
} from "../services/reconciliation.repository";
import {
  executeUnbilledMigration,
  previewUnbilledMigration,
} from "../services/migration.service";

const secret = "Reconcile-test-registration-secret-1234567890";
let replica: MongoMemoryReplSet;
let server: Server;
let base: string;

beforeAll(async () => {
  const windowsMongo =
    "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe";
  replica = await MongoMemoryReplSet.create({
    binary: {
      systemBinary:
        process.env.MONGOMS_SYSTEM_BINARY ??
        (process.platform === "win32" && existsSync(windowsMongo)
          ? windowsMongo
          : undefined),
    },
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60_000 }],
  });
  await mongoose.connect(replica.getUri());
  await initializeAuthCollections();
  for (const model of [
    FarmerModel,
    EquipmentModel,
    ServiceModel,
    JobModel,
    InvoiceModel,
    ReceiptModel,
    AllocationModel,
  ]) {
    await model.createIndexes();
  }
  server = createApp({
    auth: createAuthService(mongoAuthRepository, secret),
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
}, 120_000);

it("keeps four dated sample works and six real receipts in their individual work accounts", async () => {
  const { cookie, businessId } = await createOwnerSession("workwise-sample");
  const farmer = (
    await api<{ id: string }>("/farmers", {
      method: "POST",
      cookie,
      body: { name: "Sample Workwise Farmer", village: "Sample Village" },
    })
  ).data;
  const tractor = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Mahindra Tractor",
        kind: "TRACTOR",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;
  const tools = await Promise.all(
    ["ROTAVATOR", "PLOUGH", "CULTIVATOR"].map(
      async (kind) =>
        (
          await api<{ id: string }>("/equipment", {
            method: "POST",
            cookie,
            body: { name: kind, kind, active: true, status: "ACTIVE" },
          })
        ).data,
    ),
  );
  const serviceSpecs = [
    { name: "Rotavator", rate: 150000, tool: tools[0].id },
    { name: "Ploughing", rate: 120000, tool: tools[1].id },
    { name: "Cultivator", rate: 100000, tool: tools[2].id },
  ];
  const services = await Promise.all(
    serviceSpecs.map(
      async (spec) =>
        (
          await api<{ id: string }>("/services", {
            method: "POST",
            cookie,
            body: {
              name: spec.name,
              unit: "ACRE",
              defaultRatePaise: spec.rate,
              equipmentIds: [tractor.id, spec.tool],
              active: true,
            },
          })
        ).data,
    ),
  );
  const workSpecs = [
    { date: "2026-11-20", service: 0, quantity: "4" },
    { date: "2026-11-24", service: 1, quantity: "3" },
    { date: "2026-11-27", service: 2, quantity: "5" },
    { date: "2025-12-15", service: 0, quantity: "2" },
  ];
  const jobs: Array<{ id: string; invoiceId: string }> = [];
  for (const [index, spec] of workSpecs.entries()) {
    const job = await api<{ id: string; invoiceId: string }>("/jobs", {
      method: "POST",
      cookie,
      key: `workwise-sample-job-${index}`,
      body: {
        farmerId: farmer.id,
        workDate: spec.date,
        village: "Sample Village",
        state: "COMPLETED",
        lines: [
          {
            serviceId: services[spec.service].id,
            equipmentIds: [tractor.id, serviceSpecs[spec.service].tool],
            unit: "ACRE",
            quantity: spec.quantity,
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    });
    expect(job.status).toBe(201);
    jobs.push(job.data);
  }
  const receiptSpecs = [
    { job: 0, date: "2026-11-22", amount: 200000, method: "CASH" },
    { job: 0, date: "2026-11-25", amount: 100000, method: "UPI" },
    { job: 0, date: "2026-11-28", amount: 50000, method: "CASH" },
    { job: 1, date: "2026-11-26", amount: 360000, method: "CASH" },
    { job: 3, date: "2025-12-17", amount: 100000, method: "CASH" },
    { job: 3, date: "2026-01-05", amount: 200000, method: "UPI" },
  ];
  for (const [index, spec] of receiptSpecs.entries()) {
    const receipt = await api("/payments/receipts", {
      method: "POST",
      cookie,
      key: `workwise-sample-receipt-${index}`,
      body: {
        invoiceId: jobs[spec.job].invoiceId,
        jobId: jobs[spec.job].id,
        amountPaise: spec.amount,
        method: spec.method,
        paymentDate: spec.date,
      },
    });
    expect(receipt.status).toBe(201);
  }
  const response = await api<import("@kisan/contracts").FarmerStatement>(
    `/farmers/${farmer.id}/statement`,
    { cookie },
  );
  expect(response.status).toBe(200);
  expect(response.data.kpis).toEqual({
    completedWorks: 4,
    totalAmountPaise: 1760000,
    totalPaidPaise: 1010000,
    pendingAmountPaise: 750000,
  });
  const records = farmerWorkRecords(response.data);
  expect(summarizeFarmerWorkRecords(records)).toMatchObject({
    recordCount: 4,
    completedWorks: 4,
    totalPaise: 1760000,
    paidPaise: 1010000,
    pendingPaise: 750000,
  });
  expect(
    records.find((record) => record.jobId === jobs[0].id)?.payments,
  ).toHaveLength(3);
  expect(
    records.find((record) => record.jobId === jobs[2].id)?.payments,
  ).toHaveLength(0);
  const year2025 = filterFarmerWorkRecords(records, { year: "2025" });
  expect(year2025[0].payments.map((payment) => payment.paymentDate)).toContain(
    "2026-01-05",
  );
  expect(summarizeFarmerWorkRecords(year2025)).toMatchObject({
    recordCount: 1,
    totalPaise: 300000,
    paidPaise: 300000,
    pendingPaise: 0,
  });
  expect(
    summarizeFarmerWorkRecords(
      filterFarmerWorkRecords(records, { year: "2026" }),
    ),
  ).toMatchObject({
    recordCount: 3,
    totalPaise: 1460000,
    paidPaise: 710000,
    pendingPaise: 750000,
  });
  expect(await reconcileBusiness(businessId)).toEqual([]);
}, 120_000);

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  await mongoose.disconnect();
  if (replica) await replica.stop();
});

type MachineryStatRow = {
  equipmentId?: string;
  worksCount: number;
  associatedWorkPaise?: number;
  utilizationPct?: number;
};

type JsonBody = {
  data?: unknown;
  error?: unknown;
};

async function api<T = unknown>(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
    key?: string;
  } = {},
) {
  const response = await fetch(base + path, {
    method: options.method ?? "GET",
    headers: {
      ...(options.method &&
        options.method !== "GET" && {
          "X-Kisan-Request": "1",
        }),
      ...(options.body !== undefined && {
        "Content-Type": "application/json",
      }),
      ...(options.cookie && { Cookie: options.cookie }),
      ...(options.key && { "Idempotency-Key": options.key }),
    },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  });
  const data = response.headers
    .get("content-type")
    ?.includes("application/json")
    ? ((await response.json()) as JsonBody)
    : null;
  return {
    status: response.status,
    data: data?.data as T,
    error: data?.error,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

async function createOwnerSession(suffix: string) {
  const email = `owner-${suffix}@example.test`;
  const reg = await api("/auth/register", {
    method: "POST",
    body: {
      email,
      password: "StrongPassword#2026!",
      displayName: `Owner ${suffix}`,
      businessName: `Kisan Fleet ${suffix}`,
      village: "Mancherial",
      preferredLanguage: "en",
      verificationCode: issueRegistrationCode(
        email,
        secret,
        Math.floor(Date.now() / 1000) + 3600,
      ),
    },
  });
  expect(reg.status).toBe(201);
  const login = await api("/auth/login", {
    method: "POST",
    body: { email, password: "StrongPassword#2026!" },
  });
  expect(login.status).toBe(200);
  const me = await api<{ business: { id: string } }>("/auth/me", {
    cookie: login.cookie,
  });
  return {
    cookie: login.cookie!,
    businessId: me.data.business.id,
  };
}

it("enforces complete single-source-of-truth synchronization and reconciliation across all 10 workflows", async () => {
  const { cookie, businessId } = await createOwnerSession("sync");
  const today = istDateString(new Date());
  const from = `${today.slice(0, 7)}-01`;
  const to = today;

  // Test 1: Register farmer
  const farmerRes = await api<{ id: string }>("/farmers", {
    method: "POST",
    cookie,
    body: {
      name: "Ramesh Reddy",
      village: "Lingampalli",
      mobile: "9876543210",
    },
  });
  expect(farmerRes.status).toBe(201);
  const farmerId = farmerRes.data.id;

  // Test 2: Register tractor & implement dynamically
  const tractorRes = await api<{ id: string }>("/equipment", {
    method: "POST",
    cookie,
    body: {
      name: "Mahindra Tractor 575",
      kind: "TRACTOR",
      active: true,
      status: "ACTIVE",
    },
  });
  const rotavatorRes = await api<{ id: string }>("/equipment", {
    method: "POST",
    cookie,
    body: {
      name: "Shaktiman Rotavator",
      kind: "ROTAVATOR",
      active: true,
      status: "ACTIVE",
    },
  });
  expect(tractorRes.status).toBe(201);
  expect(rotavatorRes.status).toBe(201);
  const tractorId = tractorRes.data.id;
  const rotavatorId = rotavatorRes.data.id;

  type DashPayload = {
    farmersCount?: number;
    farmerCount?: number;
    completedJobCount: number;
    workValuePaise: number;
    billedRevenuePaise?: number;
    collectionsPaise: number;
    outstandingPaise: number;
    fleetUtilizationPct?: number;
    machineryUtilizationPct?: number;
    machineryStats: MachineryStatRow[];
    recentActivity: Array<{ kind: string; entityId?: string; label: string }>;
    pendingPaymentsTopFarmers: Array<{
      farmerId?: string;
      unpaidWorksCount?: number;
      pendingPaise: number;
    }>;
  };

  // Zero-work check: both equipment appear on Dashboard with "Not enough data" (undefined pct)
  let dash = (
    await api<DashPayload>(`/dashboard?from=${from}&to=${to}&asOf=${to}`, {
      cookie,
    })
  ).data;
  expect(dash.farmerCount).toBe(1);
  expect(dash.machineryStats).toHaveLength(2);
  expect(
    dash.machineryStats.every(
      (m) => m.worksCount === 0 && m.utilizationPct === undefined,
    ),
  ).toBe(true);

  // Configure available hours on both assets (0 operating hrs -> 0%)
  await api(`/equipment/${tractorId}`, {
    method: "PATCH",
    cookie,
    body: { availabilityRecords: [{ from, to, hours: 10 }] },
  });
  await api(`/equipment/${rotavatorId}`, {
    method: "PATCH",
    cookie,
    body: { availabilityRecords: [{ from, to, hours: 10 }] },
  });
  dash = (
    await api<DashPayload>(`/dashboard?from=${from}&to=${to}&asOf=${to}`, {
      cookie,
    })
  ).data;
  expect(dash.machineryUtilizationPct).toBe(0);
  expect(dash.machineryStats.every((m) => m.utilizationPct === 0)).toBe(true);

  // Create combined service
  const srvRes = await api<{ id: string }>("/services", {
    method: "POST",
    cookie,
    body: {
      name: "Rotavation Combo",
      unit: "ACRE",
      defaultRatePaise: 150000,
      equipmentIds: [tractorId, rotavatorId],
      active: true,
    },
  });
  expect(srvRes.status).toBe(201);
  const serviceId = srvRes.data.id;

  // Test 3: Complete combined Tractor + Rotavator job (4 acres, 3 hrs, ₹6,000 = 600,000 paise)
  // Auto-generates invoice immediately inside the transaction
  const jobRes = await api<{
    id: string;
    state: string;
    invoiceId: string | null;
    invoiceNumber?: string;
    updatedFarmerPendingPaise?: number;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "auto-bill-job-001",
    body: {
      farmerId,
      workDate: today,
      village: "Lingampalli",
      state: "COMPLETED",
      lines: [
        {
          serviceId,
          equipmentIds: [tractorId, rotavatorId],
          unit: "ACRE",
          quantity: "4",
          operatingHours: "3",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(jobRes.status).toBe(201);
  expect(jobRes.data.state).toBe("BILLED");
  expect(jobRes.data.invoiceId).toBeTruthy();
  expect(jobRes.data.invoiceNumber).toBeTruthy();
  expect(jobRes.data.updatedFarmerPendingPaise).toBe(600000);
  const jobId = jobRes.data.id;
  const invoiceId = jobRes.data.invoiceId!;

  // Duplicate retry with same idempotency key returns identical job & invoice
  const retryJob = await api<{ id: string; invoiceId: string | null }>(
    "/jobs",
    {
      method: "POST",
      cookie,
      key: "auto-bill-job-001",
      body: {
        farmerId,
        workDate: today,
        village: "Lingampalli",
        state: "COMPLETED",
        lines: [
          {
            serviceId,
            equipmentIds: [tractorId, rotavatorId],
            unit: "ACRE",
            quantity: "4",
            operatingHours: "3",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    },
  );
  expect(retryJob.data.id).toBe(jobId);
  expect(retryJob.data.invoiceId).toBe(invoiceId);

  // Verify no double counting and pending immediately reflects auto-generated invoice
  dash = (
    await api<DashPayload>(`/dashboard?from=${from}&to=${to}&asOf=${to}`, {
      cookie,
    })
  ).data;
  expect(dash.completedJobCount).toBe(1);
  expect(dash.workValuePaise).toBe(600000);
  expect(dash.outstandingPaise).toBe(600000);
  expect(
    dash.recentActivity.filter((item) => item.entityId === jobId),
  ).toHaveLength(1);
  expect(
    dash.recentActivity.find((item) => item.entityId === jobId)?.label,
  ).toContain("Work recorded and billed");
  expect(
    dash.recentActivity.some(
      (item) =>
        item.kind === "INVOICE_GENERATED" && item.entityId === invoiceId,
    ),
  ).toBe(false);
  expect(dash.pendingPaymentsTopFarmers[0]).toMatchObject({
    farmerId,
    unpaidWorksCount: 1,
    pendingPaise: 600000,
  });
  expect(dash.machineryUtilizationPct).toBe(30);
  const tStat = dash.machineryStats.find((m) => m.equipmentId === tractorId)!;
  const rStat = dash.machineryStats.find((m) => m.equipmentId === rotavatorId)!;
  expect(tStat.worksCount).toBe(1);
  expect(rStat.worksCount).toBe(1);
  expect(tStat.associatedWorkPaise).toBe(600000);
  expect(rStat.associatedWorkPaise).toBe(600000);
  expect(tStat.utilizationPct).toBe(30);
  expect(rStat.utilizationPct).toBe(30);

  // Test 4: Issuing again via /invoices is idempotent and returns the same invoice
  const invRes = await api<{ id: string }>("/invoices", {
    method: "POST",
    cookie,
    body: { jobId },
  });
  expect(invRes.status).toBe(201);
  expect(invRes.data.id).toBe(invoiceId);

  // Test 5: Partial payment (₹2,000) -> Payment summary, Farmer, Invoice, Dashboard, Reports agree
  const partRes = await api<{ invoice: { status: string } }>(
    "/payments/receipts",
    {
      method: "POST",
      cookie,
      key: "mongo-part-1",
      body: {
        invoiceId,
        amountPaise: 200000,
        method: "UPI",
        paymentDate: today,
      },
    },
  );
  expect(partRes.status).toBe(201);
  expect(partRes.data.invoice.status).toBe("PARTIAL");

  // Test 6: Full payment (₹4,000) -> PAID
  const fullRes = await api<{
    invoice: { status: string };
    receipt: { id: string };
  }>("/payments/receipts", {
    method: "POST",
    cookie,
    key: "mongo-full-2",
    body: {
      invoiceId,
      amountPaise: 400000,
      method: "CASH",
      paymentDate: today,
    },
  });
  expect(fullRes.status).toBe(201);
  expect(fullRes.data.invoice.status).toBe("PAID");
  const fullReceiptId = fullRes.data.receipt.id;

  type PaySummary = { totalPaidPaise: number; pendingPaise: number };
  const paySummaryPaid = (
    await api<PaySummary>("/payments/summary", { cookie })
  ).data;
  expect(paySummaryPaid.totalPaidPaise).toBe(600000);
  expect(paySummaryPaid.pendingPaise).toBe(0);

  // Test 7: Payment reversal -> collections decrease, outstanding restores to ₹4,000
  const revRes = await api<{ invoice: { status: string; duePaise: number } }>(
    `/payments/receipts/${fullReceiptId}/reverse`,
    {
      method: "POST",
      cookie,
      body: { reason: "Cheque bounced" },
    },
  );
  expect(revRes.status).toBe(200);
  expect(revRes.data.invoice.status).toBe("PARTIAL");
  expect(revRes.data.invoice.duePaise).toBe(400000);

  const [dashFinal, repFinal, farmerDetail, paySummaryRev, invList] =
    await Promise.all([
      api<DashPayload>(`/dashboard?from=${from}&to=${to}&asOf=${to}`, {
        cookie,
      }),
      api<{
        summary: {
          workValuePaise: number;
          collectionsPaise: number;
          outstandingPaise: number;
        };
      }>(
        `/reports?from=${from}&to=${to}&asOf=${to}&groupBy=month&tractorId=${tractorId}&implementId=${rotavatorId}`,
        { cookie },
      ),
      api<{ paidAmountPaise: number; pendingAmountPaise: number }>(
        `/farmers/${farmerId}`,
        { cookie },
      ),
      api<PaySummary>("/payments/summary", { cookie }),
      api<{ counts: { partial: number } }>("/invoices?page=1&pageSize=10", {
        cookie,
      }),
    ]);

  expect(dashFinal.data.workValuePaise).toBe(600000);
  expect(dashFinal.data.collectionsPaise).toBe(200000);
  expect(dashFinal.data.outstandingPaise).toBe(400000);
  expect(dashFinal.data.completedJobCount).toBe(1);
  expect(dashFinal.data.pendingPaymentsTopFarmers[0]).toMatchObject({
    farmerId,
    unpaidWorksCount: 1,
    pendingPaise: 400000,
  });
  expect(repFinal.data.summary.workValuePaise).toBe(600000);
  expect(repFinal.data.summary.collectionsPaise).toBe(200000);
  expect(repFinal.data.summary.outstandingPaise).toBe(400000);
  expect(farmerDetail.data.paidAmountPaise).toBe(200000);
  expect(farmerDetail.data.pendingAmountPaise).toBe(400000);
  expect(paySummaryRev.data.totalPaidPaise).toBe(200000);
  expect(paySummaryRev.data.pendingPaise).toBe(400000);
  expect(invList.data.counts.partial).toBe(1);

  // Run formal ledger + module reconciliation assertions
  const ledgerIssues = await reconcileBusiness(businessId);
  expect(ledgerIssues).toEqual([]);
  const moduleCheck = await reconcileBusinessModules(businessId, {
    from,
    to,
    asOf: to,
  });
  expect(moduleCheck.ok).toBe(true);
  expect(moduleCheck.issues).toEqual([]);
}, 120_000);

it("supports farmer account multi-invoice allocation, adjustments, Khata PDF, corrections, and safe unbilled migration", async () => {
  const { cookie, businessId } = await createOwnerSession("khata");
  const today = istDateString(new Date());
  const from = `${today.slice(0, 7)}-01`;

  const farmerRes = await api<{ id: string }>("/farmers", {
    method: "POST",
    cookie,
    body: { name: "Ravi Khata", village: "Madhapur", mobile: "9876543210" },
  });
  const farmerId = farmerRes.data.id;
  const eqRes = await api<{ id: string }>("/equipment", {
    method: "POST",
    cookie,
    body: {
      name: "Tractor 575",
      kind: "TRACTOR",
      active: true,
      status: "ACTIVE",
    },
  });
  const eqId = eqRes.data.id;
  const srvRes = await api<{ id: string }>("/services", {
    method: "POST",
    cookie,
    body: {
      name: "Rotavation",
      unit: "ACRE",
      defaultRatePaise: 150000,
      equipmentIds: [eqId],
      active: true,
    },
  });
  const serviceId = srvRes.data.id;

  // Create two completed auto-billed jobs: ₹6,000 + ₹4,500 = ₹10,500
  const j1 = await api<{
    id: string;
    invoiceId: string;
    invoiceNumber: string;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "khata-job-1",
    body: {
      farmerId,
      workDate: today,
      village: "Madhapur",
      state: "COMPLETED",
      lines: [
        {
          serviceId,
          equipmentIds: [eqId],
          unit: "ACRE",
          quantity: "4",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  const j2 = await api<{
    id: string;
    invoiceId: string;
    invoiceNumber: string;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "khata-job-2",
    body: {
      farmerId,
      workDate: today,
      village: "Madhapur",
      state: "COMPLETED",
      lines: [
        {
          serviceId,
          equipmentIds: [eqId],
          unit: "ACRE",
          quantity: "3",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(j1.status).toBe(201);
  expect(j2.status).toBe(201);

  // Farmer lump-sum payment ₹8,000 allocates ₹6,000 -> Bill 1 PAID, ₹2,000 -> Bill 2 PARTIAL
  const farmerPay = await api<{
    receipt: {
      id: string;
      allocations: { invoiceId: string; amountPaise: number }[];
    };
    invoices: { invoiceId: string; status: string; duePaise: number }[];
  }>("/payments/farmer", {
    method: "POST",
    cookie,
    key: "khata-lump-001",
    body: {
      farmerId,
      amountPaise: 800000,
      method: "UPI",
      paymentDate: today,
      allocationMode: "OLDEST_FIRST",
    },
  });
  expect(farmerPay.status).toBe(201);
  expect(farmerPay.data.receipt.allocations).toHaveLength(2);
  expect(farmerPay.data.invoices.map((i) => [i.status, i.duePaise])).toEqual([
    ["PAID", 0],
    ["PARTIAL", 250000],
  ]);

  // Apply ₹500 adjustment on remaining ₹2,500 balance -> due becomes ₹2,000
  const adjRes = await api<{ duePaise: number; adjustmentPaise: number }>(
    `/invoices/${j2.data.invoiceId}/adjust`,
    {
      method: "POST",
      cookie,
      body: { amountPaise: 50000, reason: "Diesel adjustment discount" },
    },
  );
  expect(adjRes.status).toBe(200);
  expect(adjRes.data.adjustmentPaise).toBe(50000);
  expect(adjRes.data.duePaise).toBe(200000);

  // Paid work cannot be corrected directly (409)
  const blockedCorrect = await api(`/jobs/${j2.data.id}`, {
    method: "PATCH",
    cookie,
    body: {
      reason: "Try editing paid work",
      village: "Other",
    },
  });
  expect(blockedCorrect.status).toBe(409);

  // Verify Khata statement & PDF have zero "unbilled" text and exact closing balance ₹2,000
  const stmtRes = await api<{
    kpis: {
      completedWorks: number;
      totalAmountPaise: number;
      totalPaidPaise: number;
      pendingAmountPaise: number;
    };
    ledger: { runningBalancePaise: number }[];
  }>(`/farmers/${farmerId}/statement`, { cookie });
  expect(stmtRes.status).toBe(200);
  expect(stmtRes.data.kpis).toEqual({
    completedWorks: 2,
    totalAmountPaise: 1000000,
    totalPaidPaise: 800000,
    pendingAmountPaise: 200000,
  });
  expect(stmtRes.data.ledger.at(-1)?.runningBalancePaise).toBe(200000);

  const pdfRes = await fetch(`${base}/farmers/${farmerId}/statement/pdf`, {
    headers: { Cookie: cookie },
  });
  expect(pdfRes.status).toBe(200);
  const pdfDoc = await getDocument({
    data: new Uint8Array(await pdfRes.arrayBuffer()),
    useSystemFonts: true,
  }).promise;
  const pdfText = (await (await pdfDoc.getPage(1)).getTextContent()).items
    .map((item) => ("str" in item ? item.str : ""))
    .join(" ");
  expect(pdfText.toLowerCase()).not.toContain("unbilled");
  expect(pdfText).toContain("INR 2000.00");

  // Reversing the multi-invoice receipt restores BOTH invoices and preserves history
  const rev = await api<{ invoices: { duePaise: number }[] }>(
    `/payments/receipts/${farmerPay.data.receipt.id}/reverse`,
    { method: "POST", cookie, body: { reason: "UPI failed" } },
  );
  expect(rev.status).toBe(200);
  const stmtAfterRev = await api<{ kpis: { pendingAmountPaise: number } }>(
    `/farmers/${farmerId}/statement`,
    { cookie },
  );
  expect(stmtAfterRev.data.kpis.pendingAmountPaise).toBe(1000000);

  // Draft job creates zero financial charge; correcting + cancelling unpaid job works cleanly
  const draft = await api<{
    id: string;
    state: string;
    invoiceId: string | null;
  }>("/jobs", {
    method: "POST",
    cookie,
    body: {
      farmerId,
      workDate: today,
      village: "Madhapur",
      state: "DRAFT",
      lines: [
        {
          serviceId,
          equipmentIds: [eqId],
          unit: "ACRE",
          quantity: "2",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(draft.status).toBe(201);
  expect(draft.data.invoiceId).toBeNull();

  const completedDraft = await api<{
    id: string;
    state: string;
    invoiceId: string;
  }>(`/jobs/${draft.data.id}/complete`, { method: "POST", cookie });
  expect(completedDraft.status).toBe(200);
  expect(completedDraft.data.state).toBe("BILLED");
  expect(completedDraft.data.invoiceId).toBeTruthy();

  const corrected = await api<{ totalPaise: number }>(
    `/jobs/${draft.data.id}`,
    {
      method: "PATCH",
      cookie,
      body: {
        reason: "Measured 2.5 acres",
        lines: [
          {
            serviceId,
            equipmentIds: [eqId],
            unit: "ACRE",
            quantity: "2.5",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    },
  );
  expect(corrected.status).toBe(200);
  expect(corrected.data.totalPaise).toBe(375000);

  const cancelled = await api<{ state: string }>(
    `/jobs/${draft.data.id}/cancel`,
    {
      method: "POST",
      cookie,
      body: { reason: "Duplicate booking cancelled" },
    },
  );
  expect(cancelled.status).toBe(200);
  expect(cancelled.data.state).toBe("CANCELLED");
  const voidedInv = await api<{ status: string }>(
    `/invoices/${completedDraft.data.invoiceId}`,
    {
      cookie,
    },
  );
  expect(voidedInv.data.status).toBe("VOID");

  // Legacy unbilled work safe migration: insert a legacy COMPLETED unbilled job, preview, backup, apply idempotently
  const legacyJob = await JobModel.create({
    businessId,
    farmerId,
    workDate: today,
    village: "Madhapur",
    state: "COMPLETED",
    invoiceId: null,
    lines: [
      {
        lineId: "legacy-1",
        serviceId,
        serviceNameSnapshot: "Rotavation",
        equipmentIds: [eqId],
        unit: "ACRE",
        quantity: "2",
        pricingMode: "DEFAULT_RATE",
        defaultRateSnapshotPaise: 150000,
        totalPaise: 300000,
      },
    ],
    totalPaise: 300000,
    completedAt: new Date(`${from}T10:00:00Z`),
    createdBy: new mongoose.Types.ObjectId(),
  });

  const backupDir = mkdtempSync(join(tmpdir(), "kisan-mig-"));
  try {
    const preview = await previewUnbilledMigration(businessId);
    expect(preview.eligibleCount).toBe(1);
    expect(preview.totalEligiblePaise).toBe(300000);

    const dryRes = await executeUnbilledMigration(businessId, businessId, {
      dryRun: true,
      backupDir,
    });
    expect(dryRes.migratedCount).toBe(0);

    const applyRes = await executeUnbilledMigration(businessId, businessId, {
      dryRun: false,
      backupDir,
    });
    expect(applyRes.migratedCount).toBe(1);
    expect(applyRes.backupPath && fileExistsSync(applyRes.backupPath)).toBe(
      true,
    );

    const updatedLegacy = await JobModel.findById(legacyJob._id).lean();
    expect(updatedLegacy?.state).toBe("BILLED");
    expect(updatedLegacy?.invoiceId).toBeTruthy();

    // Idempotent second run produces zero duplicates
    const secondRun = await executeUnbilledMigration(businessId, businessId, {
      dryRun: false,
    });
    expect(secondRun.migratedCount).toBe(0);
    expect(secondRun.alreadyLinkedCount).toBe(0);
  } finally {
    rmSync(backupDir, { recursive: true, force: true });
  }

  expect(await reconcileBusiness(businessId)).toEqual([]);
  const moduleCheck = await reconcileBusinessModules(businessId, {
    from,
    to: today,
    asOf: today,
  });
  expect(moduleCheck.ok).toBe(true);
}, 120_000);

it("implements work-specific & service-level payment collection across all 6 workflow scenarios and keeps modules reconciled", async () => {
  const { cookie, businessId } = await createOwnerSession("workpay");
  const today = istDateString(new Date());
  const from = `${today.slice(0, 7)}-01`;
  const to = today;

  // Create farmer Ravi Kumar & second farmer Sita for multi-service bill test
  const raviRes = await api<{ id: string }>("/farmers", {
    method: "POST",
    cookie,
    body: { name: "Ravi WorkPay", village: "Narsapur", mobile: "9888811111" },
  });
  const sitaRes = await api<{ id: string }>("/farmers", {
    method: "POST",
    cookie,
    body: {
      name: "Sita MultiService",
      village: "Gajwel",
      mobile: "9888822222",
    },
  });
  expect(raviRes.status).toBe(201);
  expect(sitaRes.status).toBe(201);
  const raviId = raviRes.data.id;
  const sitaId = sitaRes.data.id;

  // Equipment & Services
  const tractor = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Mahindra 575 Tractor",
        kind: "TRACTOR",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;
  const ploughEq = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "MB Plough",
        kind: "PLOUGH",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;
  const rotEq = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Shaktiman Rotavator",
        kind: "ROTAVATOR",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;
  const cultEq = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Spring Cultivator",
        kind: "CULTIVATOR",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;

  const ploughSvc = (
    await api<{ id: string }>("/services", {
      method: "POST",
      cookie,
      body: {
        name: "Ploughing",
        unit: "ACRE",
        defaultRatePaise: 150000,
        equipmentIds: [tractor.id, ploughEq.id],
        active: true,
      },
    })
  ).data;
  const rotSvc = (
    await api<{ id: string }>("/services", {
      method: "POST",
      cookie,
      body: {
        name: "Rotavator",
        unit: "ACRE",
        defaultRatePaise: 225000,
        equipmentIds: [tractor.id, rotEq.id],
        active: true,
      },
    })
  ).data;
  const cultSvc = (
    await api<{ id: string }>("/services", {
      method: "POST",
      cookie,
      body: {
        name: "Cultivator",
        unit: "ACRE",
        defaultRatePaise: 150000,
        equipmentIds: [tractor.id, cultEq.id],
        active: true,
      },
    })
  ).data;

  // Farmer 1 has 3 works: Ploughing ₹6,000, Rotavator ₹4,500, Cultivator ₹3,000 (with ₹1,000 initial payment => ₹12,500 total due)
  const jobPlough = (
    await api<{ id: string; invoiceId: string }>("/jobs", {
      method: "POST",
      cookie,
      key: "wp-job-1",
      body: {
        farmerId: raviId,
        workDate: today,
        village: "Narsapur",
        state: "COMPLETED",
        lines: [
          {
            serviceId: ploughSvc.id,
            equipmentIds: [tractor.id, ploughEq.id],
            unit: "ACRE",
            quantity: "4",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    })
  ).data;
  const jobRot = (
    await api<{ id: string; invoiceId: string }>("/jobs", {
      method: "POST",
      cookie,
      key: "wp-job-2",
      body: {
        farmerId: raviId,
        workDate: today,
        village: "Narsapur",
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotSvc.id,
            equipmentIds: [tractor.id, rotEq.id],
            unit: "ACRE",
            quantity: "2",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    })
  ).data;
  const jobCult = (
    await api<{ id: string; invoiceId: string }>("/jobs", {
      method: "POST",
      cookie,
      key: "wp-job-3",
      body: {
        farmerId: raviId,
        workDate: today,
        village: "Narsapur",
        state: "COMPLETED",
        lines: [
          {
            serviceId: cultSvc.id,
            equipmentIds: [tractor.id, cultEq.id],
            unit: "ACRE",
            quantity: "2",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    })
  ).data;

  type DueLine = {
    lineId: string;
    serviceName: string;
    paidPaise: number;
    duePaise: number;
    status: string;
    previousPayments: Array<{
      receiptId: string;
      amountPaise: number;
      balanceAfterPaise: number;
      status: string;
    }>;
  };
  type DueRow = {
    invoiceId: string;
    jobId?: string;
    duePaise: number;
    paidPaise: number;
    status: string;
    lines?: DueLine[];
  };

  let raviDues = (
    await api<{ items: DueRow[] }>(
      `/payments/dues?farmerId=${raviId}&page=1&pageSize=20`,
      { cookie },
    )
  ).data.items;
  const rotDueBefore = raviDues.find((d) => d.invoiceId === jobRot.invoiceId)!;
  const cultDueBefore = raviDues.find(
    (d) => d.invoiceId === jobCult.invoiceId,
  )!;
  const ploughDueBefore = raviDues.find(
    (d) => d.invoiceId === jobPlough.invoiceId,
  )!;
  const rotLineId = rotDueBefore.lines![0].lineId;
  const ploughLineId = ploughDueBefore.lines![0].lineId;
  const cultLineId = cultDueBefore.lines![0].lineId;

  // Initial ₹1,000 paid on Cultivator => Ravi Total Due = ₹12,500
  const initCultPay = await api("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-cult-init",
    body: {
      invoiceId: jobCult.invoiceId,
      lineId: cultLineId,
      jobId: jobCult.id,
      amountPaise: 100000,
      method: "CASH",
      paymentDate: today,
    },
  });
  expect(initCultPay.status).toBe(201);

  // Scenario 1: Partial payment ₹3,000 against Rotavator ₹4,500
  const rotPartPay = await api<{
    invoice: { status: string; paidPaise: number; duePaise: number };
  }>("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-rot-part-1",
    body: {
      invoiceId: jobRot.invoiceId,
      lineId: rotLineId,
      jobId: jobRot.id,
      amountPaise: 300000,
      method: "UPI",
      paymentDate: today,
      reference: "UPI-ROT-3000",
    },
  });
  expect(rotPartPay.status).toBe(201);
  expect(rotPartPay.data.invoice.status).toBe("PARTIAL");
  expect(rotPartPay.data.invoice.paidPaise).toBe(300000);
  expect(rotPartPay.data.invoice.duePaise).toBe(150000);

  // Check Farmer Statement per-work payments and other untouched works
  type FarmerStmt = {
    kpis: {
      totalAmountPaise: number;
      totalPaidPaise: number;
      pendingAmountPaise: number;
    };
    works: Array<{
      jobId: string;
      paidPaise: number;
      duePaise: number;
      status: string;
      payments?: Array<{
        amountPaise: number;
        balanceAfterPaise: number;
        reference?: string;
        status: string;
      }>;
    }>;
  };
  const raviStmt = (
    await api<FarmerStmt>(`/farmers/${raviId}/statement`, { cookie })
  ).data;
  expect(raviStmt.kpis).toEqual({
    completedWorks: 3,
    totalAmountPaise: 1350000,
    totalPaidPaise: 400000,
    pendingAmountPaise: 950000,
  });
  const rotWorkStmt = raviStmt.works.find((w) => w.jobId === jobRot.id)!;
  expect(rotWorkStmt.paidPaise).toBe(300000);
  expect(rotWorkStmt.duePaise).toBe(150000);
  expect(rotWorkStmt.payments?.[0].balanceAfterPaise).toBe(150000);
  expect(rotWorkStmt.payments?.[0].reference).toBe("UPI-ROT-3000");
  expect(raviStmt.works.find((w) => w.jobId === jobPlough.id)?.duePaise).toBe(
    600000,
  );
  expect(raviStmt.works.find((w) => w.jobId === jobCult.id)?.duePaise).toBe(
    200000,
  );

  // Scenario 2 & 6: Pay remaining ₹1,500 on Rotavator -> Rotavator PAID (0 due)
  const rotFullPay = await api<{
    invoice: { status: string; duePaise: number };
  }>("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-rot-full-2",
    body: {
      invoiceId: jobRot.invoiceId,
      lineId: rotLineId,
      jobId: jobRot.id,
      amountPaise: 150000,
      method: "CASH",
      paymentDate: today,
    },
  });
  expect(rotFullPay.status).toBe(201);
  expect(rotFullPay.data.invoice.status).toBe("PAID");
  expect(rotFullPay.data.invoice.duePaise).toBe(0);

  raviDues = (
    await api<{ items: DueRow[] }>(
      `/payments/dues?farmerId=${raviId}&status=UNPAID&page=1&pageSize=20`,
      { cookie },
    )
  ).data.items;
  expect(raviDues.some((d) => d.invoiceId === jobRot.invoiceId)).toBe(false);

  // Scenario 5: Overpayment prevention on paid Rotavator & Ploughing (max ₹6,000)
  const overRot = await api("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-over-rot",
    body: {
      invoiceId: jobRot.invoiceId,
      lineId: rotLineId,
      amountPaise: 10000,
      method: "CASH",
      paymentDate: today,
    },
  });
  expect(overRot.status).toBeGreaterThanOrEqual(400);

  const overPlough = await api("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-over-plough",
    body: {
      invoiceId: jobPlough.invoiceId,
      lineId: ploughLineId,
      amountPaise: 700000,
      method: "CASH",
      paymentDate: today,
    },
  });
  expect(overPlough.status).toBeGreaterThanOrEqual(400);

  // Scenario 3 & 4: Multi-service job (Ploughing ₹3,600 + Rotavator ₹4,500 = ₹8,100) for Sita
  const multiJob = (
    await api<{ id: string; invoiceId: string }>("/jobs", {
      method: "POST",
      cookie,
      key: "wp-multi-job",
      body: {
        farmerId: sitaId,
        workDate: today,
        village: "Gajwel",
        state: "COMPLETED",
        lines: [
          {
            serviceId: ploughSvc.id,
            equipmentIds: [tractor.id, ploughEq.id],
            unit: "ACRE",
            quantity: "2",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 180000,
          },
          {
            serviceId: rotSvc.id,
            equipmentIds: [tractor.id, rotEq.id],
            unit: "ACRE",
            quantity: "2",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
    })
  ).data;

  const multiInvRes = (
    await api<{
      id: string;
      lines: Array<{
        lineId: string;
        serviceName: string;
        amountPaise: number;
      }>;
    }>(`/invoices/${multiJob.invoiceId}`, { cookie })
  ).data;
  const multiRotLine = multiInvRes.lines.find(
    (l) => l.serviceName === "Rotavator",
  )!;
  const multiPloughLine = multiInvRes.lines.find(
    (l) => l.serviceName === "Ploughing",
  )!;

  // Pay ONLY Rotavator ₹4,500
  const payMultiRot = await api<{
    receipt: { id: string };
    invoice: { status: string; paidPaise: number; duePaise: number };
  }>("/payments/receipts", {
    method: "POST",
    cookie,
    key: "wp-multi-rot-1",
    body: {
      invoiceId: multiJob.invoiceId,
      lineId: multiRotLine.lineId,
      jobId: multiJob.id,
      amountPaise: 450000,
      method: "UPI",
      paymentDate: today,
    },
  });
  expect(payMultiRot.status).toBe(201);
  expect(payMultiRot.data.invoice.status).toBe("PARTIAL");
  expect(payMultiRot.data.invoice.paidPaise).toBe(450000);
  expect(payMultiRot.data.invoice.duePaise).toBe(360000);

  // Invoice detail reflects PAID on Rotavator line & UNPAID on Ploughing line
  const multiInvAfter = (
    await api<{
      status: string;
      lines: Array<{
        lineId: string;
        paidPaise?: number;
        duePaise?: number;
        status?: string;
      }>;
    }>(`/invoices/${multiJob.invoiceId}`, { cookie })
  ).data;
  expect(
    multiInvAfter.lines.find((l) => l.lineId === multiRotLine.lineId)?.status,
  ).toBe("PAID");
  expect(
    multiInvAfter.lines.find((l) => l.lineId === multiRotLine.lineId)?.duePaise,
  ).toBe(0);
  expect(
    multiInvAfter.lines.find((l) => l.lineId === multiPloughLine.lineId)
      ?.status,
  ).toBe("UNPAID");
  expect(
    multiInvAfter.lines.find((l) => l.lineId === multiPloughLine.lineId)
      ?.duePaise,
  ).toBe(360000);

  const workwiseStatement = (
    await api<{
      works: Array<{
        jobId: string;
        linesSummary: Array<{
          lineId: string;
          paidPaise: number;
          payments: Array<{ receiptId: string; amountPaise: number }>;
        }>;
      }>;
    }>(`/farmers/${sitaId}/statement`, { cookie })
  ).data;
  const workwiseLines = workwiseStatement.works.find(
    (work) => work.jobId === multiJob.id,
  )!.linesSummary;
  expect(
    workwiseLines.find((line) => line.lineId === multiRotLine.lineId)?.payments,
  ).toMatchObject([
    { receiptId: payMultiRot.data.receipt.id, amountPaise: 450000 },
  ]);
  expect(
    workwiseLines.find((line) => line.lineId === multiPloughLine.lineId)
      ?.payments,
  ).toEqual([]);

  // Reverse the multi-service Rotavator payment -> restores ₹8,100 UNPAID
  const revMulti = await api<{ invoice: { status: string; duePaise: number } }>(
    `/payments/receipts/${payMultiRot.data.receipt.id}/reverse`,
    { method: "POST", cookie, body: { reason: "Reversal test" } },
  );
  expect(revMulti.status).toBe(200);
  expect(revMulti.data.invoice.status).toBe("UNPAID");
  expect(revMulti.data.invoice.duePaise).toBe(810000);
  const reversedStatement = (
    await api<typeof workwiseStatement>(`/farmers/${sitaId}/statement`, {
      cookie,
    })
  ).data;
  const reversedRot = reversedStatement.works
    .find((work) => work.jobId === multiJob.id)!
    .linesSummary.find((line) => line.lineId === multiRotLine.lineId)!;
  expect(reversedRot.paidPaise).toBe(0);
  expect(reversedRot.payments[0]).toMatchObject({
    receiptId: payMultiRot.data.receipt.id,
    amountPaise: 450000,
  });

  // Full Mongo ledger & module reconciliation
  expect(await reconcileBusiness(businessId)).toEqual([]);
  const modCheck = await reconcileBusinessModules(businessId, {
    from,
    to,
    asOf: to,
  });
  expect(modCheck.ok).toBe(true);
}, 120_000);

it("persists dynamic Acres, Hours, and overnight work in MongoDB, updates auto-bills and utilization, and reconciles modules", async () => {
  const { cookie, businessId } = await createOwnerSession("hoursmongo");
  const today = istDateString(new Date());
  const from = `${today.slice(0, 7)}-01`;

  const farmer = (
    await api<{ id: string }>("/farmers", {
      method: "POST",
      cookie,
      body: { name: "Hourly Farmer", village: "Gajwel", mobile: "9555511111" },
    })
  ).data;
  const tractor = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Tractor Dual",
        kind: "TRACTOR",
        active: true,
        status: "ACTIVE",
        availabilityRecords: [{ from, to: today, hours: 30 }],
      },
    })
  ).data;
  const rotavator = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Rotavator Dual",
        kind: "ROTAVATOR",
        active: true,
        status: "ACTIVE",
        availabilityRecords: [{ from, to: today, hours: 30 }],
      },
    })
  ).data;
  const dualService = (
    await api<{ id: string }>("/services", {
      method: "POST",
      cookie,
      body: {
        name: "Rotavation Dual",
        unit: "ACRE",
        defaultRatePaise: 150000,
        supportedUnits: ["ACRE", "HOUR"],
        hourlyRatePaise: 80000,
        equipmentIds: [tractor.id, rotavator.id],
        active: true,
      },
    })
  ).data;

  // 1. Acres: 3.50 × ₹1,500 = ₹5,250
  const acreJob = await api<{
    id: string;
    totalPaise: number;
    invoiceId: string;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "hm-acre-1",
    body: {
      farmerId: farmer.id,
      workDate: today,
      village: "Gajwel",
      state: "COMPLETED",
      lines: [
        {
          serviceId: dualService.id,
          equipmentIds: [tractor.id, rotavator.id],
          unit: "ACRE",
          quantity: "3.50",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(acreJob.status).toBe(201);
  expect(acreJob.data.totalPaise).toBe(525000);

  // 2. Hours: 09:00–12:30 @ ₹800/Hr = ₹2,800 (forged quantity "1" overridden on backend)
  const dayHoursJob = await api<{
    id: string;
    totalPaise: number;
    invoiceId: string;
    lines: Array<{
      quantity: string;
      operatingHours?: string;
      totalMinutes?: number;
    }>;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "hm-hour-2",
    body: {
      farmerId: farmer.id,
      workDate: today,
      village: "Gajwel",
      state: "COMPLETED",
      lines: [
        {
          serviceId: dualService.id,
          equipmentIds: [tractor.id, rotavator.id],
          unit: "HOUR",
          quantity: "1",
          startTime: "09:00",
          endTime: "12:30",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(dayHoursJob.status).toBe(201);
  expect(dayHoursJob.data.totalPaise).toBe(280000);
  expect(dayHoursJob.data.lines[0].totalMinutes).toBe(210);
  expect(dayHoursJob.data.lines[0].operatingHours).toBe("3.5");
  expect(dayHoursJob.data.lines[0].quantity).toBe("3.50");

  // 3. Overnight 22:00–02:00 next day @ ₹800/Hr = ₹3,200
  const nightInvalid = await api("/jobs", {
    method: "POST",
    cookie,
    key: "hm-night-bad",
    body: {
      farmerId: farmer.id,
      workDate: today,
      village: "Gajwel",
      state: "COMPLETED",
      lines: [
        {
          serviceId: dualService.id,
          equipmentIds: [tractor.id, rotavator.id],
          unit: "HOUR",
          quantity: "4",
          startTime: "22:00",
          endTime: "02:00",
          endsNextDay: false,
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(nightInvalid.status).toBe(422);

  const nightJob = await api<{
    id: string;
    totalPaise: number;
    invoiceId: string;
  }>("/jobs", {
    method: "POST",
    cookie,
    key: "hm-night-ok",
    body: {
      farmerId: farmer.id,
      workDate: today,
      village: "Gajwel",
      state: "COMPLETED",
      lines: [
        {
          serviceId: dualService.id,
          equipmentIds: [tractor.id, rotavator.id],
          unit: "HOUR",
          quantity: "4",
          startTime: "22:00",
          endTime: "02:00",
          endsNextDay: true,
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(nightJob.status).toBe(201);
  expect(nightJob.data.totalPaise).toBe(320000);

  // Invoice & Farmer Statement store time fields cleanly
  const nightInv = (
    await api<{
      lines: Array<{
        startTime?: string;
        endTime?: string;
        endsNextDay?: boolean;
        totalMinutes?: number;
      }>;
    }>(`/invoices/${nightJob.data.invoiceId}`, { cookie })
  ).data;
  expect(nightInv.lines[0].startTime).toBe("22:00");
  expect(nightInv.lines[0].endTime).toBe("02:00");
  expect(nightInv.lines[0].endsNextDay).toBe(true);
  expect(nightInv.lines[0].totalMinutes).toBe(240);

  // Equipment analytics operating hours = 7.5 (3.5 + 4), jobCount = 3, no double counting
  const eqAnalytics = (
    await api<{
      totalCompletedJobs: number;
      businessWorkPaise: number;
      businessOperatingHours: number;
      byId: Record<string, { operatingHours: number; completedJobs: number }>;
    }>(`/equipment/analytics?from=${from}&to=${today}`, { cookie })
  ).data;
  expect(eqAnalytics.totalCompletedJobs).toBe(3);
  expect(eqAnalytics.businessWorkPaise).toBe(1125000);
  expect(eqAnalytics.businessOperatingHours).toBe(7.5);
  expect(eqAnalytics.byId[tractor.id].operatingHours).toBe(7.5);
  expect(eqAnalytics.byId[rotavator.id].operatingHours).toBe(7.5);

  const trolley = (
    await api<{ id: string }>("/equipment", {
      method: "POST",
      cookie,
      body: {
        name: "Transport Trolley",
        kind: "TROLLEY",
        active: true,
        status: "ACTIVE",
      },
    })
  ).data;
  const tripService = (
    await api<{ id: string }>("/services", {
      method: "POST",
      cookie,
      body: {
        name: "Trolley Transportation",
        unit: "TRIP",
        defaultRatePaise: 200000,
        equipmentIds: [tractor.id, trolley.id],
        active: true,
      },
    })
  ).data;
  const tripJob = await api<{ id: string; totalPaise: number }>("/jobs", {
    method: "POST",
    cookie,
    key: "hm-trip-4",
    body: {
      farmerId: farmer.id,
      workDate: today,
      village: "Gajwel",
      state: "COMPLETED",
      lines: [
        {
          serviceId: tripService.id,
          equipmentIds: [tractor.id, trolley.id],
          unit: "TRIP",
          quantity: "3",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    },
  });
  expect(tripJob.status).toBe(201);
  expect(tripJob.data.totalPaise).toBe(600000);

  const statement = await api<import("@kisan/contracts").FarmerStatement>(
    `/farmers/${farmer.id}/statement`,
    { cookie },
  );
  expect(statement.status).toBe(200);
  const records = farmerWorkRecords(statement.data);
  const acre = records.find((record) => record.jobId === acreJob.data.id)!;
  const hourly = records.find(
    (record) => record.jobId === dayHoursJob.data.id,
  )!;
  const overnight = records.find(
    (record) => record.jobId === nightJob.data.id,
  )!;
  const trip = records.find((record) => record.jobId === tripJob.data.id)!;
  expect(farmerWorkBillingDisplay(acre)).toMatchObject({
    quantityValue: "3.50 Acres",
    rateLabel: "Rate per Acre",
  });
  expect(acre.ratePaise).toBe(150000);
  expect(farmerWorkBillingDisplay(hourly)).toMatchObject({
    quantityValue: "3 Hours 30 Minutes",
    rateLabel: "Rate per Hour",
  });
  expect(hourly).toMatchObject({
    totalMinutes: 210,
    startTime: "09:00",
    endTime: "12:30",
    ratePaise: 80000,
    totalPaise: 280000,
  });
  expect(overnight.endDate).not.toBe(today);
  expect(farmerWorkBillingDisplay(trip)).toMatchObject({
    quantityValue: "3",
    rateLabel: "Rate per Trip",
  });
  expect(trip).toMatchObject({ ratePaise: 200000, totalPaise: 600000 });

  const pdfResponse = await fetch(
    `${base}/farmers/${farmer.id}/statement/pdf`,
    { headers: { Cookie: cookie } },
  );
  expect(pdfResponse.status).toBe(200);
  const pdfDoc = await getDocument({
    data: new Uint8Array(await pdfResponse.arrayBuffer()),
    useSystemFonts: true,
  }).promise;
  const pdfPages: string[] = [];
  for (let page = 1; page <= pdfDoc.numPages; page++) {
    const content = await (await pdfDoc.getPage(page)).getTextContent();
    pdfPages.push(
      content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
    );
  }
  const pdfText = pdfPages.join(" ").replace(/\s+/g, " ");
  expect(pdfText).toContain("Total Acres: 3.50 Acres");
  expect(pdfText).toContain("Total Hours: 3 Hours 30 Minutes");
  expect(pdfText).toContain("Rate per Hour: INR 800.00");
  expect(pdfText).toContain("Total Trips: 3");
  expect(pdfText).toContain("Rate per Trip: INR 2000.00");
  expect(pdfText).toContain("Start time: 09:00 AM");
  expect(pdfText).toContain("End time: 12:30 PM");

  expect(await reconcileBusiness(businessId)).toEqual([]);
  const modCheck = await reconcileBusinessModules(businessId, {
    from,
    to: today,
    asOf: today,
  });
  expect(modCheck.ok).toBe(true);
}, 120_000);
