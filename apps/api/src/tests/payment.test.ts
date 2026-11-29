import { expect, it } from "vitest";
import type { Invoice } from "@kisan/contracts";
import { equipmentDue } from "@kisan/domain";
import { createPaymentService } from "../services/payment.service";
import { memoryPayments } from "./memory-payments";

const invoice: Invoice = {
  id: "invoice-1",
  jobId: "job-1",
  farmerId: "farmer-1",
  invoiceNumber: "KMM-000001",
  sequence: 1,
  lifecycle: "ISSUED",
  issuedAt: "2026-11-25T00:00:00Z",
  workDate: "2026-11-25",
  farmerSnapshot: { name: "Ravi", village: "North" },
  ownerSnapshot: { name: "Kisan" },
  lines: [
    {
      lineId: "line-1",
      serviceId: "plough",
      equipmentIds: ["tractor"],
      serviceName: "Plough",
      unit: "ACRE",
      quantity: "1",
      amountPaise: 300000,
    },
    {
      lineId: "line-2",
      serviceId: "rotavator",
      equipmentIds: ["rotavator"],
      serviceName: "Rotavator",
      unit: "ACRE",
      quantity: "1",
      amountPaise: 200000,
    },
  ],
  totalPaise: 500000,
  paidPaise: 0,
  duePaise: 500000,
  status: "UNPAID",
  version: 1,
};
it("posts partial and full receipts once, rejects overpay, reverses with audit and isolates tenants", async () => {
  const paymentInvoice: Invoice = {
    ...invoice,
    lines: [
      { ...invoice.lines[0], amountPaise: 450000 },
      { ...invoice.lines[1], amountPaise: 300000 },
    ],
    totalPaise: 750000,
    duePaise: 750000,
  };
  const repository = memoryPayments([
    { businessId: "a", invoice: paymentInvoice },
  ]);
  const service = createPaymentService(repository);
  const input = {
    invoiceId: invoice.id,
    amountPaise: 300000,
    method: "CASH",
    paymentDate: "2026-11-25",
  };
  const first = await service.post("a", "owner", "payment-key-001", input);
  expect(first.invoice.status).toBe("PARTIAL");
  expect(first.invoice.duePaise).toBe(450000);
  const repeat = await service.post("a", "owner", "payment-key-001", input);
  expect(repeat.receipt.id).toBe(first.receipt.id);
  await expect(
    service.post("a", "owner", "payment-key-001", { ...input, amountPaise: 1 }),
  ).rejects.toThrow();
  await expect(
    service.post("a", "owner", "payment-key-002", {
      ...input,
      amountPaise: 450001,
    }),
  ).rejects.toThrow();
  expect(
    (
      await service.post("a", "owner", "payment-key-003", {
        ...input,
        amountPaise: 450000,
      })
    ).invoice.status,
  ).toBe("PAID");
  const reversed = await service.reverse(
    "a",
    "owner",
    first.receipt.id,
    "Wrong payment",
  );
  expect(reversed.invoice.duePaise).toBe(300000);
  expect(reversed.receipt.reversalReason).toBe("Wrong payment");
  await expect(
    service.reverse("a", "owner", first.receipt.id, "Again"),
  ).rejects.toThrow();
  expect((await service.dues("b", { page: 1, pageSize: 20 })).total).toBe(0);
});
it("allocates lump-sum farmer payments across multiple bills and reverses across all touched bills", async () => {
  const invA: Invoice = {
    ...invoice,
    id: "inv-a",
    invoiceNumber: "KMM-000001",
    workDate: "2026-11-20",
    sequence: 1,
    totalPaise: 260000,
    duePaise: 260000,
  };
  const invB: Invoice = {
    ...invoice,
    id: "inv-b",
    invoiceNumber: "KMM-000002",
    workDate: "2026-11-22",
    sequence: 2,
    totalPaise: 400000,
    duePaise: 400000,
  };
  const repository = memoryPayments([
    { businessId: "a", invoice: invA },
    { businessId: "a", invoice: invB },
  ]);
  const service = createPaymentService(repository);
  const posted = await service.postFarmer("a", "owner", "farmer-pay-001", {
    farmerId: "farmer-1",
    amountPaise: 500000,
    method: "UPI",
    paymentDate: "2026-11-25",
    allocationMode: "OLDEST_FIRST",
  });
  expect(posted.receipt.allocations).toEqual([
    { invoiceId: "inv-a", invoiceNumber: "KMM-000001", amountPaise: 260000 },
    { invoiceId: "inv-b", invoiceNumber: "KMM-000002", amountPaise: 240000 },
  ]);
  expect(posted.invoices?.map((i) => [i.invoiceNumber, i.status, i.duePaise])).toEqual([
    ["KMM-000001", "PAID", 0],
    ["KMM-000002", "PARTIAL", 160000],
  ]);

  const reversed = await service.reverse("a", "owner", posted.receipt.id, "Returned");
  expect(reversed.invoices?.map((i) => [i.invoiceNumber, i.status, i.duePaise])).toEqual([
    ["KMM-000001", "UNPAID", 260000],
    ["KMM-000002", "UNPAID", 400000],
  ]);
});
it("attributes mixed invoice due to equipment without duplicating the full balance", () => {
  const partial = {
    ...invoice,
    paidPaise: 250000,
    duePaise: 250000,
    status: "PARTIAL" as const,
  };
  expect(equipmentDue(partial, "tractor")).toBe(150000);
  expect(equipmentDue(partial, "rotavator")).toBe(100000);
  expect(
    equipmentDue(partial, "tractor") + equipmentDue(partial, "rotavator"),
  ).toBe(partial.duePaise);
  const packageLine = {
    ...partial,
    lines: [
      {
        ...partial.lines[0],
        equipmentIds: ["tractor", "rotavator"],
        amountPaise: 500000,
      },
    ],
  };
  expect(
    equipmentDue(packageLine, "tractor") +
      equipmentDue(packageLine, "rotavator"),
  ).toBe(packageLine.duePaise);
});

it("allocates service-level payments inside a multi-service invoice, rejects service overpayment, and reverses cleanly", async () => {
  const multiServiceInv: Invoice = {
    ...invoice,
    id: "inv-multi-1",
    jobId: "job-multi-1",
    invoiceNumber: "KMM-000010",
    lines: [
      {
        lineId: "line-plough",
        serviceId: "plough",
        equipmentIds: ["tractor", "plough"],
        serviceName: "Ploughing",
        unit: "ACRE",
        quantity: "2",
        ratePaise: 180000,
        amountPaise: 360000,
      },
      {
        lineId: "line-rotavator",
        serviceId: "rotavator",
        equipmentIds: ["tractor", "rotavator"],
        serviceName: "Rotavator",
        unit: "ACRE",
        quantity: "2",
        ratePaise: 225000,
        amountPaise: 450000,
      },
    ],
    totalPaise: 810000,
    paidPaise: 0,
    duePaise: 810000,
    status: "UNPAID",
  };
  const repository = memoryPayments([
    { businessId: "a", invoice: multiServiceInv },
  ]);
  const service = createPaymentService(repository);

  // Pay only Rotavator ₹4,500 inside ₹8,100 bill
  const payRot = await service.post("a", "owner", "svc-line-rot-1", {
    invoiceId: multiServiceInv.id,
    lineId: "line-rotavator",
    jobId: "job-multi-1",
    amountPaise: 450000,
    method: "UPI",
    paymentDate: "2026-11-26",
    reference: "UPI-ROT-4500",
  });
  expect(payRot.invoice.status).toBe("PARTIAL");
  expect(payRot.invoice.paidPaise).toBe(450000);
  expect(payRot.invoice.duePaise).toBe(360000);
  expect(payRot.receipt.allocations).toEqual([
    {
      invoiceId: multiServiceInv.id,
      invoiceNumber: "KMM-000010",
      jobId: "job-multi-1",
      lineId: "line-rotavator",
      serviceName: "Rotavator",
      amountPaise: 450000,
    },
  ]);

  const duesAfterRot = await service.dues("a", { page: 1, pageSize: 20 });
  const dueInv = duesAfterRot.items[0];
  const ploughLine = dueInv.lines?.find((l) => l.lineId === "line-plough");
  const rotLine = dueInv.lines?.find((l) => l.lineId === "line-rotavator");
  expect(ploughLine?.duePaise).toBe(360000);
  expect(ploughLine?.status).toBe("UNPAID");
  expect(rotLine?.paidPaise).toBe(450000);
  expect(rotLine?.duePaise).toBe(0);
  expect(rotLine?.status).toBe("PAID");
  expect(rotLine?.previousPayments).toHaveLength(1);
  expect(rotLine?.previousPayments[0].balanceAfterPaise).toBe(0);

  // Overpayment on already paid Rotavator service or exceeding Ploughing service rejected
  await expect(
    service.post("a", "owner", "svc-line-over-1", {
      invoiceId: multiServiceInv.id,
      lineId: "line-rotavator",
      amountPaise: 100,
      method: "CASH",
      paymentDate: "2026-11-26",
    }),
  ).rejects.toThrow();
  await expect(
    service.post("a", "owner", "svc-line-over-2", {
      invoiceId: multiServiceInv.id,
      lineId: "line-plough",
      amountPaise: 370000,
      method: "CASH",
      paymentDate: "2026-11-26",
    }),
  ).rejects.toThrow();

  // Reverse the Rotavator payment -> restores invoice & line back to UNPAID
  const reversed = await service.reverse(
    "a",
    "owner",
    payRot.receipt.id,
    "Wrong service line",
  );
  expect(reversed.invoice.status).toBe("UNPAID");
  expect(reversed.invoice.paidPaise).toBe(0);
  expect(reversed.invoice.duePaise).toBe(810000);
  const duesAfterRev = await service.dues("a", { page: 1, pageSize: 20 });
  const rotLineRev = duesAfterRev.items[0].lines?.find(
    (l) => l.lineId === "line-rotavator",
  );
  expect(rotLineRev?.status).toBe("UNPAID");
  expect(rotLineRev?.duePaise).toBe(450000);
  expect(rotLineRev?.previousPayments[0].status).toBe("REVERSED");
});

it("supports farmer account manual allocation across specific works and service lines", async () => {
  const workPlough: Invoice = {
    ...invoice,
    id: "inv-w1",
    jobId: "job-w1",
    invoiceNumber: "KMM-000011",
    sequence: 11,
    lines: [
      {
        lineId: "l-plough",
        serviceId: "plough",
        equipmentIds: ["tractor"],
        serviceName: "Ploughing",
        unit: "ACRE",
        quantity: "4",
        amountPaise: 600000,
      },
    ],
    totalPaise: 600000,
    duePaise: 600000,
  };
  const workRot: Invoice = {
    ...invoice,
    id: "inv-w2",
    jobId: "job-w2",
    invoiceNumber: "KMM-000012",
    sequence: 12,
    lines: [
      {
        lineId: "l-rot",
        serviceId: "rotavator",
        equipmentIds: ["rotavator"],
        serviceName: "Rotavator",
        unit: "ACRE",
        quantity: "3",
        amountPaise: 450000,
      },
    ],
    totalPaise: 450000,
    duePaise: 450000,
  };
  const repository = memoryPayments([
    { businessId: "a", invoice: workPlough },
    { businessId: "a", invoice: workRot },
  ]);
  const service = createPaymentService(repository);

  const manual = await service.postFarmer("a", "owner", "farmer-manual-1", {
    farmerId: "farmer-1",
    amountPaise: 350000,
    method: "BANK",
    paymentDate: "2026-11-26",
    allocationMode: "MANUAL",
    allocations: [
      {
        invoiceId: "inv-w1",
        lineId: "l-plough",
        serviceName: "Ploughing",
        amountPaise: 200000,
      },
      {
        invoiceId: "inv-w2",
        lineId: "l-rot",
        serviceName: "Rotavator",
        amountPaise: 150000,
      },
    ],
  });
  expect(manual.invoices?.find((i) => i.invoiceId === "inv-w1")?.duePaise).toBe(400000);
  expect(manual.invoices?.find((i) => i.invoiceId === "inv-w2")?.duePaise).toBe(300000);
});
