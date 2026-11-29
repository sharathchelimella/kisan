import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  BarChart3,
  ChevronDown,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import type { ReportQuery } from "@kisan/contracts";
import { equipmentImagePath } from "@kisan/contracts";
import { useReport } from "../../controllers/useReport";
import { useReportOptions } from "../../controllers/useReportOptions";
import { reportClient } from "../../services/reports";
import { DateRangePicker, type DateRange } from "../components/DateRangePicker";
import { KpiSummaryRow, formatInr } from "../components/KpiCard";
import {
  MonthlyRevenueTrendChart,
  RevenueByMachineryChart,
  EquipmentUtilizationCard,
  PaymentBreakdownCard,
  WorksByTypeChart,
} from "../components/AnalyticsCharts";
import { Loading } from "../components/ui";

type ReportTab = "overview" | "revenue" | "machinery" | "payments" | "utilization";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export function ReportsPage() {
  const current = today();
  const options = useReportOptions();

  const [dateRange, setDateRange] = useState<DateRange>({
    from: `${current.slice(0, 7)}-01`,
    to: current,
    label: "This Month",
  });

  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const [groupBy, setGroupBy] = useState<ReportQuery["groupBy"]>("day");
  const [equipmentId, setEquipmentId] = useState("");
  const [tractorId, setTractorId] = useState("");
  const [implementId, setImplementId] = useState("");
  const [farmerId, setFarmerId] = useState("");
  const [village, setVillage] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [workStatus, setWorkStatus] = useState<"" | "COMPLETED" | "BILLED">("");
  const [invoiceStatus, setInvoiceStatus] = useState<
    "" | "UNPAID" | "PARTIAL" | "PAID" | "VOID"
  >("");
  const [paymentMethod, setPaymentMethod] = useState<
    "" | "CASH" | "UPI" | "BANK" | "OTHER"
  >("");
  const [expandedEquipment, setExpandedEquipment] = useState<string | null>(null);
  const [exportError, setExportError] = useState(false);

  const query: ReportQuery = {
    from: dateRange.from,
    to: dateRange.to,
    asOf: current,
    groupBy,
    ...(equipmentId && { equipmentId }),
    ...(tractorId && { tractorId }),
    ...(implementId && { implementId }),
    ...(farmerId && { farmerId }),
    ...(village && { village }),
    ...(serviceId && { serviceId }),
    ...(workStatus && { workStatus }),
    ...(invoiceStatus && { invoiceStatus }),
    ...(paymentMethod && { paymentMethod }),
  };

  const { data, loading, error } = useReport(query);

  const hasFilters = Boolean(
    equipmentId ||
      tractorId ||
      implementId ||
      farmerId ||
      village ||
      serviceId ||
      workStatus ||
      invoiceStatus ||
      paymentMethod,
  );

  function clearFilters() {
    setEquipmentId("");
    setTractorId("");
    setImplementId("");
    setFarmerId("");
    setVillage("");
    setServiceId("");
    setWorkStatus("");
    setInvoiceStatus("");
    setPaymentMethod("");
  }

  async function handleExport() {
    try {
      const blob = await reportClient.exportCsv(query);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `kisan-analytics-${dateRange.from}-${dateRange.to}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExportError(false);
    } catch {
      setExportError(true);
    }
  }

  const tabs: Array<{ id: ReportTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "revenue", label: "Revenue" },
    { id: "machinery", label: "Machinery" },
    { id: "payments", label: "Payments" },
    { id: "utilization", label: "Utilization" },
  ];

  const tractors = options.equipment.filter((e) => e.kind === "TRACTOR");
  const implementAssets = options.equipment.filter((e) => e.kind !== "TRACTOR");

  const summary = data?.summary;
  const analytics = data?.analytics;
  const workPaise = summary?.workValuePaise ?? 0;
  const collectionsPaise = summary?.collectionsPaise ?? 0;
  const pendingPaise = summary?.outstandingPaise ?? 0;
  const worksCount = summary?.workCount ?? 0;
  const activeFarmersCount = analytics?.activeFarmerCount ?? 0;
  const collectedPct = analytics?.collectedPct ?? 0;
  const pendingPct = analytics?.pendingPct ?? 0;

  const seriesPoints = (data?.series ?? []).map((p) => ({
    month: p.date,
    workPaise: p.workValuePaise,
    collectedPaise: p.collectionsPaise,
  }));

  const machineryRows = data?.equipment ?? [];
  const totalMachineryShare = machineryRows.reduce(
    (s, r) => s + r.workValuePaise,
    0,
  );
  const machineryChartSlices = machineryRows
    .filter((r) => r.workValuePaise > 0)
    .map((r) => ({
      name: r.equipmentName ?? r.equipmentId,
      revenuePaise: r.workValuePaise,
      pct:
        totalMachineryShare > 0
          ? Math.round((1000 * r.workValuePaise) / totalMachineryShare) / 10
          : 0,
    }));

  const serviceBars = (data?.services ?? []).slice(0, 6).map((s) => ({
    name: s.serviceName,
    count: s.workCount,
  }));

  const utilizationItems = machineryRows.map((row) => ({
    equipmentId: row.equipmentId,
    name: row.equipmentName ?? row.equipmentId,
    kind: row.kind ?? "TRACTOR",
    utilizationPct: row.utilizationPct,
    operatingHours: row.operatingHours,
    completedJobs: row.completedJobs ?? 0,
    image: row.image || equipmentImagePath(row.kind || "TRACTOR"),
  }));

  const paymentMixRows = data?.collectionsByMethod ?? [];
  const paymentTotal = paymentMixRows.reduce(
    (s, m) => s + m.collectionsPaise,
    0,
  );
  const activeEquipmentUsedCount = machineryRows.filter(
    (r) => (r.completedJobs ?? 0) > 0,
  ).length;

  return (
    <section className="space-y-4 pb-8 min-w-0 overflow-x-hidden" aria-labelledby="reports-analytics-heading">
      {/* Page Title & Subtitle matching Approved Reports Layout */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-[#15803D] flex-shrink-0">
          <BarChart3 size={22} aria-hidden="true" />
        </div>
        <div>
          <h1
            id="reports-analytics-heading"
            className="text-2xl md:text-[26px] font-bold text-[#17251C] tracking-tight leading-tight"
          >
            Reports &amp; Analytics
          </h1>
          <p className="text-xs text-[#647067] mt-0.5">
            Live work value, billed invoices, collections, and equipment performance
          </p>
        </div>
      </div>

      {/* Top Controls Row matching Approved Design */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Navigation Tabs */}
        <div className="min-w-0 flex items-center gap-1.5 p-1 bg-white rounded-2xl border border-[#E2E8E5] shadow-sm overflow-x-auto custom-scrollbar">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all duration-200 whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? "bg-[#064E3B] text-white shadow-sm"
                  : "text-[#64748B] hover:text-[#14251C] hover:bg-emerald-50/40"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Date Range Picker & Export Button */}
        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <DateRangePicker value={dateRange} onChange={setDateRange} />
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E2E8E5] text-xs md:text-sm font-semibold text-[#15803D] shadow-sm hover:border-emerald-300 hover:bg-emerald-50/30 transition-all cursor-pointer"
          >
            <Download size={15} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Interactive Report Filter Strip */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-3.5 shadow-2xs grid grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
        <div className="min-w-0">
          <label
            htmlFor="report-equipment-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Equipment filter
          </label>
          <select
            id="report-equipment-filter"
            aria-label="Equipment filter"
            value={equipmentId}
            onChange={(e) => setEquipmentId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All equipment</option>
            {options.equipment.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-tractor-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Tractor
          </label>
          <select
            id="report-tractor-filter"
            value={tractorId}
            onChange={(e) => setTractorId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All tractors</option>
            {tractors.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-implement-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Implement
          </label>
          <select
            id="report-implement-filter"
            value={implementId}
            onChange={(e) => setImplementId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All implements</option>
            {implementAssets.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-farmer-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Farmer
          </label>
          <select
            id="report-farmer-filter"
            value={farmerId}
            onChange={(e) => setFarmerId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All farmers</option>
            {options.farmers.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-village-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Village
          </label>
          <select
            id="report-village-filter"
            value={village}
            onChange={(e) => setVillage(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All villages</option>
            {options.villages.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-service-filter"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Service
          </label>
          <select
            id="report-service-filter"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All services</option>
            {options.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-work-status"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Work Status
          </label>
          <select
            id="report-work-status"
            value={workStatus}
            onChange={(e) =>
              setWorkStatus(e.target.value as "" | "COMPLETED" | "BILLED")
            }
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All completed works</option>
            <option value="BILLED">Billed works</option>
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-invoice-status"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Invoice Status
          </label>
          <select
            id="report-invoice-status"
            value={invoiceStatus}
            onChange={(e) =>
              setInvoiceStatus(
                e.target.value as "" | "UNPAID" | "PARTIAL" | "PAID" | "VOID",
              )
            }
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All invoices</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
            <option value="VOID">Void</option>
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-payment-method"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Method
          </label>
          <select
            id="report-payment-method"
            value={paymentMethod}
            onChange={(e) =>
              setPaymentMethod(
                e.target.value as "" | "CASH" | "UPI" | "BANK" | "OTHER",
              )
            }
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="">All methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK">Bank</option>
            <option value="OTHER">Other</option>
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="report-group-by"
            className="block text-[11px] font-semibold text-[#647067] mb-1"
          >
            Group by
          </label>
          <select
            id="report-group-by"
            value={groupBy}
            onChange={(e) =>
              setGroupBy(e.target.value as ReportQuery["groupBy"])
            }
            className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs bg-[#F8FAF9] text-[#17251C]"
          >
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E2E8E5] text-xs font-semibold text-[#647067] hover:text-[#17251C] hover:bg-gray-50 cursor-pointer"
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {loading && !data && (
        <div className="py-12 flex items-center justify-center">
          <Loading />
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200"
        >
          Unable to load reports from the server.
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200"
        >
          Failed to generate CSV export. Please try again.
        </div>
      )}

      {/* TAB 1: OVERVIEW (Matches Approved 5-KPI + Charts Design) */}
      {activeTab === "overview" && (
        <div className="space-y-6 animate-fade-in">
          <KpiSummaryRow
            workValuePaise={workPaise}
            collectedPaise={collectionsPaise}
            pendingPaise={pendingPaise}
            worksCount={worksCount}
            farmersCount={activeFarmersCount}
            collectedPct={collectedPct}
            pendingPct={pendingPct}
            equipmentUsedCount={activeEquipmentUsedCount}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 min-w-0">
              <MonthlyRevenueTrendChart data={seriesPoints} />
            </div>
            <div className="lg:col-span-5 min-w-0">
              <RevenueByMachineryChart
                data={machineryChartSlices}
                totalRevenuePaise={totalMachineryShare}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <EquipmentUtilizationCard items={utilizationItems} />
            <PaymentBreakdownCard
              collectedPaise={collectionsPaise}
              pendingPaise={pendingPaise}
              collectedPct={collectedPct}
              avgPaymentDays={analytics?.avgPaymentDays}
            />
            <WorksByTypeChart data={serviceBars} />
          </div>
        </div>
      )}

      {/* TAB 2: REVENUE DEEP DIVE */}
      {activeTab === "revenue" && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
              <span className="text-xs text-[#64748B] font-medium">
                Total Work Amount
              </span>
              <p className="text-2xl font-bold text-[#14251C] mt-1 tabular-nums">
                {formatInr(workPaise)}
              </p>
              <span className="text-xs text-[#64748B] mt-1 block">
                {worksCount} completed &amp; auto-billed jobs
              </span>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
              <span className="text-xs text-[#64748B] font-medium">
                Total Collections
              </span>
              <p className="text-2xl font-bold text-[#15803D] mt-1 tabular-nums">
                {formatInr(collectionsPaise)}
              </p>
              <span className="text-xs text-[#64748B] mt-1 block tabular-nums">
                {collectedPct}% collected
              </span>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
              <span className="text-xs text-[#64748B] font-medium">
                Pending Amount
              </span>
              <p className="text-2xl font-bold text-[#DC2626] mt-1 tabular-nums">
                {formatInr(pendingPaise)}
              </p>
              <span className="text-xs text-[#64748B] mt-1 block tabular-nums">
                {pendingPct}% outstanding balance
              </span>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
              <span className="text-xs text-[#64748B] font-medium">
                Average Ticket Value
              </span>
              <p className="text-2xl font-bold text-[#14251C] mt-1 tabular-nums">
                {formatInr(
                  worksCount > 0 ? Math.round(workPaise / worksCount) : 0,
                )}
              </p>
              <span className="text-xs text-[#64748B] mt-1 block tabular-nums">
                per completed work
              </span>
            </div>
          </div>

          <MonthlyRevenueTrendChart data={seriesPoints} />

          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 shadow-sm">
            <h3 className="text-base font-bold text-[#14251C] mb-3">
              Service Revenue Breakdown
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8E5] text-[#64748B] font-semibold bg-[#F7F9F8]">
                    <th className="py-2.5 px-3">Service Name</th>
                    <th className="py-2.5 px-3">Completed Jobs</th>
                    <th className="py-2.5 px-3 text-right">Work Value</th>
                    <th className="py-2.5 px-3 text-right">Allocated Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]/70">
                  {(data?.services ?? []).length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-[#64748B]"
                      >
                        No service work recorded for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    (data?.services ?? []).map((s) => (
                      <tr key={s.serviceId} className="hover:bg-emerald-50/20">
                        <td className="py-3 px-3 font-semibold text-[#14251C]">
                          {s.serviceName}
                        </td>
                        <td className="py-3 px-3 tabular-nums">
                          {s.workCount}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#14251C] tabular-nums">
                          {formatInr(s.workValuePaise)}
                        </td>
                        <td className="py-3 px-3 text-right text-amber-700 font-semibold tabular-nums">
                          {formatInr(s.estimatedOutstandingPaise)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MACHINERY PERFORMANCE */}
      {activeTab === "machinery" && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6">
              <RevenueByMachineryChart
                data={machineryChartSlices}
                totalRevenuePaise={totalMachineryShare}
              />
            </div>
            <div className="lg:col-span-6">
              <EquipmentUtilizationCard items={utilizationItems} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-base font-bold text-[#14251C]">
                  Equipment Assets &amp; Partner Breakdowns
                </h3>
                <p className="text-xs text-[#64748B]">
                  Shows both Associated Work Value (per machine) and Allocated Report Share (non-overlapping business total: {formatInr(workPaise)})
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8E5] text-[#64748B] font-semibold bg-[#F7F9F8]">
                    <th className="py-2.5 px-3">Asset Name</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Jobs</th>
                    <th className="py-2.5 px-3">Operating Hours</th>
                    <th className="py-2.5 px-3">Utilization</th>
                    <th className="py-2.5 px-3 text-right">
                      Associated Work Value
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      Report Share
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]/70">
                  {machineryRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-6 text-center text-[#64748B]"
                      >
                        No equipment records found.
                      </td>
                    </tr>
                  ) : (
                    machineryRows.map((row) => {
                      const hasPartners = (row.partners?.length ?? 0) > 0;
                      const isOpen = expandedEquipment === row.equipmentId;
                      return (
                        <Fragment key={row.equipmentId}>
                          <tr className="hover:bg-emerald-50/20">
                            <td className="py-3 px-3 font-semibold text-[#14251C]">
                              <div className="flex items-center gap-2">
                                {hasPartners ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedEquipment(
                                        isOpen ? null : row.equipmentId,
                                      )
                                    }
                                    aria-expanded={isOpen}
                                    aria-label={`Toggle partner breakdown for ${row.equipmentName}`}
                                    className="p-0.5 rounded hover:bg-emerald-100 text-[#15803D] cursor-pointer"
                                  >
                                    {isOpen ? (
                                      <ChevronDown size={14} />
                                    ) : (
                                      <ChevronRight size={14} />
                                    )}
                                  </button>
                                ) : (
                                  <span className="w-4" />
                                )}
                                <img
                                  src={
                                    row.image ||
                                    equipmentImagePath(row.kind || "TRACTOR")
                                  }
                                  alt={row.equipmentName}
                                  width={28}
                                  height={20}
                                  className="w-7 h-5 rounded object-cover border border-[#E2E8E5]"
                                />
                                <Link
                                  to={`/machinery?equipmentId=${encodeURIComponent(row.equipmentId)}`}
                                  className="hover:text-[#15803D] hover:underline text-[#14251C]"
                                >
                                  {row.equipmentName}
                                </Link>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[#64748B]">
                              {row.kind ?? "Asset"}
                            </td>
                            <td className="py-3 px-3 tabular-nums">
                              {row.completedJobs ?? 0}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums">
                              {(row.operatingHours ?? 0).toFixed(1)} hrs
                            </td>
                            <td className="py-3 px-3 tabular-nums">
                              {row.utilizationPct === undefined
                                ? "Not enough data"
                                : `${row.utilizationPct}%`}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold text-[#14251C] tabular-nums">
                              {formatInr(
                                row.associatedWorkPaise ?? row.workValuePaise,
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-[#15803D] tabular-nums">
                              {formatInr(row.workValuePaise)}
                            </td>
                          </tr>
                          {isOpen &&
                            (row.partners ?? []).map((partner) => (
                              <tr
                                key={`${row.equipmentId}-${partner.equipmentId}`}
                                className="bg-[#F8FAF9] text-[11px] text-[#64748B]"
                              >
                                <td className="py-2 pl-12 pr-3" colSpan={2}>
                                  Paired with{" "}
                                  <strong className="text-[#14251C]">
                                    {partner.equipmentName}
                                  </strong>
                                </td>
                                <td className="py-2 px-3 tabular-nums">
                                  {partner.jobs} jobs
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums">
                                  {partner.hours.toFixed(1)} hrs
                                </td>
                                <td className="py-2 px-3">
                                  {partner.acres > 0
                                    ? `${partner.acres} ac`
                                    : partner.trips > 0
                                      ? `${partner.trips} trips`
                                      : "—"}
                                </td>
                                <td
                                  className="py-2 px-3 text-right font-semibold text-[#14251C] tabular-nums"
                                  colSpan={2}
                                >
                                  {formatInr(partner.workPaise)} paired work
                                </td>
                              </tr>
                            ))}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PAYMENTS & COLLECTIONS */}
      {activeTab === "payments" && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6">
              <PaymentBreakdownCard
                collectedPaise={collectionsPaise}
                pendingPaise={pendingPaise}
                collectedPct={collectedPct}
                avgPaymentDays={analytics?.avgPaymentDays}
              />
            </div>
            <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-6 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-[#14251C]">
                  Collection Channels
                </h3>
                <span className="text-xs text-[#64748B] tabular-nums">
                  {formatInr(paymentTotal)} total posted
                </span>
              </div>
              {paymentTotal === 0 ? (
                <p className="py-8 text-center text-xs text-[#64748B]">
                  No posted collections in the selected period.
                </p>
              ) : (
                <div className="space-y-3 my-auto">
                  {paymentMixRows.map((row) => {
                    const pct =
                      paymentTotal > 0
                        ? Math.round((1000 * row.collectionsPaise) / paymentTotal) /
                          10
                        : 0;
                    return (
                      <div
                        key={row.method}
                        className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/40 border border-emerald-100"
                      >
                        <span className="font-semibold text-xs text-[#14251C]">
                          {row.method}
                        </span>
                        <span className="font-bold text-sm text-[#15803D] tabular-nums">
                          {formatInr(row.collectionsPaise)} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 shadow-sm">
            <h3 className="text-base font-bold text-[#14251C] mb-3">
              Farmer-wise Revenue &amp; Outstanding Balances
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8E5] text-[#64748B] font-semibold bg-[#F7F9F8]">
                    <th className="py-2.5 px-3">Farmer</th>
                    <th className="py-2.5 px-3">Village</th>
                    <th className="py-2.5 px-3">Works</th>
                    <th className="py-2.5 px-3 text-right">Total Amount</th>
                    <th className="py-2.5 px-3 text-right">Total Paid</th>
                    <th className="py-2.5 px-3 text-right">Pending Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]/70">
                  {(data?.farmers ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#64748B]">
                        No farmer activity in the selected reporting period.
                      </td>
                    </tr>
                  ) : (
                    (data?.farmers ?? []).map((f) => (
                      <tr key={f.farmerId} className="hover:bg-emerald-50/20">
                        <td className="py-2.5 px-3 font-semibold text-[#14251C]">
                          <Link
                            to={`/farmers/${encodeURIComponent(f.farmerId)}`}
                            className="hover:text-[#15803D] hover:underline"
                          >
                            {f.farmerName}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-[#64748B]">{f.village ?? "—"}</td>
                        <td className="py-2.5 px-3 tabular-nums">{f.completedJobs}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#14251C] tabular-nums">
                          {formatInr(f.workValuePaise)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#15803D] tabular-nums">
                          {formatInr(f.collectionsPaise)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-red-700 tabular-nums">
                          {formatInr(f.outstandingPaise)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MACHINERY UTILIZATION */}
      {activeTab === "utilization" && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7">
              <EquipmentUtilizationCard items={utilizationItems} />
            </div>
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8E5] p-6 shadow-sm space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#14251C]">
                  Fleet Efficiency Summary
                </h3>
                <p className="text-xs text-[#64748B] mt-1">
                  Calculated exclusively from actual recorded operating hours divided by configured available hours.
                </p>
              </div>
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <span className="text-xs text-emerald-800 font-semibold">
                    Fleet Utilization Rate
                  </span>
                  <p className="text-lg font-bold text-emerald-950 mt-0.5 tabular-nums">
                    {analytics?.fleetUtilizationPct === undefined
                      ? "Not enough data"
                      : `${analytics.fleetUtilizationPct}%`}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F7F9F8] border border-[#E2E8E5]">
                  <span className="text-xs text-[#64748B] font-semibold">
                    Operating vs Available Hours
                  </span>
                  <p className="text-lg font-bold text-[#14251C] mt-0.5 tabular-nums">
                    {(analytics?.totalOperatingHours ?? 0).toFixed(1)}h /{" "}
                    {(analytics?.totalAvailableHours ?? 0).toFixed(1)}h
                  </p>
                  <span className="text-[11px] text-[#64748B] block mt-0.5">
                    {analytics?.configuredEquipmentCount ?? 0} equipment asset(s) configured with available hours
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
