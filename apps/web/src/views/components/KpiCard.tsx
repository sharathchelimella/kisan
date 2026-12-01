import { Coins, Clock, CheckCircle2, Wallet } from "lucide-react";
import { Link } from "react-router-dom";

export function formatInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  return "₹" + new Intl.NumberFormat("en-IN").format(rupees);
}

export interface KpiCardProps {
  title: string;
  value: string;
  growth?: number;
  comparisonText?: string;
  subtitle?: string;
  type: "workValue" | "collections" | "pending" | "completed";
  to?: string;
}

export function KpiCard({
  title,
  value,
  growth,
  comparisonText = "vs last period",
  subtitle,
  type,
  to,
}: KpiCardProps) {
  const isPositive = (growth ?? 0) >= 0;

  const cardConfig = {
    workValue: {
      cardBg: "bg-[#E8F7E6] border-[#D7EED4]",
      iconBg: "bg-[#C8EFC7]",
      iconColor: "text-[#15803D]",
      icon: Coins,
    },
    collections: {
      cardBg: "bg-[#E5F8F2] border-[#D2F0E6]",
      iconBg: "bg-[#C2F2E3]",
      iconColor: "text-[#0D9488]",
      icon: Wallet,
    },
    pending: {
      cardBg: "bg-[#FFF4E4] border-[#FCE6CA]",
      iconBg: "bg-[#FFE2BA]",
      iconColor: "text-[#D97706]",
      icon: Clock,
    },
    completed: {
      cardBg: "bg-[#E2F4FC] border-[#CCEAF7]",
      iconBg: "bg-[#BAE6FD]",
      iconColor: "text-[#0284C7]",
      icon: CheckCircle2,
    },
  }[type];

  const Icon = cardConfig.icon;

  const content = (
    <>
      {/* Circular Pastel Icon Container on Left */}
      <div
        className={`w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center flex-shrink-0 ${cardConfig.iconBg} ${cardConfig.iconColor} shadow-xs`}
      >
        <Icon size={21} className="stroke-[2.2]" aria-hidden="true" />
      </div>

      {/* Content on Right matching Reference Image */}
      <div className="flex-1 min-w-0">
        <span className="text-xs md:text-[13px] font-medium text-[#647067] tracking-tight block truncate">
          {title}
        </span>

        <span
          className={
            value === "Not enough data"
              ? "text-base md:text-lg font-bold text-[#647067] leading-snug my-1 block"
              : "text-2xl md:text-[26px] font-extrabold text-[#17251C] tracking-tight leading-tight my-0.5 block truncate tabular-nums"
          }
        >
          {value}
        </span>

        {/* Growth vs Previous Period */}
        {growth !== undefined ? (
          <div className="flex items-center gap-1 text-[11px] md:text-xs tabular-nums">
            <span
              className={`font-bold flex items-center ${
                type === "pending"
                  ? isPositive
                    ? "text-[#DC2626]"
                    : "text-[#16883D]"
                  : isPositive
                    ? "text-[#16883D]"
                    : "text-[#DC2626]"
              }`}
            >
              {isPositive ? (
                <span className="mr-0.5">↑ +{growth}%</span>
              ) : (
                <span className="mr-0.5">↓ {growth}%</span>
              )}
            </span>
            <span className="text-[#647067] font-medium">{comparisonText}</span>
          </div>
        ) : subtitle ? (
          <span className="text-[11px] text-[#647067] font-medium block leading-snug">
            {subtitle}
          </span>
        ) : null}
      </div>
    </>
  );
  const className = `rounded-2xl border p-3.5 sm:p-4 shadow-xs transition-all duration-200 flex items-center gap-3.5 md:gap-4 min-h-[110px] ${cardConfig.cardBg} ${to ? "hover:shadow-md hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#15803D]" : ""}`;
  return to ? (
    <Link
      to={to}
      className={className}
      aria-label={`${title}: ${value}. View records`}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

export function DashboardKpiRow({
  workValuePaise = 0,
  collectionsPaise = 0,
  pendingPaise = 0,
  completedJobsCount = 0,
  workValueGrowth,
  collectionsGrowth,
  pendingGrowth,
  completedGrowth,
  pendingFarmersCount,
  from,
  to,
}: {
  workValuePaise?: number;
  collectionsPaise?: number;
  pendingPaise?: number;
  workValueGrowth?: number;
  collectionsGrowth?: number;
  pendingGrowth?: number;
  completedGrowth?: number;
  pendingFarmersCount?: number;
  completedJobsCount?: number;
  from: string;
  to: string;
}) {
  const period = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
      {/* 1. Total Work Amount */}
      <KpiCard
        title="Total Work Amount"
        value={formatInr(workValuePaise)}
        growth={workValueGrowth}
        subtitle={
          completedJobsCount !== undefined
            ? `${completedJobsCount} completed work${completedJobsCount === 1 ? "" : "s"}`
            : undefined
        }
        type="workValue"
        to={`/jobs?state=BILLED&${period}`}
      />

      {/* 2. Total Collections */}
      <KpiCard
        title="Total Collections"
        value={formatInr(collectionsPaise)}
        growth={collectionsGrowth}
        subtitle="Payments received in selected period"
        type="collections"
        to={`/activities?type=PAYMENT&${period}`}
      />

      {/* 3. Pending Amount */}
      <KpiCard
        title="Pending Amount"
        value={formatInr(pendingPaise)}
        growth={pendingGrowth}
        subtitle={
          pendingFarmersCount !== undefined
            ? `${pendingFarmersCount} farmer${pendingFarmersCount === 1 ? "" : "s"} with dues`
            : undefined
        }
        type="pending"
        to="/payments"
      />

      {/* 4. Completed Works */}
      <KpiCard
        title="Completed Works"
        value={String(completedJobsCount)}
        growth={completedGrowth}
        subtitle="Completed jobs in selected period"
        type="completed"
        to={`/jobs?state=BILLED&${period}`}
      />
    </div>
  );
}

// Five KPI summary cards for ReportsPage Overview
export function KpiSummaryRow({
  workValuePaise = 0,
  collectedPaise = 0,
  pendingPaise = 0,
  worksCount = 0,
  farmersCount = 0,
  collectedPct = 0,
  pendingPct = 0,
  equipmentUsedCount = 0,
  revenueGrowthPct,
}: {
  workValuePaise?: number;
  collectedPaise?: number;
  pendingPaise?: number;
  worksCount?: number;
  farmersCount?: number;
  collectedPct?: number;
  pendingPct?: number;
  equipmentUsedCount?: number;
  revenueGrowthPct?: number;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 md:gap-4">
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm flex flex-col justify-between">
        <span className="text-xs text-[#64748B]">Total Work Amount</span>
        <span className="text-xl font-bold text-[#14251C] mt-1 tabular-nums">
          {formatInr(workValuePaise)}
        </span>
        <span className="text-[11px] text-[#64748B] mt-1 tabular-nums">
          All auto-billed completed works
          {revenueGrowthPct !== undefined
            ? ` (${revenueGrowthPct >= 0 ? "+" : ""}${revenueGrowthPct}%)`
            : ""}
        </span>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm flex flex-col justify-between">
        <span className="text-xs text-[#64748B]">Total Collections</span>
        <span className="text-xl font-bold text-[#15803D] mt-1 tabular-nums">
          {formatInr(collectedPaise)}
        </span>
        <span className="text-[11px] text-[#64748B] mt-1 tabular-nums">
          {collectedPct}% collected
        </span>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm flex flex-col justify-between">
        <span className="text-xs text-[#64748B]">Pending Amount</span>
        <span className="text-xl font-bold text-[#DC2626] mt-1 tabular-nums">
          {formatInr(pendingPaise)}
        </span>
        <span className="text-[11px] text-[#64748B] mt-1 tabular-nums">
          {pendingPct}% outstanding
        </span>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm flex flex-col justify-between">
        <span className="text-xs text-[#64748B]">Completed Works</span>
        <span className="text-xl font-bold text-[#14251C] mt-1 tabular-nums">
          {worksCount}
        </span>
        <span className="text-[11px] text-[#64748B] mt-1 tabular-nums">
          {equipmentUsedCount} equipment assets active
        </span>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm flex flex-col justify-between">
        <span className="text-xs text-[#64748B]">Active Farmers</span>
        <span className="text-xl font-bold text-[#14251C] mt-1 tabular-nums">
          {farmersCount}
        </span>
        <span className="text-[11px] text-[#64748B] mt-1">
          In selected reporting filter
        </span>
      </div>
    </div>
  );
}
