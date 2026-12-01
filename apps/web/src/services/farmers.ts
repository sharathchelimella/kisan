import { z } from "zod";
import {
  API_PREFIX,
  AUTH_REQUEST_HEADER,
  farmerSchema,
  farmerPageSchema,
  farmerStatementSchema,
  farmerSummarySchema,
  type Farmer,
  type FarmerInput,
  type FarmerMatches,
  type FarmerPage,
  type FarmerQuery,
  type FarmerStatement,
  type FarmerSummary,
} from "@kisan/contracts";
import { demoFarmersClient } from "../mocks/farmers";
import { emitDataSync } from "./sync";

export interface FarmersClient {
  list(query: FarmerQuery): Promise<FarmerPage>;
  summary?(): Promise<FarmerSummary>;
  get(id: string): Promise<Farmer>;
  statement?(id: string): Promise<FarmerStatement>;
  statementPdf?(
    id: string,
    filter?: { year?: string; service?: string; status?: string },
  ): Promise<Blob>;
  save(input: FarmerInput, id?: string): Promise<Farmer>;
  archive(id: string): Promise<Farmer>;
  delete?(id: string): Promise<{ success: boolean }>;
  matches(input: FarmerMatches): Promise<Farmer[]>;
}
async function request(path: string, method = "GET", body?: object) {
  const response = await fetch(API_PREFIX + "/farmers" + path, {
    method,
    headers: {
      [AUTH_REQUEST_HEADER]: "1",
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()).data as unknown;
}
const httpFarmers: FarmersClient = {
  async list(query) {
    const params = new URLSearchParams(
      Object.entries(query)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    );
    return farmerPageSchema.parse(await request("?" + params));
  },
  async get(id) {
    return farmerSchema.parse(await request("/" + encodeURIComponent(id)));
  },
  async statement(id) {
    return farmerStatementSchema.parse(
      await request("/" + encodeURIComponent(id) + "/statement"),
    );
  },
  async statementPdf(id, filter) {
    const query = new URLSearchParams();
    if (filter?.year) query.set("year", filter.year);
    if (filter?.service) query.set("service", filter.service);
    if (filter?.status) query.set("status", filter.status);
    const res = await fetch(
      `${API_PREFIX}/farmers/${encodeURIComponent(id)}/statement/pdf${query.size ? `?${query}` : ""}`,
    );
    if (!res.ok) throw new Error("Statement PDF unavailable");
    return res.blob();
  },
  async save(input, id) {
    const saved = farmerSchema.parse(
      await request(
        id ? "/" + encodeURIComponent(id) : "",
        id ? "PATCH" : "POST",
        input,
      ),
    );
    emitDataSync("farmers");
    return saved;
  },
  async archive(id) {
    const archived = farmerSchema.parse(
      await request("/" + encodeURIComponent(id) + "/archive", "POST"),
    );
    emitDataSync("farmers");
    return archived;
  },
  async delete(id) {
    await request("/" + encodeURIComponent(id), "DELETE");
    emitDataSync("farmers");
    return { success: true };
  },
  async summary() {
    return farmerSummarySchema.parse(await request("/summary"));
  },
  async matches(input) {
    return z
      .array(farmerSchema)
      .parse(await request("/duplicates", "POST", input));
  },
};
export const farmersClient =
  import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true"
    ? demoFarmersClient
    : httpFarmers;

export async function listAllFarmers(q?: string): Promise<Farmer[]> {
  async function byArchiveState(archived: "true" | "false") {
    const items: Farmer[] = [];
    for (let page = 1; ; page++) {
      const result = await farmersClient.list({
        q,
        archived,
        page,
        pageSize: 100,
      });
      items.push(...result.items);
      if (page * 100 >= result.total || !result.items.length) break;
    }
    return items;
  }
  const [active, archived] = await Promise.all([
    byArchiveState("false"),
    byArchiveState("true"),
  ]);
  return [...active, ...archived];
}
