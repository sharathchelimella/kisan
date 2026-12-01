import { Router, json } from "express";
import { expenseInputSchema, expenseQuerySchema } from "@kisan/contracts";
import { authError, requireAuthRequest, requireSession } from "../middleware/auth";
import type { AuthService } from "../services/auth.service";
import type { ExpenseRepository } from "../services/expense.repository";
import { createReportService } from "../services/report.service";
import { mongoReports } from "../services/report.repository";
import { expenseProfitPdf } from "../services/expense-pdf";

const notFound = (res: import("express").Response) => authError(res, 404, "EXPENSE_NOT_FOUND", "Expense not found");

export function createExpenseRouter(auth: AuthService | undefined, repository: ExpenseRepository) {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  if (!auth) {
    router.use((_req, res) => authError(res, 401, "UNAUTHENTICATED", "Sign in to continue"));
    return router;
  }
  router.use(requireSession(auth));
  router.get("/export.pdf", async (req, res) => {
    const parsed = expenseQuerySchema.safeParse(req.query);
    if (!parsed.success || !parsed.data.from || !parsed.data.to) return void authError(res, 400, "INVALID_QUERY", "Select a reporting period");
    const groupBy = req.query.groupBy === "year" ? "year" : "month";
    const language = req.query.language === "te" || req.query.language === "hi" ? req.query.language : "en";
    const [analysis, business] = await Promise.all([
      repository.analysis(res.locals.businessId, parsed.data, groupBy),
      createReportService(mongoReports)(res.locals.businessId, { from: parsed.data.from, to: parsed.data.to, asOf: parsed.data.to, groupBy, ...(parsed.data.equipmentId && { equipmentId: parsed.data.equipmentId }) }),
    ]);
    res.type("application/pdf").setHeader("Content-Disposition", "attachment; filename=kisan-expense-profit.pdf");
    res.send(await expenseProfitPdf({ language, from: parsed.data.from, to: parsed.data.to, revenuePaise: business.summary.workValuePaise, collectionsPaise: business.summary.collectionsPaise, analysis }));
  });
  router.get("/analysis", async (req, res) => {
    const parsed = expenseQuerySchema.safeParse(req.query);
    if (!parsed.success) return void authError(res, 400, "INVALID_QUERY", "Invalid expense filters");
    const groupBy = req.query.groupBy === "year" ? "year" : "month";
    res.json({ data: await repository.analysis(res.locals.businessId, parsed.data, groupBy), meta: { requestId: res.locals.requestId } });
  });
  router.get("/activities", async (req, res) => {
    const parsed = expenseQuerySchema.safeParse(req.query);
    if (!parsed.success) return void authError(res, 400, "INVALID_QUERY", "Invalid activity dates");
    res.json({ data: await repository.activities(res.locals.businessId, parsed.data.from, parsed.data.to), meta: { requestId: res.locals.requestId } });
  });
  router.get("/summary", async (req, res) => {
    const parsed = expenseQuerySchema.safeParse(req.query);
    if (!parsed.success) return void authError(res, 400, "INVALID_QUERY", "Invalid expense filters");
    res.json({ data: await repository.summary(res.locals.businessId, parsed.data), meta: { requestId: res.locals.requestId } });
  });
  router.get("/", async (req, res) => {
    const parsed = expenseQuerySchema.safeParse(req.query);
    if (!parsed.success) return void authError(res, 400, "INVALID_QUERY", "Invalid expense filters");
    res.json({ data: await repository.list(res.locals.businessId, parsed.data), meta: { requestId: res.locals.requestId } });
  });
  router.get("/:id/receipt", async (req, res) => {
    const receipt = await repository.receipt(res.locals.businessId, String(req.params.id));
    if (!receipt) return void notFound(res);
    res.setHeader("Content-Type", receipt.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${receipt.fileName.replace(/[^\w. -]/g, "_")}"`);
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.send(receipt.data);
  });
  router.get("/:id", async (req, res) => {
    const item = await repository.get(res.locals.businessId, String(req.params.id));
    if (!item) return void notFound(res);
    res.json({ data: item, meta: { requestId: res.locals.requestId } });
  });
  router.use(requireAuthRequest);
  router.post("/", json({ limit: "16kb" }), async (req, res) => {
    const parsed = expenseInputSchema.safeParse(req.body);
    if (!parsed.success) return void authError(res, 400, "INVALID_EXPENSE", "Check expense details");
    try {
      const item = await repository.save(res.locals.businessId, res.locals.session.owner.id, parsed.data);
      res.status(201).json({ data: item, meta: { requestId: res.locals.requestId } });
    } catch (error) {
      if (error instanceof Error && ["EQUIPMENT_NOT_FOUND", "DRIVER_NOT_FOUND", "DRIVER_REQUIRED", "USE_DRIVER_SALARY_WORKFLOW", "REVERSE_DRIVER_TRANSACTION_IN_DRIVERS"].includes(error.message)) return void authError(res, 400, error.message, error.message.replaceAll("_", " "));
      throw error;
    }
  });
  router.patch("/:id", json({ limit: "16kb" }), async (req, res) => {
    const parsed = expenseInputSchema.safeParse(req.body);
    if (!parsed.success) return void authError(res, 400, "INVALID_EXPENSE", "Check expense details");
    try {
      const item = await repository.save(res.locals.businessId, res.locals.session.owner.id, parsed.data, String(req.params.id));
      if (!item) return void notFound(res);
      res.json({ data: item, meta: { requestId: res.locals.requestId } });
    } catch (error) {
      if (error instanceof Error && ["EQUIPMENT_NOT_FOUND", "DRIVER_NOT_FOUND", "DRIVER_REQUIRED", "USE_DRIVER_SALARY_WORKFLOW", "REVERSE_DRIVER_TRANSACTION_IN_DRIVERS"].includes(error.message)) return void authError(res, 400, error.message, error.message.replaceAll("_", " "));
      throw error;
    }
  });
  router.post("/:id/void", async (req, res) => {
    try {
      const item = await repository.void(res.locals.businessId, res.locals.session.owner.id, String(req.params.id));
      if (!item) return void notFound(res);
      res.json({ data: item, meta: { requestId: res.locals.requestId } });
    } catch (error) {
      if (error instanceof Error && error.message === "REVERSE_DRIVER_TRANSACTION_IN_DRIVERS") return void authError(res, 400, error.message, "Reverse this transaction from the driver's profile");
      throw error;
    }
  });
  router.put("/:id/receipt", json({ limit: "7mb" }), async (req, res) => {
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.slice(0, 180) : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "";
    const base64 = typeof req.body?.data === "string" ? req.body.data : "";
    const data = Buffer.from(base64, "base64");
    const valid = data.length > 0 && data.length <= 5 * 1024 * 1024 &&
      ((mimeType === "application/pdf" && data.subarray(0, 5).toString() === "%PDF-") ||
      (mimeType === "image/png" && data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ||
      (mimeType === "image/jpeg" && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff));
    if (!fileName || !valid) return void authError(res, 400, "INVALID_RECEIPT", "Upload a JPG, PNG or PDF up to 5 MB");
    const item = await repository.attach(res.locals.businessId, res.locals.session.owner.id, String(req.params.id), { fileName, mimeType, data });
    if (!item) return void notFound(res);
    res.json({ data: item, meta: { requestId: res.locals.requestId } });
  });
  router.delete("/:id/receipt", async (req, res) => {
    const item = await repository.removeReceipt(res.locals.businessId, res.locals.session.owner.id, String(req.params.id));
    if (!item) return void notFound(res);
    res.json({ data: item, meta: { requestId: res.locals.requestId } });
  });
  return router;
}
