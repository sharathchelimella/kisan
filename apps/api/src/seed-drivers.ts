import { Types } from "mongoose";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { readEnv } from "./config/env";
import { User } from "./models/User.model";
import { EquipmentModel } from "./models/Equipment.model";
import { DriverModel } from "./models/Driver.model";
import { DriverAttendanceModel } from "./models/DriverAttendance.model";
import { DriverTransactionModel } from "./models/DriverTransaction.model";
import { ExpenseModel } from "./models/Expense.model";
import { JobModel } from "./models/Job.model";

const samples = [
  ["Ramesh", "MONTHLY", 15000, "9000000001"], ["Suresh", "MONTHLY", 14000, "9000000002"],
  ["Naresh", "DAILY", 600, "9000000003"], ["Mahesh", "MONTHLY", 13000, "9000000004"],
] as const;
const financial = [
  ["2026-11-05", "ADVANCE", 2000], ["2026-11-15", "ADVANCE", 1000],
  ["2026-11-20", "SALARY_PAYMENT", 5000], ["2026-11-25", "ALLOWANCE", 500],
  ["2026-11-26", "ADJUSTMENT", 1000], ["2026-11-27", "OVERTIME", 500],
  ["2026-11-28", "ADVANCE_APPLIED", 3000],
] as const;
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Driver samples are development-only");
  const env = readEnv(process.env);
  if (!env.MONGODB_URI) throw new Error("MONGODB_URI is required for driver seeding");
  await connectDatabase(env.MONGODB_URI);
  try {
    const owner = await User.findOne({ email: "owner@kisan.local", role: "OWNER" });
    if (!owner) throw new Error("Create the development owner first");
    const businessId = owner.businessId;
    const tractors = await EquipmentModel.find({ businessId, kind: "TRACTOR" }).sort({ name: 1 }).select("_id");
    const drivers = [];
    for (const [index, [name, salaryType, rupees, mobile]] of samples.entries()) {
      const seedKey = `driver-demo-2026-${index}`;
      const row = await DriverModel.findOneAndUpdate({ businessId, seedKey }, { $setOnInsert: { businessId, seedKey, name, mobile, joiningDate: "2026-10-01", employmentType: "FULL_TIME", status: "ACTIVE", tractorId: tractors[index % Math.max(tractors.length, 1)]?._id, rates: [{ salaryType, amountPaise: rupees * 100, effectiveFrom: "2026-10-01" }], paidLeave: true, halfDayFraction: 0.5, weeklyOffDay: 0, createdBy: owner._id, updatedBy: owner._id, audit: [{ at: new Date("2026-10-01T12:00:00Z"), by: owner._id, action: "CREATED" }] } }, { upsert: true, new: true });
      drivers.push(row);
      for (let day = 1; day <= 25; day++) {
        if (day % 6 === 0 || day % 7 === 0) continue;
        const date = `2026-11-${String(day).padStart(2, "0")}`;
        const status = day === 5 ? "ABSENT" : day === 10 ? "HALF_DAY" : day === 15 ? "PAID_LEAVE" : day === 20 ? "UNPAID_LEAVE" : "PRESENT";
        await DriverAttendanceModel.updateOne({ businessId, driverId: row._id, date }, { $setOnInsert: { businessId, driverId: row._id, date, status, recordedBy: owner._id } }, { upsert: true });
      }
    }
    const ramesh = drivers[0];
    for (const [index, [date, type, rupees]] of financial.entries()) {
      const expenseSeedKey = `driver-demo-expense-2026-${index}`;
      const cash = ["ADVANCE", "SALARY_PAYMENT", "ALLOWANCE"].includes(type);
      let expenseId: Types.ObjectId | undefined;
      if (cash) {
        const expense = await ExpenseModel.findOneAndUpdate({ businessId, seedKey: expenseSeedKey }, { $setOnInsert: { businessId, seedKey: expenseSeedKey, driverId: ramesh._id, expenseDate: date, category: type === "ALLOWANCE" ? "DRIVER_FOOD" : "DRIVER_WAGES", title: `${type.replaceAll("_", " ")} — Ramesh`, amountPaise: rupees * 100, method: "CASH", status: "POSTED", createdBy: owner._id, updatedBy: owner._id, audit: [{ at: new Date(`${date}T12:00:00Z`), by: owner._id, action: "CREATED" }] } }, { upsert: true, new: true });
        expenseId = expense._id;
      }
      const idempotencyKey = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
      await DriverTransactionModel.updateOne({ businessId, idempotencyKey }, { $setOnInsert: { businessId, driverId: ramesh._id, type, date, period: "2026-11", amountPaise: rupees * 100, ...(cash && { method: "CASH", expenseId }), ...(type === "ADJUSTMENT" && { direction: "DEBIT" }), idempotencyKey, createdBy: owner._id } }, { upsert: true });
    }
    const availableJobs = await JobModel.find({ businessId, driverId: { $exists: false }, workDate: { $gte: "2026-10-01" }, state: "BILLED" }).sort({ workDate: 1 }).limit(2);
    for (const [index, job] of availableJobs.entries()) await JobModel.updateOne({ _id: job._id, businessId, driverId: { $exists: false } }, { $set: { driverId: drivers[index]._id }, $push: { revisions: { action: "DRIVER_ASSIGNED", reason: "Development sample assignment", actorId: owner._id, at: new Date() } } });
    console.log("Driver samples ready:", drivers.map((driver) => ({ id: String(driver.id), name: driver.name })));
  } finally { await disconnectDatabase(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
