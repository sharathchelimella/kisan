import { randomUUID } from "node:crypto";
import type { Invoice, InvoiceBalance, Receipt } from "@kisan/contracts";
import {
  allocateFarmerPaymentOldestFirst,
  computeInvoiceLineBalances,
  deriveStatus,
  equipmentDue,
  type WorkPaymentRecordInput,
} from "@kisan/domain";
import { PaymentConflict, type PaymentRepository } from "../services/payment.service";

export function memoryPayments(
  seed: { businessId: string; invoice: Invoice }[] = [],
): PaymentRepository {
  const invoices = seed.map((item) => ({
    businessId: item.businessId,
    invoice: structuredClone(item.invoice),
  }));
  const receipts: {
    businessId: string;
    key: string;
    fingerprint: string;
    receipt: Receipt;
  }[] = [];
  const locks = new Map<string, Promise<void>>();
  const balance = (invoice: Invoice): InvoiceBalance => ({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    totalPaise: invoice.totalPaise,
    ...(invoice.adjustmentPaise
      ? { adjustmentPaise: invoice.adjustmentPaise }
      : {}),
    paidPaise: invoice.paidPaise,
    duePaise: invoice.duePaise,
    status: invoice.status,
  });
  const receiptBalances = (businessId: string, rec: Receipt): InvoiceBalance[] => {
    const ids = rec.allocations?.length
      ? rec.allocations.map((a) => a.invoiceId)
      : rec.invoiceId
        ? [rec.invoiceId]
        : [];
    return ids
      .map(
        (id) =>
          invoices.find(
            (item) => item.businessId === businessId && item.invoice.id === id,
          )?.invoice,
      )
      .filter((inv): inv is Invoice => Boolean(inv))
      .map(balance);
  };
  const withLock = async <T>(businessId: string, fn: () => Promise<T>): Promise<T> => {
    const prior = locks.get(businessId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    locks.set(
      businessId,
      prior.then(() => current),
    );
    await prior;
    try {
      return await fn();
    } finally {
      release();
    }
  };
  return {
    async existing(businessId, key) {
      const found = receipts.find(
        (item) => item.businessId === businessId && item.key === key,
      );
      if (!found) return null;
      const balances = receiptBalances(businessId, found.receipt);
      return {
        fingerprint: found.fingerprint,
        result: {
          receipt: found.receipt,
          invoice: balances[0],
          invoices: balances,
        },
      };
    },
    async postAtomic(businessId, _actorId, key, fingerprint, input) {
      return withLock(businessId, async () => {
        const existing = receipts.find(
          (item) => item.businessId === businessId && item.key === key,
        );
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw new PaymentConflict("Key conflict");
          const balances = receiptBalances(businessId, existing.receipt);
          return {
            receipt: existing.receipt,
            invoice: balances[0],
            invoices: balances,
          };
        }
        const invoice = invoices.find(
          (item) =>
            item.businessId === businessId &&
            item.invoice.id === input.invoiceId &&
            item.invoice.lifecycle === "ISSUED",
        )?.invoice;
        if (!invoice || input.amountPaise > invoice.duePaise)
          throw new PaymentConflict("Overpayment");
        let resolvedLineId = input.lineId;
        let resolvedServiceName: string | undefined;
        if (input.lineId) {
          const line = invoice.lines.find((l) => l.lineId === input.lineId);
          if (!line)
            throw new PaymentConflict("Selected service not found on invoice");
          resolvedServiceName = line.serviceName;
          const linePaid =
            invoice.lines.length <= 1
              ? invoice.paidPaise
              : receipts
                  .filter(
                    (r) =>
                      r.businessId === businessId &&
                      r.receipt.status === "POSTED",
                  )
                  .flatMap((r) => r.receipt.allocations ?? [])
                  .filter(
                    (a) =>
                      a.invoiceId === invoice.id && a.lineId === input.lineId,
                  )
                  .reduce((s, a) => s + a.amountPaise, 0);
          if (linePaid + input.amountPaise > line.amountPaise) {
            throw new PaymentConflict("Line overpayment");
          }
        } else if (invoice.lines.length === 1) {
          resolvedLineId = invoice.lines[0].lineId;
          resolvedServiceName = invoice.lines[0].serviceName;
        }
        const receipt: Receipt = {
          ...input,
          id: randomUUID(),
          farmerId: invoice.farmerId ?? "farmer",
          allocations: [
            {
              invoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              ...((input.jobId ?? invoice.jobId) && {
                jobId: input.jobId ?? invoice.jobId,
              }),
              ...(resolvedLineId && { lineId: resolvedLineId }),
              ...(resolvedServiceName && { serviceName: resolvedServiceName }),
              amountPaise: input.amountPaise,
            },
          ],
          status: "POSTED",
          createdAt: new Date().toISOString(),
        };
        receipts.push({ businessId, key, fingerprint, receipt });
        invoice.paidPaise += input.amountPaise;
        invoice.duePaise -= input.amountPaise;
        invoice.status = deriveStatus(
          invoice.totalPaise,
          invoice.paidPaise,
          "ISSUED",
          invoice.adjustmentPaise ?? 0,
        );
        const bal = balance(invoice);
        return { receipt, invoice: bal, invoices: [bal] };
      });
    },
    async postFarmerAtomic(businessId, _actorId, key, fingerprint, input) {
      return withLock(businessId, async () => {
        const existing = receipts.find(
          (item) => item.businessId === businessId && item.key === key,
        );
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw new PaymentConflict("Key conflict");
          const balances = receiptBalances(businessId, existing.receipt);
          return {
            receipt: existing.receipt,
            invoice: balances[0],
            invoices: balances,
          };
        }
        const openInvoices = invoices
          .filter(
            (item) =>
              item.businessId === businessId &&
              (item.invoice.farmerId ?? "farmer") === input.farmerId &&
              item.invoice.lifecycle === "ISSUED" &&
              item.invoice.duePaise > 0,
          )
          .map((item) => item.invoice)
          .sort(
            (a, b) =>
              a.workDate.localeCompare(b.workDate) || a.sequence - b.sequence,
          );
        const totalDue = openInvoices.reduce((s, inv) => s + inv.duePaise, 0);
        if (totalDue < input.amountPaise) {
          throw new PaymentConflict("Payment exceeds farmer pending balance");
        }
        let allocations: {
          invoiceId: string;
          invoiceNumber: string;
          lineId?: string;
          serviceName?: string;
          amountPaise: number;
        }[] = [];
        if (input.allocationMode === "MANUAL") {
          const req = input.allocations ?? [];
          if (!req.length)
            throw new PaymentConflict("Manual allocations required");
          const sum = req.reduce((s, a) => s + a.amountPaise, 0);
          if (sum !== input.amountPaise)
            throw new PaymentConflict("Allocations must equal payment amount");
          const seen = new Set<string>();
          const sumByInvoice = new Map<string, number>();
          for (const a of req) {
            const pairKey = `${a.invoiceId}::${a.lineId ?? "__INV__"}`;
            if (seen.has(pairKey))
              throw new PaymentConflict("Duplicate work or invoice in allocations");
            seen.add(pairKey);
            const inv = openInvoices.find((i) => i.id === a.invoiceId);
            const nextInvTotal =
              (sumByInvoice.get(a.invoiceId) ?? 0) + a.amountPaise;
            if (!inv || nextInvTotal > inv.duePaise)
              throw new PaymentConflict("Invalid manual allocation");
            sumByInvoice.set(a.invoiceId, nextInvTotal);
            const targetLine = a.lineId
              ? inv.lines.find((l) => l.lineId === a.lineId)
              : undefined;
            if (a.lineId && !targetLine)
              throw new PaymentConflict("Invalid service line allocation");
            allocations.push({
              invoiceId: inv.id,
              invoiceNumber: inv.invoiceNumber,
              ...(a.lineId && { lineId: a.lineId }),
              ...(targetLine && { serviceName: targetLine.serviceName }),
              amountPaise: a.amountPaise,
            });
          }
        } else {
          allocations = allocateFarmerPaymentOldestFirst(
            input.amountPaise,
            openInvoices.map((inv) => ({
              invoiceId: inv.id,
              invoiceNumber: inv.invoiceNumber,
              duePaise: inv.duePaise,
              workDate: inv.workDate,
            })),
          )
            .filter((item) => item.allocatedPaise > 0)
            .map((item) => ({
              invoiceId: item.invoiceId,
              invoiceNumber: item.invoiceNumber,
              amountPaise: item.allocatedPaise,
            }));
        }
        const touchedSet = new Set<string>();
        const updatedBalances: InvoiceBalance[] = [];
        for (const alloc of allocations) {
          const inv = openInvoices.find((i) => i.id === alloc.invoiceId)!;
          inv.paidPaise += alloc.amountPaise;
          inv.duePaise -= alloc.amountPaise;
          inv.status = deriveStatus(
            inv.totalPaise,
            inv.paidPaise,
            "ISSUED",
            inv.adjustmentPaise ?? 0,
          );
          if (!touchedSet.has(inv.id)) {
            touchedSet.add(inv.id);
          }
        }
        for (const invId of touchedSet) {
          const inv = openInvoices.find((i) => i.id === invId)!;
          updatedBalances.push(balance(inv));
        }
        const receipt: Receipt = {
          id: randomUUID(),
          ...(allocations.length === 1
            ? { invoiceId: allocations[0].invoiceId }
            : {}),
          farmerId: input.farmerId,
          amountPaise: input.amountPaise,
          method: input.method,
          paymentDate: input.paymentDate,
          ...(input.note && { note: input.note }),
          ...(input.reference && { reference: input.reference }),
          allocations,
          status: "POSTED",
          createdAt: new Date().toISOString(),
        };
        receipts.push({ businessId, key, fingerprint, receipt });
        return {
          receipt,
          invoice: updatedBalances[0],
          invoices: updatedBalances,
        };
      });
    },
    async reverseAtomic(businessId, _actorId, id, reason) {
      const found = receipts.find(
        (item) =>
          item.businessId === businessId &&
          item.receipt.id === id &&
          item.receipt.status === "POSTED",
      );
      if (!found) return null;
      const allocs = found.receipt.allocations?.length
        ? found.receipt.allocations
        : found.receipt.invoiceId
          ? [
              {
                invoiceId: found.receipt.invoiceId,
                amountPaise: found.receipt.amountPaise,
              },
            ]
          : [];
      const updatedBalances: InvoiceBalance[] = [];
      for (const alloc of allocs) {
        const invoice = invoices.find(
          (item) =>
            item.businessId === businessId &&
            item.invoice.id === alloc.invoiceId,
        )?.invoice;
        if (!invoice) continue;
        invoice.paidPaise = Math.max(0, invoice.paidPaise - alloc.amountPaise);
        invoice.duePaise += alloc.amountPaise;
        invoice.status = deriveStatus(
          invoice.totalPaise,
          invoice.paidPaise,
          invoice.lifecycle,
          invoice.adjustmentPaise ?? 0,
        );
        updatedBalances.push(balance(invoice));
      }
      found.receipt.status = "REVERSED";
      found.receipt.reversalReason = reason;
      found.receipt.reversedAt = new Date().toISOString();
      return {
        receipt: found.receipt,
        invoice: updatedBalances[0],
        invoices: updatedBalances,
      };
    },
    async receipts(businessId, query) {
      const found = receipts.filter((item) => item.businessId === businessId);
      return {
        items: found
          .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
          .map((item) => item.receipt),
        total: found.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    },
    async dues(businessId, query) {
      const found = invoices
        .filter(
          (item) =>
            item.businessId === businessId &&
            item.invoice.lifecycle === "ISSUED" &&
            (!query.equipmentId ||
              equipmentDue(item.invoice, query.equipmentId) > 0),
        )
        .map(({ invoice }) => {
          const recs: WorkPaymentRecordInput[] = receipts
            .filter((r) => r.businessId === businessId)
            .flatMap((r) =>
              (r.receipt.allocations ?? [])
                .filter((a) => a.invoiceId === invoice.id)
                .map((a) => ({
                  receiptId: r.receipt.id,
                  reference: r.receipt.reference,
                  paymentDate: r.receipt.paymentDate,
                  createdAt: r.receipt.createdAt,
                  method: r.receipt.method,
                  amountPaise: a.amountPaise,
                  lineId: a.lineId,
                  serviceName: a.serviceName,
                  status: r.receipt.status,
                })),
            );
          const computed = computeInvoiceLineBalances(invoice, recs);
          return {
            ...balance(invoice),
            jobId: invoice.jobId,
            farmerId: invoice.farmerId ?? "farmer",
            farmerName: invoice.farmerSnapshot.name,
            village: invoice.farmerSnapshot.village,
            workDate: invoice.workDate,
            workDescription: invoice.lines.map((l) => l.serviceName).join(" + "),
            lines: invoice.lines.map((l, idx) => ({
              lineId: l.lineId,
              serviceId: l.serviceId,
              serviceName: l.serviceName,
              equipmentIds: l.equipmentIds,
              equipmentNames: [],
              machineryLabel: l.serviceName,
              unit: l.unit,
              quantity: l.quantity,
              ratePaise: l.ratePaise ?? l.amountPaise,
              amountPaise: l.amountPaise,
              paidPaise: computed.lines[idx]?.paidPaise ?? 0,
              duePaise: computed.lines[idx]?.duePaise ?? 0,
              status: computed.lines[idx]?.status ?? "UNPAID",
              previousPayments: computed.lines[idx]?.previousPayments ?? [],
            })),
            previousPayments: computed.workPayments,
            ...(query.equipmentId && {
              estimatedEquipmentDuePaise: equipmentDue(
                invoice,
                query.equipmentId,
              ),
            }),
          };
        });
      return {
        items: found.slice(
          (query.page - 1) * query.pageSize,
          query.page * query.pageSize,
        ),
        total: found.length,
        page: query.page,
        pageSize: query.pageSize,
        totalDuePaise: found.reduce(
          (sum, item) =>
            sum +
            (query.equipmentId
              ? (item.estimatedEquipmentDuePaise ?? 0)
              : item.duePaise),
          0,
        ),
      };
    },
  };
}
