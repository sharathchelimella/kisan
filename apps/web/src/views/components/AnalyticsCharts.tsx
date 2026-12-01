import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LabelList,
} from "recharts";
import { Calendar, ArrowRight } from "lucide-react";
import { equipmentImagePath } from "@kisan/contracts";
import { formatInr } from "./KpiCard";

const formatInrAxis = (val: number) => {
  if (val === 0) return "₹0";
  return `₹${new Intl.NumberFormat("en-IN").format(val)}`;
};

// 1. Monthly Revenue Trend Chart (Area / Smooth Curves - Used in ReportsPage)
export function MonthlyRevenueTrendChart({
  data = [],
  workLabel = "Work Value",
  collectionsLabel = "Collected",
}: {
  data?: Array<{ month: string; workPaise: number; collectedPaise: number }>;
  workLabel?: string;
  collectionsLabel?: string;
}) {
  const formatBucketLabel = (raw: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split("-").map(Number);
      return new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(y, m - 1, d)));
    }
    return raw;
  };
  const chartData = data.map((d) => ({
    month: formatBucketLabel(d.month),
    workValue: Math.round(d.workPaise / 100),
    collected: Math.round(d.collectedPaise / 100),
  }));

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col justify-between h-full min-w-0 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4">
        <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight">
          Work Value &amp; Collections Trend
        </h2>
        <div className="flex items-center gap-4 text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-[#14251C]">
            <span className="w-3.5 h-1.5 rounded-full bg-[#15803D]" />
            {workLabel}
          </span>
          <span className="flex items-center gap-1.5 text-[#64748B]">
            <span className="w-3.5 h-1.5 rounded-full bg-[#4ADE80]" />
            {collectionsLabel}
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center text-xs text-[#64748B]">
          No financial records in this reporting period.
        </div>
      ) : (
        <div className="w-full h-[250px] md:h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 12, left: 6, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#15803D" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#15803D" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorCollected" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4ADE80" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#4ADE80" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#F1F5F3"
              />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={{ stroke: "#E2E8E5" }}
                tick={{ fill: "#64748B", fontSize: 11, fontWeight: 500 }}
                minTickGap={24}
                dy={6}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: "#64748B", fontSize: 11 }}
                tickFormatter={formatInrAxis}
                domain={[0, "auto"]}
                width={78}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="bg-white rounded-xl shadow-lg border border-[#E2E8E5] p-3 text-xs space-y-1">
                        <span className="font-bold text-[#14251C] block border-b border-[#F1F5F3] pb-1">
                          {payload[0].payload.month}
                        </span>
                        {payload.map((entry) => (
                          <div
                            key={String(entry.dataKey)}
                            className="flex items-center justify-between gap-4"
                          >
                            <span className="text-[#15803D] font-medium">
                              {entry.name}:
                            </span>
                            <span className="font-bold text-[#14251C] tabular-nums">
                              ₹
                              {new Intl.NumberFormat("en-IN").format(
                                Number(entry.value ?? 0),
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Area
                type="monotone"
                dataKey="workValue"
                name={workLabel}
                stroke="#15803D"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#colorRevenue)"
                dot={{
                  r: 3.5,
                  fill: "#15803D",
                  strokeWidth: 2,
                  stroke: "#FFFFFF",
                }}
                activeDot={{ r: 5.5, fill: "#15803D" }}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="collected"
                name={collectionsLabel}
                stroke="#4ADE80"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorCollected)"
                dot={{
                  r: 3,
                  fill: "#4ADE80",
                  strokeWidth: 1.5,
                  stroke: "#FFFFFF",
                }}
                activeDot={{ r: 5, fill: "#4ADE80" }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// 2. Revenue by Machinery Donut Chart (Used in ReportsPage)
export function RevenueByMachineryChart({
  data = [],
  totalRevenuePaise = 0,
}: {
  data?: Array<{
    name: string;
    revenuePaise: number;
    pct: number;
    color?: string;
  }>;
  totalRevenuePaise?: number;
}) {
  const palette = [
    "#15803D",
    "#22C55E",
    "#F59E0B",
    "#2CB89A",
    "#86EFAC",
    "#0284C7",
  ];
  const pieData = data.map((d, index) => ({
    name: d.name,
    value: Math.round(d.revenuePaise / 100),
    color: d.color || palette[index % palette.length],
    pct: d.pct,
    revenuePaise: d.revenuePaise,
  }));

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col justify-between h-full min-w-0 overflow-hidden">
      <div className="flex items-center justify-between pb-3">
        <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight">
          Revenue Share by Machinery
        </h2>
        <span className="text-[11px] font-medium text-[#64748B]">
          Allocated share
        </span>
      </div>

      {pieData.length === 0 || totalRevenuePaise === 0 ? (
        <div className="h-[190px] flex items-center justify-center text-xs text-[#64748B]">
          No machinery revenue recorded for selected filters.
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 flex-1">
          <div className="relative w-44 h-44 flex-shrink-0 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                  isAnimationActive={false}
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-sm font-bold text-[#14251C] tracking-tight tabular-nums">
                {formatInr(totalRevenuePaise)}
              </span>
              <span className="text-[11px] font-medium text-[#64748B]">
                Total
              </span>
            </div>
          </div>

          <div className="w-full flex-1 space-y-2 max-h-48 overflow-y-auto pr-1">
            {pieData.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between text-xs py-1 border-b border-[#F1F5F3] last:border-none gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-medium text-[#14251C] truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="font-bold text-[#14251C] tabular-nums">
                    {formatInr(item.revenuePaise)}
                  </span>
                  <span className="text-[#64748B] w-10 text-right font-medium tabular-nums">
                    {item.pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 3. Equipment Utilization Card (Used in ReportsPage)
export function EquipmentUtilizationCard({
  items = [],
}: {
  items?: Array<{
    equipmentId?: string;
    name: string;
    kind?: string;
    utilizationPct?: number;
    operatingHours?: number;
    completedJobs?: number;
    image?: string;
  }>;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col justify-between h-full min-w-0 overflow-hidden">
      <div className="flex items-center justify-between pb-3">
        <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight">
          Equipment Utilization
        </h2>
        <Link
          to="/machinery"
          className="text-xs font-semibold text-[#15803D] hover:underline no-underline"
        >
          Manage Fleet
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#64748B]">
          No equipment registered yet.
        </div>
      ) : (
        <div className="space-y-3.5 flex-1 overflow-y-auto max-h-64 pr-1">
          {items.map((item) => {
            const imgSrc =
              item.image || equipmentImagePath(item.kind || "TRACTOR");
            const pct = item.utilizationPct;
            const target = item.equipmentId
              ? `/machinery?equipmentId=${encodeURIComponent(item.equipmentId)}`
              : "/machinery";

            return (
              <Link
                key={item.equipmentId || item.name}
                to={target}
                className="block space-y-1.5 p-1.5 -mx-1.5 rounded-xl hover:bg-emerald-50/30 transition-colors no-underline group"
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-2 font-medium text-[#14251C] min-w-0">
                    <img
                      src={imgSrc}
                      alt={item.name}
                      width={26}
                      height={20}
                      className="w-7 h-5 rounded object-cover border border-[#E2E8E5] bg-[#F8FAF9] flex-shrink-0"
                    />
                    <span className="truncate group-hover:text-[#15803D]">
                      {item.name}
                    </span>
                  </div>
                  <span className="font-bold text-[#14251C] whitespace-nowrap tabular-nums">
                    {pct === undefined ? "Not enough data" : `${pct}%`}
                  </span>
                </div>
                <div className="w-full bg-[#E8F5E9] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#15803D] h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none"
                    style={{ width: `${Math.min(100, pct ?? 0)}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 4. Payment Breakdown Card (Used in ReportsPage)
export function PaymentBreakdownCard({
  collectedPaise = 0,
  pendingPaise = 0,
  collectedPct = 0,
  avgPaymentDays,
}: {
  collectedPaise?: number;
  pendingPaise?: number;
  collectedPct?: number;
  avgPaymentDays?: number;
}) {
  const hasAmounts = collectedPaise > 0 || pendingPaise > 0;
  const pieData = hasAmounts
    ? [
        {
          name: "Collected",
          value: Math.round(collectedPaise / 100),
          color: "#15803D",
        },
        {
          name: "Pending",
          value: Math.round(pendingPaise / 100),
          color: "#A7F3D0",
        },
      ]
    : [{ name: "No Dues", value: 1, color: "#E5E7EB" }];

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col justify-between h-full min-w-0 overflow-hidden">
      <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight pb-3">
        Payment Breakdown
      </h2>

      <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-between gap-4 flex-1">
        <div className="relative w-32 h-32 xl:w-36 xl:h-36 flex-shrink-0 flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                innerRadius={44}
                outerRadius={64}
                paddingAngle={hasAmounts ? 2 : 0}
                dataKey="value"
                stroke="none"
                isAnimationActive={false}
              >
                {pieData.map((entry, index) => (
                  <Cell key={`pay-cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-base font-bold text-[#14251C] leading-none tabular-nums">
              {collectedPct}%
            </span>
            <span className="text-[10px] font-medium text-[#64748B] mt-0.5">
              Collected
            </span>
          </div>
        </div>

        <div className="space-y-3 flex-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-[#14251C]">
              <span className="w-3 h-3 rounded-sm bg-[#15803D]" />
              Collected
            </span>
            <span className="font-bold text-[#14251C] tabular-nums">
              {formatInr(collectedPaise)}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-[#14251C]">
              <span className="w-3 h-3 rounded-sm bg-[#A7F3D0]" />
              Pending
            </span>
            <span className="font-bold text-[#14251C] tabular-nums">
              {formatInr(pendingPaise)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-[#F1F5F3]">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#E8F5E9]/60 text-xs font-semibold text-[#064E3B]">
          <Calendar size={15} className="text-[#15803D]" />
          <span>
            Average Payment Time:{" "}
            {avgPaymentDays !== undefined
              ? `${avgPaymentDays} day${avgPaymentDays === 1 ? "" : "s"}`
              : "Not enough settled bills"}
          </span>
        </div>
      </div>
    </div>
  );
}

// 5. Works by Type Bar Chart (Used in ReportsPage)
export function WorksByTypeChart({
  data = [],
}: {
  data?: Array<{ name: string; count: number; color?: string }>;
}) {
  const palette = ["#15803D", "#22C55E", "#4ADE80", "#86EFAC", "#BBF7D0"];

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col justify-between h-full min-w-0 overflow-hidden">
      <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight pb-2">
        Works by Service Type
      </h2>

      {data.length === 0 ? (
        <div className="h-[200px] flex items-center justify-center text-xs text-[#64748B]">
          No completed work records in this period.
        </div>
      ) : (
        <div className="w-full h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 20, right: 10, left: -15, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#F1F5F3"
              />
              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={{ stroke: "#E2E8E5" }}
                tick={{ fill: "#64748B", fontSize: 11, fontWeight: 500 }}
                dy={5}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tick={{ fill: "#64748B", fontSize: 11 }}
                domain={[0, "auto"]}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="bg-white rounded-lg shadow-md border border-[#E2E8E5] p-2 text-xs">
                        <span className="font-semibold text-[#14251C]">
                          {payload[0].payload.name}:
                        </span>{" "}
                        <span className="font-bold text-[#15803D]">
                          {payload[0].value} works
                        </span>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Bar
                dataKey="count"
                radius={[6, 6, 0, 0]}
                isAnimationActive={false}
              >
                {data.map((entry, index) => (
                  <Cell
                    key={`bar-${index}`}
                    fill={entry.color || palette[index % palette.length]}
                  />
                ))}
                <LabelList
                  dataKey="count"
                  position="top"
                  fill="#14251C"
                  fontSize={11}
                  fontWeight={700}
                  offset={6}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// 6. Grouped Vertical Revenue Trend Bar Chart (matches Reference Dashboard!)
export function RevenueTrendBarChart({
  data6 = [],
  data12 = [],
}: {
  data6?: Array<{
    month: string;
    revenuePaise: number;
    collectedPaise: number;
  }>;
  data12?: Array<{
    month: string;
    revenuePaise: number;
    collectedPaise: number;
  }>;
}) {
  const [period, setPeriod] = useState<"6" | "12">("6");

  const rawData = period === "6" ? data6 : data12;
  const chartData = rawData.map((d) => ({
    month: d.month,
    workValue: d.revenuePaise / 100,
    collections: d.collectedPaise / 100,
  }));
  const hasActivity = chartData.some(
    (entry) => entry.workValue > 0 || entry.collections > 0,
  );

  return (
    <div className="bg-white rounded-2xl border border-[#E3E8E4] p-4 md:p-5 shadow-xs flex flex-col justify-between h-full">
      {/* Header + 6M / 12M Segmented Toggle */}
      <div className="flex items-center justify-between pb-2">
        <div>
          <h2 className="text-base font-bold text-[#17251C] tracking-tight">
            Revenue Trend
          </h2>
          <p className="text-[11px] text-[#647067]">
            Completed work value vs collections received
          </p>
        </div>

        {/* 6 Months / 12 Months Pill Toggle */}
        <div className="flex items-center bg-[#F8FAF9] border border-[#E3E8E4] rounded-xl p-0.5 text-xs font-semibold">
          <button
            type="button"
            aria-pressed={period === "6"}
            onClick={() => setPeriod("6")}
            className={`px-2.5 py-0.5 rounded-lg transition-colors cursor-pointer ${
              period === "6"
                ? "bg-[#15803D] text-white shadow-xs"
                : "text-[#647067] hover:text-[#17251C]"
            }`}
          >
            6 Months
          </button>
          <button
            type="button"
            aria-pressed={period === "12"}
            onClick={() => setPeriod("12")}
            className={`px-2.5 py-0.5 rounded-lg transition-colors cursor-pointer ${
              period === "12"
                ? "bg-[#15803D] text-white shadow-xs"
                : "text-[#647067] hover:text-[#17251C]"
            }`}
          >
            12 Months
          </button>
        </div>
      </div>

      {/* Grouped Bar Chart Area */}
      {!hasActivity ? (
        <div className="h-[195px] md:h-[205px] flex items-center justify-center text-xs text-[#647067]">
          No completed work or collections in these months.
        </div>
      ) : (
        <div className="w-full h-[195px] md:h-[205px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
              barGap={4}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#F1F5F3"
              />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={{ stroke: "#E3E8E4" }}
                tick={{ fill: "#647067", fontSize: 11, fontWeight: 500 }}
                dy={6}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: "#647067", fontSize: 11 }}
                tickFormatter={formatInrAxis}
                domain={[0, "auto"]}
                width={75}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const workPoint = payload.find(
                      (p) => p.dataKey === "workValue",
                    );
                    const collectionPoint = payload.find(
                      (p) => p.dataKey === "collections",
                    );
                    return (
                      <div className="bg-white rounded-xl shadow-lg border border-[#E3E8E4] p-3 text-xs space-y-1">
                        <span className="font-bold text-[#17251C] block border-b border-[#F1F5F3] pb-1">
                          {payload[0].payload.month}
                        </span>
                        {workPoint && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-[#647067]">
                              <span className="w-2.5 h-2.5 rounded-sm bg-[#269B49]" />
                              Completed work:
                            </span>
                            <span className="font-bold text-[#17251C] tabular-nums">
                              {new Intl.NumberFormat("en-IN", {
                                style: "currency",
                                currency: "INR",
                              }).format(Number(workPoint.value ?? 0))}
                            </span>
                          </div>
                        )}
                        {collectionPoint && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-[#647067]">
                              <span className="w-2.5 h-2.5 rounded-sm bg-[#A2E893]" />
                              Collections received:
                            </span>
                            <span className="font-bold text-[#15803D] tabular-nums">
                              {new Intl.NumberFormat("en-IN", {
                                style: "currency",
                                currency: "INR",
                              }).format(Number(collectionPoint.value ?? 0))}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                }}
              />
              {/* Rich Agricultural Green Bar for Work Value */}
              <Bar
                dataKey="workValue"
                name="Completed work amount"
                fill="#269B49"
                radius={[4, 4, 0, 0]}
                barSize={18}
                isAnimationActive
                animationDuration={350}
              />
              {/* Light Green Bar for Collections */}
              <Bar
                dataKey="collections"
                name="Collections received"
                fill="#A2E893"
                radius={[4, 4, 0, 0]}
                barSize={18}
                isAnimationActive
                animationDuration={350}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Centered Legend at Bottom */}
      <div className="flex items-center justify-center gap-6 pt-3 border-t border-[#F1F5F3] text-xs">
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-sm bg-[#269B49]" />
          <span className="font-medium text-[#17251C]">Completed Work</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-sm bg-[#A2E893]" />
          <span className="font-medium text-[#17251C]">
            Collections Received
          </span>
        </div>
      </div>
    </div>
  );
}

// 7. Dynamic Machinery Utilization Section (Actual Registered Equipment & Real Images)
export function MachineryUtilizationSection({
  items = [],
  from,
  to,
}: {
  items?: Array<{
    equipmentId?: string;
    name: string;
    kind: string;
    utilizationPct?: number;
    worksCount: number;
    operatingHours?: number;
    availableHours?: number;
    operatingHoursComplete?: boolean;
    image?: string;
    isOwnerPhoto?: boolean;
  }>;
  from: string;
  to: string;
}) {
  const visible = items.slice(0, 4);
  const hasMissingAvailability = items.some(
    (item) => item.utilizationPct === undefined,
  );
  return (
    <div className="bg-white rounded-2xl border border-[#E3E8E4] p-4 md:p-5 shadow-xs flex flex-col h-full min-w-0">
      {/* Header + View Machinery & Tools Link */}
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-base font-bold text-[#17251C] tracking-tight">
          Machinery Utilization
        </h2>
        <Link
          to="/machinery"
          className="text-xs font-semibold text-[#15803D] hover:underline flex items-center gap-1 group no-underline whitespace-nowrap"
        >
          <span>View All Machinery</span>
          <ArrowRight
            size={13}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>

      {/* Dynamic Machinery Rows */}
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
          <p className="text-xs text-[#647067]">
            No machinery registered yet. Add tractors or implements to track
            utilization.
          </p>
          <Link
            to="/machinery"
            className="mt-2.5 text-xs font-semibold text-[#15803D] hover:underline"
          >
            Add Equipment in Machinery &amp; Tools →
          </Link>
        </div>
      ) : (
        <div className="flex-1 flex flex-col divide-y divide-[#F1F5F3]">
          {visible.map((item) => {
            const imgUrl = item.image || equipmentImagePath(item.kind);
            const pct = item.utilizationPct;
            const hoursText =
              item.operatingHours !== undefined
                ? `${item.operatingHours}h`
                : "0h";

            return (
              <Link
                key={item.equipmentId || item.name}
                to={
                  item.equipmentId
                    ? `/machinery?equipmentId=${encodeURIComponent(item.equipmentId)}`
                    : "/machinery"
                }
                className="py-2.5 flex items-center gap-3 min-w-0 hover:bg-emerald-50/30 rounded-xl px-2 -mx-2 transition-colors group no-underline focus-visible:outline-2 focus-visible:outline-[#15803D]"
              >
                {/* Equipment Photograph (Owner Photo or Category Photo) */}
                <div className="w-[62px] h-[44px] flex items-center justify-center flex-shrink-0 bg-[#F8FAF9] rounded-xl p-1 border border-[#E3E8E4]/60 group-hover:border-emerald-300 transition-colors overflow-hidden">
                  <img
                    src={imgUrl}
                    alt={item.name}
                    width={54}
                    height={36}
                    loading="lazy"
                    className="w-full h-full object-contain rounded"
                  />
                </div>

                {/* Machinery Name, Utilization & Progress Bar */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-bold text-[#17251C] group-hover:text-[#15803D] transition-colors truncate">
                      {item.name}
                    </span>
                    <span className="text-xs font-bold tabular-nums whitespace-nowrap text-[#17251C]">
                      {pct === undefined ? "—" : `${pct}%`}
                    </span>
                  </div>

                  {pct !== undefined && (
                    <div className="w-full bg-[#E5E7EB] h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-[#15803D] h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[10px] text-[#647067] mt-1 tabular-nums">
                    <span>
                      {item.worksCount} completed jobs · {hoursText} recorded
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {items.length > 0 && hasMissingAvailability && (
        <div className="pt-2 mt-1 border-t border-[#F1F5F3] text-[11px] text-[#647067]">
          Utilization for {from} to {to} needs available hours and complete
          operating time.{" "}
          <Link
            to={`/machinery?equipmentId=${encodeURIComponent(items.find((item) => item.utilizationPct === undefined)?.equipmentId ?? "")}`}
            className="font-semibold text-[#15803D] hover:underline"
          >
            Configure hours
          </Link>
        </div>
      )}
      {items.length > visible.length && (
        <p className="pt-2 text-[11px] text-[#647067]">
          Showing {visible.length} of {items.length} equipment.
        </p>
      )}
    </div>
  );
}
