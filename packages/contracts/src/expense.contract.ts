import { z } from "zod";
import { businessDateSchema, idSchema } from "./common";

export const expenseCategorySchema = z.enum([
  "FUEL", "REPAIR", "SERVICE", "SPARE_PARTS", "DRIVER_WAGES", "DRIVER_FOOD", "DRIVER_TRAVEL", "DRIVER_ACCOMMODATION", "DRIVER_MEDICAL", "DRIVER_OTHER", "TRANSPORTATION", "OTHER",
]);
export const expenseMethodSchema = z.enum(["CASH", "UPI", "BANK", "OTHER"]);
export const expenseStatusSchema = z.enum(["DRAFT", "POSTED", "VOID"]);
export const expenseInputSchema = z.object({
  expenseDate: businessDateSchema.optional(),
  category: expenseCategorySchema.optional(),
  title: z.string().trim().max(120).optional(),
  equipmentId: idSchema.nullable().optional(),
  driverId: idSchema.nullable().optional(),
  amountPaise: z.number().int().min(0).max(1_000_000_000_00).optional(),
  quantity: z.number().positive().max(1_000_000).optional(),
  quantityUnit: z.enum(["LITRE", "UNIT"]).optional(),
  unitPricePaise: z.number().int().positive().max(1_000_000_000).optional(),
  method: expenseMethodSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  status: z.enum(["DRAFT", "POSTED"]),
}).superRefine((value, context) => {
  if (value.status !== "POSTED") return;
  for (const key of ["expenseDate", "category", "title", "amountPaise", "method"] as const) {
    if (value[key] === undefined || value[key] === "" || value[key] === 0)
      context.addIssue({ code: "custom", path: [key], message: "Required for a posted expense" });
  }
  if (value.quantity !== undefined && value.unitPricePaise !== undefined && value.amountPaise !== undefined) {
    if (Math.round(value.quantity * value.unitPricePaise) !== value.amountPaise)
      context.addIssue({ code: "custom", path: ["amountPaise"], message: "Amount must equal quantity × unit price" });
  }
});
export const expenseSchema = z.object({
  id: idSchema,
  businessId: idSchema,
  expenseDate: businessDateSchema.optional(),
  category: expenseCategorySchema.optional(),
  title: z.string().optional(),
  equipmentId: idSchema.nullable().optional(),
  driverId: idSchema.nullable().optional(),
  equipmentName: z.string().optional(),
  amountPaise: z.number().int().nonnegative().optional(),
  quantity: z.number().optional(),
  quantityUnit: z.enum(["LITRE", "UNIT"]).optional(),
  unitPricePaise: z.number().int().optional(),
  method: expenseMethodSchema.optional(),
  notes: z.string().optional(),
  status: expenseStatusSchema,
  receipt: z.object({ fileName: z.string(), mimeType: z.string(), size: z.number() }).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const expenseQuerySchema = z.object({
  from: businessDateSchema.optional(), to: businessDateSchema.optional(),
  category: expenseCategorySchema.optional(), equipmentId: idSchema.optional(), driverId: idSchema.optional(),
  q: z.string().max(120).optional(), status: expenseStatusSchema.optional(),
  sort: z.enum(["date_desc", "date_asc", "amount_desc", "amount_asc", "created_desc"]).default("date_desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});
export type Expense = z.infer<typeof expenseSchema>;
export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;
export const expenseSummarySchema = z.object({
  totalPaise: z.number().int(), fuelPaise: z.number().int(), repairPaise: z.number().int(),
  servicePaise: z.number().int(), otherPaise: z.number().int(), count: z.number().int(),
});
export type ExpenseSummary = z.infer<typeof expenseSummarySchema>;
export const expenseAnalysisSchema = z.object({
  summary: expenseSummarySchema,
  trend: z.array(z.object({ period: z.string(), amountPaise: z.number().int() })),
  categories: z.array(z.object({ category: expenseCategorySchema, amountPaise: z.number().int() })),
  equipment: z.array(z.object({ equipmentId: idSchema.nullable(), equipmentName: z.string(), amountPaise: z.number().int() })),
});
export type ExpenseAnalysis = z.infer<typeof expenseAnalysisSchema>;
export const expenseActivitySchema = z.object({
  id: z.string(), expenseId: idSchema, date: businessDateSchema, timestamp: z.string(),
  kind: z.enum(["EXPENSE_CREATED", "EXPENSE_UPDATED", "EXPENSE_VOIDED"]),
  title: z.string(), amountPaise: z.number().int().nonnegative(), status: expenseStatusSchema,
});
export type ExpenseActivity = z.infer<typeof expenseActivitySchema>;
