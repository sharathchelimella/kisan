import type { RequestHandler, Response } from "express";
import { authError } from "../middleware/auth";
import type { FarmerService } from "../services/farmer.service";
import { renderFarmerStatementPdf } from "../services/statement.pdf";
import { z } from "zod";

const pdfFilterSchema = z.object({
  year: z.string().regex(/^\d{4}$/).optional(),
  service: z.string().max(120).optional(),
  status: z.enum(["PAID", "PARTIAL", "UNPAID"]).optional(),
});

function send(res: Response, data: unknown, status = 200) {
  if (data === null) {
    authError(res, 404, "NOT_FOUND", "Farmer unavailable");
    return;
  }
  res.status(status).json({ data, meta: { requestId: res.locals.requestId } });
}
export function createFarmerController(
  service: FarmerService,
): Record<
  | "list"
  | "summary"
  | "get"
  | "statement"
  | "statementPdf"
  | "create"
  | "update"
  | "archive"
  | "delete"
  | "matches",
  RequestHandler
> {
  return {
    list: async (req, res) =>
      send(res, await service.list(res.locals.businessId, req.query)),
    summary: async (req, res) =>
      send(res, await service.summary(res.locals.businessId)),
    get: async (req, res) =>
      send(
        res,
        await service.get(res.locals.businessId, String(req.params.id)),
      ),
    statement: async (req, res) =>
      send(
        res,
        await service.statement(res.locals.businessId, String(req.params.id)),
      ),
    statementPdf: async (req, res) => {
      const data = await service.statement(
        res.locals.businessId,
        String(req.params.id),
      );
      if (!data) {
        authError(res, 404, "NOT_FOUND", "Farmer unavailable");
        return;
      }
      const filter = pdfFilterSchema.parse(req.query);
      const pdf = await renderFarmerStatementPdf(data, filter);
      const safeName = data.farmer.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="farmer-statement-${safeName || data.farmer.id}.pdf"`,
      );
      res.send(pdf);
    },
    create: async (req, res) =>
      send(res, await service.create(res.locals.businessId, req.body), 201),
    update: async (req, res) =>
      send(
        res,
        await service.update(
          res.locals.businessId,
          String(req.params.id),
          req.body,
        ),
      ),
    archive: async (req, res) =>
      send(
        res,
        await service.archive(res.locals.businessId, String(req.params.id)),
      ),
    delete: async (req, res) =>
      send(
        res,
        await service.delete(res.locals.businessId, String(req.params.id)),
      ),
    matches: async (req, res) =>
      send(res, await service.matches(res.locals.businessId, req.body)),
  };
}
