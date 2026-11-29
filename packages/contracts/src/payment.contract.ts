import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  moneyPaiseSchema,
  timestampSchema,
} from "./common";
import { invoiceBalanceSchema } from "./invoice.contract";

export const paymentMethodSchema = z.enum(["CASH", "UPI", "BANK", "OTHER"]);
export const receiptAllocationItemSchema = z.object({
  invoiceId: idSchema,
  invoiceNumber: z.string().optional(),
  jobId: idSchema.optional(),
  lineId: idSchema.optional(),
  serviceName: z.string().optional(),
  amountPaise: moneyPaiseSchema.refine((value) => value > 0),
});
export const receiptInputSchema = z
  .object({
    invoiceId: idSchema,
    lineId: idSchema.optional(),
    jobId: idSchema.optional(),
    amountPaise: moneyPaiseSchema.refine((value) => value > 0),
    method: paymentMethodSchema,
    paymentDate: businessDateSchema,
    note: z.string().optional(),
    reference: z.string().optional(),
  })
  .strict();
export const farmerReceiptInputSchema = z
  .object({
    farmerId: idSchema,
    amountPaise: moneyPaiseSchema.refine((value) => value > 0),
    method: paymentMethodSchema,
    paymentDate: businessDateSchema,
    allocationMode: z.enum(["OLDEST_FIRST", "MANUAL"]).default("OLDEST_FIRST"),
    allocations: z.array(receiptAllocationItemSchema).optional(),
    note: z.string().optional(),
    reference: z.string().optional(),
  })
  .strict();
export const receiptSchema = z.object({
  id: idSchema,
  invoiceId: idSchema.optional(),
  farmerId: idSchema,
  amountPaise: moneyPaiseSchema.refine((value) => value > 0),
  method: paymentMethodSchema,
  paymentDate: businessDateSchema,
  note: z.string().optional(),
  reference: z.string().optional(),
  allocations: z.array(receiptAllocationItemSchema).optional(),
  status: z.enum(["POSTED", "REVERSED"]),
  reversedByReceiptId: idSchema.optional(),
  reversalReason: z.string().optional(),
  reversedAt: timestampSchema.optional(),
  createdAt: timestampSchema,
});
export const receiptResultSchema = z.object({
  receipt: receiptSchema,
  invoice: invoiceBalanceSchema,
  invoices: z.array(invoiceBalanceSchema).optional(),
});
export const reverseReceiptSchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict();
export const receiptPageSchema = z.object({
  items: z.array(receiptSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type ReceiptAllocationItem = z.infer<typeof receiptAllocationItemSchema>;
export type ReceiptInput = z.infer<typeof receiptInputSchema>;
export type FarmerReceiptInput = z.infer<typeof farmerReceiptInputSchema>;
export type Receipt = z.infer<typeof receiptSchema>;
