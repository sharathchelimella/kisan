import { createHash } from "node:crypto";
import {
  farmerReceiptInputSchema,
  receiptInputSchema,
  type FarmerReceiptInput,
  type ReceiptInput,
  type Receipt,
  type Invoice,
  type InvoiceBalance,
} from "@kisan/contracts";

export type PaymentResult = {
  receipt: Receipt;
  invoice: InvoiceBalance;
  invoices?: InvoiceBalance[];
};
export interface PaymentRepository {
  existing(
    businessId: string,
    key: string,
  ): Promise<{ fingerprint: string; result: PaymentResult } | null>;
  postAtomic(
    businessId: string,
    actorId: string,
    key: string,
    fingerprint: string,
    input: ReceiptInput,
  ): Promise<PaymentResult>;
  postFarmerAtomic?(
    businessId: string,
    actorId: string,
    key: string,
    fingerprint: string,
    input: FarmerReceiptInput,
  ): Promise<PaymentResult>;
  reverseAtomic(
    businessId: string,
    actorId: string,
    id: string,
    reason: string,
  ): Promise<PaymentResult | null>;
  receipts(
    businessId: string,
    query: PaymentQuery,
  ): Promise<{
    items: (Receipt & {
      farmerName?: string;
      invoiceNumber?: string;
      workDescription?: string;
      paymentType?: "Full" | "Partial";
    })[];
    total: number;
    page: number;
    pageSize: number;
  }>;
  dues(
    businessId: string,
    query: PaymentQuery,
  ): Promise<{
    items: DueItem[];
    total: number;
    page: number;
    pageSize: number;
    totalDuePaise: number;
  }>;
  get?(
    businessId: string,
    id: string,
  ): Promise<
    | (Receipt & {
        farmerName?: string;
        invoiceNumber?: string;
        workDescription?: string;
        paymentType?: "Full" | "Partial";
      })
    | null
  >;
  summary?(businessId: string): Promise<{
    totalWorkPaise: number;
    totalPaidPaise: number;
    pendingPaise: number;
    totalBills: number;
    paidBills: number;
    pendingBills: number;
    collectionPercent: number;
    pendingPercent: number;
  }>;
  outstanding?(businessId: string): Promise<
    {
      farmerId: string;
      farmerName: string;
      village: string;
      outstandingPaise: number;
      pendingBillsCount: number;
      invoices: string[];
    }[]
  >;
}
export type PaymentQuery = {
  q?: string;
  farmerId?: string;
  equipmentId?: string;
  method?: string;
  status?: Invoice["status"];
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
};
export type WorkPaymentHistoryEntry = {
  receiptId: string;
  reference?: string;
  paymentDate: string;
  createdAt: string;
  method: "CASH" | "UPI" | "BANK" | "OTHER";
  amountPaise: number;
  balanceAfterPaise: number;
  status: "POSTED" | "REVERSED";
  lineId?: string;
  serviceName?: string;
  note?: string;
  reversalReason?: string;
};
export type DueLineItem = {
  lineId: string;
  serviceId: string;
  serviceName: string;
  equipmentIds: string[];
  equipmentNames: string[];
  machineryLabel: string;
  unit: string;
  quantity: string;
  operatingHours?: string;
  startTime?: string;
  endTime?: string;
  endDate?: string;
  endsNextDay?: boolean;
  totalMinutes?: number;
  ratePaise: number;
  amountPaise: number;
  paidPaise: number;
  duePaise: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  previousPayments: WorkPaymentHistoryEntry[];
};
export type DueItem = InvoiceBalance & {
  jobId?: string;
  farmerId: string;
  farmerName: string;
  village: string;
  workDate: string;
  workDescription?: string;
  machineryTools?: string;
  areaLabel?: string;
  lines?: DueLineItem[];
  previousPayments?: WorkPaymentHistoryEntry[];
  hasUnattributedPayments?: boolean;
  estimatedEquipmentDuePaise?: number;
};
export class PaymentConflict extends Error {}
export class PaymentUnavailable extends Error {}
export function fingerprint(input: ReceiptInput | FarmerReceiptInput) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
export function createPaymentService(repository: PaymentRepository) {
  return {
    async post(businessId: string, actorId: string, key: string, raw: unknown) {
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(key))
        throw new PaymentConflict("Valid Idempotency-Key required");
      const input = receiptInputSchema.parse(raw);
      const hash = fingerprint(input);
      const existing = await repository.existing(businessId, key);
      if (existing) {
        if (existing.fingerprint !== hash)
          throw new PaymentConflict(
            "Idempotency key reused with different payment",
          );
        return existing.result;
      }
      return repository.postAtomic(businessId, actorId, key, hash, input);
    },
    async postFarmer(
      businessId: string,
      actorId: string,
      key: string,
      raw: unknown,
    ) {
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(key))
        throw new PaymentConflict("Valid Idempotency-Key required");
      if (!repository.postFarmerAtomic)
        throw new PaymentConflict("Farmer account payment unavailable");
      const input = farmerReceiptInputSchema.parse(raw);
      const hash = fingerprint(input);
      const existing = await repository.existing(businessId, key);
      if (existing) {
        if (existing.fingerprint !== hash)
          throw new PaymentConflict(
            "Idempotency key reused with different payment",
          );
        return existing.result;
      }
      return repository.postFarmerAtomic(businessId, actorId, key, hash, input);
    },
    async reverse(
      businessId: string,
      actorId: string,
      id: string,
      reason: string,
    ) {
      const result = await repository.reverseAtomic(
        businessId,
        actorId,
        id,
        reason,
      );
      if (!result) throw new PaymentConflict("Receipt cannot be reversed");
      return result;
    },
    receipts: repository.receipts.bind(repository),
    dues: repository.dues.bind(repository),
    get: (businessId: string, id: string) =>
      repository.get ? repository.get(businessId, id) : Promise.resolve(null),
    summary: (businessId: string) =>
      repository.summary
        ? repository.summary(businessId)
        : Promise.resolve({
            totalWorkPaise: 0,
            totalPaidPaise: 0,
            pendingPaise: 0,
            totalBills: 0,
            paidBills: 0,
            pendingBills: 0,
            collectionPercent: 0,
            pendingPercent: 0,
          }),
    outstanding: (businessId: string) =>
      repository.outstanding
        ? repository.outstanding(businessId)
        : Promise.resolve([]),
  };
}
