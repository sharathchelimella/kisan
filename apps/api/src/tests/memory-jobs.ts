import { randomUUID } from "node:crypto";
import type {
  Job,
  JobFarmerSummary,
  JobServiceSummary,
} from "@kisan/contracts";
import type { JobPorts } from "../services/job.service";

export function memoryJobPorts(
  farmers: JobFarmerSummary[],
  services: JobServiceSummary[],
): JobPorts & { jobs: Job[] } {
  const jobs: Job[] = [];
  const byKey = new Map<string, { fingerprint: string; job: Job }>();
  let invSeq = 1;
  return {
    jobs,
    async farmer(_businessId, id) {
      return farmers.find((value) => value.id === id) ?? null;
    },
    async service(_businessId, id) {
      return services.find((value) => value.id === id) ?? null;
    },
    async existingByKey(businessId, key) {
      return byKey.get(`${businessId}:${key}`) ?? null;
    },
    async save(businessId, _actorId, job, idempotency) {
      if (idempotency) {
        const prev = byKey.get(`${businessId}:${idempotency.key}`);
        if (prev) return prev.job;
      }
      const now = new Date().toISOString();
      const autoInvoiceId = job.state === "COMPLETED" ? randomUUID() : null;
      const invoiceNumber =
        job.state === "COMPLETED"
          ? `KMM-${String(invSeq++).padStart(6, "0")}`
          : undefined;
      const saved: Job = {
        ...job,
        state: job.state === "COMPLETED" ? "BILLED" : job.state,
        invoiceId: autoInvoiceId,
        ...(invoiceNumber && { invoiceNumber }),
        id: randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      jobs.push(saved);
      if (idempotency) {
        byKey.set(`${businessId}:${idempotency.key}`, {
          fingerprint: idempotency.fingerprint,
          job: saved,
        });
      }
      return saved;
    },
  };
}
