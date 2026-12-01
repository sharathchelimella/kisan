import { API_PREFIX, AUTH_REQUEST_HEADER, attendanceSchema, driverSalarySchema, driverSchema, driverTransactionSchema, driverWorkSchema, type AttendanceEntry, type Driver, type DriverAttendance, type DriverInput, type DriverSalary, type DriverTransaction, type DriverTransactionInput, type DriverWork } from "@kisan/contracts";
import { demoDrivers } from "../mocks/drivers";
import { emitDataSync } from "./sync";

export interface DriversClient {
  list(q?: string, status?: string, tractorId?: string): Promise<Driver[]>;
  get(id: string): Promise<Driver>;
  save(input: DriverInput, id?: string): Promise<Driver>;
  archive(id: string): Promise<Driver>;
  attendance(date: string): Promise<DriverAttendance[]>;
  driverAttendance(id: string, month: string): Promise<DriverAttendance[]>;
  saveAttendance(date: string, entries: AttendanceEntry[]): Promise<DriverAttendance[]>;
  work(id: string, from?: string, to?: string): Promise<DriverWork[]>;
  salary(id: string, period: string): Promise<DriverSalary>;
  finalizeSalary(id: string, period: string): Promise<DriverSalary>;
  transactions(id: string): Promise<DriverTransaction[]>;
  recordTransaction(id: string, input: DriverTransactionInput): Promise<DriverTransaction>;
  reverseTransaction(id: string, transactionId: string, reason: string): Promise<DriverTransaction>;
  uploadFile(id: string, kind: "photo" | "licence", file: File): Promise<Driver>;
  fileUrl(id: string, kind: "photo" | "licence"): string;
}
const query = (value: Record<string, string | undefined>) => { const params = new URLSearchParams(); for (const [key, item] of Object.entries(value)) if (item) params.set(key, item); return params.size ? `?${params}` : ""; };
async function request(path: string, init?: RequestInit) {
  const response = await fetch(`${API_PREFIX}/drivers${path}`, { ...init, headers: { [AUTH_REQUEST_HEADER]: "1", ...(init?.body && { "Content-Type": "application/json" }), ...init?.headers } });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message ?? `Driver request failed (${response.status})`);
  return (await response.json()).data;
}
const httpDrivers: DriversClient = {
  async list(q, status, tractorId) { return driverSchema.array().parse(await request(query({ q, status, tractorId }))); },
  async get(id) { return driverSchema.parse(await request(`/${encodeURIComponent(id)}`)); },
  async save(input, id) { const saved = driverSchema.parse(await request(id ? `/${encodeURIComponent(id)}` : "", { method: id ? "PATCH" : "POST", body: JSON.stringify(input) })); emitDataSync("drivers"); return saved; },
  async archive(id) { const saved = driverSchema.parse(await request(`/${encodeURIComponent(id)}/archive`, { method: "POST" })); emitDataSync("drivers"); return saved; },
  async attendance(date) { return attendanceSchema.array().parse(await request(`/attendance${query({ date })}`)); },
  async driverAttendance(id, month) { return attendanceSchema.array().parse(await request(`/${encodeURIComponent(id)}/attendance${query({ month })}`)); },
  async saveAttendance(date, entries) { const rows = attendanceSchema.array().parse(await request("/attendance", { method: "PUT", body: JSON.stringify({ date, entries }) })); emitDataSync("drivers"); return rows; },
  async work(id, from, to) { return driverWorkSchema.array().parse(await request(`/${encodeURIComponent(id)}/work${query({ from, to })}`)); },
  async salary(id, period) { return driverSalarySchema.parse(await request(`/${encodeURIComponent(id)}/salary${query({ period })}`)); },
  async finalizeSalary(id, period) { const result = driverSalarySchema.parse(await request(`/${encodeURIComponent(id)}/salary/finalize`, { method: "POST", body: JSON.stringify({ period }) })); emitDataSync("drivers"); return result; },
  async transactions(id) { return driverTransactionSchema.array().parse(await request(`/${encodeURIComponent(id)}/transactions`)); },
  async recordTransaction(id, input) { const row = driverTransactionSchema.parse(await request(`/${encodeURIComponent(id)}/transactions`, { method: "POST", body: JSON.stringify(input) })); emitDataSync("drivers"); emitDataSync("expenses"); return row; },
  async reverseTransaction(id, transactionId, reason) { const row = driverTransactionSchema.parse(await request(`/${encodeURIComponent(id)}/transactions/${encodeURIComponent(transactionId)}/reverse`, { method: "POST", body: JSON.stringify({ reason }) })); emitDataSync("drivers"); emitDataSync("expenses"); return row; },
  async uploadFile(id, kind, file) {
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] ?? ""); reader.onerror = () => reject(new Error("Could not read file")); reader.readAsDataURL(file); });
    const row = driverSchema.parse(await request(`/${encodeURIComponent(id)}/files/${kind}`, { method: "PUT", body: JSON.stringify({ fileName: file.name, mimeType: file.type, data }) })); emitDataSync("drivers"); return row;
  },
  fileUrl(id, kind) { return `${API_PREFIX}/drivers/${encodeURIComponent(id)}/files/${kind}`; },
};
export const driversClient: DriversClient = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true" ? demoDrivers : httpDrivers;
