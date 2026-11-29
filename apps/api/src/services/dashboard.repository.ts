import { computeDashboardMetrics } from "@kisan/domain";
import type { DashboardReadRepository } from "./dashboard.service";
import { loadBusinessAnalyticsSource } from "./business-analytics";

export const mongoDashboard: DashboardReadRepository = {
  async summary(businessId, period) {
    const source = await loadBusinessAnalyticsSource(businessId);
    const computed = computeDashboardMetrics(period, source);
    const { from, to, asOf, ...rest } = computed;
    void from;
    void to;
    void asOf;
    return rest;
  },
};
