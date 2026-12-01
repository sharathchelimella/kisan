import { useState, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Search,
  ArrowUpDown,
  ChevronRight,
  ChevronLeft,
  History,
  Download,
} from "lucide-react";
import { useDashboard } from "../../controllers/useDashboard";
import { formatInr } from "../components/KpiCard";
import {
  getActivityMeta,
  type RecentActivityItem,
} from "../components/DashboardSections";
import { Loading } from "../components/ui";
import { activityHistoryRows } from "../../models/activity-history";
import { expensesClient } from "../../services/expenses";
import { driversClient } from "../../services/drivers";
import { subscribeDataSync } from "../../services/sync";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export function ActivityHistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const current = today();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState(() => {
    const requested = params.get("type");
    return requested && ["WORK", "PAYMENT", "FARMER", "MACHINERY", "EXPENSE"].includes(requested)
      ? requested
      : "ALL";
  });
  const [fromDate, setFromDate] = useState(params.get("from") || current.slice(0, 7) + "-01");
  const [toDate, setToDate] = useState(params.get("to") || current);
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [expenseActivities, setExpenseActivities] = useState<RecentActivityItem[]>([]);
  const [expenseRevision, setExpenseRevision] = useState(0);
  const pageSize = 8;

  const { data, loading, error } = useDashboard({
    from: fromDate,
    to: toDate,
    asOf: current,
  });

  useEffect(() => subscribeDataSync(["expenses", "drivers"], () => setExpenseRevision((value) => value + 1)), []);
  useEffect(() => {
    let active = true;
    Promise.all([
      expensesClient.activities(fromDate, toDate),
      Promise.all([driversClient.list(), driversClient.list(undefined, "ARCHIVED")]).then(([current, archived]) => Promise.all([...current, ...archived].map((driver) => driversClient.transactions(driver.id)))).then((parts) => new Set(parts.flat().map((item) => item.expenseId).filter(Boolean))),
    ]).then(([allItems, linkedExpenses]) => {
      if (!active) return;
      setExpenseActivities(allItems.filter((item) => !linkedExpenses.has(item.expenseId)).map((item) => ({
        id: item.id, kind: item.kind, entityType: "EXPENSE", entityId: item.expenseId,
        date: item.date, timestamp: item.timestamp, farmerName: item.title,
        label: item.kind === "EXPENSE_VOIDED" ? `${t("expenses.void")} · ${item.title}` : item.kind === "EXPENSE_UPDATED" ? `${t("expenses.editAction")} · ${item.title}` : `${t("expenses.add")} · ${item.title}`,
        amountPaise: item.amountPaise, status: item.status,
      })));
    }).catch(() => { if (active) setExpenseActivities([]); });
    return () => { active = false; };
  }, [fromDate, toDate, expenseRevision, t]);

  const baseActivities: RecentActivityItem[] = useMemo(() => {
    return [...activityHistoryRows(data?.recentActivity ?? []), ...expenseActivities];
  }, [data, expenseActivities]);

  // Filtered & Sorted Activities
  const filteredActivities = useMemo(() => {
    let result = [...baseActivities];

    // Search query filter
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          (item.farmerName && item.farmerName.toLowerCase().includes(q)) ||
          (item.label && item.label.toLowerCase().includes(q)) ||
          (item.reference && item.reference.toLowerCase().includes(q))
      );
    }

    // Type filter
    if (typeFilter !== "ALL") {
      result = result.filter((item) => {
        const k = (item.kind || item.entityType || "").toUpperCase();
        return k.includes(typeFilter);
      });
    }

    // Date range filter
    if (fromDate) {
      result = result.filter((item) => item.date >= fromDate);
    }
    if (toDate) {
      result = result.filter((item) => item.date <= toDate);
    }

    // Sort
    result.sort((a, b) => {
      const dateA = a.timestamp || a.date;
      const dateB = b.timestamp || b.date;
      return sortOrder === "desc"
        ? dateB.localeCompare(dateA)
        : dateA.localeCompare(dateB);
    });

    return result;
  }, [baseActivities, search, typeFilter, fromDate, toDate, sortOrder]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / pageSize));
  const paginatedActivities = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredActivities.slice(start, start + pageSize);
  }, [filteredActivities, page, pageSize]);

  const handleExportCsv = () => {
    const headers = "Activity ID,Type,Farmer/Asset,Description,Reference,Date,Timestamp,Amount (INR),Status\n";
    const rows = filteredActivities
      .map(
        (a) =>
          `"${a.id}","${a.kind}","${a.farmerName || ""}","${a.label.replace(/"/g, '""')}","${a.reference || ""}","${a.date}","${a.timestamp || ""}","${(a.amountPaise || 0) / 100}","${a.status || ""}"`
      )
      .join("\n");

    const blob = new Blob([headers + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kisan-activity-history-${fromDate}-to-${toDate}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="space-y-6" aria-labelledby="activity-history-heading">
      {/* Header & Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#64748B] mb-1">
            <Link to="/" className="hover:text-[#15803D] transition-colors">
              Dashboard
            </Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span className="font-semibold text-[#14251C]">Activity History</span>
          </nav>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-emerald-100 text-[#15803D] flex items-center justify-center">
              <History size={18} aria-hidden="true" />
            </span>
            <div>
              <h1 id="activity-history-heading" className="text-xl md:text-2xl font-bold text-[#14251C] tracking-tight">
                Activity History &amp; Audit Log
              </h1>
              <p className="text-xs text-[#64748B]">
                Complete chronological log of all machinery operations, billing, payments, and fleet events
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E2E8E5] bg-white text-xs font-semibold text-[#64748B] hover:text-[#14251C] hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8E5] bg-white text-xs font-semibold text-[#15803D] hover:bg-emerald-50/50 transition-colors cursor-pointer"
          >
            <Download size={13} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search Box */}
          <div className="lg:col-span-3 relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              name="activitySearch"
              autoComplete="off"
              aria-label="Search activities"
              placeholder="Search by farmer, machinery, or reference…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/30 transition-colors"
            />
          </div>

          {/* Activity Type Dropdown */}
          <div className="lg:col-span-4">
            <select
              name="activityTypeFilter"
              aria-label="Filter by activity type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/30 transition-colors text-[#14251C] font-medium"
            >
              <option value="ALL">All Activity Types</option>
              <option value="WORK">Work Records (Completed / Scheduled)</option>
              <option value="PAYMENT">Payments Received</option>
              <option value="FARMER">Farmer Registrations</option>
              <option value="MACHINERY">Machinery Fleet</option>
              <option value="EXPENSE">{t("expenses.title")}</option>
            </select>
          </div>

          {/* Date Range Inputs */}
          <div className="lg:col-span-3 flex items-center gap-1.5">
            <input
              type="date"
              name="activityFromDate"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-1/2 px-2.5 py-2 text-xs rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] text-[#14251C] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/30"
            />
            <span className="text-[#64748B] text-xs">to</span>
            <input
              type="date"
              name="activityToDate"
              aria-label="To date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-1/2 px-2.5 py-2 text-xs rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] text-[#14251C] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/30"
            />
          </div>

          {/* Sort Order Toggle */}
          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={() => setSortOrder(sortOrder === "desc" ? "asc" : "desc")}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] hover:bg-gray-100 font-semibold text-[#14251C] transition-colors cursor-pointer"
            >
              <ArrowUpDown size={13} aria-hidden="true" />
              <span>{sortOrder === "desc" ? "Newest First" : "Oldest First"}</span>
            </button>
          </div>
        </div>

        {/* Counter & Active Filter Pills */}
        <div className="flex items-center justify-between text-xs text-[#64748B] pt-1">
          <span className="tabular-nums">
            Showing <strong className="text-[#14251C]">{filteredActivities.length}</strong> matching activities
          </span>
          {(search || typeFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setTypeFilter("ALL");
              }}
              className="text-[#15803D] font-semibold hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          Unable to refresh activity history from the server; showing available records.
        </div>
      )}

      {loading && (
        <div className="py-12 flex items-center justify-center">
          <Loading />
        </div>
      )}

      {/* Main Activities Table */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-3 sm:p-5 shadow-sm">
        <p className="mb-2 text-[11px] text-[#64748B] sm:hidden">
          Swipe sideways to view all columns.
        </p>
        <div className="overflow-x-auto custom-scrollbar" role="region" aria-label="Activity table, scroll horizontally for more columns" tabIndex={0}>
          <table className="w-full min-w-[820px] table-fixed text-left text-xs border-collapse">
            <colgroup>
              <col className="w-[15%]" />
              <col className="w-[17%]" />
              <col className="w-[32%]" />
              <col className="w-[16%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-[#E2E8E5] text-[#64748B] font-semibold bg-[#F7F9F8]">
                <th className="py-3 px-3.5 rounded-l-lg">Activity</th>
                <th className="py-3 px-3.5">Farmer / Asset</th>
                <th className="py-3 px-3.5">Description / Service</th>
                <th className="py-3 px-3.5">Date & Time</th>
                <th className="py-3 px-3.5 text-right">Amount</th>
                <th className="py-3 px-3.5 text-center rounded-r-lg">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]/70">
              {paginatedActivities.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#64748B]">
                    No activities found matching your search and filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedActivities.map((row) => {
                  const meta = getActivityMeta(row.kind);
                  const Icon = meta.icon;
                  return (
                    <tr key={row.id} className="hover:bg-emerald-50/20 transition-colors">
                      {/* Activity Type Badge & Icon */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${meta.iconColor}`}
                          >
                            <Icon size={14} />
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full font-bold text-[10px] border ${meta.badgeClass}`}
                          >
                            {row.kind.includes("EXPENSE") ? t("expenses.title") : meta.label}
                          </span>
                        </div>
                      </td>

                      {/* Farmer / Machinery Name */}
                      <td className="py-3 px-3.5 font-semibold text-[#14251C]">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#E8F5E9] text-[#15803D] font-bold text-[10px] flex items-center justify-center flex-shrink-0">
                            {(row.farmerName || "K")[0]}
                          </span>
                          <span className="truncate max-w-[170px]">
                            {row.farmerName || "Fleet Asset"}
                          </span>
                        </div>
                      </td>

                      {/* Description / Reference */}
                      <td className="py-3 px-3.5 text-[#14251C]">
                        <span className="font-medium block leading-tight">
                          {row.label}
                        </span>
                        {row.reference && (
                          <span className="text-[#64748B] text-[10px] font-mono mt-0.5 block">
                            Ref: {row.reference}
                          </span>
                        )}
                      </td>

                      {/* Date & Time */}
                      <td className="py-3 px-3.5 text-[#64748B] whitespace-nowrap">
                        <span className="block font-medium text-[#14251C]">
                          {row.date}
                        </span>
                        {row.timestamp && (
                          <span className="text-[10px] text-[#64748B] block">
                            {row.timestamp.includes(" ") ? row.timestamp.split(" ")[1] : ""}
                          </span>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-3.5 text-right font-bold text-[#14251C] whitespace-nowrap">
                        {row.amountPaise && row.amountPaise > 0
                          ? formatInr(row.amountPaise)
                          : "—"}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            row.status === "COMPLETED" || row.status === "ACTIVE"
                              ? "bg-emerald-50 text-[#16A34A] border border-emerald-200"
                              : row.status === "SCHEDULED"
                              ? "bg-sky-50 text-sky-700 border border-sky-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {row.status || "Active"}
                        </span>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 mt-2 border-t border-[#E2E8E5] text-xs">
            <span className="text-[#64748B]">
              Page <strong className="text-[#14251C]">{page}</strong> of{" "}
              <strong className="text-[#14251C]">{totalPages}</strong>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E2E8E5] bg-white font-semibold text-[#64748B] hover:text-[#14251C] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E2E8E5] bg-white font-semibold text-[#64748B] hover:text-[#14251C] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
