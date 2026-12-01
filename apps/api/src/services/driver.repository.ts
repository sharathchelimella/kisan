import mongoose, { isValidObjectId, Types } from "mongoose";
import type { AttendanceEntry, Driver, DriverAttendance, DriverInput, DriverSalary, DriverTransaction, DriverTransactionInput, DriverWork } from "@kisan/contracts";
import { istDateString } from "@kisan/domain";
import { DriverModel } from "../models/Driver.model";
import { DriverAttendanceModel } from "../models/DriverAttendance.model";
import { DriverTransactionModel } from "../models/DriverTransaction.model";
import { DriverSalaryPeriodModel } from "../models/DriverSalaryPeriod.model";
import { EquipmentModel } from "../models/Equipment.model";
import { ExpenseModel } from "../models/Expense.model";
import { FarmerModel } from "../models/Farmer.model";
import { JobModel } from "../models/Job.model";

const valid = (id: string) => isValidObjectId(id);
const monthBounds = (period: string) => ({ from: `${period}-01`, to: new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10) });
type DriverDoc = InstanceType<typeof DriverModel>;
function driverDto(record: DriverDoc): Driver {
  const rates = [...record.rates].sort((a, b) => a.effectiveFrom!.localeCompare(b.effectiveFrom!));
  return {
    id: String(record.id), businessId: String(record.businessId), name: record.name!, mobile: record.mobile!,
    ...(record.address && { address: record.address }), ...(record.emergencyContact && { emergencyContact: record.emergencyContact }),
    joiningDate: record.joiningDate!, employmentType: record.employmentType as Driver["employmentType"], status: record.status as Driver["status"],
    ...(record.licenceNumber && { licenceNumber: record.licenceNumber }), ...(record.licenceExpiry && { licenceExpiry: record.licenceExpiry }),
    salaryType: rates.at(-1)!.salaryType as Driver["salaryType"], tractorId: record.tractorId ? String(record.tractorId) : null,
    ...(record.notes && { notes: record.notes }), paidLeave: record.paidLeave ?? true, monthlyAbsentDeduction: record.monthlyAbsentDeduction ?? false, halfDayFraction: record.halfDayFraction ?? 0.5,
    weeklyOffDay: record.weeklyOffDay ?? 0,
    rates: rates.map((rate) => ({ salaryType: rate.salaryType as Driver["salaryType"], amountPaise: rate.amountPaise!, effectiveFrom: rate.effectiveFrom! })),
    ...(record.archivedAt && { archivedAt: record.archivedAt.toISOString() }),
    hasPhoto: Boolean(record.photo?.data), hasLicenceDocument: Boolean(record.licenceDocument?.data),
    createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString(),
  };
}
function attendanceDto(record: InstanceType<typeof DriverAttendanceModel>): DriverAttendance {
  return { id: String(record.id), businessId: String(record.businessId), driverId: String(record.driverId), date: record.date!, status: record.status as DriverAttendance["status"], ...(record.notes && { notes: record.notes }), updatedAt: record.updatedAt.toISOString() };
}
function transactionDto(record: InstanceType<typeof DriverTransactionModel>): DriverTransaction {
  return { id: String(record.id), businessId: String(record.businessId), driverId: String(record.driverId), type: record.type as DriverTransaction["type"], date: record.date!, amountPaise: record.amountPaise!, idempotencyKey: record.idempotencyKey!,
    ...(record.period && { period: record.period }), ...(record.method && { method: record.method as DriverTransaction["method"] }),
    ...(record.reference && { reference: record.reference }), ...(record.notes && { notes: record.notes }),
    ...(record.advanceId && { advanceId: String(record.advanceId) }), ...(record.expenseId && { expenseId: String(record.expenseId) }),
    ...(record.direction && { direction: record.direction as DriverTransaction["direction"] }),
    ...(record.reversedAt && { reversedAt: record.reversedAt.toISOString() }), createdAt: record.createdAt.toISOString() };
}
export async function driverWork(businessId: string, driverId: string, from?: string, to?: string): Promise<DriverWork[]> {
  if (!valid(driverId)) return [];
  const jobs = await JobModel.find({ businessId, driverId, state: { $in: ["COMPLETED", "BILLED"] }, ...(from || to ? { workDate: { ...(from && { $gte: from }), ...(to && { $lte: to }) } } : {}) }).sort({ workDate: -1 });
  const farmerIds = jobs.map((job) => job.farmerId);
  const equipmentIds = jobs.flatMap((job) => job.lines.flatMap((line) => line.equipmentIds));
  const [farmers, assets] = await Promise.all([FarmerModel.find({ businessId, _id: { $in: farmerIds } }).select("name"), EquipmentModel.find({ businessId, _id: { $in: equipmentIds } }).select("name kind")]);
  const farmerNames = new Map(farmers.map((item) => [String(item.id), item.name]));
  const equipmentNames = new Map(assets.map((item) => [String(item.id), item.name]));
  const equipmentKinds = new Map(assets.map((item) => [String(item.id), item.kind]));
  return jobs.flatMap((job) => job.lines.map((line) => ({
    id: String(job.id), date: job.workDate!, farmerName: farmerNames.get(String(job.farmerId)) ?? "—",
    machinery: line.equipmentIds.map((id) => equipmentNames.get(String(id)) ?? "—").join(" + "),
    unit: line.unit!, quantity: line.quantity!, ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise!,
    amountPaise: line.totalPaise!, ...(line.totalMinutes != null && { totalMinutes: line.totalMinutes }), ...(line.startDateTime && { startDateTime: line.startDateTime }), ...(line.endDateTime && { endDateTime: line.endDateTime }),
    status: job.state!,
    ...(() => { const id = line.equipmentIds.find((item) => equipmentKinds.get(String(item)) === "TRACTOR"); return id ? { tractorId: String(id) } : {}; })(),
    ...(() => { const id = line.equipmentIds.find((item) => equipmentKinds.get(String(item)) !== "TRACTOR"); return id ? { implementId: String(id) } : {}; })(),
  })));
}
export async function calculateDriverSalary(businessId: string, driverId: string, period: string, session?: mongoose.ClientSession): Promise<DriverSalary | null> {
  const driver = valid(driverId) ? await DriverModel.findOne({ businessId, _id: driverId }).session(session ?? null) : null;
  if (!driver) return null;
  const { from, to } = monthBounds(period);
  const [attendance, work, transactions, finalizedPeriod] = await Promise.all([
    DriverAttendanceModel.find({ businessId, driverId, date: { $gte: from, $lte: to } }).session(session ?? null),
    driverWork(businessId, driverId, from, to),
    DriverTransactionModel.find({ businessId, driverId, reversedAt: { $exists: false }, $or: [{ period }, { type: "ADVANCE", period: { $exists: false } }] }).session(session ?? null),
    DriverSalaryPeriodModel.findOne({ businessId, driverId, period }).session(session ?? null),
  ]);
  const rateAt = (date: string) => [...driver.rates].filter((rate) => rate.effectiveFrom! <= date).sort((a, b) => b.effectiveFrom!.localeCompare(a.effectiveFrom!))[0];
  const employmentEnd = driver.archivedAt?.toISOString().slice(0, 10) ?? to;
  const daysInMonth = Number(to.slice(8, 10));
  let basePaise = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${period}-${String(day).padStart(2, "0")}`;
    if (date < driver.joiningDate! || date > employmentEnd) continue;
    const rate = rateAt(date);
    if (rate?.salaryType === "MONTHLY") basePaise += rate.amountPaise! / daysInMonth;
  }
  basePaise += attendance.reduce((sum, item) => {
    const rate = rateAt(item.date);
    if (item.date < driver.joiningDate! || item.date > employmentEnd || rate?.salaryType !== "DAILY") return sum;
    const fraction = item.status === "PRESENT" || (item.status === "PAID_LEAVE" && driver.paidLeave) ? 1 : item.status === "HALF_DAY" ? driver.halfDayFraction ?? 0.5 : 0;
    return sum + fraction * rate.amountPaise!;
  }, 0);
  if (driver.monthlyAbsentDeduction) basePaise -= attendance.reduce((sum, item) => {
    const rate = rateAt(item.date);
    if (item.date < driver.joiningDate! || item.date > employmentEnd || rate?.salaryType !== "MONTHLY") return sum;
    const unpaidFraction = item.status === "ABSENT" || item.status === "UNPAID_LEAVE" ? 1 : item.status === "HALF_DAY" ? 1 - (driver.halfDayFraction ?? 0.5) : 0;
    return sum + unpaidFraction * rate.amountPaise! / daysInMonth;
  }, 0);
  basePaise += [...new Map(work.map((item) => [item.id, item])).values()].reduce((sum, item) => {
    const rate = rateAt(item.date);
    return sum + (item.date >= driver.joiningDate! && item.date <= employmentEnd && rate?.salaryType === "PER_JOB" ? rate.amountPaise! : 0);
  }, 0);
  basePaise = Math.round(basePaise);
  const active = transactions.filter((item) => !item.reversedAt);
  let adjustmentsPaise = active.filter((item) => item.type === "ADJUSTMENT").reduce((sum, item) => sum + (item.direction === "DEBIT" ? -item.amountPaise! : item.amountPaise!), 0);
  let overtimePaise = active.filter((item) => item.type === "OVERTIME").reduce((sum, item) => sum + item.amountPaise!, 0);
  let earnedPaise = Math.max(0, basePaise + adjustmentsPaise + overtimePaise);
  if (finalizedPeriod) { basePaise = finalizedPeriod.basePaise!; adjustmentsPaise = finalizedPeriod.adjustmentsPaise!; overtimePaise = finalizedPeriod.overtimePaise!; earnedPaise = finalizedPeriod.earnedPaise!; }
  const advancesAppliedPaise = active.filter((item) => item.type === "ADVANCE_APPLIED").reduce((sum, item) => sum + item.amountPaise!, 0);
  const paidPaise = active.filter((item) => item.type === "SALARY_PAYMENT").reduce((sum, item) => sum + item.amountPaise!, 0);
  const allAdvances = await DriverTransactionModel.find({ businessId, driverId, type: "ADVANCE", reversedAt: { $exists: false } }).session(session ?? null);
  const allApplied = await DriverTransactionModel.find({ businessId, driverId, type: "ADVANCE_APPLIED", reversedAt: { $exists: false } }).session(session ?? null);
  const outstandingAdvancePaise = Math.max(0, allAdvances.reduce((sum, item) => sum + item.amountPaise!, 0) - allApplied.reduce((sum, item) => sum + item.amountPaise!, 0));
  return { period, estimated: !finalizedPeriod, finalized: Boolean(finalizedPeriod), basePaise, adjustmentsPaise, overtimePaise, earnedPaise, advancesAppliedPaise, paidPaise, payablePaise: Math.max(0, earnedPaise - advancesAppliedPaise - paidPaise), outstandingAdvancePaise };
}
export const mongoDrivers = {
  async list(businessId: string, q?: string, status?: string, tractorId?: string) {
    const filter = { businessId, ...(status ? { status } : { status: { $ne: "ARCHIVED" } }), ...(tractorId && { tractorId }), ...(q && { $or: [{ name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }, { mobile: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") } }] }) };
    return (await DriverModel.find(filter).sort({ name: 1 })).map(driverDto);
  },
  async get(businessId: string, id: string) { const row = valid(id) ? await DriverModel.findOne({ businessId, _id: id }) : null; return row ? driverDto(row) : null; },
  async file(businessId: string, id: string, kind: "photo" | "licenceDocument") {
    const row = valid(id) ? await DriverModel.findOne({ businessId, _id: id }).select(kind) : null;
    const file = row?.[kind];
    return file?.data ? { data: file.data, mimeType: file.mimeType!, fileName: file.fileName! } : null;
  },
  async attachFile(businessId: string, actorId: string, id: string, kind: "photo" | "licenceDocument", file: { data: Buffer; mimeType: string; fileName: string }) {
    const row = valid(id) ? await DriverModel.findOne({ businessId, _id: id, status: { $ne: "ARCHIVED" } }) : null;
    if (!row) return null;
    row[kind] = file;
    row.updatedBy = new Types.ObjectId(actorId);
    row.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: kind === "photo" ? "PHOTO_UPDATED" : "LICENCE_DOCUMENT_UPDATED" });
    await row.save(); return driverDto(row);
  },
  async save(businessId: string, actorId: string, input: DriverInput, id?: string) {
    if (input.tractorId && !(await EquipmentModel.exists({ _id: input.tractorId, businessId, kind: "TRACTOR" }))) throw new Error("TRACTOR_NOT_FOUND");
    const row = id ? valid(id) && await DriverModel.findOne({ businessId, _id: id, status: { $ne: "ARCHIVED" } }) : new DriverModel({ businessId, createdBy: actorId });
    if (!row) return null;
    const before = id ? row.toObject() : undefined;
    const current = row.rates?.at(-1);
    if (!id || current?.amountPaise !== input.salaryRatePaise || current.salaryType !== input.salaryType) {
      if (current && input.rateEffectiveFrom <= current.effectiveFrom!) throw new Error("RATE_DATE_CONFLICT");
      if (id && await DriverTransactionModel.exists({ businessId, driverId: id, type: "SALARY_PAYMENT", reversedAt: { $exists: false }, period: { $gte: input.rateEffectiveFrom.slice(0, 7) } })) throw new Error("RATE_PERIOD_ALREADY_PAID");
      if (id && await DriverSalaryPeriodModel.exists({ businessId, driverId: id, period: { $gte: input.rateEffectiveFrom.slice(0, 7) } })) throw new Error("RATE_PERIOD_FINALIZED");
      row.rates.push({ salaryType: input.salaryType, amountPaise: input.salaryRatePaise, effectiveFrom: input.rateEffectiveFrom });
    }
    for (const key of ["name", "mobile", "address", "emergencyContact", "joiningDate", "employmentType", "status", "licenceNumber", "licenceExpiry", "tractorId", "notes", "paidLeave", "monthlyAbsentDeduction", "halfDayFraction", "weeklyOffDay"] as const) (row as unknown as Record<string, unknown>)[key] = input[key] ?? undefined;
    row.updatedBy = new Types.ObjectId(actorId);
    row.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: id ? "UPDATED" : "CREATED", ...(before && { before }) });
    await row.save(); return driverDto(row);
  },
  async archive(businessId: string, actorId: string, id: string) {
    const row = valid(id) ? await DriverModel.findOne({ businessId, _id: id, status: { $ne: "ARCHIVED" } }) : null;
    if (!row) return null;
    row.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: "ARCHIVED", before: { status: row.status } });
    row.status = "ARCHIVED"; row.archivedAt = new Date(); row.updatedBy = new Types.ObjectId(actorId); await row.save(); return driverDto(row);
  },
  async attendance(businessId: string, date: string) { return (await DriverAttendanceModel.find({ businessId, date })).map(attendanceDto); },
  async attendanceForDriver(businessId: string, driverId: string, month: string) { return valid(driverId) ? (await DriverAttendanceModel.find({ businessId, driverId, date: { $gte: `${month}-01`, $lte: monthBounds(month).to } })).map(attendanceDto) : []; },
  async saveAttendance(businessId: string, actorId: string, date: string, entries: AttendanceEntry[]) {
    if (date > istDateString(new Date())) throw new Error("FUTURE_ATTENDANCE");
    const ids = entries.map((item) => item.driverId);
    if (new Set(ids).size !== ids.length) throw new Error("DUPLICATE_DRIVER");
    const eligible = await DriverModel.countDocuments({ businessId, _id: { $in: ids }, joiningDate: { $lte: date }, status: { $ne: "ARCHIVED" } });
    if (eligible !== ids.length) throw new Error("DRIVER_NOT_FOUND");
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        for (const entry of entries) {
          await DriverModel.updateOne({ businessId, _id: entry.driverId }, { $inc: { payrollVersion: 1 } }, { session });
          if (await DriverSalaryPeriodModel.exists({ businessId, driverId: entry.driverId, period: date.slice(0, 7) }).session(session)) throw new Error("PERIOD_FINALIZED");
          const existing = await DriverAttendanceModel.findOne({ businessId, driverId: entry.driverId, date }).session(session);
          if (existing) {
            existing.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), before: { status: existing.status, notes: existing.notes } });
            existing.status = entry.status; existing.notes = entry.notes; existing.recordedBy = new Types.ObjectId(actorId); await existing.save({ session });
          } else await DriverAttendanceModel.create([{ businessId, driverId: entry.driverId, date, status: entry.status, notes: entry.notes, recordedBy: actorId }], { session });
        }
      });
    } finally { await session.endSession(); }
    return this.attendance(businessId, date);
  },
  async transactions(businessId: string, driverId: string) { return valid(driverId) ? (await DriverTransactionModel.find({ businessId, driverId }).sort({ date: -1, createdAt: -1 })).map(transactionDto) : []; },
  async finalizeSalary(businessId: string, actorId: string, driverId: string, period: string) {
    const { from, to } = monthBounds(period);
    if (to >= istDateString(new Date())) throw new Error("PERIOD_STILL_OPEN");
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const driver = valid(driverId) ? await DriverModel.findOneAndUpdate({ businessId, _id: driverId }, { $inc: { payrollVersion: 1 } }, { session, new: true }) : null;
        if (!driver) throw new Error("DRIVER_NOT_FOUND");
        if (await DriverSalaryPeriodModel.exists({ businessId, driverId, period }).session(session)) return;
        const marks = await DriverAttendanceModel.find({ businessId, driverId, date: { $gte: from, $lte: to } }).session(session);
        const markedDates = new Set(marks.map((item) => item.date));
        const employmentEnd = driver.archivedAt?.toISOString().slice(0, 10) ?? to;
        for (let day = 1; day <= Number(to.slice(8, 10)); day++) {
          const date = `${period}-${String(day).padStart(2, "0")}`;
          if (date < driver.joiningDate! || date > employmentEnd) continue;
          const datedRate = [...driver.rates].filter((rate) => rate.effectiveFrom! <= date).at(-1);
          if (datedRate?.salaryType === "PER_JOB") continue;
          if (new Date(`${date}T12:00:00Z`).getUTCDay() === driver.weeklyOffDay) continue;
          if (!markedDates.has(date)) throw new Error("ATTENDANCE_INCOMPLETE");
        }
        const salary = await calculateDriverSalary(businessId, driverId, period, session);
        if (!salary) throw new Error("DRIVER_NOT_FOUND");
        await DriverSalaryPeriodModel.create([{ businessId, driverId, period, basePaise: salary.basePaise, adjustmentsPaise: salary.adjustmentsPaise, overtimePaise: salary.overtimePaise, earnedPaise: salary.earnedPaise, finalizedAt: new Date(), finalizedBy: actorId }], { session });
      });
    } finally { await session.endSession(); }
    return calculateDriverSalary(businessId, driverId, period);
  },
  async recordTransaction(businessId: string, actorId: string, driverId: string, input: DriverTransactionInput) {
    const driver = valid(driverId) ? await DriverModel.findOne({ businessId, _id: driverId, status: { $ne: "ARCHIVED" } }) : null;
    if (!driver) throw new Error("DRIVER_NOT_FOUND");
    const previous = await DriverTransactionModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
    if (previous) { if (String(previous.driverId) !== driverId) throw new Error("IDEMPOTENCY_CONFLICT"); return transactionDto(previous); }
    if (["SALARY_PAYMENT", "ADVANCE_APPLIED", "ADJUSTMENT", "OVERTIME"].includes(input.type) && !input.period) throw new Error("PERIOD_REQUIRED");
    const cash = ["SALARY_PAYMENT", "ADVANCE", "ALLOWANCE", "REIMBURSEMENT"].includes(input.type);
    if (cash && !input.method) throw new Error("METHOD_REQUIRED");
    const session = await mongoose.startSession();
    try {
      let saved: InstanceType<typeof DriverTransactionModel> | null = null;
      await session.withTransaction(async () => {
        if (["SALARY_PAYMENT", "ADVANCE_APPLIED", "ADJUSTMENT", "OVERTIME"].includes(input.type)) {
          await DriverModel.updateOne({ businessId, _id: driverId }, { $inc: { payrollVersion: 1 } }, { session });
          if (["ADJUSTMENT", "OVERTIME"].includes(input.type) && input.period && await DriverSalaryPeriodModel.exists({ businessId, driverId, period: input.period }).session(session)) throw new Error("PERIOD_FINALIZED");
          if (input.type === "SALARY_PAYMENT" || input.type === "ADVANCE_APPLIED") {
            const salary = await calculateDriverSalary(businessId, driverId, input.period!, session);
            if (!salary || input.amountPaise > salary.payablePaise) throw new Error(input.type === "SALARY_PAYMENT" ? "SALARY_OVERPAYMENT" : "ADVANCE_OVERAPPLIED");
            if (input.type === "ADVANCE_APPLIED" && input.amountPaise > salary.outstandingAdvancePaise) throw new Error("ADVANCE_OVERAPPLIED");
          }
        }
        const expenseId = cash ? new Types.ObjectId() : undefined;
        if (expenseId) await ExpenseModel.create([{ _id: expenseId, businessId, driverId, expenseDate: input.date,
          category: input.type === "SALARY_PAYMENT" || input.type === "ADVANCE" ? "DRIVER_WAGES" : "DRIVER_OTHER",
          title: `${input.type.replaceAll("_", " ")} — ${driver.name}`, amountPaise: input.amountPaise, method: input.method,
          notes: input.notes, status: "POSTED", createdBy: actorId, updatedBy: actorId,
          audit: [{ at: new Date(), by: actorId, action: "CREATED" }] }], { session });
        [saved] = await DriverTransactionModel.create([{ businessId, driverId, ...input, ...(expenseId && { expenseId }), createdBy: actorId }], { session });
      });
      return transactionDto(saved!);
    } catch (error) {
      const existing = await DriverTransactionModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) { if (String(existing.driverId) !== driverId) throw new Error("IDEMPOTENCY_CONFLICT"); return transactionDto(existing); }
      throw error;
    } finally { await session.endSession(); }
  },
  async reverseTransaction(businessId: string, actorId: string, driverId: string, id: string, reason: string) {
    const row = valid(id) ? await DriverTransactionModel.findOne({ businessId, driverId, _id: id, reversedAt: { $exists: false } }) : null;
    if (!row) return null;
    if (["ADJUSTMENT", "OVERTIME"].includes(row.type!) && row.period && await DriverSalaryPeriodModel.exists({ businessId, driverId, period: row.period })) throw new Error("PERIOD_FINALIZED");
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => {
      row.reversedAt = new Date(); row.reversalReason = reason; await row.save({ session });
      if (row.expenseId) await ExpenseModel.updateOne({ businessId, _id: row.expenseId }, { $set: { status: "VOID", updatedBy: actorId }, $push: { audit: { at: new Date(), by: actorId, action: "VOIDED" } } }, { session });
    }); } finally { await session.endSession(); }
    return transactionDto(row);
  },
};
