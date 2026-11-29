import { Users } from "lucide-react";

export interface FarmerKpiSummaryProps {
  totalFarmers: number;
}

export function formatFarmerCurrency(paise: number): string {
  const rupees = Math.round(paise / 100);
  return "₹ " + new Intl.NumberFormat("en-IN").format(rupees);
}

export function FarmerKpiCards({ totalFarmers }: FarmerKpiSummaryProps) {
  return (
    <div
      className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl border bg-[#E8F5E5] border-[#D4ECD2] w-fit self-start sm:self-auto shrink-0 shadow-none"
      aria-label="Farmers summary"
    >
      <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#D4EFDF] text-[#064B35] flex items-center justify-center flex-shrink-0 shadow-none">
        <Users size={18} strokeWidth={2.2} aria-hidden="true" />
      </div>

      <div className="min-w-0">
        <span className="text-xs font-medium text-[#647067] block leading-tight whitespace-nowrap">
          Total Farmers
        </span>
        <p className="text-lg md:text-xl font-bold text-[#17251C] tracking-tight mt-0.5 leading-tight tabular-nums">
          {new Intl.NumberFormat("en-IN").format(totalFarmers)}
        </p>
      </div>
    </div>
  );
}
