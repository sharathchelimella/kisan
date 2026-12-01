import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { mongoExpenses } from "../services/expense.repository";
import { ExpenseModel } from "../models/Expense.model";
import { EquipmentModel } from "../models/Equipment.model";
import { createExpenseRouter } from "../routes/expense.routes";
import type { AuthService } from "../services/auth.service";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  const windowsMongo = "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe";
  mongo = await MongoMemoryServer.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY ?? (process.platform === "win32" && existsSync(windowsMongo) ? windowsMongo : undefined) } });
  await mongoose.connect(mongo.getUri());
}, 60_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("scopes expenses by business and excludes drafts and voids from actual totals", async () => {
  const businessA = new Types.ObjectId().toHexString();
  const businessB = new Types.ObjectId().toHexString();
  const owner = new Types.ObjectId().toHexString();
  const equipment = await EquipmentModel.create({ businessId: businessA, name: "Test Tractor", kind: "TRACTOR", active: true });
  const fuel = await mongoExpenses.save(businessA, owner, { expenseDate: "2026-11-30", category: "FUEL", title: "Diesel Purchase", equipmentId: String(equipment._id), amountPaise: 459000, quantity: 45, quantityUnit: "LITRE", unitPricePaise: 10200, method: "CASH", status: "POSTED" });
  expect(fuel?.equipmentName).toBe("Test Tractor");
  await mongoExpenses.save(businessA, owner, { title: "Unfinished repair", status: "DRAFT" });
  await mongoExpenses.save(businessB, owner, { expenseDate: "2026-11-30", category: "REPAIR", title: "Other business", amountPaise: 100000, method: "CASH", status: "POSTED" });
  expect((await mongoExpenses.list(businessA, { page: 1, pageSize: 10, sort: "date_desc" })).total).toBe(1);
  expect((await mongoExpenses.list(businessA, { page: 1, pageSize: 10, sort: "date_desc", status: "DRAFT" })).total).toBe(1);
  expect(await mongoExpenses.summary(businessA, {})).toMatchObject({ totalPaise: 459000, fuelPaise: 459000, repairPaise: 0, otherPaise: 0 });
  expect((await mongoExpenses.analysis(businessA, {}, "month")).trend).toEqual([{ period: "2026-11", amountPaise: 459000 }]);
  expect(await mongoExpenses.get(businessB, fuel!.id)).toBeNull();
  const updated = await mongoExpenses.save(businessA, owner, { expenseDate: "2026-11-30", category: "FUEL", title: "Diesel Purchase", equipmentId: String(equipment._id), amountPaise: 510000, quantity: 50, quantityUnit: "LITRE", unitPricePaise: 10200, method: "CASH", status: "POSTED" }, fuel!.id);
  expect(updated?.amountPaise).toBe(510000);
  expect(await mongoExpenses.summary(businessA, {})).toMatchObject({ totalPaise: 510000 });
  await mongoExpenses.attach(businessA, owner, fuel!.id, { data: Buffer.from("%PDF-test"), mimeType: "application/pdf", fileName: "bill.pdf" });
  expect((await mongoExpenses.receipt(businessA, fuel!.id))?.data.toString()).toBe("%PDF-test");
  await mongoExpenses.void(businessA, owner, fuel!.id);
  expect(await mongoExpenses.summary(businessA, {})).toMatchObject({ totalPaise: 0, count: 0 });
  expect((await ExpenseModel.findById(fuel!.id))?.audit.map((entry) => entry.action)).toEqual(["CREATED", "UPDATED", "RECEIPT_ADDED", "VOIDED"]);
  expect((await mongoExpenses.activities(businessA)).map((item) => item.kind)).toEqual(["EXPENSE_VOIDED", "EXPENSE_UPDATED", "EXPENSE_CREATED"]);
});

it("rejects invalid receipt content and serves an owner scoped uploaded receipt", async () => {
  const businessId = new Types.ObjectId().toHexString();
  const ownerId = new Types.ObjectId().toHexString();
  const auth = { current: async () => ({ owner: { id: ownerId, displayName: "Owner", role: "OWNER", preferredLanguage: "en" }, business: { id: businessId, name: "Test", village: "Test", timezone: "Asia/Kolkata", invoicePrefix: "T" } }) } as unknown as AuthService;
  const app = express();
  app.use("/expenses", createExpenseRouter(auth, mongoExpenses));
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/expenses`;
  const headers = { Cookie: `kisan_session=${"a".repeat(64)}`, "X-Kisan-Request": "1", "Content-Type": "application/json" };
  try {
    const created = await fetch(base, { method: "POST", headers, body: JSON.stringify({ expenseDate: "2026-11-30", category: "FUEL", title: "Fuel", amountPaise: 10000, method: "CASH", status: "POSTED" }) });
    expect(created.status).toBe(201);
    const id = (await created.json()).data.id as string;
    const invalid = await fetch(`${base}/${id}/receipt`, { method: "PUT", headers, body: JSON.stringify({ fileName: "fake.pdf", mimeType: "application/pdf", data: Buffer.from("not a pdf").toString("base64") }) });
    expect(invalid.status).toBe(400);
    const valid = await fetch(`${base}/${id}/receipt`, { method: "PUT", headers, body: JSON.stringify({ fileName: "bill.pdf", mimeType: "application/pdf", data: Buffer.from("%PDF-test").toString("base64") }) });
    expect(valid.status).toBe(200);
    const visible = await fetch(`${base}/${id}/receipt`, { headers: { Cookie: headers.Cookie } });
    expect(visible.status).toBe(200);
    expect(await visible.text()).toBe("%PDF-test");
    const report = await fetch(`${base}/export.pdf?from=2026-11-01&to=2026-11-30&language=hi`, { headers: { Cookie: headers.Cookie } });
    expect(report.status).toBe(200);
    expect(report.headers.get("content-type")).toContain("application/pdf");
    expect(Buffer.from(await report.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    const denied = await fetch(`${base}/${id}/receipt`);
    expect(denied.status).toBe(401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
