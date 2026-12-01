import { z } from "zod";
import { businessDateSchema, idSchema, moneyPaiseSchema } from "./common";
import { invoiceStatusSchema } from "./invoice.contract";
import { jobStateSchema } from "./job.contract";
import { paymentMethodSchema } from "./payment.contract";
import {
  reportPeriodSchema,
  revenuePointSchema,
  equipmentReportRowSchema,
  collectionReportRowSchema,
} from "./report.contract";

export const reportQuerySchema = reportPeriodSchema
  .safeExtend({
    farmerId: idSchema.optional(),
    village: z.string().trim().min(1).max(120).optional(),
    equipmentId: idSchema.optional(),
    tractorId: idSchema.optional(),
    implementId: idSchema.optional(),
    serviceId: idSchema.optional(),
    workStatus: jobStateSchema.optional(),
    invoiceStatus: invoiceStatusSchema.optional(),
    paymentMethod: paymentMethodSchema.optional(),
    asOf: businessDateSchema,
  })
  .refine(
    (value) =>
      (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 366 * 5,
    { path: ["to"], message: "Report range cannot exceed five years" },
  );
export const reportSummarySchema = z.object({
  workValuePaise: moneyPaiseSchema,
  collectionsPaise: moneyPaiseSchema,
  outstandingPaise: moneyPaiseSchema,
  workCount: z.number().int().nonnegative(),
});
export const reportAnalyticsSchema = z.object({
  activeFarmerCount: z.number().int().nonnegative(),
  fleetUtilizationPct: z.number().optional(),
  totalOperatingHours: z.number().nonnegative(),
  totalAvailableHours: z.number().nonnegative(),
  configuredEquipmentCount: z.number().int().nonnegative(),
  avgPaymentDays: z.number().nonnegative().optional(),
  collectedPct: z.number().optional(),
  pendingPct: z.number().optional(),
});
export const reportFarmerRowSchema = z.object({
  farmerId: idSchema,
  farmerName: z.string(),
  village: z.string().optional(),
  completedJobs: z.number().int().nonnegative(),
  workValuePaise: moneyPaiseSchema,
  collectionsPaise: moneyPaiseSchema,
  outstandingPaise: moneyPaiseSchema,
});
export const reportServiceRowSchema = equipmentReportRowSchema.extend({
  workCount: z.number().int().nonnegative(),
  serviceAcres: z.number().nonnegative().default(0),
  billableHours: z.number().nonnegative().default(0),
  trips: z.number().nonnegative().default(0),
});
export const reportWorkRowSchema = z.object({
  jobId: idSchema,
  farmerId: idSchema,
  farmerName: z.string(),
  village: z.string(),
  workDate: businessDateSchema,
  serviceId: idSchema,
  serviceName: z.string(),
  equipmentNames: z.array(z.string()),
  unit: z.string(),
  quantity: z.string(),
  operatingHours: z.number().nonnegative().optional(),
  amountPaise: moneyPaiseSchema,
  invoiceId: idSchema.optional(),
});
export const reportVillageRowSchema = z.object({
  village: z.string(),
  activeFarmers: z.number().int().nonnegative(),
  completedJobs: z.number().int().nonnegative(),
  workValuePaise: moneyPaiseSchema,
  avgWorkValuePaise: moneyPaiseSchema,
});
export const reportAgingRowSchema = z.object({
  label: z.string(),
  count: z.number().int().nonnegative(),
  amountPaise: moneyPaiseSchema,
});
export const reportOutstandingFarmerSchema = z.object({
  farmerId: idSchema,
  farmerName: z.string(),
  village: z.string(),
  outstandingWorks: z.number().int().nonnegative(),
  oldestOutstandingWork: businessDateSchema,
  pendingPaise: moneyPaiseSchema,
});
export const reportCollectionAnalysisSchema = z.object({
  billedPaise: moneyPaiseSchema,
  collectedPaise: moneyPaiseSchema,
  outstandingPaise: moneyPaiseSchema,
  collectionRatePct: z.number().nonnegative().optional(),
  weightedAvgPaymentDays: z.number().nonnegative().optional(),
  farmersWithOutstanding: z.number().int().nonnegative(),
  aging: z.array(reportAgingRowSchema),
  farmers: z.array(reportOutstandingFarmerSchema),
});
export const reportEquipmentPartnerSchema = z.object({
  equipmentId: idSchema,
  equipmentName: z.string().optional(),
  kind: z.string().optional(),
  jobs: z.number().int().nonnegative(),
  workPaise: moneyPaiseSchema,
  hours: z.number().nonnegative(),
  acres: z.number().nonnegative(),
  trips: z.number().nonnegative(),
});
export const reportEquipmentRowSchema = z.object({
  equipmentId: idSchema,
  equipmentName: z.string().optional(),
  kind: z.string().optional(),
  active: z.boolean().optional(),
  status: z.string().optional(),
  image: z.string().optional(),
  isOwnerPhoto: z.boolean().optional(),
  completedJobs: z.number().int().nonnegative().optional(),
  operatingHours: z.number().nonnegative().optional(),
  operatingHoursComplete: z.boolean().optional(),
  availableHours: z.number().nonnegative().optional(),
  utilizationPct: z.number().optional(),
  serviceAcres: z.number().nonnegative().optional(),
  trips: z.number().nonnegative().optional(),
  associatedWorkPaise: moneyPaiseSchema.optional(),
  trend: z
    .array(
      z.object({
        month: z.string(),
        jobs: z.number().int().nonnegative(),
        workPaise: moneyPaiseSchema,
        hours: z.number().nonnegative(),
        acres: z.number().nonnegative(),
        trips: z.number().nonnegative(),
      }),
    )
    .optional(),
  partners: z.array(reportEquipmentPartnerSchema).optional(),
  workValuePaise: moneyPaiseSchema,
  collectionsPaise: moneyPaiseSchema,
  estimatedOutstandingPaise: moneyPaiseSchema,
});
export const reportSchema = z.object({
  businessName: z.string().default("Kisan Machinery Manager"),
  query: reportQuerySchema,
  summary: reportSummarySchema,
  analytics: reportAnalyticsSchema.optional(),
  series: z.array(revenuePointSchema),
  services: z.array(reportServiceRowSchema),
  equipment: z.array(reportEquipmentRowSchema),
  farmers: z.array(reportFarmerRowSchema).optional(),
  collectionsByMethod: z.array(collectionReportRowSchema),
  workRecords: z.array(reportWorkRowSchema).default([]),
  villages: z.array(reportVillageRowSchema).default([]),
  collectionAnalysis: reportCollectionAnalysisSchema.optional(),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type Report = z.infer<typeof reportSchema>;
