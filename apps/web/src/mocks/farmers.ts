import type { FarmersClient } from "../services/farmers";
import { demoDb } from "./demo-db";

export const demoFarmersClient: FarmersClient = {
  async list(query) {
    return demoDb.farmers.list(query);
  },
  async summary() {
    return demoDb.farmers.summary();
  },
  async get(id) {
    const found = demoDb.farmers.get(id);
    if (!found) throw new Error("404");
    return found;
  },
  async statement(id) {
    const found = demoDb.farmers.statement(id);
    if (!found) throw new Error("404");
    return found;
  },
  async save(input, id) {
    return demoDb.farmers.save(input, id);
  },
  async archive(id) {
    return demoDb.farmers.archive(id);
  },
  async delete(id) {
    return demoDb.farmers.delete(id);
  },
  async matches(input) {
    return demoDb.farmers.matches(input);
  },
};
