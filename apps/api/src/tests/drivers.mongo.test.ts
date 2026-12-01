import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { mongoDrivers, calculateDriverSalary } from "../services/driver.repository";
import { mongoExpenses } from "../services/expense.repository";
import { ExpenseModel } from "../models/Expense.model";
import { JobModel } from "../models/Job.model";

let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  const binary = "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe";
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY ?? (process.platform === "win32" && existsSync(binary) ? binary : undefined) } });
  await mongoose.connect(mongo.getUri());
}, 90_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

const businessId = new Types.ObjectId().toHexString();
const otherBusinessId = new Types.ObjectId().toHexString();
const actorId = new Types.ObjectId().toHexString();
const input = (name: string, salaryType: "DAILY" | "PER_JOB", amountPaise: number) => ({ name, mobile: "9876543210", joiningDate: "2026-11-01", employmentType: "FULL_TIME" as const, status: "ACTIVE" as const, salaryType, salaryRatePaise: amountPaise, rateEffectiveFrom: "2026-11-01", tractorId: null, paidLeave: true, monthlyAbsentDeduction: false, halfDayFraction: 0.5, weeklyOffDay: 0 });

it("uses dated daily rates and keeps attendance unique per driver and date", async () => {
  const driver = await mongoDrivers.save(businessId, actorId, input("Daily Driver", "DAILY", 60000));
  expect(driver).not.toBeNull();
  expect(await mongoDrivers.get(otherBusinessId, driver!.id)).toBeNull();
  const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8F7eQAAAAASUVORK5CYII=", "base64");
  await mongoDrivers.attachFile(businessId, actorId, driver!.id, "photo", { data: photo, mimeType: "image/png", fileName: "driver.png" });
  expect((await mongoDrivers.file(businessId, driver!.id, "photo"))?.data.equals(photo)).toBe(true);
  expect(await mongoDrivers.file(otherBusinessId, driver!.id, "photo")).toBeNull();
  await mongoDrivers.saveAttendance(businessId, actorId, "2026-11-01", [{ driverId: driver!.id, status: "PRESENT" }]);
  await mongoDrivers.saveAttendance(businessId, actorId, "2026-11-02", [{ driverId: driver!.id, status: "HALF_DAY" }]);
  await mongoDrivers.save(businessId, actorId, { ...input("Daily Driver", "DAILY", 80000), rateEffectiveFrom: "2026-11-03" }, driver!.id);
  await mongoDrivers.saveAttendance(businessId, actorId, "2026-11-03", [{ driverId: driver!.id, status: "PRESENT" }]);
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.basePaise).toBe(170000);
  await mongoDrivers.saveAttendance(businessId, actorId, "2026-11-02", [{ driverId: driver!.id, status: "PRESENT", notes: "Corrected" }]);
  const rows = await mongoDrivers.attendanceForDriver(businessId, driver!.id, "2026-11");
  expect(rows).toHaveLength(3);
  expect(rows.find((row) => row.date === "2026-11-02")?.notes).toBe("Corrected");
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.basePaise).toBe(200000);
});

it("counts a multi-line job once and links cash payments to one reversible expense", async () => {
  const driver = await mongoDrivers.save(businessId, actorId, input("Job Driver", "PER_JOB", 50000));
  const serviceId = new Types.ObjectId();
  const line = (number: number) => ({ lineId: `line-${number}`, serviceId, serviceNameSnapshot: "Cultivation", equipmentIds: [], unit: "ACRE", quantity: "1", pricingMode: "DEFAULT", defaultRateSnapshotPaise: 100000, totalPaise: 100000 });
  await JobModel.create({ businessId, farmerId: new Types.ObjectId(), driverId: driver!.id, workDate: "2026-11-12", village: "Test", state: "BILLED", lines: [line(1), line(2)], totalPaise: 200000, createdBy: actorId });
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.basePaise).toBe(50000);
  const transaction = { type: "SALARY_PAYMENT" as const, date: "2026-11-25", period: "2026-11", amountPaise: 20000, method: "CASH" as const, idempotencyKey: crypto.randomUUID() };
  const paid = await mongoDrivers.recordTransaction(businessId, actorId, driver!.id, transaction);
  expect((await mongoDrivers.recordTransaction(businessId, actorId, driver!.id, transaction)).id).toBe(paid.id);
  expect((await ExpenseModel.findById(paid.expenseId))?.amountPaise).toBe(20000);
  await expect(mongoExpenses.void(businessId, actorId, paid.expenseId!)).rejects.toThrow("REVERSE_DRIVER_TRANSACTION_IN_DRIVERS");
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.payablePaise).toBe(30000);
  await mongoDrivers.reverseTransaction(businessId, actorId, driver!.id, paid.id, "Entered in error");
  expect((await ExpenseModel.findById(paid.expenseId))?.status).toBe("VOID");
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.payablePaise).toBe(50000);
  expect((await mongoDrivers.finalizeSalary(businessId, actorId, driver!.id, "2026-11"))?.finalized).toBe(true);
  await expect(mongoDrivers.recordTransaction(businessId, actorId, driver!.id, { type: "OVERTIME", date: "2026-11-29", period: "2026-11", amountPaise: 1000, idempotencyKey: crypto.randomUUID() })).rejects.toThrow("PERIOD_FINALIZED");
});

it("prorates monthly salary from joining and stops accrual after archiving", async () => {
  const driver = await mongoDrivers.save(businessId, actorId, { ...input("Monthly Driver", "DAILY", 100), joiningDate: "2026-11-16", rateEffectiveFrom: "2026-11-16", salaryType: "MONTHLY", salaryRatePaise: 3000000 });
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.basePaise).toBe(1500000);
  await mongoDrivers.save(businessId, actorId, { ...input("Monthly Driver", "DAILY", 100), joiningDate: "2026-11-16", rateEffectiveFrom: "2026-11-16", salaryType: "MONTHLY", salaryRatePaise: 3000000, monthlyAbsentDeduction: true }, driver!.id);
  await mongoDrivers.saveAttendance(businessId, actorId, "2026-11-20", [{ driverId: driver!.id, status: "ABSENT" }]);
  expect((await calculateDriverSalary(businessId, driver!.id, "2026-11"))?.basePaise).toBe(1400000);
  await mongoDrivers.archive(businessId, actorId, driver!.id);
  expect((await calculateDriverSalary(businessId, driver!.id, "2027-01"))?.basePaise).toBe(0);
});
