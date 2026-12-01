import type { RequestHandler } from "express";
import type { ReportReadRepository } from "../services/report.service";
import { createReportService, reportCsv } from "../services/report.service";
import {
  reportCategory,
  reportCategoryCsv,
  reportPdf,
  reportXlsx,
} from "../services/report-export";

function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function createReportController(
  repository: ReportReadRepository,
): Record<"get" | "csv" | "pdf" | "xlsx", RequestHandler> {
  const report = createReportService(repository);
  const query = (raw: Record<string, unknown>) => {
    const date = today();
    return {
      from: raw.from ?? `${date.slice(0, 7)}-01`,
      to: raw.to ?? date,
      asOf: raw.asOf ?? raw.to ?? date,
      groupBy: raw.groupBy ?? "day",
      farmerId: raw.farmerId,
      village: raw.village,
      equipmentId: raw.equipmentId,
      tractorId: raw.tractorId,
      implementId: raw.implementId,
      serviceId: raw.serviceId,
      workStatus: raw.workStatus,
      invoiceStatus: raw.invoiceStatus,
      paymentMethod: raw.paymentMethod,
    };
  };
  return {
    get: async (req, res) =>
      res.json({
        data: await report(res.locals.businessId, query(req.query)),
        meta: { requestId: res.locals.requestId },
      }),
    csv: async (req, res) => {
      const data = await report(res.locals.businessId, query(req.query));
      res
        .type("text/csv")
        .setHeader("Content-Disposition", "attachment; filename=report.csv");
      res.send(
        req.query.category
          ? reportCategoryCsv(data, reportCategory(req.query.category))
          : reportCsv(data),
      );
    },
    pdf: async (req, res) => {
      const data = await report(res.locals.businessId, query(req.query));
      res
        .type("application/pdf")
        .setHeader(
          "Content-Disposition",
          "attachment; filename=kisan-report.pdf",
        );
      res.send(await reportPdf(data, reportCategory(req.query.category)));
    },
    xlsx: async (req, res) => {
      const data = await report(res.locals.businessId, query(req.query));
      res
        .type(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        .setHeader(
          "Content-Disposition",
          "attachment; filename=kisan-report.xlsx",
        );
      res.send(await reportXlsx(data, reportCategory(req.query.category)));
    },
  };
}
