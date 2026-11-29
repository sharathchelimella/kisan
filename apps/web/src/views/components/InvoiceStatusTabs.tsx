import React from "react";
import type { InvoiceTab, InvoiceTabCounts } from "../../services/invoices";

export interface InvoiceStatusTabsProps {
  activeTab: InvoiceTab;
  onTabChange: (tab: InvoiceTab) => void;
  counts: InvoiceTabCounts;
}

export function InvoiceStatusTabs({
  activeTab,
  onTabChange,
  counts,
}: InvoiceStatusTabsProps) {
  const tabs: { key: InvoiceTab; label: string; count: number }[] = [
    { key: "ALL", label: "All Bills", count: counts.all },
    { key: "PAID", label: "Paid", count: counts.paid },
    { key: "PENDING", label: "Pending", count: counts.pending },
    { key: "PARTIAL", label: "Partially Paid", count: counts.partial },
  ];

  return (
    <div className="flex items-center justify-between border-b border-gray-200/80 mb-4 pb-0">
      {/* Horizontal Status Tabs */}
      <div className="flex items-center gap-6 overflow-x-auto custom-scrollbar">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => onTabChange(tab.key)}
              className={`pb-2.5 text-xs sm:text-sm transition-colors whitespace-nowrap cursor-pointer relative ${
                isActive
                  ? "text-[#087A32] font-bold border-b-2 border-[#087A32]"
                  : "text-gray-600 hover:text-gray-900 font-medium"
              }`}
            >
              <span>{tab.label}</span>{" "}
              <span className={`tabular-nums ${isActive ? "text-[#087A32]" : "text-gray-500"}`}>
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>

      <div className="pb-2">
        <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl whitespace-nowrap">
          Bills auto-generate on completed work
        </span>
      </div>
    </div>
  );
}
