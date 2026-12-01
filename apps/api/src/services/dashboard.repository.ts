import { computeDashboardMetrics } from "@kisan/domain";
import type { DashboardReadRepository } from "./dashboard.service";
import { loadBusinessAnalyticsSource } from "./business-analytics";
import { DriverModel } from "../models/Driver.model";
import { DriverAttendanceModel } from "../models/DriverAttendance.model";
import { DriverTransactionModel } from "../models/DriverTransaction.model";
import type { Dashboard } from "@kisan/contracts";

export const mongoDashboard: DashboardReadRepository = {
  async summary(businessId, period) {
    const source = await loadBusinessAnalyticsSource(businessId);
    const computed = computeDashboardMetrics(period, source);
    const [drivers, attendance, transactions] = await Promise.all([
      DriverModel.find({ businessId, createdAt: { $gte: new Date(`${period.from}T00:00:00Z`), $lte: new Date(`${period.to}T23:59:59.999Z`) } }).select("name createdAt"),
      DriverAttendanceModel.find({ businessId, date: { $gte: period.from, $lte: period.to } }).select("driverId date updatedAt"),
      DriverTransactionModel.find({ businessId, date: { $gte: period.from, $lte: period.to }, type: { $in: ["SALARY_PAYMENT", "ADVANCE"] }, reversedAt: { $exists: false } }).select("driverId type date amountPaise createdAt"),
    ]);
    const ids = [...new Set([...attendance.map((item) => String(item.driverId)), ...transactions.map((item) => String(item.driverId))])];
    const names = new Map((await DriverModel.find({ businessId, _id: { $in: ids } }).select("name")).map((item) => [String(item.id), item.name]));
    const activity: Dashboard["recentActivity"] = [
      ...drivers.map((item) => ({ id: `driver-created-${item.id}`, kind: "DRIVER_REGISTERED", date: item.createdAt.toISOString().slice(0, 10), timestamp: item.createdAt.toISOString(), label: `Driver registered — ${item.name}`, amountPaise: 0, entityId: String(item.id), entityType: "DRIVER" })),
      ...attendance.map((item) => ({ id: `driver-attendance-${item.id}`, kind: "DRIVER_ATTENDANCE", date: item.date!, timestamp: item.updatedAt.toISOString(), label: `Attendance recorded — ${names.get(String(item.driverId)) ?? "Driver"}`, amountPaise: 0, entityId: String(item.driverId), entityType: "DRIVER" })),
      ...transactions.map((item) => ({ id: `driver-finance-${item.id}`, kind: item.type === "ADVANCE" ? "DRIVER_ADVANCE" : "DRIVER_SALARY_PAYMENT", date: item.date!, timestamp: item.createdAt.toISOString(), label: `${item.type === "ADVANCE" ? "Salary advance issued" : "Salary payment recorded"} — ${names.get(String(item.driverId)) ?? "Driver"}`, amountPaise: item.amountPaise!, entityId: String(item.driverId), entityType: "DRIVER" })),
    ];
    const { from, to, asOf, ...rest } = computed;
    void from;
    void to;
    void asOf;
    return { ...rest, recentActivity: [...rest.recentActivity, ...activity].sort((a, b) => (b.timestamp ?? b.date).localeCompare(a.timestamp ?? a.date)).slice(0, 20) };
  },
};
