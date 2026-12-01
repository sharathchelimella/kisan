import { Link } from "react-router-dom";
import {
  PlusCircle,
  UserPlus,
  Receipt,
  CreditCard,
  Tractor,
  ArrowRight,
  CheckCircle2,
  FileText,
  UserCheck,
  WalletCards,
} from "lucide-react";
import { formatInr } from "./KpiCard";

export interface RecentActivityItem {
  id: string;
  kind: string;
  date: string;
  timestamp?: string;
  label: string;
  amountPaise?: number;
  farmerName?: string;
  reference?: string;
  status?: string;
  entityId?: string;
  entityType?: string;
}

export interface PendingPaymentFarmerItem {
  farmerName: string;
  works: string;
  totalPaise: number;
  paidPaise: number;
  pendingPaise: number;
  farmerId?: string;
  village?: string;
  pendingBillsCount?: number;
  unpaidWorksCount?: number;
}

export function OutstandingPaymentsTable({
  items = [],
  asOf,
}: {
  items?: PendingPaymentFarmerItem[];
  asOf: string;
}) {
  return (
    <section
      className="bg-white rounded-2xl border border-[#E3E8E4] p-4 md:p-5 shadow-xs min-w-0"
      aria-labelledby="outstanding-title"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2
            id="outstanding-title"
            className="text-base font-bold text-[#17251C]"
          >
            Outstanding Payments
          </h2>
          <p className="text-[11px] text-[#647067]">
            Balance as of {asOf} · highest first
          </p>
        </div>
        <Link
          to="/payments"
          className="text-xs font-semibold text-[#15803D] hover:underline whitespace-nowrap"
        >
          View All{" "}
          <ArrowRight size={13} className="inline" aria-hidden="true" />
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#647067]">
          No outstanding farmer balances.
        </p>
      ) : (
        <div className="space-y-1">
          <div className="hidden sm:grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] gap-3 px-3 py-2 bg-[#F8FAF9] rounded-lg text-[11px] font-semibold text-[#647067]">
            <span>Farmer / Village</span>
            <span>Unpaid Works</span>
            <span className="text-right">Pending Amount</span>
          </div>
          {[...items]
            .sort((a, b) => b.pendingPaise - a.pendingPaise)
            .map((row) => (
              <Link
                key={row.farmerId || row.farmerName}
                to={
                  row.farmerId
                    ? `/farmers/${encodeURIComponent(row.farmerId)}`
                    : "/farmers"
                }
                className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] gap-3 items-center px-3 py-2.5 border-b border-[#F1F5F3] last:border-0 rounded-lg hover:bg-emerald-50/40 no-underline focus-visible:outline-2 focus-visible:outline-[#15803D]"
                aria-label={`View details for ${row.farmerName}, ${formatInr(row.pendingPaise)} pending`}
              >
                <span className="min-w-0">
                  <strong className="block text-xs text-[#17251C] truncate">
                    {row.farmerName}
                  </strong>
                  <span className="block text-[11px] text-[#647067] truncate">
                    {row.village || "Village not recorded"}
                  </span>
                </span>
                <span className="hidden sm:block text-xs text-[#526258] tabular-nums">
                  {row.unpaidWorksCount ?? row.pendingBillsCount ?? 0}
                </span>
                <span className="text-right">
                  <strong className="block text-xs text-[#B91C1C] tabular-nums">
                    {formatInr(row.pendingPaise)}
                  </strong>
                  <span className="block text-[11px] text-[#15803D]">
                    View Details →
                  </span>
                </span>
                <span className="sm:hidden text-[11px] text-[#647067] col-span-2">
                  {row.unpaidWorksCount ?? row.pendingBillsCount ?? 0} unpaid
                  works
                </span>
              </Link>
            ))}
        </div>
      )}
    </section>
  );
}

export function getActivityRoute(item: {
  id: string;
  kind?: string;
  entityId?: string;
  entityType?: string;
}): string {
  const targetId = item.entityId || item.id;
  const k = (item.kind || item.entityType || "").toUpperCase();

  if (k.includes("DRIVER")) return `/drivers/${encodeURIComponent(targetId)}`;

  if (k.includes("EXPENSE")) return `/expenses/${encodeURIComponent(targetId)}`;

  if (k.includes("INVOICE")) {
    return `/invoices/${encodeURIComponent(targetId)}`;
  }
  if (k.includes("PAYMENT") || k.includes("RECEIPT")) {
    return `/payments/${encodeURIComponent(targetId)}`;
  }
  if (k.includes("FARMER")) {
    return `/farmers/${encodeURIComponent(targetId)}`;
  }
  if (
    k.includes("MACHINERY") ||
    k.includes("EQUIPMENT") ||
    k.includes("MAINTENANCE")
  ) {
    return `/machinery?equipmentId=${encodeURIComponent(targetId)}`;
  }
  return `/jobs/${encodeURIComponent(targetId)}`;
}

export function getActivityMeta(kind?: string) {
  const k = (kind || "").toUpperCase();

  if (k.includes("DRIVER")) return {
    label: "Driver", icon: UserCheck,
    badgeClass: "bg-green-100 text-green-900 border-green-200",
    iconColor: "text-green-700 bg-green-50",
  };

  if (k.includes("EXPENSE")) return {
    label: "Expense", icon: WalletCards,
    badgeClass: "bg-amber-100 text-amber-900 border-amber-200",
    iconColor: "text-amber-700 bg-amber-50",
  };

  if (k.includes("PAYMENT") || k.includes("RECEIPT")) {
    return {
      label: "Payment",
      icon: CheckCircle2,
      badgeClass: "bg-emerald-100 text-[#064E3B] border-emerald-200",
      iconColor: "text-[#15803D] bg-emerald-50",
    };
  }
  if (k.includes("INVOICE")) {
    return {
      label: "Invoice",
      icon: FileText,
      badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
      iconColor: "text-blue-700 bg-blue-50",
    };
  }
  if (k.includes("FARMER")) {
    return {
      label: "Farmer",
      icon: UserCheck,
      badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
      iconColor: "text-purple-700 bg-purple-50",
    };
  }
  if (
    k.includes("MACHINERY") ||
    k.includes("EQUIPMENT") ||
    k.includes("MAINTENANCE")
  ) {
    return {
      label: "Machinery",
      icon: Tractor,
      badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
      iconColor: "text-teal-700 bg-teal-50",
    };
  }
  return {
    label: "Work",
    icon: Tractor,
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    iconColor: "text-amber-700 bg-amber-50",
  };
}

// 1. Compact Recent Activity Card (Live records only)
export function CompactRecentActivity({
  items = [],
}: {
  items?: RecentActivityItem[];
}) {
  const displayItems = items.slice(0, 4);

  return (
    <div className="bg-white rounded-2xl border border-[#E3E8E4] p-4 md:p-5 shadow-xs flex flex-col justify-between h-full">
      {/* Header + View All Link */}
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-base font-bold text-[#17251C] tracking-tight">
          Recent Activity
        </h2>
        <Link
          to="/activities"
          className="text-xs font-semibold text-[#15803D] hover:underline flex items-center gap-1 group no-underline"
        >
          <span>View All</span>
          <ArrowRight
            size={13}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>

      {/* Activity Rows */}
      <div className="flex-1 flex flex-col justify-around divide-y divide-[#F1F5F3]">
        {displayItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#647067]">
            No recent activity in this period.
          </p>
        ) : (
          displayItems.map((row) => {
            const meta = getActivityMeta(row.kind);
            const Icon = meta.icon;
            const url = getActivityRoute(row);

            return (
              <Link
                key={row.id}
                to={url}
                className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-emerald-50/25 rounded-xl px-2 -mx-2 transition-colors group no-underline"
              >
                {/* Circular Soft Green Icon + Description */}
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#E8F7E6] text-[#15803D] flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                    <Icon
                      size={16}
                      className="stroke-[2.2]"
                      aria-hidden="true"
                    />
                  </span>

                  <div className="min-w-0">
                    <span className="text-xs md:text-[13px] font-semibold text-[#17251C] group-hover:text-[#15803D] transition-colors block leading-snug line-clamp-2">
                      {row.label}
                    </span>
                    <span className="text-[11px] text-[#647067] block mt-0.5 truncate">
                      {row.timestamp || row.date}
                    </span>
                  </div>
                </div>

                {/* Amount Badge on Right */}
                {row.amountPaise && row.amountPaise > 0 ? (
                  <span className="text-xs font-bold text-[#15803D] bg-[#E8F7E6] px-2.5 py-1 rounded-full whitespace-nowrap flex-shrink-0 tabular-nums">
                    {formatInr(row.amountPaise)}
                  </span>
                ) : null}
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}

// 2. Pending Payments (Top Farmers) Table (Live records only)
export function PendingPaymentsTable({
  items = [],
}: {
  items?: PendingPaymentFarmerItem[];
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E3E8E4] p-4 md:p-5 shadow-xs flex flex-col justify-between h-full">
      {/* Header + View All Link */}
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-base font-bold text-[#17251C] tracking-tight">
          Pending Payments (Top Farmers)
        </h2>
        <Link
          to="/payments"
          className="text-xs font-semibold text-[#15803D] hover:underline flex items-center gap-1 group no-underline"
        >
          <span>View All</span>
          <ArrowRight
            size={13}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>

      {/* Table */}
      <div className="overflow-x-auto custom-scrollbar flex-1 flex flex-col justify-between">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#E3E8E4] text-[#647067] font-semibold bg-[#F8FAF9]">
              <th className="py-2 px-3 rounded-l-lg">Farmer</th>
              <th className="py-2 px-3">Works / Machinery</th>
              <th className="py-2 px-3">Billed Amount</th>
              <th className="py-2 px-3">Paid</th>
              <th className="py-2 px-3 text-right rounded-r-lg">Pending</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F3]">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="py-6 text-center text-xs text-[#647067]"
                >
                  No pending farmer balances.
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr
                  key={row.farmerId || row.farmerName}
                  className="hover:bg-emerald-50/20 transition-colors group"
                >
                  {/* Farmer Name + Village */}
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {row.farmerId ? (
                      <Link
                        to={`/farmers/${encodeURIComponent(row.farmerId)}`}
                        className="hover:text-[#15803D] transition-colors no-underline text-[#17251C] font-bold block"
                      >
                        {row.farmerName}
                      </Link>
                    ) : (
                      <span className="text-[#17251C] font-bold block">
                        {row.farmerName}
                      </span>
                    )}
                    {row.village && (
                      <span className="text-[10px] text-[#647067] block">
                        {row.village}
                        {row.pendingBillsCount
                          ? ` · ${row.pendingBillsCount} bill${row.pendingBillsCount === 1 ? "" : "s"}`
                          : ""}
                      </span>
                    )}
                  </td>

                  {/* Works Done */}
                  <td className="py-3 px-3 text-[#647067] whitespace-nowrap max-w-[160px] truncate">
                    {row.works}
                  </td>

                  {/* Total Billed */}
                  <td className="py-3 px-3 text-[#17251C] font-medium whitespace-nowrap tabular-nums">
                    {formatInr(row.totalPaise)}
                  </td>

                  {/* Paid Amount */}
                  <td className="py-3 px-3 text-[#17251C] font-medium whitespace-nowrap tabular-nums">
                    {formatInr(row.paidPaise)}
                  </td>

                  {/* Pending Amount -> Direct Collect Payment */}
                  <td className="py-3 px-3 text-right font-extrabold text-[#DC2626] whitespace-nowrap tabular-nums">
                    <Link
                      to={
                        row.farmerId
                          ? `/payments?farmerId=${encodeURIComponent(row.farmerId)}`
                          : "/payments"
                      }
                      className="text-[#DC2626] font-extrabold hover:underline no-underline"
                    >
                      {formatInr(row.pendingPaise)}
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Preserved Exports
export function QuickActions() {
  const actions = [
    {
      title: "Add New Work",
      path: "/jobs/new",
      icon: PlusCircle,
      color: "text-emerald-700 bg-emerald-100",
    },
    {
      title: "Register Farmer",
      path: "/farmers",
      icon: UserPlus,
      color: "text-blue-700 bg-blue-100",
    },
    {
      title: "Generate Invoice",
      path: "/invoices",
      icon: Receipt,
      color: "text-amber-700 bg-amber-100",
    },
    {
      title: "Record Payment",
      path: "/payments",
      icon: CreditCard,
      color: "text-purple-700 bg-purple-100",
    },
    {
      title: "Add Machinery",
      path: "/machinery",
      icon: Tractor,
      color: "text-teal-700 bg-teal-100",
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm">
      <h2 className="text-base md:text-lg font-bold text-[#14251C] tracking-tight pb-3">
        Quick Actions
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <Link
              key={act.title}
              to={act.path}
              className="flex flex-col items-start p-3.5 rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] hover:bg-emerald-50/40 no-underline transition-colors"
            >
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${act.color} mb-2.5`}
              >
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="text-xs font-bold text-[#14251C]">
                {act.title}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function TodayGlanceCard({
  todayWorkPaise = 0,
  todayCollectionsPaise = 0,
}: {
  todayWorkPaise?: number;
  todayCollectionsPaise?: number;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 shadow-sm">
      <h2 className="text-base font-bold text-[#14251C] pb-2">
        Today’s Operational Glance
      </h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="p-3 rounded-xl bg-[#F7F9F8] border border-[#E2E8E5]">
          <span className="text-xs text-[#64748B]">Work Value</span>
          <span className="text-base font-bold block mt-1 tabular-nums">
            {formatInr(todayWorkPaise)}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
          <span className="text-xs text-emerald-800">Collections</span>
          <span className="text-base font-bold text-[#15803D] block mt-1 tabular-nums">
            {formatInr(todayCollectionsPaise)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function RecentActivityTable({
  items = [],
}: {
  items: RecentActivityItem[];
}) {
  return <CompactRecentActivity items={items} />;
}
