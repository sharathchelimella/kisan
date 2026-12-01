import { API_PREFIX, reportSchema } from "@kisan/contracts";
import type { ReportClient } from "../models/report";
import { demoReports } from "../mocks/reports";

function toSearchParams(query: object) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  }
  return params;
}

const http: ReportClient = {
  async get(query) {
    const res = await fetch(`${API_PREFIX}/reports?${toSearchParams(query)}`);
    if (!res.ok) throw new Error("Report unavailable");
    return reportSchema.parse((await res.json()).data);
  },
  async exportCsv(query) {
    const res = await fetch(
      `${API_PREFIX}/reports/export.csv?${toSearchParams(query)}`,
    );
    if (!res.ok) throw new Error("Export unavailable");
    return res.blob();
  },
  async exportFile(query, category, format) {
    const params = toSearchParams(query);
    params.set("category", category);
    const res = await fetch(`${API_PREFIX}/reports/export.${format}?${params}`);
    if (!res.ok) throw new Error("Export unavailable");
    return res.blob();
  },
};
export const reportClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demoReports
    : http;
