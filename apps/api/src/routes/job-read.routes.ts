import { Router, json } from "express";
import {
  cancelJobSchema,
  correctJobSchema,
  jobQuerySchema,
} from "@kisan/contracts";
import {
  authError,
  requireAuthRequest,
  requireSession,
} from "../middleware/auth";
import type { AuthService } from "../services/auth.service";
import type { JobReadRepository } from "../services/job-read.repository";

export function createJobReadRouter(
  auth: AuthService | undefined,
  reads: JobReadRepository,
) {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  if (!auth) {
    router.use((_req, res) =>
      authError(res, 401, "UNAUTHENTICATED", "Sign in to continue"),
    );
    return router;
  }
  router.use(requireSession(auth));
  router.get("/", async (req, res) =>
    res.json({
      data: await reads.list(
        res.locals.businessId,
        jobQuerySchema.parse(req.query),
      ),
      meta: { requestId: res.locals.requestId },
    }),
  );
  router.get("/:id", async (req, res) => {
    const data = await reads.get(res.locals.businessId, String(req.params.id));
    if (!data)
      return authError(res, 404, "NOT_FOUND", "Work record unavailable");
    res.json({ data, meta: { requestId: res.locals.requestId } });
  });
  router.post(
    "/:id/complete",
    requireAuthRequest,
    async (req, res) => {
      if (!reads.complete) {
        return authError(
          res,
          501,
          "NOT_IMPLEMENTED",
          "Complete action unavailable",
        );
      }
      const data = await reads.complete(
        res.locals.businessId,
        String(req.params.id),
        res.locals.session.owner.id,
      );
      if (!data)
        return authError(
          res,
          409,
          "CANNOT_COMPLETE",
          "Work record cannot be marked completed",
        );
      res.json({ data, meta: { requestId: res.locals.requestId } });
    },
  );
  router.patch(
    "/:id",
    requireAuthRequest,
    json({ limit: "16kb" }),
    async (req, res) => {
      if (!reads.correct) {
        return authError(
          res,
          501,
          "NOT_IMPLEMENTED",
          "Correction action unavailable",
        );
      }
      const input = correctJobSchema.parse(req.body);
      const data = await reads.correct(
        res.locals.businessId,
        String(req.params.id),
        res.locals.session.owner.id,
        input,
      );
      if (!data)
        return authError(
          res,
          409,
          "CANNOT_CORRECT",
          "Paid or cancelled work cannot be edited directly; reverse payments or adjust the bill",
        );
      res.json({ data, meta: { requestId: res.locals.requestId } });
    },
  );
  router.post(
    "/:id/cancel",
    requireAuthRequest,
    json({ limit: "4kb" }),
    async (req, res) => {
      const { reason } = cancelJobSchema.parse(req.body);
      const data = await reads.cancel(
        res.locals.businessId,
        String(req.params.id),
        res.locals.session.owner.id,
        reason,
      );
      if (!data)
        return authError(
          res,
          409,
          "CANNOT_CANCEL",
          "Work record cannot be cancelled",
        );
      res.json({ data, meta: { requestId: res.locals.requestId } });
    },
  );
  return router;
}
