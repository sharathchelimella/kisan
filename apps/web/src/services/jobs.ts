import {
  API_PREFIX,
  AUTH_REQUEST_HEADER,
  jobSchema,
  type JobInput,
} from "@kisan/contracts";
import { farmersClient } from "./farmers";
import { catalogClient } from "./catalog";
import type { JobClient } from "../models/job";
import { demoJobClient } from "../mocks/jobs";
import { emitDataSync } from "./sync";

const httpJobs: JobClient = {
  async farmers() {
    const result = await farmersClient.list({
      page: 1,
      pageSize: 100,
      archived: "false",
    });
    return result.items.map(
      ({ id, name, village, mobile, pendingAmountPaise, totalWorks }) => ({
        id,
        name,
        village,
        mobile,
        pendingAmountPaise,
        totalWorks,
      }),
    );
  },
  async services() {
    const [result, equipmentPage] = await Promise.all([
      catalogClient.services({
        page: 1,
        pageSize: 100,
        active: "true",
      }),
      catalogClient.equipment({
        page: 1,
        pageSize: 100,
        active: "all",
      }),
    ]);
    const eqById = new Map(equipmentPage.items.map((e) => [e.id, e]));
    return result.items
      .filter((srv) =>
        srv.equipmentIds.every((id) => {
          const eq = eqById.get(id);
          return Boolean(eq && eq.active && eq.status !== "INACTIVE");
        }),
      )
      .map(
        ({
          id,
          name,
          unit,
          defaultRatePaise,
          supportedUnits,
          acreRatePaise,
          hourlyRatePaise,
          equipmentIds,
        }) => ({
          id,
          name,
          unit,
          defaultRatePaise,
          ...(supportedUnits?.length && { supportedUnits }),
          ...(acreRatePaise !== undefined && { acreRatePaise }),
          ...(hourlyRatePaise !== undefined && { hourlyRatePaise }),
          equipmentIds,
        }),
      );
  },
  async save(input: JobInput, idempotencyKey?: string) {
    const response = await fetch(API_PREFIX + "/jobs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [AUTH_REQUEST_HEADER]: "1",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error("Could not save work");
    const saved = jobSchema.parse((await response.json()).data);
    emitDataSync("jobs");
    if (saved.invoiceId) emitDataSync("invoices");
    return saved;
  },
};
export const jobClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demoJobClient
    : httpJobs;
