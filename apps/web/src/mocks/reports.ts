import type { ReportClient } from "../models/report";
import { demoDb } from "./demo-db";
import { demoReportExport } from "./report-export";

export const demoReports: ReportClient = {
  async get(query) {
    return demoDb.report(query);
  },
  async exportCsv(query) {
    return new Blob([demoDb.reportCsv(query)], {
      type: "text/csv;charset=utf-8",
    });
  },
  async exportFile(query, category, format) {
    return demoReportExport(demoDb.report(query), category, format);
  },
};
