import { z } from "zod";
import { businessDateSchema, moneyPaiseSchema } from "./common";
import { farmerInputSchema, farmerSchema } from "./farmer.contract";
import { farmersQuerySchema } from "./queries";

export const farmerWriteSchema = farmerInputSchema
  .extend({
    name: z.string().trim().min(1).max(120),
    village: z.string().trim().min(1).max(120),
    mobile: z
      .string()
      .trim()
      .max(30)
      .refine((value) => value === "" || /^[+\d\s()-]+$/.test(value))
      .optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();
export const farmerPatchSchema = farmerWriteSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const farmerDirectoryQuerySchema = farmersQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  village: z.string().trim().max(120).optional(),
  archived: z.enum(["true", "false"]).default("false"),
});
export const farmerMatchesSchema = z
  .object({
    name: farmerWriteSchema.shape.name,
    village: farmerWriteSchema.shape.village,
    mobile: farmerWriteSchema.shape.mobile,
    excludeId: z.string().optional(),
  })
  .strict();
export const farmerSummarySchema = z.object({
  totalFarmers: z.number().int().nonnegative(),
  totalWorkCount: z.number().int().nonnegative(),
  totalAmountPaise: z.number().int().nonnegative(),
  pendingAmountPaise: z.number().int().nonnegative(),
  villages: z.array(z.string()).default([]),
});
export const farmerPageSchema = z.object({
  items: z.array(farmerSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  summary: farmerSummarySchema.optional(),
});
export const farmerWorkPaymentSchema = z.object({
  receiptId: z.string(),
  reference: z.string().optional(),
  paymentDate: businessDateSchema,
  createdAt: z.string(),
  method: z.string(),
  amountPaise: moneyPaiseSchema,
  balanceAfterPaise: z.number().int(),
  status: z.enum(["POSTED", "REVERSED"]),
  lineId: z.string().optional(),
  serviceName: z.string().optional(),
  note: z.string().optional(),
  reversalReason: z.string().optional(),
});
export const farmerStatementWorkSchema = z.object({
  jobId: z.string(),
  workDate: businessDateSchema,
  village: z.string().optional(),
  fieldLocation: z.string().optional(),
  notes: z.string().optional(),
  state: z.string(),
  invoiceId: z.string().nullable(),
  invoiceNumber: z.string().optional(),
  services: z.array(z.string()),
  equipmentNames: z.array(z.string()),
  linesSummary: z.array(
    z.object({
      lineId: z.string().optional(),
      serviceName: z.string(),
      equipmentNames: z.array(z.string()).optional(),
      unit: z.string(),
      quantity: z.string(),
      operatingHours: z.string().optional(),
      startTime: z.string().optional(),
      endTime: z.string().optional(),
      endDate: businessDateSchema.optional(),
      endsNextDay: z.boolean().optional(),
      totalMinutes: z.number().int().positive().optional(),
      ratePaise: moneyPaiseSchema,
      totalPaise: moneyPaiseSchema,
      paidPaise: moneyPaiseSchema.optional(),
      duePaise: moneyPaiseSchema.optional(),
      status: z.enum(["UNPAID", "PARTIAL", "PAID"]).optional(),
      payments: z.array(farmerWorkPaymentSchema).optional(),
      unattributedPayments: z.array(farmerWorkPaymentSchema).optional(),
      reconciliationRequired: z.boolean().optional(),
    }),
  ),
  totalPaise: moneyPaiseSchema,
  adjustmentPaise: moneyPaiseSchema.default(0),
  paidPaise: moneyPaiseSchema,
  duePaise: moneyPaiseSchema,
  status: z.string(),
  payments: z.array(farmerWorkPaymentSchema).optional(),
});
export const farmerStatementPaymentSchema = z.object({
  id: z.string(),
  paymentDate: businessDateSchema,
  createdAt: z.string(),
  method: z.string(),
  amountPaise: moneyPaiseSchema,
  status: z.enum(["POSTED", "REVERSED"]),
  invoiceId: z.string().optional(),
  invoiceNumber: z.string().optional(),
  allocations: z
    .array(
      z.object({
        invoiceId: z.string(),
        invoiceNumber: z.string().optional(),
        amountPaise: moneyPaiseSchema,
      }),
    )
    .optional(),
  reference: z.string().optional(),
  note: z.string().optional(),
  reversalReason: z.string().optional(),
});
export const farmerLedgerEntrySchema = z.object({
  id: z.string(),
  date: businessDateSchema,
  timestamp: z.string(),
  type: z.enum([
    "WORK_BILLED",
    "PAYMENT",
    "PAYMENT_REVERSAL",
    "ADJUSTMENT",
    "INVOICE_VOID",
  ]),
  reference: z.string(),
  description: z.string(),
  debitPaise: moneyPaiseSchema,
  creditPaise: moneyPaiseSchema,
  runningBalancePaise: z.number().int(),
});
export const farmerStatementSchema = z.object({
  farmer: farmerSchema,
  ownerSnapshot: z.object({
    name: z.string(),
    phone: z.string().optional(),
    address: z.string().optional(),
  }),
  kpis: z.object({
    completedWorks: z.number().int().nonnegative(),
    totalAmountPaise: moneyPaiseSchema,
    totalPaidPaise: moneyPaiseSchema,
    pendingAmountPaise: moneyPaiseSchema,
  }),
  works: z.array(farmerStatementWorkSchema),
  payments: z.array(farmerStatementPaymentSchema),
  ledger: z.array(farmerLedgerEntrySchema),
  summary: z.object({
    totalBilledPaise: moneyPaiseSchema,
    totalAdjustmentsPaise: moneyPaiseSchema,
    totalPaidPaise: moneyPaiseSchema,
    pendingAmountPaise: moneyPaiseSchema,
  }),
});
export type FarmerSummary = z.infer<typeof farmerSummarySchema>;
export type FarmerQuery = z.infer<typeof farmerDirectoryQuerySchema>;
export type FarmerPatch = z.infer<typeof farmerPatchSchema>;
export type FarmerMatches = z.infer<typeof farmerMatchesSchema>;
export type FarmerPage = z.infer<typeof farmerPageSchema>;
export type FarmerLedgerEntry = z.infer<typeof farmerLedgerEntrySchema>;
export type FarmerStatement = z.infer<typeof farmerStatementSchema>;

export function normalizeFarmerText(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-IN");
}
export function normalizeFarmerPhone(value = "") {
  return value.replace(/[\s()+-]/g, "");
}
