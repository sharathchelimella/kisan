import {
  API_PREFIX,
  AUTH_REQUEST_HEADER,
  invoiceSchema,
  type Invoice,
} from "@kisan/contracts";
import { demoDb, type DemoExtendedInvoice } from "../mocks/demo-db";
import { emitDataSync } from "./sync";

export type ExtendedInvoice = DemoExtendedInvoice;

export type InvoiceTab = "ALL" | "PAID" | "PENDING" | "PARTIAL";

export type InvoiceTabCounts = {
  all: number;
  paid: number;
  pending: number;
  partial: number;
};

export type InvoicePage = {
  items: (Invoice | ExtendedInvoice)[];
  total: number;
  page: number;
  pageSize: number;
  counts?: InvoiceTabCounts;
};

export type InvoiceQuery = {
  tab?: InvoiceTab;
  q?: string;
  farmerId?: string;
  status?: string;
  dateRange?: string;
  machinery?: string;
  village?: string;
  page: number;
  pageSize: number;
};

export interface InvoiceClient {
  list(query: InvoiceQuery): Promise<InvoicePage>;
  get(id: string): Promise<(Invoice | ExtendedInvoice) | null>;
  issue(jobId: string): Promise<Invoice | ExtendedInvoice>;
  adjust?(
    id: string,
    amountPaise: number,
    reason: string,
  ): Promise<Invoice | ExtendedInvoice>;
  void(id: string, reason: string): Promise<Invoice | ExtendedInvoice>;
  pdf(id: string): Promise<Blob>;
}

const http: InvoiceClient = {
  async list(query) {
    const url = new URLSearchParams({
      page: String(query.page),
      pageSize: String(query.pageSize),
      ...(query.tab && { tab: query.tab }),
      ...(query.q && { q: query.q }),
      ...(query.farmerId && { farmerId: query.farmerId }),
      ...(query.status && { status: query.status }),
      ...(query.machinery && { machinery: query.machinery }),
      ...(query.village && { village: query.village }),
      ...(query.dateRange && { dateRange: query.dateRange }),
    });
    const res = await fetch(`${API_PREFIX}/invoices?${url}`);
    if (!res.ok) throw new Error("Invoices unavailable");
    const data = (await res.json()).data as InvoicePage;
    return {
      ...data,
      items: data.items.map((item) => invoiceSchema.parse(item)),
    };
  },
  async get(id) {
    const res = await fetch(`${API_PREFIX}/invoices/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Invoice unavailable");
    return invoiceSchema.parse((await res.json()).data);
  },
  async issue(jobId) {
    const res = await fetch(`${API_PREFIX}/invoices`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [AUTH_REQUEST_HEADER]: "1",
      },
      body: JSON.stringify({ jobId }),
    });
    if (!res.ok) throw new Error("Could not issue invoice");
    const parsed = invoiceSchema.parse((await res.json()).data);
    emitDataSync("invoices");
    return parsed;
  },
  async adjust(id, amountPaise, reason) {
    const res = await fetch(
      `${API_PREFIX}/invoices/${encodeURIComponent(id)}/adjust`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [AUTH_REQUEST_HEADER]: "1",
        },
        body: JSON.stringify({ amountPaise, reason }),
      },
    );
    if (!res.ok) throw new Error("Could not adjust invoice");
    const parsed = invoiceSchema.parse((await res.json()).data);
    emitDataSync("invoices");
    emitDataSync("payments");
    return parsed;
  },
  async void(id, reason) {
    const res = await fetch(
      `${API_PREFIX}/invoices/${encodeURIComponent(id)}/void`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [AUTH_REQUEST_HEADER]: "1",
        },
        body: JSON.stringify({ reason }),
      },
    );
    if (!res.ok) throw new Error("Could not void invoice");
    const parsed = invoiceSchema.parse((await res.json()).data);
    emitDataSync("invoices");
    emitDataSync("jobs");
    return parsed;
  },
  async pdf(id) {
    const res = await fetch(
      `${API_PREFIX}/invoices/${encodeURIComponent(id)}/pdf`,
    );
    if (!res.ok) throw new Error("PDF unavailable");
    return res.blob();
  },
};

export const demoInvoicesClient: InvoiceClient = {
  async list(query) {
    return demoDb.invoices.list(query);
  },
  async get(id) {
    return demoDb.invoices.get(id);
  },
  async issue(jobId) {
    return demoDb.invoices.issue(jobId);
  },
  async adjust(id, amountPaise, reason) {
    return demoDb.invoices.adjust(id, amountPaise, reason);
  },
  async void(id, reason) {
    return demoDb.invoices.void(id, reason);
  },
  async pdf() {
    throw new Error("PDF requires the live API");
  },
};

export const invoiceClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demoInvoicesClient
    : http;
