import { z } from "zod";
import { businessDateSchema, idSchema } from "./common";

export const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "TEMPORARY", "CONTRACT"]);
export const salaryTypeSchema = z.enum(["MONTHLY", "DAILY", "PER_JOB"]);
export const attendanceStatusSchema = z.enum(["PRESENT", "ABSENT", "HALF_DAY", "PAID_LEAVE", "UNPAID_LEAVE"]);
export const driverStatusSchema = z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]);
const driverFieldsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"),
  address: z.string().trim().max(300).optional(),
  emergencyContact: z.string().regex(/^[6-9]\d{9}$/).optional().or(z.literal("")),
  joiningDate: businessDateSchema,
  employmentType: employmentTypeSchema,
  status: z.enum(["ACTIVE", "INACTIVE"]),
  licenceNumber: z.string().trim().max(80).optional(),
  licenceExpiry: businessDateSchema.optional(),
  salaryType: salaryTypeSchema,
  salaryRatePaise: z.number().int().positive().max(1_000_000_000),
  rateEffectiveFrom: businessDateSchema,
  tractorId: idSchema.nullable(),
  notes: z.string().trim().max(2000).optional(),
  paidLeave: z.boolean().default(true),
  monthlyAbsentDeduction: z.boolean().default(false),
  halfDayFraction: z.number().min(0).max(1).default(0.5),
  weeklyOffDay: z.number().int().min(0).max(6).nullable().default(0),
});
export const driverInputSchema = driverFieldsSchema.refine((value) => value.rateEffectiveFrom >= value.joiningDate, { path: ["rateEffectiveFrom"], message: "Rate date must be after joining" });
export const driverRateSchema = z.object({ salaryType: salaryTypeSchema, amountPaise: z.number().int().positive(), effectiveFrom: businessDateSchema });
export const driverSchema = driverFieldsSchema.omit({ salaryRatePaise: true, rateEffectiveFrom: true, status: true }).extend({
  id: idSchema, businessId: idSchema, status: driverStatusSchema, rates: z.array(driverRateSchema),
  archivedAt: z.string().optional(), hasPhoto: z.boolean().default(false), hasLicenceDocument: z.boolean().default(false), createdAt: z.string(), updatedAt: z.string(),
});
export const attendanceEntrySchema = z.object({ driverId: idSchema, status: attendanceStatusSchema, notes: z.string().trim().max(500).optional() });
export const attendanceBatchSchema = z.object({ date: businessDateSchema, entries: z.array(attendanceEntrySchema).min(1) });
export const attendanceSchema = attendanceEntrySchema.extend({ id: idSchema, businessId: idSchema, date: businessDateSchema, updatedAt: z.string() });
export const driverTransactionInputSchema = z.object({
  type: z.enum(["SALARY_PAYMENT", "ADVANCE", "ADVANCE_APPLIED", "OVERTIME", "ADJUSTMENT", "ALLOWANCE", "REIMBURSEMENT"]),
  date: businessDateSchema, period: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  amountPaise: z.number().int().positive().max(1_000_000_000),
  method: z.enum(["CASH", "UPI", "BANK", "OTHER"]).optional(),
  reference: z.string().trim().max(100).optional(), notes: z.string().trim().max(1000).optional(),
  advanceId: idSchema.optional(),
  direction: z.enum(["CREDIT", "DEBIT"]).optional(),
  idempotencyKey: z.string().uuid(),
});
export const driverTransactionSchema = driverTransactionInputSchema.extend({ id: idSchema, businessId: idSchema, driverId: idSchema, expenseId: idSchema.optional(), reversedAt: z.string().optional(), createdAt: z.string() });
export const driverWorkSchema = z.object({ id: idSchema, date: businessDateSchema, farmerName: z.string(), machinery: z.string(), unit: z.string(), quantity: z.string(), ratePaise: z.number().int(), amountPaise: z.number().int(), totalMinutes: z.number().int().optional(), startDateTime: z.string().optional(), endDateTime: z.string().optional(), status: z.string(), tractorId: idSchema.optional(), implementId: idSchema.optional() });
export const driverSalarySchema = z.object({ period: z.string(), estimated: z.boolean(), finalized: z.boolean().default(false), basePaise: z.number().int(), adjustmentsPaise: z.number().int(), overtimePaise: z.number().int(), earnedPaise: z.number().int(), advancesAppliedPaise: z.number().int(), paidPaise: z.number().int(), payablePaise: z.number().int(), outstandingAdvancePaise: z.number().int() });
export type DriverInput = z.infer<typeof driverInputSchema>;
export type Driver = z.infer<typeof driverSchema>;
export type AttendanceEntry = z.infer<typeof attendanceEntrySchema>;
export type DriverAttendance = z.infer<typeof attendanceSchema>;
export type DriverTransactionInput = z.infer<typeof driverTransactionInputSchema>;
export type DriverTransaction = z.infer<typeof driverTransactionSchema>;
export type DriverWork = z.infer<typeof driverWorkSchema>;
export type DriverSalary = z.infer<typeof driverSalarySchema>;
