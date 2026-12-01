import type { Dashboard } from "@kisan/contracts";
import type { DashboardClient } from "../models/dashboard";
import { demoDb } from "./demo-db";
import { demoDriverActivities } from "./drivers";

export const demoDashboard: DashboardClient = {
  async summary(query): Promise<Dashboard> {
    const result = demoDb.dashboard(query);
    return { ...result, recentActivity: [...result.recentActivity, ...demoDriverActivities(result.from, result.to)].sort((a, b) => (b.timestamp ?? b.date).localeCompare(a.timestamp ?? a.date)).slice(0, 20) };
  },
};
