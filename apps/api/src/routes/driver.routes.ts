import { Router, json } from "express";
import { attendanceBatchSchema, driverInputSchema, driverTransactionInputSchema } from "@kisan/contracts";
import { authError, requireAuthRequest, requireSession } from "../middleware/auth";
import type { AuthService } from "../services/auth.service";
import { calculateDriverSalary, driverWork, mongoDrivers } from "../services/driver.repository";

const error = (res: import("express").Response, status: number, code: string) => authError(res, status, code, code.replaceAll("_", " "));
export function createDriverRouter(auth?: AuthService) {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  if (!auth) { router.use((_req, res) => error(res, 401, "UNAUTHENTICATED")); return router; }
  router.use(requireSession(auth));
  router.get("/", async (req, res) => {
    const q = String(req.query.q ?? "").slice(0, 100);
    const status = typeof req.query.status === "string" && ["ACTIVE", "INACTIVE", "ARCHIVED"].includes(req.query.status) ? req.query.status : undefined;
    const tractorId = typeof req.query.tractorId === "string" ? req.query.tractorId : undefined;
    res.json({ data: await mongoDrivers.list(res.locals.businessId, q, status, tractorId) });
  });
  router.get("/attendance", async (req, res) => {
    const date = String(req.query.date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return void error(res, 400, "INVALID_DATE");
    res.json({ data: await mongoDrivers.attendance(res.locals.businessId, date) });
  });
  router.get("/:id", async (req, res) => { const item = await mongoDrivers.get(res.locals.businessId, String(req.params.id)); if (!item) return void error(res, 404, "DRIVER_NOT_FOUND"); res.json({ data: item }); });
  router.get("/:id/attendance", async (req, res) => { const month = String(req.query.month ?? ""); if (!/^\d{4}-\d{2}$/.test(month)) return void error(res, 400, "INVALID_MONTH"); res.json({ data: await mongoDrivers.attendanceForDriver(res.locals.businessId, String(req.params.id), month) }); });
  router.get("/:id/work", async (req, res) => { const from = typeof req.query.from === "string" ? req.query.from : undefined, to = typeof req.query.to === "string" ? req.query.to : undefined; res.json({ data: await driverWork(res.locals.businessId, String(req.params.id), from, to) }); });
  router.get("/:id/salary", async (req, res) => { const period = String(req.query.period ?? ""); if (!/^\d{4}-\d{2}$/.test(period)) return void error(res, 400, "INVALID_PERIOD"); const item = await calculateDriverSalary(res.locals.businessId, String(req.params.id), period); if (!item) return void error(res, 404, "DRIVER_NOT_FOUND"); res.json({ data: item }); });
  router.get("/:id/transactions", async (req, res) => { res.json({ data: await mongoDrivers.transactions(res.locals.businessId, String(req.params.id)) }); });
  router.get("/:id/files/:kind", async (req, res) => {
    const kind = req.params.kind === "photo" ? "photo" : req.params.kind === "licence" ? "licenceDocument" : null;
    if (!kind) return void error(res, 404, "FILE_NOT_FOUND");
    const file = await mongoDrivers.file(res.locals.businessId, String(req.params.id), kind);
    if (!file) return void error(res, 404, "FILE_NOT_FOUND");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `${kind === "photo" ? "inline" : "attachment"}; filename="${file.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
    res.send(file.data);
  });
  router.use(requireAuthRequest);
  router.put("/:id/files/:kind", json({ limit: "4mb" }), async (req, res) => {
    const kind = req.params.kind === "photo" ? "photo" : req.params.kind === "licence" ? "licenceDocument" : null;
    if (!kind) return void error(res, 404, "FILE_NOT_FOUND");
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.slice(0, 160) : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "";
    const data = Buffer.from(typeof req.body?.data === "string" ? req.body.data : "", "base64");
    const pdf = mimeType === "application/pdf" && data.subarray(0, 5).toString() === "%PDF-";
    const png = mimeType === "image/png" && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = mimeType === "image/jpeg" && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (!fileName || !data.length || data.length > 2 * 1024 * 1024 || !(kind === "photo" ? png || jpeg : pdf || png || jpeg)) return void error(res, 400, "INVALID_DRIVER_FILE");
    const row = await mongoDrivers.attachFile(res.locals.businessId, res.locals.session.owner.id, String(req.params.id), kind, { data, mimeType, fileName });
    if (!row) return void error(res, 404, "DRIVER_NOT_FOUND");
    res.json({ data: row });
  });
  router.post("/", json({ limit: "16kb" }), async (req, res) => { const parsed = driverInputSchema.safeParse(req.body); if (!parsed.success) return void error(res, 400, "INVALID_DRIVER"); try { res.status(201).json({ data: await mongoDrivers.save(res.locals.businessId, res.locals.session.owner.id, parsed.data) }); } catch (caught) { if (caught instanceof Error && caught.message === "TRACTOR_NOT_FOUND") return void error(res, 400, caught.message); throw caught; } });
  router.patch("/:id", json({ limit: "16kb" }), async (req, res) => { const parsed = driverInputSchema.safeParse(req.body); if (!parsed.success) return void error(res, 400, "INVALID_DRIVER"); try { const item = await mongoDrivers.save(res.locals.businessId, res.locals.session.owner.id, parsed.data, String(req.params.id)); if (!item) return void error(res, 404, "DRIVER_NOT_FOUND"); res.json({ data: item }); } catch (caught) { if (caught instanceof Error && ["TRACTOR_NOT_FOUND", "RATE_DATE_CONFLICT", "RATE_PERIOD_ALREADY_PAID"].includes(caught.message)) return void error(res, 400, caught.message); throw caught; } });
  router.post("/:id/archive", async (req, res) => { const item = await mongoDrivers.archive(res.locals.businessId, res.locals.session.owner.id, String(req.params.id)); if (!item) return void error(res, 404, "DRIVER_NOT_FOUND"); res.json({ data: item }); });
  router.put("/attendance", json({ limit: "32kb" }), async (req, res) => { const parsed = attendanceBatchSchema.safeParse(req.body); if (!parsed.success) return void error(res, 400, "INVALID_ATTENDANCE"); try { res.json({ data: await mongoDrivers.saveAttendance(res.locals.businessId, res.locals.session.owner.id, parsed.data.date, parsed.data.entries) }); } catch (caught) { if (caught instanceof Error && ["FUTURE_ATTENDANCE", "DUPLICATE_DRIVER", "DRIVER_NOT_FOUND", "PERIOD_FINALIZED"].includes(caught.message)) return void error(res, 400, caught.message); throw caught; } });
  router.post("/:id/salary/finalize", json({ limit: "2kb" }), async (req, res) => { const period = String(req.body?.period ?? ""); if (!/^\d{4}-\d{2}$/.test(period)) return void error(res, 400, "INVALID_PERIOD"); try { const salary = await mongoDrivers.finalizeSalary(res.locals.businessId, res.locals.session.owner.id, String(req.params.id), period); res.json({ data: salary }); } catch (caught) { if (caught instanceof Error && ["PERIOD_STILL_OPEN", "ATTENDANCE_INCOMPLETE", "DRIVER_NOT_FOUND"].includes(caught.message)) return void error(res, 400, caught.message); throw caught; } });
  router.post("/:id/transactions", json({ limit: "16kb" }), async (req, res) => { const parsed = driverTransactionInputSchema.safeParse(req.body); if (!parsed.success) return void error(res, 400, "INVALID_TRANSACTION"); try { res.status(201).json({ data: await mongoDrivers.recordTransaction(res.locals.businessId, res.locals.session.owner.id, String(req.params.id), parsed.data) }); } catch (caught) { if (caught instanceof Error && ["DRIVER_NOT_FOUND", "PERIOD_REQUIRED", "SALARY_OVERPAYMENT", "ADVANCE_OVERAPPLIED", "METHOD_REQUIRED", "PERIOD_FINALIZED", "IDEMPOTENCY_CONFLICT"].includes(caught.message)) return void error(res, 400, caught.message); throw caught; } });
  router.post("/:id/transactions/:transactionId/reverse", json({ limit: "2kb" }), async (req, res) => { const reason = String(req.body?.reason ?? "").trim(); if (reason.length < 4) return void error(res, 400, "REASON_REQUIRED"); try { const item = await mongoDrivers.reverseTransaction(res.locals.businessId, res.locals.session.owner.id, String(req.params.id), String(req.params.transactionId), reason); if (!item) return void error(res, 404, "TRANSACTION_NOT_FOUND"); res.json({ data: item }); } catch (caught) { if (caught instanceof Error && caught.message === "PERIOD_FINALIZED") return void error(res, 400, caught.message); throw caught; } });
  return router;
}
