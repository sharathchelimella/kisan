import {
  API_PREFIX,
  AUTH_REQUEST_HEADER,
  jobPageSchema,
  jobRecordSchema,
  type CorrectJobInput,
  type JobPage,
  type JobQuery,
  type JobRecord,
} from "@kisan/contracts";
import { demoDb } from "../mocks/demo-db";
import { emitDataSync } from "./sync";

export interface JobReadClient {
  list(query: JobQuery): Promise<JobPage>;
  get(id: string): Promise<JobRecord | null>;
  complete?(id: string): Promise<JobRecord>;
  correct?(id: string, input: CorrectJobInput): Promise<JobRecord>;
  cancel(id: string, reason: string): Promise<JobRecord>;
}
const http: JobReadClient = {
  async list(query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== "") params.set(key, String(value));
    const response = await fetch(`${API_PREFIX}/jobs?${params}`);
    if (!response.ok) throw new Error("Could not load work records");
    return jobPageSchema.parse((await response.json()).data);
  },
  async get(id) {
    const response = await fetch(
      `${API_PREFIX}/jobs/${encodeURIComponent(id)}`,
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Could not load work record");
    return jobRecordSchema.parse((await response.json()).data);
  },
  async complete(id) {
    const response = await fetch(
      `${API_PREFIX}/jobs/${encodeURIComponent(id)}/complete`,
      {
        method: "POST",
        headers: { [AUTH_REQUEST_HEADER]: "1" },
      },
    );
    if (!response.ok) throw new Error("Could not mark work completed");
    const completed = jobRecordSchema.parse((await response.json()).data);
    emitDataSync("jobs");
    emitDataSync("invoices");
    return completed;
  },
  async correct(id, input) {
    const response = await fetch(
      `${API_PREFIX}/jobs/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          [AUTH_REQUEST_HEADER]: "1",
        },
        body: JSON.stringify(input),
      },
    );
    if (!response.ok) throw new Error("Could not update work record");
    const corrected = jobRecordSchema.parse((await response.json()).data);
    emitDataSync("jobs");
    emitDataSync("invoices");
    return corrected;
  },
  async cancel(id, reason) {
    const response = await fetch(
      `${API_PREFIX}/jobs/${encodeURIComponent(id)}/cancel`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [AUTH_REQUEST_HEADER]: "1",
        },
        body: JSON.stringify({ reason }),
      },
    );
    if (!response.ok) throw new Error("Could not cancel work record");
    const cancelled = jobRecordSchema.parse((await response.json()).data);
    emitDataSync("jobs");
    emitDataSync("invoices");
    return cancelled;
  },
};
const demo: JobReadClient = {
  async list(query) {
    return demoDb.jobs.list(query);
  },
  async get(id) {
    return demoDb.jobs.get(id);
  },
  async complete(id) {
    return demoDb.jobs.complete(id);
  },
  async correct(id, input) {
    return demoDb.jobs.correct(id, input);
  },
  async cancel(id, reason) {
    return demoDb.jobs.cancel(id, reason);
  },
};
export const jobReadClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demo
    : http;
