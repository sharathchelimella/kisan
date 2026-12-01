import type { AttendanceEntry, Dashboard, Driver, DriverAttendance, DriverInput, DriverSalary, DriverTransaction, DriverTransactionInput, DriverWork } from "@kisan/contracts";
import type { DriversClient } from "../services/drivers";
import { demoDb } from "./demo-db";
import { demoExpenses, recordDemoDriverExpense } from "./expenses";
import { emitDataSync } from "../services/sync";

const key = "kisan-demo-drivers-v1";
const attendanceKey = "kisan-demo-driver-attendance-v1";
const transactionKey = "kisan-demo-driver-transactions-v1";
const finalizedKey = "kisan-demo-driver-finalized-v1";
const finalizedPeriods = (): Record<string, Pick<DriverSalary, "basePaise" | "adjustmentsPaise" | "overtimePaise" | "earnedPaise">> => JSON.parse(localStorage.getItem(finalizedKey) ?? "{}");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const initialNames = ["Ramesh", "Suresh", "Naresh", "Mahesh"];
function tractors() { return demoDb.getAnalyticsSource().equipment.filter((item) => item.kind === "TRACTOR"); }
function drivers(): Driver[] {
  const saved = localStorage.getItem(key);
  if (saved) return JSON.parse(saved) as Driver[];
  const assets = tractors();
  return initialNames.map((name, index) => ({ id: `DEMO-driver-${index + 1}`, businessId: "DEMO-business", name, mobile: `900000000${index + 1}`, joiningDate: "2026-10-01", employmentType: "FULL_TIME" as const, status: "ACTIVE" as const, salaryType: index === 2 ? "DAILY" as const : "MONTHLY" as const, hasPhoto: false, hasLicenceDocument: false,
    tractorId: assets[index % Math.max(1, assets.length)]?.id ?? null, paidLeave: true, monthlyAbsentDeduction: false, halfDayFraction: 0.5, weeklyOffDay: 0,
    rates: [{ salaryType: index === 2 ? "DAILY" as const : "MONTHLY" as const, amountPaise: [1500000, 1400000, 60000, 1300000][index], effectiveFrom: "2026-10-01" }],
    createdAt: "2026-10-01T12:00:00.000Z", updatedAt: "2026-10-01T12:00:00.000Z" }));
}
function saveDrivers(rows: Driver[]) { localStorage.setItem(key, JSON.stringify(rows)); emitDataSync("drivers"); }
function attendance(): DriverAttendance[] {
  const saved = localStorage.getItem(attendanceKey); if (saved) return JSON.parse(saved) as DriverAttendance[];
  const rows: DriverAttendance[] = [];
  for (const driver of drivers()) for (let day = 1; day <= 25; day++) {
    if (day % 7 === 0 || day % 6 === 0) continue;
    const date = `2026-11-${String(day).padStart(2, "0")}`;
    rows.push({ id: `DEMO-attendance-${driver.id}-${day}`, businessId: "DEMO-business", driverId: driver.id, date,
      status: day === 5 ? "ABSENT" : day === 10 ? "HALF_DAY" : day === 15 ? "PAID_LEAVE" : day === 20 ? "UNPAID_LEAVE" : "PRESENT", updatedAt: `${date}T12:00:00.000Z` });
  }
  return rows;
}
function saveAttendance(rows: DriverAttendance[]) { localStorage.setItem(attendanceKey, JSON.stringify(rows)); emitDataSync("drivers"); }
function transactions(): DriverTransaction[] {
  const saved = localStorage.getItem(transactionKey); if (saved) return JSON.parse(saved) as DriverTransaction[];
  const seed = [
    ["2026-11-05", "ADVANCE", 200000], ["2026-11-15", "ADVANCE", 100000], ["2026-11-20", "SALARY_PAYMENT", 500000],
    ["2026-11-25", "ALLOWANCE", 50000], ["2026-11-26", "ADJUSTMENT", 100000], ["2026-11-27", "OVERTIME", 50000],
    ["2026-11-28", "ADVANCE_APPLIED", 300000],
  ] as const;
  const rows: DriverTransaction[] = seed.map(([date, type, amountPaise], index) => ({ id: `DEMO-driver-transaction-${index + 1}`, businessId: "DEMO-business", driverId: "DEMO-driver-1", type, date, period: "2026-11", amountPaise, method: ["ADVANCE", "SALARY_PAYMENT", "ALLOWANCE"].includes(type) ? "CASH" as const : undefined,
    direction: type === "ADJUSTMENT" ? "DEBIT" as const : undefined, idempotencyKey: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, createdAt: `${date}T12:00:00.000Z` }));
  for (const row of rows.filter((item) => ["ADVANCE", "SALARY_PAYMENT", "ALLOWANCE"].includes(item.type))) {
    const expense = recordDemoDriverExpense({ expenseDate: row.date, category: row.type === "ALLOWANCE" ? "DRIVER_FOOD" : "DRIVER_WAGES", title: `${row.type.replaceAll("_", " ")} — Ramesh`, driverId: row.driverId, equipmentId: null, amountPaise: row.amountPaise, method: "CASH", status: "POSTED" }, `DEMO-driver-expense-${row.id}`);
    row.expenseId = expense.id;
  }
  localStorage.setItem(transactionKey, JSON.stringify(rows));
  return rows;
}
function saveTransactions(rows: DriverTransaction[]) { localStorage.setItem(transactionKey, JSON.stringify(rows)); emitDataSync("drivers"); }
export function demoDriverActivities(from: string, to: string): Dashboard["recentActivity"] {
  const people = drivers(); const names = new Map(people.map((item) => [item.id, item.name]));
  return [
    ...people.filter((item) => item.createdAt.slice(0, 10) >= from && item.createdAt.slice(0, 10) <= to).map((item) => ({ id: `driver-created-${item.id}`, kind: "DRIVER_REGISTERED", date: item.createdAt.slice(0, 10), timestamp: item.createdAt, label: `Driver registered — ${item.name}`, amountPaise: 0, entityId: item.id, entityType: "DRIVER" })),
    ...attendance().filter((item) => item.date >= from && item.date <= to).map((item) => ({ id: `driver-attendance-${item.id}`, kind: "DRIVER_ATTENDANCE", date: item.date, timestamp: item.updatedAt, label: `Attendance recorded — ${names.get(item.driverId) ?? "Driver"}`, amountPaise: 0, entityId: item.driverId, entityType: "DRIVER" })),
    ...transactions().filter((item) => item.date >= from && item.date <= to && !item.reversedAt && ["SALARY_PAYMENT", "ADVANCE"].includes(item.type)).map((item) => ({ id: `driver-finance-${item.id}`, kind: item.type === "ADVANCE" ? "DRIVER_ADVANCE" : "DRIVER_SALARY_PAYMENT", date: item.date, timestamp: item.createdAt, label: `${item.type === "ADVANCE" ? "Salary advance issued" : "Salary payment recorded"} — ${names.get(item.driverId) ?? "Driver"}`, amountPaise: item.amountPaise, entityId: item.driverId, entityType: "DRIVER" })),
  ];
}
function monthEnd(period: string) { return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10); }
function workRows(driverId: string): DriverWork[] {
  const source = demoDb.getAnalyticsSource();
  const farmers = new Map(source.farmers.map((item) => [item.id, item.name]));
  const assets = new Map(source.equipment.map((item) => [item.id, item.name])); const kinds = new Map(source.equipment.map((item) => [item.id, item.kind]));
  return source.jobs.filter((job) => job.driverId === driverId && ["BILLED", "COMPLETED"].includes(job.state)).flatMap((job) => job.lines.map((line) => ({ id: job.id, date: job.workDate, farmerName: farmers.get(job.farmerId) ?? "—", machinery: line.equipmentIds.map((id) => assets.get(id) ?? "—").join(" + "), unit: line.unit, quantity: line.quantity, ratePaise: line.agreedRatePaise ?? line.defaultRateSnapshotPaise, amountPaise: line.totalPaise, ...(line.totalMinutes && { totalMinutes: line.totalMinutes }), ...(line.startDateTime && { startDateTime: line.startDateTime }), ...(line.endDateTime && { endDateTime: line.endDateTime }), status: job.state, ...(line.equipmentIds.find((item) => kinds.get(item) === "TRACTOR") && { tractorId: line.equipmentIds.find((item) => kinds.get(item) === "TRACTOR")! }), ...(line.equipmentIds.find((item) => kinds.get(item) !== "TRACTOR") && { implementId: line.equipmentIds.find((item) => kinds.get(item) !== "TRACTOR")! }) })));
}
function salary(driverId: string, period: string): DriverSalary {
  const driver = drivers().find((item) => item.id === driverId); if (!driver) throw new Error("Driver not found");
  const days = attendance().filter((item) => item.driverId === driverId && item.date.startsWith(period));
  const jobs = workRows(driverId).filter((item) => item.date.startsWith(period));
  const rateAt = (date: string) => [...driver.rates].filter((entry) => entry.effectiveFrom <= date).at(-1);
  const employmentEnd = driver.archivedAt?.slice(0, 10) ?? monthEnd(period);
  const daysInMonth = Number(monthEnd(period).slice(8, 10));
  let basePaise = 0;
  for (let day = 1; day <= daysInMonth; day++) { const date = `${period}-${String(day).padStart(2, "0")}`; const datedRate = rateAt(date); if (date >= driver.joiningDate && date <= employmentEnd && datedRate?.salaryType === "MONTHLY") basePaise += datedRate.amountPaise / daysInMonth; }
  basePaise += days.reduce((sum, item) => {
    const datedRate = rateAt(item.date);
    if (item.date < driver.joiningDate || item.date > employmentEnd || datedRate?.salaryType !== "DAILY") return sum;
    const fraction = item.status === "PRESENT" || (item.status === "PAID_LEAVE" && driver.paidLeave) ? 1 : item.status === "HALF_DAY" ? driver.halfDayFraction : 0;
    return sum + fraction * datedRate.amountPaise;
  }, 0);
  if (driver.monthlyAbsentDeduction) basePaise -= days.reduce((sum, item) => { const datedRate = rateAt(item.date); if (item.date < driver.joiningDate || item.date > employmentEnd || datedRate?.salaryType !== "MONTHLY") return sum; const fraction = item.status === "ABSENT" || item.status === "UNPAID_LEAVE" ? 1 : item.status === "HALF_DAY" ? 1 - driver.halfDayFraction : 0; return sum + fraction * datedRate.amountPaise / daysInMonth; }, 0);
  basePaise += [...new Map(jobs.map((item) => [item.id, item])).values()].reduce((sum, item) => {
    const datedRate = rateAt(item.date);
    return sum + (item.date >= driver.joiningDate && item.date <= employmentEnd && datedRate?.salaryType === "PER_JOB" ? datedRate.amountPaise : 0);
  }, 0);
  basePaise = Math.round(basePaise);
  const active = transactions().filter((item) => item.driverId === driverId && !item.reversedAt);
  const scoped = active.filter((item) => item.period === period);
  let adjustmentsPaise = scoped.filter((item) => item.type === "ADJUSTMENT").reduce((sum, item) => sum + (item.direction === "DEBIT" ? -item.amountPaise : item.amountPaise), 0);
  let overtimePaise = scoped.filter((item) => item.type === "OVERTIME").reduce((sum, item) => sum + item.amountPaise, 0);
  let earnedPaise = Math.max(0, basePaise + adjustmentsPaise + overtimePaise);
  const final = finalizedPeriods()[`${driverId}:${period}`];
  if (final) { basePaise = final.basePaise; adjustmentsPaise = final.adjustmentsPaise; overtimePaise = final.overtimePaise; earnedPaise = final.earnedPaise; }
  const advancesAppliedPaise = scoped.filter((item) => item.type === "ADVANCE_APPLIED").reduce((sum, item) => sum + item.amountPaise, 0);
  const paidPaise = scoped.filter((item) => item.type === "SALARY_PAYMENT").reduce((sum, item) => sum + item.amountPaise, 0);
  const outstandingAdvancePaise = Math.max(0, active.filter((item) => item.type === "ADVANCE").reduce((sum, item) => sum + item.amountPaise, 0) - active.filter((item) => item.type === "ADVANCE_APPLIED").reduce((sum, item) => sum + item.amountPaise, 0));
  return { period, estimated: !final, finalized: Boolean(final), basePaise, adjustmentsPaise, overtimePaise, earnedPaise, advancesAppliedPaise, paidPaise, payablePaise: Math.max(0, earnedPaise - advancesAppliedPaise - paidPaise), outstandingAdvancePaise };
}
export const demoDrivers: DriversClient = {
  async list(q, status, tractorId) { return drivers().filter((item) => (!q || `${item.name} ${item.mobile}`.toLowerCase().includes(q.toLowerCase())) && (status ? item.status === status : item.status !== "ARCHIVED") && (!tractorId || item.tractorId === tractorId)); },
  async get(id) { const item = drivers().find((row) => row.id === id); if (!item) throw new Error("Driver not found"); return item; },
  async save(input: DriverInput, id?: string) { const rows = drivers(); const before = rows.find((item) => item.id === id); if (id && !before) throw new Error("Driver not found"); const now = new Date().toISOString(); const rates = before?.rates ?? []; const last = rates.at(-1); const nextRates = !last || last.salaryType !== input.salaryType || last.amountPaise !== input.salaryRatePaise ? [...rates, { salaryType: input.salaryType, amountPaise: input.salaryRatePaise, effectiveFrom: input.rateEffectiveFrom }] : rates;
    const item: Driver = { ...before, ...input, id: id ?? `DEMO-driver-${crypto.randomUUID()}`, businessId: "DEMO-business", rates: nextRates, hasPhoto: before?.hasPhoto ?? false, hasLicenceDocument: before?.hasLicenceDocument ?? false, createdAt: before?.createdAt ?? now, updatedAt: now };
    if (before) rows.splice(rows.indexOf(before), 1, item); else rows.push(item); saveDrivers(rows); return item; },
  async archive(id) { const rows = drivers(); const item = rows.find((row) => row.id === id); if (!item) throw new Error("Driver not found"); const updated = { ...item, status: "ARCHIVED" as const, archivedAt: new Date().toISOString() }; rows.splice(rows.indexOf(item), 1, updated); saveDrivers(rows); return updated; },
  async attendance(date) { return attendance().filter((item) => item.date === date); },
  async driverAttendance(id, month) { return attendance().filter((item) => item.driverId === id && item.date.startsWith(month)); },
  async saveAttendance(date, entries: AttendanceEntry[]) { if (date > today()) throw new Error("Future attendance is unavailable"); const finals = finalizedPeriods(); if (entries.some((entry) => finals[`${entry.driverId}:${date.slice(0, 7)}`])) throw new Error("This salary period is finalized"); const rows = attendance(); for (const entry of entries) { const existing = rows.find((item) => item.date === date && item.driverId === entry.driverId); if (existing) Object.assign(existing, entry, { updatedAt: new Date().toISOString() }); else rows.push({ ...entry, id: `DEMO-attendance-${crypto.randomUUID()}`, businessId: "DEMO-business", date, updatedAt: new Date().toISOString() }); } saveAttendance(rows); return rows.filter((item) => item.date === date); },
  async work(id, from, to) { return workRows(id).filter((item) => (!from || item.date >= from) && (!to || item.date <= to)); },
  async salary(id, period) { return salary(id, period); },
  async finalizeSalary(id, period) { if (monthEnd(period) >= today()) throw new Error("This salary period is still open"); const driver = await this.get(id); const key = `${id}:${period}`; const rows = finalizedPeriods(); if (rows[key]) return salary(id, period); if (driver.salaryType !== "PER_JOB") { const marks = new Set(attendance().filter((item) => item.driverId === id && item.date.startsWith(period)).map((item) => item.date)); for (let day = 1; day <= Number(monthEnd(period).slice(8, 10)); day++) { const date = `${period}-${String(day).padStart(2, "0")}`; if (date < driver.joiningDate || date > (driver.archivedAt?.slice(0, 10) ?? monthEnd(period))) continue; if (new Date(`${date}T12:00:00Z`).getUTCDay() === driver.weeklyOffDay) continue; if (!marks.has(date)) throw new Error("Complete attendance before finalizing salary"); } } const current = salary(id, period); rows[key] = { basePaise: current.basePaise, adjustmentsPaise: current.adjustmentsPaise, overtimePaise: current.overtimePaise, earnedPaise: current.earnedPaise }; localStorage.setItem(finalizedKey, JSON.stringify(rows)); emitDataSync("drivers"); return salary(id, period); },
  async transactions(id) { return transactions().filter((item) => item.driverId === id).sort((a, b) => b.date.localeCompare(a.date)); },
  async recordTransaction(id, input: DriverTransactionInput) { if (["ADJUSTMENT", "OVERTIME"].includes(input.type) && input.period && finalizedPeriods()[`${id}:${input.period}`]) throw new Error("This salary period is finalized"); const rows = transactions(); const existing = rows.find((item) => item.idempotencyKey === input.idempotencyKey); if (existing) return existing; if (input.type === "SALARY_PAYMENT" && input.amountPaise > salary(id, input.period!).payablePaise) throw new Error("Salary payment exceeds remaining payable"); if (input.type === "ADVANCE_APPLIED" && (input.amountPaise > salary(id, input.period!).payablePaise || input.amountPaise > salary(id, input.period!).outstandingAdvancePaise)) throw new Error("Advance exceeds available balance"); let expenseId: string | undefined; if (["SALARY_PAYMENT", "ADVANCE", "ALLOWANCE", "REIMBURSEMENT"].includes(input.type)) { const driver = await this.get(id); const expense = recordDemoDriverExpense({ expenseDate: input.date, category: input.type === "SALARY_PAYMENT" || input.type === "ADVANCE" ? "DRIVER_WAGES" : "DRIVER_OTHER", title: `${input.type.replaceAll("_", " ")} — ${driver.name}`, equipmentId: null, driverId: id, amountPaise: input.amountPaise, method: input.method ?? "CASH", status: "POSTED" }); expenseId = expense.id; }
    const row: DriverTransaction = { ...input, id: `DEMO-driver-transaction-${crypto.randomUUID()}`, businessId: "DEMO-business", driverId: id, ...(expenseId && { expenseId }), createdAt: new Date().toISOString() }; rows.push(row); saveTransactions(rows); return row; },
  async reverseTransaction(id, transactionId, reason) { if (reason.trim().length < 4) throw new Error("Provide a reason"); const rows = transactions(); const item = rows.find((row) => row.id === transactionId && row.driverId === id && !row.reversedAt); if (!item) throw new Error("Transaction not found"); if (["ADJUSTMENT", "OVERTIME"].includes(item.type) && item.period && finalizedPeriods()[`${id}:${item.period}`]) throw new Error("This salary period is finalized"); item.reversedAt = new Date().toISOString(); saveTransactions(rows); if (item.expenseId) await demoExpenses.void(item.expenseId); return item; },
  async uploadFile(id, kind, file) { if (file.size > 2 * 1024 * 1024 || !(kind === "photo" ? ["image/png", "image/jpeg"].includes(file.type) : ["image/png", "image/jpeg", "application/pdf"].includes(file.type))) throw new Error("Use JPG, PNG or PDF up to 2 MB"); const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read file")); reader.readAsDataURL(file); }); localStorage.setItem(`kisan-demo-driver-file-${id}-${kind}`, data); const rows = drivers(); const item = rows.find((row) => row.id === id); if (!item) throw new Error("Driver not found"); if (kind === "photo") item.hasPhoto = true; else item.hasLicenceDocument = true; saveDrivers(rows); return item; },
  fileUrl(id, kind) { return localStorage.getItem(`kisan-demo-driver-file-${id}-${kind}`) ?? ""; },
};
