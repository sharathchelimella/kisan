import type { RequestHandler } from "express";
import { z } from "zod";
import {
  businessDateSchema,
  invoiceStatusSchema,
  paymentMethodSchema,
  reverseReceiptSchema,
} from "@kisan/contracts";
import { authError } from "../middleware/auth";
import {
  createPaymentService,
  PaymentConflict,
  type PaymentRepository,
} from "../services/payment.service";

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  farmerId: z.string().optional(),
  equipmentId: z.string().optional(),
  method: paymentMethodSchema.optional(),
  status: invoiceStatusSchema.optional(),
  from: businessDateSchema.optional(),
  to: businessDateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export function createPaymentController(
  repository: PaymentRepository,
): Record<
  "post" | "postFarmer" | "reverse" | "receipts" | "dues" | "getReceipt" | "summary" | "outstanding",
  RequestHandler
> {
  const service = createPaymentService(repository);
  return {
    post: async (req, res) => {
      try {
        const result = await service.post(
          res.locals.businessId,
          res.locals.session.owner.id,
          req.get("Idempotency-Key") ?? "",
          req.body,
        );
        res
          .status(201)
          .json({ data: result, meta: { requestId: res.locals.requestId } });
      } catch (error) {
        if (error instanceof PaymentConflict)
          authError(res, 409, "PAYMENT_CONFLICT", error.message);
        else throw error;
      }
    },
    postFarmer: async (req, res) => {
      try {
        const result = await service.postFarmer(
          res.locals.businessId,
          res.locals.session.owner.id,
          req.get("Idempotency-Key") ?? "",
          req.body,
        );
        res
          .status(201)
          .json({ data: result, meta: { requestId: res.locals.requestId } });
      } catch (error) {
        if (error instanceof PaymentConflict)
          authError(res, 409, "PAYMENT_CONFLICT", error.message);
        else throw error;
      }
    },
    reverse: async (req, res) => {
      try {
        const { reason } = reverseReceiptSchema.parse(req.body);
        const result = await service.reverse(
          res.locals.businessId,
          res.locals.session.owner.id,
          String(req.params.id),
          reason,
        );
        res.json({ data: result, meta: { requestId: res.locals.requestId } });
      } catch (error) {
        if (error instanceof PaymentConflict)
          authError(res, 409, "REVERSAL_CONFLICT", error.message);
        else throw error;
      }
    },
    receipts: async (req, res) =>
      res.json({
        data: await service.receipts(
          res.locals.businessId,
          querySchema.parse(req.query),
        ),
        meta: { requestId: res.locals.requestId },
      }),
    dues: async (req, res) =>
      res.json({
        data: await service.dues(
          res.locals.businessId,
          querySchema.parse(req.query),
        ),
        meta: { requestId: res.locals.requestId },
      }),
    getReceipt: async (req, res) => {
      const receipt = await service.get(
        res.locals.businessId,
        String(req.params.id),
      );
      if (!receipt)
        return authError(res, 404, "NOT_FOUND", "Receipt unavailable");
      res.json({ data: receipt, meta: { requestId: res.locals.requestId } });
    },
    summary: async (_req, res) =>
      res.json({
        data: await service.summary(res.locals.businessId),
        meta: { requestId: res.locals.requestId },
      }),
    outstanding: async (_req, res) =>
      res.json({
        data: await service.outstanding(res.locals.businessId),
        meta: { requestId: res.locals.requestId },
      }),
  };
}
