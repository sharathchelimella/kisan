import React from "react";
import { Link } from "react-router-dom";
import {
  FileText,
  User,
  MapPin,
  Calendar,
  Tractor,
  Layers,
  IndianRupee,
  CheckCircle2,
  ExternalLink,
  History,
  Wrench,
  Hash,
} from "lucide-react";
import type { SelectedWorkOption } from "../../services/payments";

export interface LiveBillDetailsProps {
  work: SelectedWorkOption | null;
  farmerOverallPendingPaise?: number;
}

export function LiveBillDetails({
  work,
  farmerOverallPendingPaise,
}: LiveBillDetailsProps) {
  if (!work) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-5 text-center text-gray-500">
        <FileText className="w-7 h-7 text-gray-300 mx-auto mb-2" />
        <p className="text-xs sm:text-sm font-medium">
          Select a farmer and work service to view payment details.
        </p>
      </div>
    );
  }

  const totalAmount = Math.round(work.totalPaise / 100).toLocaleString("en-IN");
  const paidAmount = Math.round(work.paidPaise / 100).toLocaleString("en-IN");
  const dueAmount = Math.round(work.duePaise / 100).toLocaleString("en-IN");
  const overallPending = Math.round(
    (farmerOverallPendingPaise ?? work.invoice.duePaise) / 100,
  ).toLocaleString("en-IN");

  const statusLabel =
    work.duePaise === 0
      ? "Paid"
      : work.paidPaise > 0
        ? "Partially Paid"
        : "Unpaid";

  const isPaid = work.duePaise === 0;
  const isPartial = !isPaid && work.paidPaise > 0;
  const previousPayments = work.previousPayments ?? [];

  return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4 sm:p-5 space-y-3">
      {/* Header with Invoice # & Status Badge */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[#E8F8EC] text-[#16812F] flex items-center justify-center shrink-0">
            <FileText className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
          </div>
          <h3 className="font-bold text-xs sm:text-sm text-gray-900 tracking-tight tabular-nums leading-snug">
            Work &amp; Bill Details –{" "}
            <span className="whitespace-nowrap">#{work.invoiceNumber}</span>
          </h3>
        </div>

        <span
          className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 ${
            isPaid
              ? "bg-[#E0F5E1] text-[#15803D]"
              : isPartial
                ? "bg-[#FFF2D5] text-[#B45309]"
                : "bg-[#FDE8E7] text-[#B91C1C]"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      {/* Selected Work & Invoice Rows */}
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <User className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Farmer</span>
          </div>
          <span className="font-semibold text-gray-900">{work.farmerName}</span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <MapPin className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Village</span>
          </div>
          <span className="font-medium text-gray-800">{work.village || "—"}</span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <Calendar className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Work Date</span>
          </div>
          <span className="font-medium text-gray-800 tabular-nums">
            {work.formattedDate}
          </span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <Hash className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Work Reference</span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-gray-700">
            {work.jobId || work.invoiceId}
          </span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <Tractor className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Tractor</span>
          </div>
          <span className="font-medium text-gray-800 text-right">
            {work.tractorName || work.machineryLabel}
          </span>
        </div>

        {work.implementName && (
          <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
            <div className="flex items-center gap-1.5 text-gray-500 font-medium">
              <Wrench className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
              <span>Implement</span>
            </div>
            <span className="font-medium text-gray-800 text-right">
              {work.implementName}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <FileText className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Work Type</span>
          </div>
          <span className="font-semibold text-[#075C2D] text-right">
            {work.serviceName}
          </span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <Layers className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Quantity &amp; Rate</span>
          </div>
          <span className="font-medium text-gray-800 tabular-nums text-right">
            {work.quantityLabel}
            {work.rateLabel ? ` · ${work.rateLabel}` : ""}
          </span>
        </div>

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <IndianRupee className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            <span>Selected Work Amount</span>
          </div>
          <span className="font-bold text-gray-900 tabular-nums">
            ₹ {totalAmount}
          </span>
        </div>

        {(work.invoice.adjustmentPaise ?? 0) > 0 && (
          <div className="flex items-center justify-between py-0.5 border-b border-gray-50 text-emerald-700">
            <span className="font-medium">Invoice Credit Adjustment</span>
            <span className="font-semibold tabular-nums">
              − ₹ {Math.round((work.invoice.adjustmentPaise ?? 0) / 100).toLocaleString("en-IN")}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between py-0.5 border-b border-gray-50">
          <div className="flex items-center gap-1.5 text-gray-500 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
            <span>Amount Paid</span>
          </div>
          <span className="font-bold text-[#15803D] tabular-nums">
            ₹ {paidAmount}
          </span>
        </div>

        {/* Selected Work Pending Banner */}
        <div className="mt-2 bg-[#FDE7E7] border border-[#FBCFE8]/40 rounded-lg p-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[#B91C1C] font-bold text-xs sm:text-sm">
            <IndianRupee className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>Selected Work Pending</span>
          </div>
          <span className="text-base sm:text-lg font-extrabold text-[#B91C1C] tabular-nums">
            ₹ {dueAmount}
          </span>
        </div>

        {/* Farmer's Overall Outstanding Balance */}
        <div className="bg-[#F8FAF9] border border-gray-200/80 rounded-lg px-2.5 py-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-gray-700">
            Farmer&apos;s Overall Outstanding Balance
          </span>
          <span className="font-bold text-gray-900 tabular-nums">
            ₹ {overallPending}
          </span>
        </div>
      </div>

      {/* Previous Payments for This Work */}
      <div className="pt-2 border-t border-gray-100 space-y-1.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#16812F]" aria-hidden="true" />
            <span>Previous Payments for This Work</span>
          </h4>
          {previousPayments.length > 0 && (
            <span className="text-[11px] font-semibold text-gray-500">
              {previousPayments.length}{" "}
              {previousPayments.length === 1 ? "payment" : "payments"}
            </span>
          )}
        </div>

        {previousPayments.length === 0 ? (
          <p className="text-[11px] text-gray-500 bg-gray-50/80 rounded-lg px-3 py-2 border border-gray-100">
            No payments recorded for this work.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full text-left border-collapse text-[11px] tabular-nums">
              <thead>
                <tr className="bg-[#E8F5E5] text-[#17251C] font-semibold">
                  <th className="py-1.5 px-2">Date</th>
                  <th className="py-1.5 px-2">Method</th>
                  <th className="py-1.5 px-2 text-right">Amount Paid</th>
                  <th className="py-1.5 px-2 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {previousPayments.map((p, idx) => (
                  <tr key={`${p.receiptId}-${idx}`} className="bg-white">
                    <td className="py-1.5 px-2 text-gray-700 whitespace-nowrap">
                      {p.paymentDate}
                    </td>
                    <td className="py-1.5 px-2 text-gray-700 font-medium">
                      {p.method}
                      {p.status === "REVERSED" && (
                        <span className="ml-1 px-1 py-0.5 rounded bg-red-100 text-red-700 text-[9px] font-bold">
                          REV
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-semibold ${
                        p.status === "REVERSED"
                          ? "line-through text-gray-400"
                          : "text-[#15803D]"
                      }`}
                    >
                      ₹ {Math.round(p.amountPaise / 100).toLocaleString("en-IN")}
                    </td>
                    <td className="py-1.5 px-2 text-right font-semibold text-gray-900">
                      ₹ {Math.round(p.balanceAfterPaise / 100).toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Full Invoice Link */}
      <div className="pt-1 text-right">
        <Link
          to={`/invoices/${work.invoiceId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#16812F] hover:text-[#075C2D] transition-colors"
        >
          <span>View Full Invoice</span>
          <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
