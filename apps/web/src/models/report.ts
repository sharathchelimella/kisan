import type { Report, ReportQuery } from "@kisan/contracts";
export interface ReportClient {
  get(query: ReportQuery): Promise<Report>;
  exportCsv(query: ReportQuery): Promise<Blob>;
  exportFile(
    query: ReportQuery,
    category: "business" | "fleet" | "collection",
    format: "csv" | "xlsx" | "pdf",
  ): Promise<Blob>;
}
