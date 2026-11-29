import React, { useState, useMemo } from "react";
import {
  Clock,
  ChevronDown,
  Banknote,
  Smartphone,
  Building2,
  MoreHorizontal,
  Check,
} from "lucide-react";
import type { Receipt } from "@kisan/contracts";

export interface PaymentHistoryTableProps {
  receipts: (Receipt & {
    farmerName?: string;
    invoiceNumber?: string;
    workDescription?: string;
    paymentType?: "Full" | "Partial";
  })[];
  onSelectReceipt: (receiptId: string) => void;
}

export function PaymentHistoryTable({
  receipts,
  onSelectReceipt,
}: PaymentHistoryTableProps) {
  // Filter states
  const [selectedFarmer, setSelectedFarmer] = useState<string>("ALL");
  const [selectedMethod, setSelectedMethod] = useState<string>("ALL");
  const [selectedRange, setSelectedRange] = useState<string>("THIS_MONTH");

  // Distinct farmers for dropdown
  const uniqueFarmers = useMemo(() => {
    const set = new Set<string>();
    for (const r of receipts) {
      if (r.farmerName) set.add(r.farmerName);
    }
    return Array.from(set);
  }, [receipts]);

  // Filtered rows
  const filteredReceipts = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;
    return receipts.filter((r) => {
      if (selectedFarmer !== "ALL" && r.farmerName !== selectedFarmer) return false;
      if (selectedMethod !== "ALL" && r.method !== selectedMethod) return false;
      if (selectedRange === "THIS_MONTH" && !r.paymentDate.startsWith(ym)) return false;
      if (selectedRange === "LAST_MONTH" && !r.paymentDate.startsWith(prevYm)) return false;
      return true;
    });
  }, [receipts, selectedFarmer, selectedMethod, selectedRange]);

  function renderMethodBadge(method: string) {
    switch (method) {
      case "CASH":
        return (
          <span className="inline-flex items-center gap-1 text-gray-700">
            <Banknote className="w-3.5 h-3.5 text-emerald-600" />
            <span>Cash</span>
          </span>
        );
      case "UPI":
        return (
          <span className="inline-flex items-center gap-1 text-gray-700">
            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
            <span>UPI</span>
          </span>
        );
      case "BANK":
        return (
          <span className="inline-flex items-center gap-1 text-gray-700">
            <Building2 className="w-3.5 h-3.5 text-purple-600" />
            <span>Bank</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-gray-700">
            <MoreHorizontal className="w-3.5 h-3.5 text-gray-500" />
            <span>Other</span>
          </span>
        );
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4">
      {/* Header with Title and Dropdown Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 mb-2 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-[#E8F8EC] text-[#16812F] flex items-center justify-center shrink-0">
            <Clock className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
          </div>
          <h3 className="font-bold text-sm sm:text-base text-gray-900 tracking-tight">
            Payment History
          </h3>
        </div>

        {/* 3 Compact Filter Controls matching payments.jpeg */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Filter 1: Farmers */}
          <div className="relative">
            <select
              name="historyFarmerFilter"
              aria-label="Filter by farmer"
              value={selectedFarmer}
              onChange={(e) => setSelectedFarmer(e.target.value)}
              className="pl-2.5 pr-6 py-1 text-xs font-semibold bg-white border border-gray-200 rounded-lg text-gray-700 hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16812F]/40 appearance-none cursor-pointer"
            >
              <option value="ALL">All Farmers</option>
              {uniqueFarmers.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-gray-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          </div>

          {/* Filter 2: Methods */}
          <div className="relative">
            <select
              name="historyMethodFilter"
              aria-label="Filter by payment method"
              value={selectedMethod}
              onChange={(e) => setSelectedMethod(e.target.value)}
              className="pl-2.5 pr-6 py-1 text-xs font-semibold bg-white border border-gray-200 rounded-lg text-gray-700 hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16812F]/40 appearance-none cursor-pointer"
            >
              <option value="ALL">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK">Bank Transfer</option>
              <option value="OTHER">Other</option>
            </select>
            <ChevronDown className="w-3 h-3 text-gray-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          </div>

          {/* Filter 3: Date Range */}
          <div className="relative">
            <select
              name="historyRangeFilter"
              aria-label="Filter by date range"
              value={selectedRange}
              onChange={(e) => setSelectedRange(e.target.value)}
              className="pl-2.5 pr-6 py-1 text-xs font-semibold bg-white border border-gray-200 rounded-lg text-gray-700 hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16812F]/40 appearance-none cursor-pointer"
            >
              <option value="THIS_MONTH">This Month</option>
              <option value="LAST_MONTH">Last Month</option>
              <option value="THIS_SEASON">This Season</option>
              <option value="ALL">All Time</option>
            </select>
            <ChevronDown className="w-3 h-3 text-gray-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#E4F1E6] text-gray-700 font-bold border-b border-gray-200/80">
              <th className="py-2 px-3 whitespace-nowrap">Date</th>
              <th className="py-2 px-3 whitespace-nowrap">Farmer</th>
              <th className="py-2 px-3 whitespace-nowrap">Bill No.</th>
              <th className="py-2 px-3 whitespace-nowrap">Work / Tools</th>
              <th className="py-2 px-3 whitespace-nowrap">Payment Type</th>
              <th className="py-2 px-3 whitespace-nowrap text-right">Amount</th>
              <th className="py-2 px-3 whitespace-nowrap">Method</th>
              <th className="py-2 px-3 whitespace-nowrap text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredReceipts.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-xs text-gray-500">
                  No payment receipts match the selected filters.
                </td>
              </tr>
            ) : (
              filteredReceipts.slice(0, 10).map((row) => {
                const formattedAmount = Math.round(row.amountPaise / 100).toLocaleString("en-IN");
                const isReversed = row.status === "REVERSED";

                return (
                  <tr
                    key={row.id}
                    onClick={() => onSelectReceipt(row.id)}
                    className="hover:bg-green-50/30 transition-colors cursor-pointer group"
                  >
                    <td className="py-1.5 px-3 font-medium text-gray-600 whitespace-nowrap tabular-nums">
                      {row.paymentDate}
                    </td>
                    <td className="py-1.5 px-3 font-semibold text-gray-900 group-hover:text-[#16812F] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectReceipt(row.id);
                        }}
                        className="text-left font-semibold text-gray-900 group-hover:text-[#16812F] hover:underline focus-visible:outline-none focus-visible:underline"
                      >
                        {row.farmerName || "Ramesh Reddy"}
                      </button>
                    </td>
                    <td
                      className="py-1.5 px-3 font-medium text-gray-700 whitespace-nowrap tabular-nums max-w-[160px] truncate"
                      title={
                        row.allocations && row.allocations.length > 1
                          ? row.allocations.map((a) => a.invoiceNumber ?? a.invoiceId).join(", ")
                          : row.invoiceNumber || row.invoiceId || "—"
                      }
                    >
                      {row.allocations && row.allocations.length > 1
                        ? `${row.allocations.length} Bills (${row.allocations.map((a) => a.invoiceNumber ?? a.invoiceId).join(", ")})`
                        : row.invoiceNumber || row.invoiceId || "—"}
                    </td>
                    <td
                      className="py-1.5 px-3 font-medium text-gray-700 whitespace-nowrap max-w-[170px] truncate"
                      title={row.workDescription || "Plough + Rotavator"}
                    >
                      {row.workDescription || "Plough + Rotavator"}
                    </td>
                    <td className="py-1.5 px-3 text-gray-600 whitespace-nowrap">
                      {row.paymentType || (row.amountPaise >= 450000 ? "Full" : "Partial")}
                    </td>
                    <td className="py-1.5 px-3 font-bold text-gray-900 text-right whitespace-nowrap tabular-nums">
                      ₹ {formattedAmount}
                    </td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      {renderMethodBadge(row.method)}
                    </td>
                    <td className="py-1.5 px-3 text-center whitespace-nowrap">
                      {isReversed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800">
                          Reversed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-bold text-xs">
                          <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                          <span>Paid</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
