import { z } from "zod";
import { businessDateSchema, idSchema, timestampSchema } from "./common";
import { jobSchema, jobStateSchema, workLineSchema } from "./job.contract";

export const jobQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    farmerId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    village: z.string().trim().max(100).optional(),
    serviceId: idSchema.optional(),
    equipmentId: idSchema.optional(),
    state: jobStateSchema.optional(),
    sort: z.enum(["newest", "oldest"]).default("newest"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
  });
export const jobRevisionSchema = z.object({
  action: z.enum(["CANCELLED", "CORRECTED", "MIGRATED_AUTO_BILL", "COMPLETED"]),
  reason: z.string().trim().min(3).max(500),
  actorId: idSchema,
  at: timestampSchema,
});
export const jobRecordSchema = jobSchema.extend({
  revisions: z.array(jobRevisionSchema),
});
export const jobSummarySchema = jobSchema
  .pick({
    id: true,
    farmerId: true,
    workDate: true,
    village: true,
    state: true,
    totalPaise: true,
    invoiceId: true,
    invoiceNumber: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    farmerName: z.string(),
    services: z.array(z.string()),
    equipmentNames: z.array(z.string()).optional(),
    linesSummary: z
      .array(
        z.object({
          serviceName: z.string(),
          unit: z.string(),
          quantity: z.string(),
          operatingHours: z.string().optional(),
          startTime: z.string().optional(),
          endTime: z.string().optional(),
          endDate: businessDateSchema.optional(),
          endsNextDay: z.boolean().optional(),
          totalMinutes: z.number().int().positive().optional(),
          ratePaise: z.number().int().nonnegative(),
          totalPaise: z.number().int().nonnegative(),
          equipmentIds: z.array(z.string()).optional(),
        }),
      )
      .optional(),
    paidPaise: z.number().int().nonnegative().optional(),
    duePaise: z.number().int().nonnegative().optional(),
    invoiceStatus: z.string().optional(),
  });
export const jobPageSchema = z.object({
  items: z.array(jobSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export const cancelJobSchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict();
export const correctJobSchema = z
  .object({
    workDate: businessDateSchema.optional(),
    village: z.string().trim().min(1).optional(),
    fieldLocation: z.string().optional(),
    notes: z.string().optional(),
    lines: z.array(workLineSchema).min(1).optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type JobQuery = z.infer<typeof jobQuerySchema>;
export type JobRecord = z.infer<typeof jobRecordSchema>;
export type JobPage = z.infer<typeof jobPageSchema>;
export type CorrectJobInput = z.infer<typeof correctJobSchema>;
