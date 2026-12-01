import { API_PREFIX, AUTH_REQUEST_HEADER, expenseActivitySchema, expenseAnalysisSchema, expenseSchema, expenseSummarySchema, type Expense, type ExpenseActivity, type ExpenseAnalysis, type ExpenseInput, type ExpenseQuery, type ExpenseSummary } from "@kisan/contracts";
import { demoExpenses } from "../mocks/expenses";
import { emitDataSync } from "./sync";

export interface ExpensesClient {
  list(query: Partial<ExpenseQuery>): Promise<{ items: Expense[]; total: number }>;
  summary(query: Partial<ExpenseQuery>): Promise<ExpenseSummary>;
  analysis(query: Partial<ExpenseQuery>, groupBy: "month" | "year"): Promise<ExpenseAnalysis>;
  activities(from?: string, to?: string): Promise<ExpenseActivity[]>;
  exportPdf?(query: Partial<ExpenseQuery>, groupBy: "month" | "year", language: string): Promise<Blob>;
  get(id: string): Promise<Expense>;
  save(input: ExpenseInput, id?: string): Promise<Expense>;
  void(id: string): Promise<Expense>;
  attach(id: string, file: File): Promise<Expense>;
  removeReceipt(id: string): Promise<Expense>;
  receiptUrl(id: string): string;
}
function params(query: object) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") result.set(key, String(value));
  return result.size ? `?${result}` : "";
}
async function request(path: string, init?: RequestInit) {
  const res = await fetch(`${API_PREFIX}/expenses${path}`, { ...init, headers: { [AUTH_REQUEST_HEADER]: "1", ...(init?.body && { "Content-Type": "application/json" }), ...init?.headers } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? `Expense request failed (${res.status})`);
  return (await res.json()).data;
}
const httpExpenses: ExpensesClient = {
  async list(query) { return request(params(query)); },
  async summary(query) { return expenseSummarySchema.parse(await request(`/summary${params(query)}`)); },
  async analysis(query, groupBy) { return expenseAnalysisSchema.parse(await request(`/analysis${params({ ...query, groupBy })}`)); },
  async activities(from, to) { return expenseActivitySchema.array().parse(await request(`/activities${params({ from, to })}`)); },
  async exportPdf(query, groupBy, language) {
    const response = await fetch(`${API_PREFIX}/expenses/export.pdf${params({ ...query, groupBy, language })}`);
    if (!response.ok) throw new Error("Expense PDF unavailable");
    return response.blob();
  },
  async get(id) { return expenseSchema.parse(await request(`/${encodeURIComponent(id)}`)); },
  async save(input, id) {
    const item = expenseSchema.parse(await request(id ? `/${encodeURIComponent(id)}` : "", { method: id ? "PATCH" : "POST", body: JSON.stringify(input) }));
    emitDataSync("expenses");
    return item;
  },
  async void(id) { const item = expenseSchema.parse(await request(`/${encodeURIComponent(id)}/void`, { method: "POST" })); emitDataSync("expenses"); return item; },
  async attach(id, file) {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => reject(new Error("Could not read receipt"));
      reader.readAsDataURL(file);
    });
    const item = expenseSchema.parse(await request(`/${encodeURIComponent(id)}/receipt`, { method: "PUT", body: JSON.stringify({ fileName: file.name, mimeType: file.type, data }) }));
    emitDataSync("expenses");
    return item;
  },
  async removeReceipt(id) { const item = expenseSchema.parse(await request(`/${encodeURIComponent(id)}/receipt`, { method: "DELETE" })); emitDataSync("expenses"); return item; },
  receiptUrl(id) { return `${API_PREFIX}/expenses/${encodeURIComponent(id)}/receipt`; },
};
export const expensesClient = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true" ? demoExpenses : httpExpenses;
export async function listDriverExpenses(driverId: string, from?: string, to?: string): Promise<Expense[]> {
  const items: Expense[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await expensesClient.list({ driverId, from, to, page, pageSize: 100 });
    items.push(...result.items);
    if (items.length >= result.total || !result.items.length) break;
  }
  return items;
}
