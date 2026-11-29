import type { Dashboard } from "@kisan/contracts";
import type { DashboardClient } from "../models/dashboard";
import { demoDb } from "./demo-db";

export const demoDashboard: DashboardClient = {
  async summary(query): Promise<Dashboard> {
    return demoDb.dashboard(query);
  },
};
