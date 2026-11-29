import { useId } from "react";
import { Clock } from "lucide-react";
import { parseTime12hParts, toTime24h } from "@kisan/domain";

export interface TimePickerFieldProps {
  id?: string;
  label: string;
  required?: boolean;
  value: string; // "HH:mm" or ""
  onChange: (next24h: string) => void;
  disabled?: boolean;
  helperText?: string;
}

const HOURS_12 = [
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
];

const MINUTES_60 = Array.from({ length: 60 }, (_, idx) =>
  String(idx).padStart(2, "0"),
);

export function TimePickerField({
  id,
  label,
  required = false,
  value,
  onChange,
  disabled = false,
  helperText,
}: TimePickerFieldProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const parts = parseTime12hParts(value);

  function commit(hour: string, minute: string, period: "AM" | "PM") {
    if (!hour) {
      onChange("");
      return;
    }
    const resolvedMinute = minute || "00";
    onChange(toTime24h(Number(hour), Number(resolvedMinute), period));
  }

  return (
    <div>
      <label
        htmlFor={baseId}
        className="block text-xs sm:text-sm font-semibold text-gray-800 mb-1.5"
      >
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1.5 bg-white border rounded-xl transition-colors ${
          disabled
            ? "bg-gray-100 border-gray-300 opacity-60 cursor-not-allowed"
            : "border-gray-300 focus-within:border-[#16812F] focus-within:ring-2 focus-within:ring-green-100"
        }`}
      >
        <Clock
          className="w-4 h-4 text-[#16812F] shrink-0 mr-0.5"
          aria-hidden="true"
        />

        <select
          id={baseId}
          aria-label={`${label} Hour`}
          disabled={disabled}
          value={parts.hour}
          onChange={(e) => commit(e.target.value, parts.minute || "00", parts.period)}
          className="py-1 px-1.5 rounded-lg bg-gray-50 border border-gray-200 text-sm font-semibold text-gray-900 tabular-nums focus-visible:outline-none focus-visible:border-[#16812F] cursor-pointer"
        >
          <option value="">Hr</option>
          {HOURS_12.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>

        <span className="text-gray-500 font-bold text-sm" aria-hidden="true">
          :
        </span>

        <select
          aria-label={`${label} Minute`}
          disabled={disabled}
          value={parts.minute}
          onChange={(e) => commit(parts.hour || "09", e.target.value, parts.period)}
          className="py-1 px-1.5 rounded-lg bg-gray-50 border border-gray-200 text-sm font-semibold text-gray-900 tabular-nums focus-visible:outline-none focus-visible:border-[#16812F] cursor-pointer"
        >
          <option value="">Min</option>
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div
          className="ml-auto flex items-center rounded-lg border border-gray-200 overflow-hidden shrink-0"
          role="group"
          aria-label={`${label} AM/PM`}
        >
          {(["AM", "PM"] as const).map((period) => {
            const active = parts.period === period;
            return (
              <button
                key={period}
                type="button"
                disabled={disabled}
                aria-label={`${label} ${period}`}
                aria-pressed={active}
                onClick={() => {
                  if (parts.hour) {
                    commit(parts.hour, parts.minute || "00", period);
                  } else {
                    commit(period === "AM" ? "09" : "02", "00", period);
                  }
                }}
                className={`px-2 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#16812F] text-white"
                    : "bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                {period}
              </button>
            );
          })}
        </div>
      </div>
      {helperText && (
        <p className="mt-1 text-[11px] text-gray-500">{helperText}</p>
      )}
    </div>
  );
}
