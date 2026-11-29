import { useState, useRef, useEffect } from "react";
import { Calendar, ChevronDown, Check } from "lucide-react";

export interface DateRange {
  from: string;
  to: string;
  label: string;
}

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customFrom, setCustomFrom] = useState(value.from);
  const [customTo, setCustomTo] = useState(value.to);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCustomMode(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setCustomMode(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const shiftDays = (days: number) =>
    new Date(Date.UTC(ty, tm - 1, td + days)).toISOString().slice(0, 10);
  const shiftMonthsStart = (monthsBack: number) =>
    new Date(Date.UTC(ty, tm - 1 - monthsBack, 1)).toISOString().slice(0, 10);
  const lastMonthEnd = new Date(Date.UTC(ty, tm - 1, 0)).toISOString().slice(0, 10);

  const presets = [
    { label: "Today", from: todayStr, to: todayStr },
    { label: "Last 7 days", from: shiftDays(-6), to: todayStr },
    { label: "This Month", from: `${todayStr.slice(0, 7)}-01`, to: todayStr },
    { label: "Last Month", from: shiftMonthsStart(1), to: lastMonthEnd },
    { label: "Last 3 Months", from: shiftMonthsStart(2), to: todayStr },
    { label: "Last 6 Months", from: shiftMonthsStart(5), to: todayStr },
    { label: "This Year", from: `${ty}-01-01`, to: todayStr },
  ];

  return (
    <div className="relative inline-block" ref={containerRef}>
      {/* Date Range Selector Pill matching Reference Image */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 md:py-2 rounded-xl bg-white border border-[#E3E8E4] text-xs md:text-sm font-medium text-[#17251C] shadow-xs hover:border-[#15803D]/40 transition-colors cursor-pointer"
        aria-label="Date range period"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Calendar size={15} className="text-[#17251C]" aria-hidden="true" />
        <span className="font-medium">{value.label || `${value.from} – ${value.to}`}</span>
        <ChevronDown size={14} className="text-[#647067]" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-72 bg-white rounded-2xl shadow-xl border border-[#E3E8E4] p-2.5 z-50 animate-scale-in overscroll-contain">
          <p className="text-[11px] font-bold text-[#647067] uppercase tracking-wider px-2 py-1">
            Date Range Period
          </p>

          <div className="space-y-0.5">
            {presets.map((preset) => {
              const isSelected = value.label === preset.label;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onChange(preset);
                    setOpen(false);
                    setCustomMode(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs rounded-xl flex items-center justify-between transition-colors ${
                    isSelected
                      ? "bg-emerald-50 text-[#15803D] font-bold"
                      : "text-[#17251C] hover:bg-gray-50"
                  }`}
                >
                  <span>{preset.label}</span>
                  {isSelected && <Check size={14} className="text-[#15803D]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {/* Custom Date Range Toggle */}
          <div className="pt-2 mt-1 border-t border-[#F1F5F3]">
            {!customMode ? (
              <button
                type="button"
                onClick={() => setCustomMode(true)}
                className="w-full text-left px-3 py-1.5 text-xs text-[#15803D] font-semibold hover:bg-emerald-50 rounded-xl transition-colors"
              >
                + Custom Date Range…
              </button>
            ) : (
              <div className="p-2 space-y-2 bg-[#F8FAF9] rounded-xl border border-[#E3E8E4]">
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    name="fromDate"
                    aria-label="From date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="w-1/2 p-1.5 text-xs rounded-lg border border-[#E3E8E4] bg-white text-[#17251C]"
                  />
                  <span className="text-xs text-[#647067]">to</span>
                  <input
                    type="date"
                    name="toDate"
                    aria-label="To date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="w-1/2 p-1.5 text-xs rounded-lg border border-[#E3E8E4] bg-white text-[#17251C]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      from: customFrom,
                      to: customTo,
                      label: `${customFrom} – ${customTo}`,
                    });
                    setOpen(false);
                    setCustomMode(false);
                  }}
                  className="w-full py-1.5 bg-[#15803D] hover:bg-[#16883D] text-white text-xs font-semibold rounded-lg text-center"
                >
                  Apply Custom Range
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
