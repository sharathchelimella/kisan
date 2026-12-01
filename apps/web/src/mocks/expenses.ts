import { expenseInputSchema, type Expense, type ExpenseActivity, type ExpenseInput, type ExpenseQuery } from "@kisan/contracts";
import type { ExpensesClient } from "../services/expenses";
import { emitDataSync } from "../services/sync";
import { istDateString } from "@kisan/domain";

const key = "kisan-demo-expenses-v2";
const receiptKey = "kisan-demo-expense-receipts-v2";
const activityKey = "kisan-demo-expense-activities-v2";
const rows: Array<[string, string, Expense["category"], number, string | null, string]> = [
  ["2026-11-30", "Diesel Purchase", "FUEL", 4590, "DEMO-tractor", "Field work (ploughing)"],
  ["2026-11-28", "Oil & Filter Change", "SERVICE", 12500, "DEMO-tractor", "Engine service"],
  ["2026-11-25", "Regular Service", "SERVICE", 7200, "DEMO-tractor", "General service"],
  ["2026-11-22", "Tractor Repair", "REPAIR", 8500, "DEMO-tractor", ""],
  ["2026-11-20", "Grease Purchase", "OTHER", 1200, null, ""],
  ["2026-11-15", "Diesel Purchase", "FUEL", 6660, "DEMO-tractor", ""],
];
const equipmentNames: Record<string, string> = {
  "DEMO-tractor": "DEMO Tractor", "DEMO-rotavator": "DEMO Rotavator", "DEMO-trolley": "DEMO Trolley",
};
let cached: Expense[] | null = null;
function all(): Expense[] {
  if (cached) return cached;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return cached = JSON.parse(saved) as Expense[];
  } catch { /* fall back to isolated seed */ }
  const sample: Expense[] = rows.map(([expenseDate, title, category, rupees, equipmentId, notes], index) => ({
    id: `DEMO-expense-${index + 1}`, businessId: "DEMO-business", expenseDate,
    category, title, equipmentId, ...(equipmentId && { equipmentName: equipmentNames[equipmentId] }),
    amountPaise: rupees * 100, method: "CASH", notes, status: "POSTED",
    createdAt: `${expenseDate}T12:00:00.000Z`, updatedAt: `${expenseDate}T12:00:00.000Z`,
  }));
  let previous: Expense[] = [];
  try { previous = JSON.parse(localStorage.getItem("kisan-demo-expenses-v1") ?? "[]") as Expense[]; } catch { /* keep the new sample set */ }
  const userRecords = previous.filter((item) => !/^DEMO-expense-\d+$/.test(item.id) || item.updatedAt !== item.createdAt);
  const preservedIds = new Set(userRecords.map((item) => item.id));
  cached = [...userRecords, ...sample.filter((item) => !preservedIds.has(item.id))];
  if (userRecords.length) localStorage.setItem(key, JSON.stringify(cached));
  return cached;
}
function persist() { localStorage.setItem(key, JSON.stringify(all())); emitDataSync("expenses"); }
function activities(): ExpenseActivity[] {
  const saved = localStorage.getItem(activityKey);
  if (saved) return JSON.parse(saved) as ExpenseActivity[];
  return all().filter((item) => item.status === "POSTED").map((item) => ({
    id: `initial-${item.id}`, expenseId: item.id, date: item.expenseDate!, timestamp: item.createdAt,
    kind: "EXPENSE_CREATED", title: item.title!, amountPaise: item.amountPaise!, status: "POSTED",
  }));
}
function addActivity(item: Expense, kind: ExpenseActivity["kind"]) {
  const current = activities(); const timestamp = new Date().toISOString();
  current.unshift({ id: crypto.randomUUID(), expenseId: item.id, date: istDateString(new Date(timestamp)), timestamp, kind, title: item.title ?? "Expense", amountPaise: item.amountPaise ?? 0, status: item.status });
  localStorage.setItem(activityKey, JSON.stringify(current));
}
function filtered(query: Partial<ExpenseQuery>) {
  let result = all().filter((item) => item.status === (query.status ?? "POSTED"));
  if (query.from) result = result.filter((item) => (item.expenseDate ?? "") >= query.from!);
  if (query.to) result = result.filter((item) => (item.expenseDate ?? "") <= query.to!);
  if (query.category) result = result.filter((item) => item.category === query.category);
  if (query.equipmentId) result = result.filter((item) => item.equipmentId === query.equipmentId);
  if (query.driverId) result = result.filter((item) => item.driverId === query.driverId);
  if (query.q) {
    const needle = query.q.toLowerCase();
    result = result.filter((item) => [item.title, item.category, item.equipmentName, item.notes].some((value) => value?.toLowerCase().includes(needle)));
  }
  const dir = (query.sort ?? "date_desc").endsWith("desc") ? -1 : 1;
  if (query.sort === "created_desc") result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else if (query.sort?.startsWith("amount")) result.sort((a, b) => dir * ((a.amountPaise ?? 0) - (b.amountPaise ?? 0)));
  else result.sort((a, b) => dir * (a.expenseDate ?? "").localeCompare(b.expenseDate ?? ""));
  return result;
}
export const demoExpenses: ExpensesClient = {
  async list(query) {
    const result = filtered(query);
    const page = query.page ?? 1, pageSize = query.pageSize ?? 10;
    return { items: result.slice((page - 1) * pageSize, page * pageSize), total: result.length };
  },
  async summary(query) {
    const items = filtered({ ...query, q: undefined, status: "POSTED" });
    const totalPaise = items.reduce((sum, item) => sum + (item.amountPaise ?? 0), 0);
    const by = (category: Expense["category"]) => items.filter((item) => item.category === category).reduce((sum, item) => sum + (item.amountPaise ?? 0), 0);
    const fuelPaise = by("FUEL"), repairPaise = by("REPAIR"), servicePaise = by("SERVICE");
    return { totalPaise, fuelPaise, repairPaise, servicePaise, otherPaise: totalPaise - fuelPaise - repairPaise - servicePaise, count: items.length };
  },
  async analysis(query, groupBy) {
    const items = filtered({ ...query, status: "POSTED", q: undefined });
    const summary = await this.summary(query);
    const grouped = <K extends string>(key: (item: Expense) => K) => {
      const map = new Map<K, number>();
      for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + (item.amountPaise ?? 0));
      return [...map.entries()];
    };
    return { summary,
      trend: grouped((item) => (item.expenseDate ?? "").slice(0, groupBy === "year" ? 4 : 7)).sort(([a], [b]) => a.localeCompare(b)).map(([period, amountPaise]) => ({ period, amountPaise })),
      categories: grouped((item) => item.category ?? "OTHER").map(([category, amountPaise]) => ({ category, amountPaise })).sort((a, b) => b.amountPaise - a.amountPaise),
      equipment: grouped((item) => item.equipmentId ?? "").map(([key, amountPaise]) => ({ equipmentId: key || null, equipmentName: key ? equipmentNames[key] ?? key : "General Business Expense", amountPaise })).sort((a, b) => b.amountPaise - a.amountPaise),
    };
  },
  async activities(from, to) { return activities().filter((item) => (!from || item.date >= from) && (!to || item.date <= to)); },
  async get(id) { const item = all().find((entry) => entry.id === id); if (!item) throw new Error("Expense not found"); return item; },
  async save(input: ExpenseInput, id?: string) {
    if (id && JSON.parse(localStorage.getItem("kisan-demo-driver-transactions-v1") ?? "[]").some((item: { expenseId?: string }) => item.expenseId === id)) throw new Error("Reverse this transaction from the driver's profile");
    const parsed = expenseInputSchema.parse(input);
    if (parsed.category === "DRIVER_WAGES" && parsed.status === "POSTED") throw new Error("Record wages through Driver Salary & Expenses");
    if (parsed.category?.startsWith("DRIVER_") && parsed.category !== "DRIVER_WAGES" && parsed.status === "POSTED" && !parsed.driverId) throw new Error("Select a driver");
    const existing = id ? all().find((item) => item.id === id && item.status !== "VOID") : undefined;
    if (id && !existing) throw new Error("Expense not found");
    const now = new Date().toISOString();
    const item: Expense = { ...existing, ...parsed,
      id: existing?.id ?? `DEMO-expense-${crypto.randomUUID()}`, businessId: "DEMO-business",
      equipmentName: parsed.equipmentId ? equipmentNames[parsed.equipmentId] : undefined,
      createdAt: existing?.createdAt ?? now, updatedAt: now,
    };
    if (existing) all().splice(all().indexOf(existing), 1, item); else all().unshift(item);
    if (item.status === "POSTED") addActivity(item, existing?.status === "POSTED" ? "EXPENSE_UPDATED" : "EXPENSE_CREATED");
    persist(); return item;
  },
  async void(id) { if (JSON.parse(localStorage.getItem("kisan-demo-driver-transactions-v1") ?? "[]").some((item: { expenseId?: string; reversedAt?: string }) => item.expenseId === id && !item.reversedAt)) throw new Error("Reverse this transaction from the driver's profile"); const item = await this.get(id); const updated = { ...item, status: "VOID" as const, updatedAt: new Date().toISOString() }; all().splice(all().indexOf(item), 1, updated); addActivity(updated, "EXPENSE_VOIDED"); persist(); return updated; },
  async attach(id, file) {
    const item = await this.get(id);
    const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read receipt")); reader.readAsDataURL(file); });
    const receipts = JSON.parse(localStorage.getItem(receiptKey) ?? "{}") as Record<string, string>;
    receipts[id] = dataUrl;
    localStorage.setItem(receiptKey, JSON.stringify(receipts));
    const updated = { ...item, receipt: { fileName: file.name, mimeType: file.type, size: file.size } };
    all().splice(all().indexOf(item), 1, updated); persist(); return updated;
  },
  async removeReceipt(id) {
    const item = await this.get(id);
    const receipts = JSON.parse(localStorage.getItem(receiptKey) ?? "{}") as Record<string, string>;
    delete receipts[id]; localStorage.setItem(receiptKey, JSON.stringify(receipts));
    const updated = { ...item, receipt: undefined }; all().splice(all().indexOf(item), 1, updated); persist(); return updated;
  },
  receiptUrl(id) { return (JSON.parse(localStorage.getItem(receiptKey) ?? "{}") as Record<string, string>)[id] ?? ""; },
};
export function recordDemoDriverExpense(input: ExpenseInput, id?: string): Expense {
  const parsed = expenseInputSchema.parse(input);
  const existing = id && all().find((item) => item.id === id);
  if (existing) return existing;
  const now = new Date().toISOString();
  const item: Expense = { ...parsed, id: id ?? `DEMO-expense-${crypto.randomUUID()}`, businessId: "DEMO-business", status: "POSTED", createdAt: now, updatedAt: now };
  all().unshift(item); addActivity(item, "EXPENSE_CREATED"); persist(); return item;
}
