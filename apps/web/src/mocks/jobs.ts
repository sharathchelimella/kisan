import type { JobClient } from "../models/job";
import { demoDb } from "./demo-db";

export const demoJobClient: JobClient = {
  async farmers() {
    return demoDb.jobs.eligibleFarmers();
  },
  async services() {
    return demoDb.jobs.eligibleServices();
  },
  async save(input, idempotencyKey) {
    return demoDb.jobs.save(input, idempotencyKey);
  },
};
