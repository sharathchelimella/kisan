import type { ReportClient } from "../models/report";
import { demoDb } from "./demo-db";

export const demoReports: ReportClient = {
  async get(query) {
    return demoDb.report(query);
  },
  async exportCsv(query) {
    return new Blob([demoDb.reportCsv(query)], {
      type: "text/csv;charset=utf-8",
    });
  },
};
