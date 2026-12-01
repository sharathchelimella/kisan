import { useState } from "react";
import { useDashboard } from "../../controllers/useDashboard";
import { DateRangePicker, type DateRange } from "../components/DateRangePicker";
import { DashboardKpiRow } from "../components/KpiCard";
import {
  RevenueTrendBarChart,
  MachineryUtilizationSection,
} from "../components/AnalyticsCharts";
import {
  CompactRecentActivity,
  OutstandingPaymentsTable,
} from "../components/DashboardSections";

export function DashboardPage() {
  const current = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [dateRange, setDateRange] = useState<DateRange>({
    from: `${current.slice(0, 7)}-01`,
    to: current,
    label: "This Month",
  });

  const { data, loading, error } = useDashboard({
    from: dateRange.from,
    to: dateRange.to,
    asOf: dateRange.to,
  });

  return (
    <div className="space-y-3.5 pb-1">
      {/* Dashboard Top Header & Date Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl md:text-[26px] font-bold text-[#17251C] tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-xs text-[#647067] mt-0.5">
            Track your machinery work, income, and payments at a glance.
          </p>
        </div>

        {/* Compact Date Range Picker on Right */}
        <div className="flex items-center gap-2">
          <DateRangePicker value={dateRange} onChange={setDateRange} />
        </div>
      </div>

      {loading && !data && (
        <div
          className="space-y-4 animate-pulse"
          role="status"
          aria-label="Loading dashboard"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-28 rounded-2xl bg-[#EAF2EB]" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 h-72 rounded-2xl bg-[#EEF3EF]" />
            <div className="lg:col-span-5 h-72 rounded-2xl bg-[#EEF3EF]" />
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs"
        >
          Unable to refresh live metrics from the server.
        </div>
      )}

      {/* Row 1: Four Soft Pastel KPI Summary Cards */}
      {data && (
        <DashboardKpiRow
          workValuePaise={data?.workValuePaise ?? 0}
          collectionsPaise={data?.collectionsPaise ?? 0}
          pendingPaise={data?.outstandingPaise ?? 0}
          workValueGrowth={data?.revenueGrowthPct}
          collectionsGrowth={data?.collectedGrowthPct}
          pendingGrowth={data?.pendingGrowthPct}
          completedGrowth={data?.worksGrowthPct}
          pendingFarmersCount={data?.pendingFarmersCount}
          completedJobsCount={data?.completedJobCount}
          from={dateRange.from}
          to={dateRange.to}
        />
      )}

      {data && (
        <p className="text-[11px] text-[#647067]">
          Work amount, collections and completed works: {dateRange.from} to{" "}
          {dateRange.to}. Pending amount: outstanding balance as of{" "}
          {dateRange.to}.
        </p>
      )}

      {/* Row 2: Revenue Trend Bar Chart (~58%) & Dynamic Machinery Utilization (~42%) */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <RevenueTrendBarChart
              data6={data?.monthlyTrend ?? []}
              data12={data?.monthlyTrend12 ?? []}
            />
          </div>
          <div className="lg:col-span-5 flex flex-col">
            <MachineryUtilizationSection
              items={data?.machineryStats ?? []}
              from={dateRange.from}
              to={dateRange.to}
            />
          </div>
        </div>
      )}

      {/* Row 3: Recent Activity (~42%) & Pending Payments Top Farmers (~58%) */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 items-stretch">
          <div className="lg:col-span-5 xl:col-span-5 flex flex-col">
            <CompactRecentActivity items={data?.recentActivity ?? []} />
          </div>
          <div className="lg:col-span-7 xl:col-span-7 flex flex-col">
            <OutstandingPaymentsTable
              items={data?.pendingPaymentsTopFarmers ?? []}
              asOf={dateRange.to}
            />
          </div>
        </div>
      )}
    </div>
  );
}
