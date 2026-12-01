import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, Download, SlidersHorizontal, X } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ReportQuery } from "@kisan/contracts";
import { equipmentImagePath } from "@kisan/contracts";
import { useReport } from "../../controllers/useReport";
import { useReportOptions } from "../../controllers/useReportOptions";
import { reportClient } from "../../services/reports";
import { DateRangePicker, type DateRange } from "../components/DateRangePicker";
import { ExpenseProfitReport } from "./ExpenseProfitReport";
import { DriverAnalysisReport } from "./DriverAnalysisReport";

type Category = "business" | "fleet" | "collection" | "expense" | "driver";
type Metric =
  "workValuePaise" | "workCount" | "serviceAcres" | "billableHours" | "trips";
const categories: { id: Category; label: string; question: string }[] = [
  {
    id: "business",
    label: "Business Performance",
    question: "Where is completed work growing?",
  },
  {
    id: "fleet",
    label: "Fleet Analysis",
    question: "Which equipment is used most effectively?",
  },
  {
    id: "collection",
    label: "Collection Analysis",
    question: "How effectively are invoices collected?",
  },
  { id: "expense", label: "Expense & Profit Analysis", question: "What did operating expenses cost?" },
  { id: "driver", label: "Driver Analysis", question: "How are drivers performing and what do they cost?" },
];
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
const exactMoney = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );
const number = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
const card =
  "rounded-2xl border border-[#E2E8E5] bg-white p-4 md:p-5 shadow-xs";
const select =
  "rounded-xl border border-[#DCE6DE] bg-white px-3 py-2 text-sm text-[#17251C] focus-visible:outline-2 focus-visible:outline-[#15803D]";

function previousPeriod(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((end - start) / 86_400_000) + 1;
  return {
    from: new Date(start - days * 86_400_000).toISOString().slice(0, 10),
    to: new Date(start - 86_400_000).toISOString().slice(0, 10),
  };
}
function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className={card}>
      <p className="text-xs text-[#647067]">{label}</p>
      <p className="mt-1 text-xl font-bold text-[#17251C] tabular-nums">
        {value}
      </p>
      {detail && <p className="mt-1 text-[11px] text-[#647067]">{detail}</p>}
    </div>
  );
}
function Empty({ children }: { children: string }) {
  return (
    <p className="rounded-xl bg-[#F7FAF8] p-7 text-center text-sm text-[#647067]">
      {children}
    </p>
  );
}
function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-[#DCE6DE] bg-white p-3 text-xs shadow-lg">
      <strong className="block pb-1">{label}</strong>
      {payload.map((item, index) => (
        <p
          key={`${item.name}-${index}`}
          style={{ color: item.color }}
          className="py-0.5"
        >
          {item.name}: {exactMoney(Math.round((item.value ?? 0) * 100))}
        </p>
      ))}
    </div>
  );
}

export function ReportsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const current = today();
  const options = useReportOptions();
  const [category, setCategory] = useState<Category>("business");
  const [dateRange, setDateRange] = useState<DateRange>({
    from: `${current.slice(0, 7)}-01`,
    to: current,
    label: "This Month",
  });
  const [groupBy, setGroupBy] = useState<ReportQuery["groupBy"]>("month");
  const [filters, setFilters] = useState<Partial<ReportQuery>>({});
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [compare, setCompare] = useState(false);
  const [showWork, setShowWork] = useState(true);
  const [showCollections, setShowCollections] = useState(true);
  const [metric, setMetric] = useState<Metric>("workValuePaise");
  const [sort, setSort] = useState<"value" | "name" | "jobs">("value");
  const [fleetSort, setFleetSort] = useState<
    "value" | "jobs" | "hours" | "name"
  >("jobs");
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);
  const [fleetComparisonBy, setFleetComparisonBy] = useState<"month" | "year">(
    "month",
  );
  useEffect(() => {
    if (!advancedOpen && !exportOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAdvancedOpen(false);
        setExportOpen(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [advancedOpen, exportOpen]);
  const previous = previousPeriod(dateRange.from, dateRange.to);
  const query: ReportQuery = {
    from: dateRange.from,
    to: dateRange.to,
    asOf: dateRange.to,
    groupBy,
    ...filters,
  };
  const { data, loading, error } = useReport(query, category !== "expense" && category !== "driver");
  const previousQuery: ReportQuery = {
    ...query,
    from: previous.from,
    to: previous.to,
    asOf: previous.to,
  };
  const prior = useReport(previousQuery, category !== "expense" && category !== "driver");
  const activeFilters = Object.entries(filters).filter(
    ([, value]) => value !== undefined && value !== "",
  );
  const setFilter = (key: keyof ReportQuery, value: string) =>
    setFilters((old) => ({ ...old, [key]: value || undefined }));
  const switchCategory = (next: Category) => {
    setCategory(next);
    setFilters({});
    setMetric("workValuePaise");
    setAdvancedOpen(false);
  };
  const exportFile = async (format: "csv" | "xlsx" | "pdf") => {
    if (category === "expense" || category === "driver") return;
    try {
      setExportOpen(false);
      const blob = await reportClient.exportFile(query, category, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `kisan-${category}-${dateRange.from}-${dateRange.to}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExportError(false);
    } catch {
      setExportError(true);
    }
  };
  const bucketDates = (label: string) => {
    const start = new Date(`${label}T00:00:00Z`);
    const next = new Date(start);
    if (groupBy === "year") next.setUTCFullYear(next.getUTCFullYear() + 1);
    else if (groupBy === "month") next.setUTCMonth(next.getUTCMonth() + 1);
    else next.setUTCDate(next.getUTCDate() + (groupBy === "week" ? 7 : 1));
    return {
      from: label,
      to: new Date(
        Math.min(
          next.getTime() - 86_400_000,
          Date.parse(`${dateRange.to}T00:00:00Z`),
        ),
      )
        .toISOString()
        .slice(0, 10),
    };
  };
  const relevantMetrics: Metric[] = [
    "workValuePaise",
    "workCount",
    ...(["serviceAcres", "billableHours", "trips"] as Metric[]).filter((key) =>
      (data?.services ?? []).some((row) => Number(row[key]) > 0),
    ),
  ];
  const displayMetric = relevantMetrics.includes(metric)
    ? metric
    : "workValuePaise";
  const serviceRows = useMemo(
    () =>
      [...(data?.services ?? [])].sort(
        (a, b) => Number(b[displayMetric]) - Number(a[displayMetric]),
      ),
    [data, displayMetric],
  );
  const villageRows = useMemo(
    () =>
      [...(data?.villages ?? [])].sort((a, b) =>
        sort === "name"
          ? a.village.localeCompare(b.village)
          : sort === "jobs"
            ? b.completedJobs - a.completedJobs
            : b.workValuePaise - a.workValuePaise,
      ),
    [data, sort],
  );
  const equipmentRows = useMemo(
    () =>
      [...(data?.equipment ?? [])].sort((a, b) =>
        fleetSort === "name"
          ? (a.equipmentName ?? "").localeCompare(b.equipmentName ?? "")
          : fleetSort === "hours"
            ? (b.operatingHours ?? 0) - (a.operatingHours ?? 0)
            : fleetSort === "value"
              ? (b.associatedWorkPaise ?? 0) - (a.associatedWorkPaise ?? 0)
              : (b.completedJobs ?? 0) - (a.completedJobs ?? 0),
      ),
    [data, fleetSort],
  );
  const metricLabel: Record<Metric, string> = {
    workValuePaise: "Work Value",
    workCount: "Completed Jobs",
    serviceAcres: "Service-Acres",
    billableHours: "Billable Hours",
    trips: "Trips",
  };
  const chartServices = serviceRows
    .filter((row) => Number(row[displayMetric]) > 0)
    .map((row) => ({
      ...row,
      label:
        row.serviceName.length > 21
          ? `${row.serviceName.slice(0, 20)}…`
          : row.serviceName,
      value:
        displayMetric === "workValuePaise"
          ? row.workValuePaise / 100
          : Number(row[displayMetric]),
    }));
  const topService = [...(data?.services ?? [])].sort(
    (a, b) => b.workValuePaise - a.workValuePaise,
  )[0];
  const fleetValid = equipmentRows.filter(
    (row) => row.utilizationPct !== undefined,
  );
  const comparisonAssets = comparisonIds.length
    ? equipmentRows
        .filter((row) => comparisonIds.includes(row.equipmentId))
        .slice(0, 3)
    : equipmentRows.slice(0, 2);
  const comparisonPeriods = [
    ...new Set(
      comparisonAssets.flatMap((row) =>
        (row.trend ?? []).map((point) =>
          fleetComparisonBy === "year" ? point.month.slice(0, 4) : point.month,
        ),
      ),
    ),
  ].sort();
  const comparisonTrend = comparisonPeriods.map((period) => ({
    period,
    ...Object.fromEntries(
      comparisonAssets.map((asset) => [
        asset.equipmentId,
        (asset.trend ?? [])
          .filter(
            (point) =>
              (fleetComparisonBy === "year"
                ? point.month.slice(0, 4)
                : point.month) === period,
          )
          .reduce((sum, point) => sum + point.workPaise, 0) / 100,
      ]),
    ),
  }));
  const mostUsedImplement = [...equipmentRows]
    .filter((row) => row.kind !== "TRACTOR")
    .sort((a, b) => (b.completedJobs ?? 0) - (a.completedJobs ?? 0))[0];
  const trend = (data?.series ?? []).map((point, index) => ({
    label: point.date,
    work: point.workValuePaise / 100,
    collected: point.collectionsPaise / 100,
    previousWork: compare
      ? (prior.data?.series[index]?.workValuePaise ?? 0) / 100
      : undefined,
    previousCollected: compare
      ? (prior.data?.series[index]?.collectionsPaise ?? 0) / 100
      : undefined,
  }));
  const collection = data?.collectionAnalysis;
  const donut = [
    {
      name: "Collected",
      value: collection?.collectedPaise ?? 0,
      color: "#15803D",
    },
    {
      name: "Outstanding",
      value: collection?.outstandingPaise ?? 0,
      color: "#F59E0B",
    },
  ];

  return (
    <section
      className="space-y-4 pb-8 min-w-0"
      aria-labelledby="reports-heading"
    >
      <div>
        <h1
          id="reports-heading"
          className="text-2xl md:text-[26px] font-bold text-[#17251C]"
        >
          Reports &amp; Analytics
        </h1>
        <p className="text-sm text-[#647067]">
          Historical performance, equipment comparisons and collection health
          from recorded transactions.
        </p>
      </div>
      <div
        role="tablist"
        aria-label="Report categories"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 rounded-2xl border border-[#E2E8E5] bg-white p-1.5"
      >
        {categories.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            tabIndex={category === item.id ? 0 : -1}
            onClick={() => switchCategory(item.id)}
            onKeyDown={(event) => {
              const target =
                event.key === "ArrowRight"
                  ? (index + 1) % categories.length
                  : event.key === "ArrowLeft"
                    ? (index + categories.length - 1) % categories.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? categories.length - 1
                        : -1;
              if (target < 0) return;
              event.preventDefault();
              switchCategory(categories[target].id);
              const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
              tabs?.item(target)?.focus();
            }}
            className={`rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#15803D] ${category === item.id ? "bg-[#E8F7E6] text-[#086337]" : "hover:bg-[#F7FAF8] text-[#526258]"}`}
          >
            <strong className="block text-sm">{item.id === "expense" ? t("expenses.report") : item.id === "driver" ? t("drivers.driverAnalysis") : item.label}</strong>
            <span className="text-[11px]">{item.id === "expense" ? t("expenses.subtitle") : item.question}</span>
          </button>
        ))}
      </div>
      {category === "expense" ? <ExpenseProfitReport /> : category === "driver" ? <DriverAnalysisReport /> : <>
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <DateRangePicker value={dateRange} onChange={setDateRange} />
        <label className="sr-only" htmlFor="report-group">
          Group By
        </label>
        <select
          id="report-group"
          aria-label="Group By"
          className={select}
          value={groupBy}
          onChange={(event) =>
            setGroupBy(event.target.value as ReportQuery["groupBy"])
          }
        >
          <option value="day">Daily</option>
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
          <option value="year">Yearly</option>
        </select>
        <button
          type="button"
          onClick={() => setAdvancedOpen(true)}
          className={`${select} inline-flex items-center gap-1.5 hover:bg-[#F7FAF8]`}
        >
          <SlidersHorizontal size={15} />
          Advanced Filters{" "}
          {activeFilters.length > 0 && (
            <span className="rounded-full bg-[#15803D] px-1.5 text-white">
              {activeFilters.length}
            </span>
          )}
        </button>
        <div className="relative ml-auto">
          <button
            type="button"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen(!exportOpen)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#087A3D] px-3 py-2 text-sm font-semibold text-white hover:bg-[#06632F]"
          >
            <Download size={15} />
            Export Report <ChevronDown size={14} />
          </button>
          {exportOpen && (
            <div className="absolute right-0 top-full z-30 mt-1 w-36 rounded-xl border border-[#E2E8E5] bg-white p-1 shadow-lg">
              {(["pdf", "xlsx", "csv"] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  onClick={() => void exportFile(format)}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[#E8F7E6]"
                >
                  {format === "xlsx" ? "Excel" : format.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {activeFilters.map(([key, value]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key as keyof ReportQuery, "")}
              className="rounded-full border border-[#CDE8D1] bg-[#E8F7E6] px-2.5 py-1 text-[#086337]"
            >
              {key}: {String(value)} <X size={11} className="inline" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFilters({})}
            className="font-semibold text-[#15803D] hover:underline"
          >
            Clear Filters
          </button>
        </div>
      )}
      {exportError && (
        <p role="alert" className="text-sm text-red-700">
          The report export failed. Please try again.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          Unable to load report data.
        </p>
      )}
      {loading && !data && (
        <div
          role="status"
          aria-label="Loading reports"
          className="grid gap-4 animate-pulse md:grid-cols-4"
        >
          {[0, 1, 2, 3].map((value) => (
            <div key={value} className="h-28 rounded-2xl bg-[#EAF2EB]" />
          ))}
        </div>
      )}
      {data && (
        <>
          {category === "business" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Stat
                  label="Average Work Value"
                  value={money(
                    data.summary.workCount
                      ? Math.round(
                          data.summary.workValuePaise / data.summary.workCount,
                        )
                      : 0,
                  )}
                  detail="Per completed job"
                />
                <Stat
                  label="Highest Earning Service"
                  value={topService?.serviceName ?? "—"}
                  detail={
                    topService
                      ? money(topService.workValuePaise)
                      : "No completed services"
                  }
                />
                <Stat
                  label="Service-Acres Worked"
                  value={number(
                    data.services.reduce(
                      (sum, row) => sum + row.serviceAcres,
                      0,
                    ),
                  )}
                  detail="Acre-billed service lines"
                />
                <Stat
                  label="Billable Hours / Trips"
                  value={`${number(data.services.reduce((sum, row) => sum + row.billableHours, 0))}h / ${number(data.services.reduce((sum, row) => sum + row.trips, 0))}`}
                  detail="Recorded billing quantities"
                />
              </div>
              <div className={card}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#17251C]">
                      Business Growth Trend
                    </h2>
                    <p className="text-xs text-[#647067]">
                      Completed work and payment receipts in each {groupBy}{" "}
                      bucket
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#526258]">
                    <input
                      type="checkbox"
                      checked={compare}
                      onChange={(event) => setCompare(event.target.checked)}
                    />
                    Compare equivalent previous period
                  </label>
                </div>
                {compare && (
                  <p className="mt-2 text-xs text-[#647067]">
                    Previous: {previous.from} to {previous.to}
                    {prior.data && prior.data.summary.workValuePaise > 0
                      ? ` · Work value ${number(((data.summary.workValuePaise - prior.data.summary.workValuePaise) / prior.data.summary.workValuePaise) * 100)}% vs previous`
                      : " · no percentage without a prior baseline"}
                  </p>
                )}
                <div
                  className="mt-2 flex flex-wrap gap-2 text-xs"
                  aria-label="Toggle chart series"
                >
                  <button
                    type="button"
                    aria-pressed={showWork}
                    onClick={() => setShowWork(!showWork)}
                    className={`rounded-full px-2.5 py-1 ${showWork ? "bg-[#E8F7E6] text-[#086337]" : "bg-gray-100 text-[#647067]"}`}
                  >
                    ● Completed work
                  </button>
                  <button
                    type="button"
                    aria-pressed={showCollections}
                    onClick={() => setShowCollections(!showCollections)}
                    className={`rounded-full px-2.5 py-1 ${showCollections ? "bg-[#E8F7E6] text-[#086337]" : "bg-gray-100 text-[#647067]"}`}
                  >
                    ● Collections
                  </button>
                </div>
                {trend.some((row) => row.work || row.collected) ? (
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer>
                      <ComposedChart
                        data={trend}
                        margin={{ left: 3, right: 12, bottom: 12 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10 }}
                          minTickGap={20}
                        />
                        <YAxis
                          tickFormatter={(value) => money(Number(value) * 100)}
                          width={78}
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar
                          dataKey="work"
                          name="Completed work"
                          fill="#15803D"
                          radius={[3, 3, 0, 0]}
                          hide={!showWork}
                          cursor="pointer"
                          onClick={(entry) => {
                            const range = bucketDates(
                              String(
                                (entry.payload as { label: string }).label,
                              ),
                            );
                            setDateRange({
                              ...range,
                              label: `${range.from} to ${range.to}`,
                            });
                          }}
                        />
                        <Bar
                          dataKey="collected"
                          name="Collections"
                          fill="#8BD684"
                          radius={[3, 3, 0, 0]}
                          hide={!showCollections}
                          cursor="pointer"
                          onClick={(entry) => {
                            const range = bucketDates(
                              String(
                                (entry.payload as { label: string }).label,
                              ),
                            );
                            navigate(
                              `/activities?type=PAYMENT&from=${range.from}&to=${range.to}`,
                            );
                          }}
                        />
                        {compare && (
                          <Line
                            dataKey="previousWork"
                            name="Previous work"
                            hide={!showWork}
                            stroke="#0E7490"
                            strokeDasharray="5 4"
                            dot={false}
                            type="linear"
                          />
                        )}
                        {compare && (
                          <Line
                            dataKey="previousCollected"
                            name="Previous collections"
                            hide={!showCollections}
                            stroke="#D97706"
                            strokeDasharray="5 4"
                            dot={false}
                            type="linear"
                          />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <Empty>
                    No completed work or collections in this period.
                  </Empty>
                )}
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <div className={card}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold">Service Performance</h2>
                    <select
                      aria-label="Service metric"
                      className={select}
                      value={displayMetric}
                      onChange={(event) =>
                        setMetric(event.target.value as Metric)
                      }
                    >
                      {relevantMetrics.map((key) => (
                        <option key={key} value={key}>
                          {metricLabel[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="mt-1 text-xs text-[#647067]">
                    Select a bar to filter detailed work.
                  </p>
                  {chartServices.length ? (
                    <div
                      className="mt-3 w-full"
                      style={{
                        height: Math.max(180, chartServices.length * 42),
                      }}
                    >
                      <ResponsiveContainer>
                        <BarChart
                          data={chartServices}
                          layout="vertical"
                          margin={{ left: 18, right: 18 }}
                        >
                          <XAxis
                            type="number"
                            tickFormatter={(value) =>
                              displayMetric === "workValuePaise"
                                ? money(Number(value) * 100)
                                : number(Number(value))
                            }
                            tick={{ fontSize: 10 }}
                          />
                          <YAxis
                            type="category"
                            dataKey="label"
                            width={105}
                            tick={{ fontSize: 11 }}
                          />
                          <Tooltip
                            formatter={(value) =>
                              displayMetric === "workValuePaise"
                                ? exactMoney(Number(value) * 100)
                                : number(Number(value))
                            }
                          />
                          <Bar
                            dataKey="value"
                            name={metricLabel[displayMetric]}
                            fill="#15803D"
                            radius={[0, 4, 4, 0]}
                            cursor="pointer"
                            onClick={(entry) =>
                              setFilter(
                                "serviceId",
                                String(
                                  (entry.payload as { serviceId: string })
                                    .serviceId,
                                ),
                              )
                            }
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <Empty>No recorded service quantity for this metric.</Empty>
                  )}
                </div>
                <div className={card}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold">Village Performance</h2>
                    <select
                      aria-label="Sort villages"
                      className={select}
                      value={sort}
                      onChange={(event) =>
                        setSort(event.target.value as typeof sort)
                      }
                    >
                      <option value="value">Work Value</option>
                      <option value="jobs">Completed Jobs</option>
                      <option value="name">Village Name</option>
                    </select>
                  </div>
                  {villageRows.length ? (
                    <div className="mt-3 space-y-1">
                      <div className="hidden md:grid grid-cols-5 gap-2 rounded-lg bg-[#F6FAF7] px-3 py-2 text-[11px] font-semibold text-[#647067]">
                        <span>Village</span>
                        <span>Active Farmers</span>
                        <span>Jobs</span>
                        <span>Work Value</span>
                        <span>Average</span>
                      </div>
                      {villageRows.map((row) => (
                        <button
                          key={row.village}
                          type="button"
                          onClick={() => setFilter("village", row.village)}
                          className="grid w-full grid-cols-2 md:grid-cols-5 gap-2 rounded-lg border-b border-[#EEF3EF] px-3 py-2 text-left text-xs hover:bg-[#F0F9F1]"
                        >
                          <strong>{row.village}</strong>
                          <span>{row.activeFarmers} active farmers</span>
                          <span>{row.completedJobs} jobs</span>
                          <span>{money(row.workValuePaise)}</span>
                          <span>Avg {money(row.avgWorkValuePaise)}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Empty>No village work in this period.</Empty>
                  )}
                </div>
              </div>
              <div className={card}>
                <h2 className="text-base font-bold">Detailed Report</h2>
                <p className="mb-3 text-xs text-[#647067]">
                  Individual work lines contributing to the selected report ·{" "}
                  {data.workRecords.length} records
                </p>
                {data.workRecords.length ? (
                  <div className="space-y-1">
                    <div className="hidden lg:grid grid-cols-[100px_1fr_1fr_1fr_1fr_100px] gap-2 rounded-lg bg-[#F6FAF7] px-3 py-2 text-[11px] font-semibold text-[#647067]">
                      <span>Date</span>
                      <span>Farmer</span>
                      <span>Village</span>
                      <span>Service</span>
                      <span>Machinery</span>
                      <span>Amount</span>
                    </div>
                    {data.workRecords.slice(0, 50).map((row, index) => (
                      <Link
                        key={`${row.jobId}-${row.serviceId}-${index}`}
                        to={`/jobs/${encodeURIComponent(row.jobId)}`}
                        className="grid grid-cols-2 lg:grid-cols-[100px_1fr_1fr_1fr_1fr_100px] gap-2 rounded-lg border-b border-[#EEF3EF] px-3 py-2 text-xs text-[#17251C] hover:bg-[#F0F9F1]"
                      >
                        <span>{row.workDate}</span>
                        <span>{row.farmerName}</span>
                        <span>{row.village}</span>
                        <span>{row.serviceName}</span>
                        <span className="truncate">
                          {row.equipmentNames.join(" + ")}
                        </span>
                        <strong>{money(row.amountPaise)}</strong>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Empty>No work records match these filters.</Empty>
                )}
              </div>
            </>
          )}
          {category === "fleet" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Stat
                  label="Equipment Used During Period"
                  value={String(
                    data.equipment.filter((row) => (row.completedJobs ?? 0) > 0)
                      .length,
                  )}
                />
                <Stat
                  label="Recorded Job Duration"
                  value={`${number(data.analytics?.totalOperatingHours ?? 0)} hours`}
                  detail="Recorded line operating time"
                />
                <Stat
                  label="Most Frequently Used Implement"
                  value={mostUsedImplement?.equipmentName ?? "—"}
                  detail={
                    mostUsedImplement
                      ? `${mostUsedImplement.completedJobs ?? 0} completed jobs`
                      : "No implement work"
                  }
                />
                <Stat
                  label="Fleet Utilization"
                  value={
                    data.analytics?.fleetUtilizationPct === undefined
                      ? "Unavailable"
                      : `${number(data.analytics.fleetUtilizationPct)}%`
                  }
                  detail="Only complete time and configured availability"
                />
              </div>
              <div className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">Fleet Comparison</h2>
                    <p className="text-xs text-[#647067]">
                      Associated values overlap across tractors and implements.
                      Do not add the rows together.
                    </p>
                  </div>
                  <select
                    aria-label="Sort equipment"
                    className={select}
                    value={fleetSort}
                    onChange={(event) =>
                      setFleetSort(event.target.value as typeof fleetSort)
                    }
                  >
                    <option value="jobs">Completed Jobs</option>
                    <option value="hours">Operating Hours</option>
                    <option value="value">Associated Value</option>
                    <option value="name">Name</option>
                  </select>
                </div>
                {equipmentRows.length ? (
                  <div className="mt-3 space-y-1">
                    <div className="hidden xl:grid grid-cols-[minmax(180px,2fr)_repeat(6,minmax(75px,1fr))] gap-2 rounded-lg bg-[#F6FAF7] px-3 py-2 text-[11px] font-semibold text-[#647067]">
                      <span>Equipment</span>
                      <span>Jobs</span>
                      <span>Hours</span>
                      <span>Acres</span>
                      <span>Trips</span>
                      <span>Associated Value</span>
                      <span>Utilization</span>
                    </div>
                    {equipmentRows.map((row) => (
                      <Link
                        key={row.equipmentId}
                        to={`/machinery?equipmentId=${encodeURIComponent(row.equipmentId)}`}
                        className="grid grid-cols-2 xl:grid-cols-[minmax(180px,2fr)_repeat(6,minmax(75px,1fr))] gap-2 items-center rounded-xl border-b border-[#EEF3EF] px-3 py-2 text-xs text-[#17251C] hover:bg-[#F0F9F1]"
                      >
                        <span className="col-span-2 xl:col-span-1 flex items-center gap-2 min-w-0">
                          <img
                            src={
                              row.image ||
                              equipmentImagePath(row.kind ?? "CUSTOM")
                            }
                            alt=""
                            className="h-10 w-14 rounded-lg object-cover"
                          />
                          <strong className="truncate">
                            {row.equipmentName ?? row.equipmentId}
                          </strong>
                        </span>
                        <span>{row.completedJobs ?? 0} jobs</span>
                        <span>{number(row.operatingHours ?? 0)}h</span>
                        <span>{number(row.serviceAcres ?? 0)} acres</span>
                        <span>{number(row.trips ?? 0)} trips</span>
                        <strong>{money(row.associatedWorkPaise ?? 0)}</strong>
                        <span>
                          {row.utilizationPct === undefined
                            ? "—"
                            : `${number(row.utilizationPct)}%`}
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Empty>No equipment records match these filters.</Empty>
                )}
              </div>
              <div className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">
                      Equipment Trend Comparison
                    </h2>
                    <p className="text-xs text-[#647067]">
                      Compare associated work value for up to three assets.
                      Values overlap when assets share a job.
                    </p>
                  </div>
                  <select
                    aria-label="Fleet comparison period"
                    className={select}
                    value={fleetComparisonBy}
                    onChange={(event) =>
                      setFleetComparisonBy(
                        event.target.value as "month" | "year",
                      )
                    }
                  >
                    <option value="month">By Month</option>
                    <option value="year">By Year</option>
                  </select>
                </div>
                <div
                  className="mt-3 flex flex-wrap gap-2"
                  aria-label="Compare equipment"
                >
                  {equipmentRows.map((row) => (
                    <label
                      key={row.equipmentId}
                      className="flex items-center gap-1 rounded-full border border-[#DCE6DE] px-2.5 py-1 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={comparisonAssets.some(
                          (asset) => asset.equipmentId === row.equipmentId,
                        )}
                        onChange={(event) =>
                          setComparisonIds((old) => {
                            const current = old.length
                              ? old
                              : equipmentRows
                                  .slice(0, 2)
                                  .map((item) => item.equipmentId);
                            return event.target.checked
                              ? [
                                  ...new Set([...current, row.equipmentId]),
                                ].slice(0, 3)
                              : current.filter((id) => id !== row.equipmentId);
                          })
                        }
                      />
                      {row.equipmentName ?? row.equipmentId}
                    </label>
                  ))}
                </div>
                {comparisonTrend.length > 1 ? (
                  <div className="mt-4 h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={comparisonTrend}
                        margin={{ left: 8, right: 12, bottom: 5 }}
                      >
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                        <YAxis
                          width={80}
                          tickFormatter={(value) => money(Number(value) * 100)}
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip
                          formatter={(value) => exactMoney(Number(value) * 100)}
                        />
                        <Legend />
                        {comparisonAssets.map((asset, index) => (
                          <Line
                            key={asset.equipmentId}
                            dataKey={asset.equipmentId}
                            name={asset.equipmentName ?? asset.equipmentId}
                            type="linear"
                            stroke={["#15803D", "#0E7490", "#D97706"][index]}
                            strokeWidth={2.5}
                            dot={{ r: 4 }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : comparisonTrend.length === 1 ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {comparisonAssets.map((asset) => (
                      <div
                        key={asset.equipmentId}
                        className="rounded-xl bg-[#F7FAF8] p-3"
                      >
                        <p className="text-xs text-[#647067]">
                          {asset.equipmentName ?? asset.equipmentId} ·{" "}
                          {comparisonTrend[0].period}
                        </p>
                        <strong className="text-lg text-[#17251C]">
                          {money(
                            Number(
                              (
                                comparisonTrend[0] as Record<
                                  string,
                                  string | number
                                >
                              )[asset.equipmentId] ?? 0,
                            ) * 100,
                          )}
                        </strong>
                      </div>
                    ))}
                    <p className="text-xs text-[#647067] sm:col-span-3">
                      Choose a wider date range to see the trend across multiple{" "}
                      {fleetComparisonBy === "year" ? "years" : "months"}.
                    </p>
                  </div>
                ) : (
                  <Empty>No equipment work in this period to compare.</Empty>
                )}
              </div>
              <div className={card}>
                <h2 className="text-base font-bold">Utilization Comparison</h2>
                {fleetValid.length ? (
                  <div className="mt-3 h-56">
                    <ResponsiveContainer>
                      <BarChart
                        data={fleetValid.map((row) => ({
                          name: row.equipmentName ?? row.equipmentId,
                          pct: row.utilizationPct,
                        }))}
                      >
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis unit="%" tick={{ fontSize: 10 }} />
                        <Tooltip
                          formatter={(value) => `${number(Number(value))}%`}
                        />
                        <Bar
                          dataKey="pct"
                          name="Utilization"
                          fill="#15803D"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[#647067]">
                    Utilization requires recorded operating hours and available
                    hours for this exact period.{" "}
                    <Link
                      className="font-semibold text-[#15803D] hover:underline"
                      to={`/machinery?equipmentId=${encodeURIComponent(equipmentRows[0]?.equipmentId ?? "")}`}
                    >
                      Configure equipment hours
                    </Link>
                    .
                  </p>
                )}
              </div>
            </>
          )}
          {category === "collection" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Stat
                  label="Collection Rate"
                  value={
                    collection?.collectionRatePct === undefined
                      ? "—"
                      : `${number(collection.collectionRatePct)}%`
                  }
                  detail="Collected ÷ billed for invoices issued in period"
                />
                <Stat
                  label="Average Payment Time"
                  value={
                    collection?.weightedAvgPaymentDays === undefined
                      ? "—"
                      : `${number(collection.weightedAvgPaymentDays)} days`
                  }
                  detail="Weighted by valid allocated payment amount"
                />
                <Stat
                  label="Farmers with Outstanding Balances"
                  value={String(collection?.farmersWithOutstanding ?? 0)}
                />
                <Stat
                  label="Outstanding Amount"
                  value={money(collection?.outstandingPaise ?? 0)}
                  detail={`Invoice cohort at ${query.asOf}`}
                />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <div className={card}>
                  <h2 className="text-base font-bold">
                    Collection Performance
                  </h2>
                  <p className="text-xs text-[#647067]">
                    Invoices issued {query.from} to {query.to}; valid payments
                    through {query.asOf}
                  </p>
                  {(collection?.billedPaise ?? 0) > 0 ? (
                    <div className="flex items-center gap-4">
                      <div className="h-56 w-56 max-w-[55%]">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={donut}
                              dataKey="value"
                              innerRadius={55}
                              outerRadius={85}
                              isAnimationActive={false}
                            >
                              {donut.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(value) => exactMoney(Number(value))}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-2 text-sm">
                        <p>
                          Collected{" "}
                          <strong className="text-[#15803D]">
                            {money(collection?.collectedPaise ?? 0)}
                          </strong>
                        </p>
                        <p>
                          Outstanding{" "}
                          <strong className="text-amber-700">
                            {money(collection?.outstandingPaise ?? 0)}
                          </strong>
                        </p>
                        <p>
                          Billed{" "}
                          <strong>{money(collection?.billedPaise ?? 0)}</strong>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <Empty>No eligible invoices issued in this period.</Empty>
                  )}
                </div>
                <div className={card}>
                  <h2 className="text-base font-bold">
                    Outstanding Balance Age
                  </h2>
                  <p className="mb-3 text-xs text-[#647067]">
                    Age from invoice issue date; no overdue claim without a due
                    date.
                  </p>
                  <div className="space-y-2">
                    {(collection?.aging ?? []).map((row) => (
                      <div
                        key={row.label}
                        className="flex justify-between rounded-lg bg-[#F7FAF8] px-3 py-2 text-sm"
                      >
                        <span>
                          {row.label}{" "}
                          <small className="text-[#647067]">
                            ({row.count})
                          </small>
                        </span>
                        <strong>{money(row.amountPaise)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className={card}>
                <h2 className="text-base font-bold">Payment Method Analysis</h2>
                <p className="mb-3 text-xs text-[#647067]">
                  Valid receipts received during the selected period. Method
                  filters apply to this breakdown; invoice cohort balances
                  include every valid method.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {data.collectionsByMethod.map((row) => (
                    <button
                      key={row.method}
                      type="button"
                      onClick={() => setFilter("paymentMethod", row.method)}
                      className="rounded-xl border border-[#E2E8E5] p-3 text-left hover:bg-[#F0F9F1]"
                    >
                      <span className="block text-xs text-[#647067]">
                        {row.method === "BANK" ? "Bank Transfer" : row.method}
                      </span>
                      <strong className="text-lg">
                        {money(row.collectionsPaise)}
                      </strong>
                    </button>
                  ))}
                </div>
              </div>
              <div className={card}>
                <h2 className="text-base font-bold">
                  Outstanding Farmer Report
                </h2>
                <p className="mb-3 text-xs text-[#647067]">
                  Outstanding work from the selected invoice cohort.
                </p>
                {collection?.farmers.length ? (
                  <div className="space-y-1">
                    <div className="hidden md:grid grid-cols-5 gap-2 rounded-lg bg-[#F6FAF7] px-3 py-2 text-[11px] font-semibold text-[#647067]">
                      <span>Farmer</span>
                      <span>Village</span>
                      <span>Works</span>
                      <span>Oldest Work</span>
                      <span>Pending</span>
                    </div>
                    {collection.farmers.map((row) => (
                      <Link
                        key={row.farmerId}
                        to={`/farmers/${encodeURIComponent(row.farmerId)}`}
                        className="grid grid-cols-2 md:grid-cols-5 gap-2 rounded-lg border-b border-[#EEF3EF] px-3 py-2 text-xs hover:bg-[#F0F9F1]"
                      >
                        <strong>{row.farmerName}</strong>
                        <span>{row.village}</span>
                        <span>{row.outstandingWorks} works</span>
                        <span>{row.oldestOutstandingWork}</span>
                        <span className="font-bold text-[#B91C1C]">
                          {money(row.pendingPaise)}{" "}
                          <small className="block text-[#15803D]">
                            View Details →
                          </small>
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Empty>No outstanding balances in this invoice cohort.</Empty>
                )}
              </div>
            </>
          )}
        </>
      )}
      {advancedOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/35"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAdvancedOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Advanced Filters"
            className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Advanced Filters</h2>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setAdvancedOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <p className="mt-1 mb-5 text-xs text-[#647067]">
              Filters relevant to{" "}
              {categories.find((item) => item.id === category)?.label}.
            </p>
            <div className="space-y-3">
              {category !== "fleet" && (
                <>
                  <FilterSelect
                    label="Farmer"
                    value={filters.farmerId}
                    onChange={(value) => setFilter("farmerId", value)}
                    items={options.farmers.map((row) => [row.id, row.name])}
                  />
                  <FilterSelect
                    label="Village"
                    value={filters.village}
                    onChange={(value) => setFilter("village", value)}
                    items={options.villages.map((value) => [value, value])}
                  />
                </>
              )}
              <FilterSelect
                label="Service"
                value={filters.serviceId}
                onChange={(value) => setFilter("serviceId", value)}
                items={options.services.map((row) => [row.id, row.name])}
              />
              {category === "fleet" && (
                <>
                  <FilterSelect
                    label="Equipment"
                    value={filters.equipmentId}
                    onChange={(value) => setFilter("equipmentId", value)}
                    items={options.equipment.map((row) => [row.id, row.name])}
                  />
                  <FilterSelect
                    label="Tractor"
                    value={filters.tractorId}
                    onChange={(value) => setFilter("tractorId", value)}
                    items={options.equipment
                      .filter((row) => row.kind === "TRACTOR")
                      .map((row) => [row.id, row.name])}
                  />
                  <FilterSelect
                    label="Implement"
                    value={filters.implementId}
                    onChange={(value) => setFilter("implementId", value)}
                    items={options.equipment
                      .filter((row) => row.kind !== "TRACTOR")
                      .map((row) => [row.id, row.name])}
                  />
                </>
              )}
              {category === "collection" && (
                <>
                  <FilterSelect
                    label="Payment Status"
                    value={filters.invoiceStatus}
                    onChange={(value) => setFilter("invoiceStatus", value)}
                    items={["UNPAID", "PARTIAL", "PAID"].map((value) => [
                      value,
                      value,
                    ])}
                  />
                  <FilterSelect
                    label="Payment Method"
                    value={filters.paymentMethod}
                    onChange={(value) => setFilter("paymentMethod", value)}
                    items={["CASH", "UPI", "BANK", "OTHER"].map((value) => [
                      value,
                      value === "BANK" ? "Bank Transfer" : value,
                    ])}
                  />
                </>
              )}
            </div>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => setFilters({})}
                className={`${select} flex-1`}
              >
                Clear Filters
              </button>
              <button
                type="button"
                onClick={() => setAdvancedOpen(false)}
                className="flex-1 rounded-xl bg-[#087A3D] px-3 py-2 text-sm font-semibold text-white"
              >
                Show Report
              </button>
            </div>
          </aside>
        </div>
      )}
      </>}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  items: [string, string][];
}) {
  return (
    <label className="block text-xs font-semibold text-[#526258]">
      {label}
      <select
        className={`${select} mt-1 block w-full`}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All {label}s</option>
        {items.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
