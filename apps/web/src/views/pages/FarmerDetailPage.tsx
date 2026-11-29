import { Fragment, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Phone,
  MapPin,
  Calendar,
  Pencil,
  Tractor,
  WalletCards,
  FileText,
  Clock,
  CheckCircle2,
  Printer,
  Download,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import type { Farmer, FarmerStatement } from "@kisan/contracts";
import { formatDurationLabel, formatTime12h } from "@kisan/domain";
import { farmersClient } from "../../services/farmers";
import { subscribeDataSync } from "../../services/sync";
import { formatFarmerCurrency } from "../components/FarmerKpiCards";
import { FarmerModal } from "../components/FarmerModal";
import { Loading } from "../components/ui";

export function FarmerDetailPage() {
  const { id = "" } = useParams();

  const [statement, setStatement] = useState<FarmerStatement | null>(null);
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [expandedWorkIds, setExpandedWorkIds] = useState<Record<string, boolean>>({});

  function toggleWorkExpand(jobId: string) {
    setExpandedWorkIds((prev) => ({ ...prev, [jobId]: !prev[jobId] }));
  }

  useEffect(() => {
    let active = true;
    const load = () => {
      setLoading(true);
      setError(false);
      if (farmersClient.statement) {
        farmersClient
          .statement(id)
          .then((stmt) => {
            if (!active) return;
            setStatement(stmt);
            setFarmer(stmt.farmer);
            setLoading(false);
          })
          .catch(() => {
            if (!active) return;
            setError(true);
            setLoading(false);
          });
      } else {
        farmersClient
          .get(id)
          .then((data) => {
            if (!active) return;
            setFarmer(data);
            setLoading(false);
          })
          .catch(() => {
            if (!active) return;
            setError(true);
            setLoading(false);
          });
      }
    };
    load();
    const unsub = subscribeDataSync(
      ["farmers", "jobs", "invoices", "payments"],
      load,
    );
    return () => {
      active = false;
      unsub();
    };
  }, [id]);

  async function handleDownloadPdf() {
    if (!farmer) return;
    if (farmersClient.statementPdf) {
      try {
        const blob = await farmersClient.statementPdf(farmer.id);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `farmer-statement-${farmer.id}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        return;
      } catch {
        // Fallback to browser print statement if PDF endpoint is unavailable in DEMO mode
      }
    }
    window.print();
  }

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center">
        <Loading />
      </div>
    );
  }

  if (error || !farmer) {
    return (
      <div className="space-y-4">
        <Link
          to="/farmers"
          className="inline-flex items-center gap-1.5 text-xs text-[#15803D] font-semibold hover:underline"
        >
          <ArrowLeft size={14} />
          <span>Back to Farmers</span>
        </Link>
        <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm">
          Farmer record unavailable or not found.
        </div>
      </div>
    );
  }

  const initial = farmer.name ? farmer.name[0].toUpperCase() : "F";
  const worksCount = statement?.kpis.completedWorks ?? farmer.totalWorks ?? 0;
  const totalAmount = statement?.kpis.totalAmountPaise ?? farmer.totalAmountPaise ?? 0;
  const totalPaid = statement?.kpis.totalPaidPaise ?? farmer.paidAmountPaise ?? 0;
  const pendingAmount = statement?.kpis.pendingAmountPaise ?? farmer.pendingAmountPaise ?? 0;
  const works = statement?.works ?? [];
  const payments = statement?.payments ?? [];
  const ledger = statement?.ledger ?? [];
  const summary = statement?.summary ?? {
    totalBilledPaise: totalAmount,
    totalAdjustmentsPaise: 0,
    totalPaidPaise: totalPaid,
    pendingAmountPaise: pendingAmount,
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      {/* Back button */}
      <div className="print:hidden">
        <Link
          to="/farmers"
          className="inline-flex items-center gap-1.5 text-xs text-[#15803D] font-bold hover:underline"
        >
          <ArrowLeft size={15} />
          <span>Back to Farmers Directory</span>
        </Link>
      </div>

      {/* Profile Header Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 md:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-[#D5EED9] text-[#064B35] font-bold text-2xl md:text-3xl flex items-center justify-center flex-shrink-0 shadow-sm">
            {initial}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl md:text-2xl font-bold text-[#17251C]">
                {farmer.name}
              </h1>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-gray-100 text-[#647067] font-semibold">
                {farmer.id}
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E4F6E4] text-[#15803D]">
                {farmer.archivedAt ? "Archived" : "Active Farmer"}
              </span>
            </div>

            <div className="flex items-center gap-4 mt-1.5 text-xs text-[#647067] flex-wrap">
              <span className="flex items-center gap-1">
                <Phone size={13} className="text-[#15803D]" aria-hidden="true" />
                {farmer.mobile ? (
                  <a
                    href={`tel:${farmer.mobile.replace(/\s+/g, "")}`}
                    className="hover:underline font-medium text-[#17251C] tabular-nums"
                  >
                    {farmer.mobile}
                  </a>
                ) : (
                  <span>Not provided</span>
                )}
              </span>
              <span className="flex items-center gap-1">
                <MapPin size={13} className="text-[#15803D]" aria-hidden="true" />
                <span>{farmer.village}</span>
              </span>
              <span className="flex items-center gap-1">
                <Calendar size={13} className="text-[#647067]" aria-hidden="true" />
                <span>
                  Member since{" "}
                  {farmer.createdAt ? farmer.createdAt.slice(0, 10) : "Jan 2025"}
                </span>
              </span>
            </div>
            {farmer.notes && (
              <p className="text-xs text-[#647067] mt-1.5">{farmer.notes}</p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap print:hidden">
          <button
            type="button"
            onClick={() => setIsEditModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E2E8E5] text-[#17251C] hover:bg-gray-50 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Pencil size={14} className="text-[#647067]" aria-hidden="true" />
            <span>Edit Profile</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E2E8E5] text-[#17251C] hover:bg-gray-50 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Printer size={14} className="text-[#647067]" aria-hidden="true" />
            <span>Print Statement</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E2E8E5] text-[#17251C] hover:bg-gray-50 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Download size={14} className="text-[#15803D]" aria-hidden="true" />
            <span>Download PDF</span>
          </button>
          <Link
            to={`/jobs/new?farmerId=${encodeURIComponent(farmer.id)}`}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#087A32] hover:bg-[#066127] text-white rounded-xl text-xs font-semibold shadow-sm transition-colors no-underline cursor-pointer"
          >
            <Tractor size={15} aria-hidden="true" />
            <span>Add Work</span>
          </Link>
          <Link
            to={`/payments?farmerId=${encodeURIComponent(farmer.id)}`}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#064B35] rounded-xl text-xs font-semibold border border-emerald-200 transition-colors no-underline cursor-pointer"
          >
            <WalletCards size={15} aria-hidden="true" />
            <span>Collect Payment</span>
          </Link>
        </div>
      </div>

      {/* 4 Simplified Financial Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#647067]">
            <Tractor size={15} className="text-blue-600" aria-hidden="true" />
            <span>Completed Works</span>
          </div>
          <p className="text-2xl font-bold text-[#17251C] mt-2 tabular-nums">
            {worksCount}
          </p>
          <span className="text-[11px] text-[#647067]">
            Total recorded &amp; billed jobs
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#647067]">
            <FileText size={15} className="text-emerald-600" aria-hidden="true" />
            <span>Total Amount</span>
          </div>
          <p className="text-2xl font-bold text-[#17251C] mt-2 font-mono tabular-nums">
            {formatFarmerCurrency(totalAmount)}
          </p>
          <span className="text-[11px] text-emerald-600 font-semibold">
            {summary.totalAdjustmentsPaise > 0
              ? `After ${formatFarmerCurrency(summary.totalAdjustmentsPaise)} adjustment`
              : `Across ${worksCount} completed works`}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#647067]">
            <CheckCircle2 size={15} className="text-emerald-600" aria-hidden="true" />
            <span>Total Paid</span>
          </div>
          <p className="text-2xl font-bold text-[#15803D] mt-2 font-mono tabular-nums">
            {formatFarmerCurrency(totalPaid)}
          </p>
          <span className="text-[11px] text-[#647067] tabular-nums">
            {totalAmount > 0 ? Math.round((totalPaid / totalAmount) * 100) : 0}% collected
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E2E8E5] shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#647067]">
            <Clock size={15} className="text-red-500" aria-hidden="true" />
            <span>Pending Amount</span>
          </div>
          <p className="text-2xl font-bold text-red-600 mt-2 font-mono tabular-nums">
            {formatFarmerCurrency(pendingAmount)}
          </p>
          <span className="text-[11px] text-red-500 font-semibold">
            {pendingAmount > 0 ? "Outstanding balance due" : "Fully settled"}
          </span>
        </div>
      </div>

      {/* Section 1: Chronological Account Statement (Digital Khata Ledger) */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E2E8E5] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#17251C]">
              Chronological Account Statement (Khata)
            </h2>
            <p className="text-xs text-[#647067]">
              Complete running ledger of billed work, payments, adjustments, and reversals
            </p>
          </div>
          <span className="text-xs font-semibold text-[#064B35] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full tabular-nums">
            Closing Balance: {formatFarmerCurrency(pendingAmount)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#E5F3E7] text-[#17251C] font-semibold border-b border-[#E2E8E5]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Particulars</th>
                <th className="py-3 px-4 text-right">Billed (Dr)</th>
                <th className="py-3 px-4 text-right">Credit / Paid (Cr)</th>
                <th className="py-3 px-4 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECE9]">
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#647067]">
                    No account transactions recorded yet.
                  </td>
                </tr>
              ) : (
                ledger.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F5FAF5] transition-colors">
                    <td className="py-2.5 px-4 text-[#647067] tabular-nums whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#17251C] whitespace-nowrap">
                      {row.reference}
                    </td>
                    <td className="py-2.5 px-4 text-[#17251C]">
                      {row.description}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#17251C]">
                      {row.debitPaise > 0 ? formatFarmerCurrency(row.debitPaise) : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#15803D] font-semibold">
                      {row.creditPaise > 0 ? formatFarmerCurrency(row.creditPaise) : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#17251C]">
                      {formatFarmerCurrency(row.runningBalancePaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {ledger.length > 0 && (
              <tfoot>
                <tr className="bg-[#F4F9F5] border-t-2 border-[#D4ECD2] font-bold text-[#17251C]">
                  <td colSpan={3} className="py-3 px-4">
                    Final Financial Summary (Billed {formatFarmerCurrency(summary.totalBilledPaise)} − Paid {formatFarmerCurrency(summary.totalPaidPaise)}{summary.totalAdjustmentsPaise > 0 ? ` − Adj ${formatFarmerCurrency(summary.totalAdjustmentsPaise)}` : ""})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatFarmerCurrency(summary.totalBilledPaise)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                    {formatFarmerCurrency(summary.totalPaidPaise)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                    {formatFarmerCurrency(summary.pendingAmountPaise)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Section 2: Completed Work History & Auto-Generated Invoices */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E2E8E5]">
          <h2 className="text-sm font-bold text-[#17251C]">
            Completed Works &amp; Auto-Generated Bills
          </h2>
          <p className="text-xs text-[#647067]">
            Every completed work automatically generates a matching invoice and updates the farmer account
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#E5F3E7] text-[#17251C] font-semibold border-b border-[#E2E8E5]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Work &amp; Equipment</th>
                <th className="py-3 px-4">Qty / Rate</th>
                <th className="py-3 px-4">Bill #</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center print:hidden">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECE9]">
              {works.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#647067]">
                    No completed works recorded for this farmer yet.
                  </td>
                </tr>
              ) : (
                works.map((w) => {
                  const workPayments = w.payments ?? [];
                  const isExpanded = Boolean(expandedWorkIds[w.jobId]);
                  return (
                    <Fragment key={w.jobId}>
                      <tr className="hover:bg-[#F5FAF5] transition-colors">
                        <td className="py-3 px-4 text-[#647067] tabular-nums whitespace-nowrap">
                          {w.workDate}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#17251C]">{w.services.join(" + ")}</p>
                          {w.equipmentNames.length > 0 && (
                            <p className="text-[11px] text-[#647067]">
                              {w.equipmentNames.join(", ")}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#647067] tabular-nums">
                          {w.linesSummary.map((l, idx) => (
                            <span key={l.lineId ?? idx} className="block">
                              {l.unit === "HOUR" && l.totalMinutes
                                ? `${formatDurationLabel(l.totalMinutes)} (${l.quantity} Hrs)`
                                : `${l.quantity} ${l.unit}`}{" "}
                              @ {formatFarmerCurrency(l.ratePaise)}
                              {l.unit === "HOUR" && l.startTime && l.endTime && (
                                <span className="block text-[11px] text-[#55635A]">
                                  {formatTime12h(l.startTime)} – {formatTime12h(l.endTime)}
                                  {l.endsNextDay ? " (Next Day)" : ""}
                                </span>
                              )}
                            </span>
                          ))}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#17251C] whitespace-nowrap">
                          {w.invoiceNumber ?? "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-[#17251C] font-mono tabular-nums">
                          {formatFarmerCurrency(w.totalPaise)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-[#15803D] font-mono tabular-nums">
                          {formatFarmerCurrency(w.paidPaise)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold font-mono tabular-nums">
                          <span className={w.duePaise > 0 ? "text-[#B91C1C]" : "text-[#15803D]"}>
                            {formatFarmerCurrency(w.duePaise)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              w.status === "PAID"
                                ? "bg-[#E4F6E4] text-[#15803D]"
                                : w.status === "PARTIAL"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-[#FDE8E7] text-[#B91C1C]"
                            }`}
                          >
                            {w.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center print:hidden whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleWorkExpand(w.jobId)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 rounded-md border border-[#D4E2D8] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#17251C] hover:bg-[#EAF6EB]"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-3 h-3" aria-hidden="true" />
                              )}
                              Payments ({workPayments.length})
                            </button>
                            {w.invoiceId && (
                              <Link
                                to={`/invoices/${encodeURIComponent(w.invoiceId)}`}
                                className="text-xs text-[#15803D] hover:underline font-semibold"
                              >
                                Bill
                              </Link>
                            )}
                            <Link
                              to={`/jobs/${encodeURIComponent(w.jobId)}`}
                              className="text-xs text-[#647067] hover:underline font-semibold"
                            >
                              Work
                            </Link>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#F8FBF8] print:hidden">
                          <td colSpan={9} className="px-5 py-3.5">
                            <div className="space-y-3">
                              {w.linesSummary.some((l) => l.paidPaise !== undefined) && (
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#55635A] mb-1.5">
                                    Service-Level Balance Breakdown
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {w.linesSummary.map((line, lIdx) => {
                                      const lineStatus =
                                        line.status ??
                                        ((line.duePaise ?? 0) === 0 && line.totalPaise > 0
                                          ? "PAID"
                                          : (line.paidPaise ?? 0) > 0
                                            ? "PARTIAL"
                                            : "UNPAID");
                                      return (
                                        <div
                                          key={line.lineId ?? lIdx}
                                          className="rounded-lg border border-[#DDE7E0] bg-white px-3 py-2 flex items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <p className="text-xs font-bold text-[#17251C] truncate">
                                              {line.serviceName}
                                            </p>
                                            <p className="text-[11px] text-[#647067]">
                                              Total {formatFarmerCurrency(line.totalPaise)} • Paid{" "}
                                              {formatFarmerCurrency(line.paidPaise ?? 0)}
                                            </p>
                                          </div>
                                          <div className="text-right shrink-0">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                lineStatus === "PAID"
                                                  ? "bg-[#E4F6E4] text-[#15803D]"
                                                  : lineStatus === "PARTIAL"
                                                    ? "bg-amber-100 text-amber-800"
                                                    : "bg-[#FDE8E7] text-[#B91C1C]"
                                              }`}
                                            >
                                              {lineStatus}
                                            </span>
                                            {(line.duePaise ?? 0) > 0 && (
                                              <p className="text-[11px] font-mono font-bold text-[#B91C1C] mt-0.5">
                                                Due {formatFarmerCurrency(line.duePaise ?? 0)}
                                              </p>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#55635A]">
                                    Payment History for This Work
                                  </p>
                                  {w.invoiceId && w.duePaise > 0 && (
                                    <Link
                                      to={`/payments?invoiceId=${encodeURIComponent(w.invoiceId)}`}
                                      className="text-xs font-bold text-[#15803D] hover:underline"
                                    >
                                      Collect Payment →
                                    </Link>
                                  )}
                                </div>
                                {workPayments.length === 0 ? (
                                  <p className="text-xs text-[#647067] italic py-2 px-3 rounded-lg border border-dashed border-[#D4E2D8] bg-white">
                                    No payments recorded for this work.
                                  </p>
                                ) : (
                                  <div className="overflow-x-auto rounded-lg border border-[#DDE7E0] bg-white">
                                    <table className="w-full text-left text-xs border-collapse">
                                      <thead>
                                        <tr className="bg-[#EEF6EF] text-[#334139] border-b border-[#DDE7E0]">
                                          <th className="py-2 px-3 font-semibold">Date</th>
                                          <th className="py-2 px-3 font-semibold">Method</th>
                                          <th className="py-2 px-3 font-semibold">Service</th>
                                          <th className="py-2 px-3 font-semibold text-right">Amount Paid</th>
                                          <th className="py-2 px-3 font-semibold text-right">Balance After</th>
                                          <th className="py-2 px-3 font-semibold text-center">Status</th>
                                          <th className="py-2 px-3 font-semibold text-right">Receipt</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-[#EEF2EF]">
                                        {workPayments.map((p) => (
                                          <tr
                                            key={`${p.receiptId}-${p.lineId ?? "bill"}`}
                                            className={p.status === "REVERSED" ? "opacity-60" : ""}
                                          >
                                            <td className="py-2 px-3 tabular-nums text-[#4E5A52]">
                                              {p.paymentDate}
                                            </td>
                                            <td className="py-2 px-3 font-semibold text-[#17251C]">
                                              {p.method}
                                            </td>
                                            <td className="py-2 px-3 text-[#4E5A52]">
                                              {p.serviceName ?? w.services.join(" + ")}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono font-bold text-[#15803D] tabular-nums">
                                              {formatFarmerCurrency(p.amountPaise)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono font-semibold text-[#17251C] tabular-nums">
                                              {formatFarmerCurrency(p.balanceAfterPaise)}
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                              <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                  p.status === "POSTED"
                                                    ? "bg-[#E4F6E4] text-[#15803D]"
                                                    : "bg-gray-100 text-gray-600"
                                                }`}
                                              >
                                                {p.status}
                                              </span>
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              <Link
                                                to={`/payments/${encodeURIComponent(p.receiptId)}`}
                                                className="text-xs font-semibold text-[#15803D] hover:underline"
                                              >
                                                {p.reference ?? "View"}
                                              </Link>
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Individual Full & Partial Payments */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E2E8E5]">
          <h2 className="text-sm font-bold text-[#17251C]">
            Individual Payments &amp; Allocations
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#E5F3E7] text-[#17251C] font-semibold border-b border-[#E2E8E5]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Allocated Bills</th>
                <th className="py-3 px-4 text-right">Amount Paid</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECE9]">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#647067]">
                    No payments recorded for this farmer yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F5FAF5] transition-colors">
                    <td className="py-3 px-4 text-[#647067] tabular-nums whitespace-nowrap">
                      {p.paymentDate}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#17251C]">
                      <Link
                        to={`/payments/${encodeURIComponent(p.id)}`}
                        className="hover:text-[#15803D] hover:underline"
                      >
                        {p.reference || p.id}
                      </Link>
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#17251C]">
                      {p.method}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#647067]">
                      {p.allocations && p.allocations.length > 0 ? (
                        <div className="space-y-0.5">
                          {p.allocations.map((a) => (
                            <div key={a.invoiceId} className="font-mono">
                              {a.invoiceNumber ?? a.invoiceId}:{" "}
                              {formatFarmerCurrency(a.amountPaise)}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="font-mono">{p.invoiceNumber || p.invoiceId || "—"}</span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold font-mono tabular-nums ${
                        p.status === "REVERSED"
                          ? "line-through text-gray-400"
                          : "text-[#15803D]"
                      }`}
                    >
                      {formatFarmerCurrency(p.amountPaise)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          p.status === "REVERSED"
                            ? "bg-gray-100 text-gray-600"
                            : "bg-[#E4F6E4] text-[#15803D]"
                        }`}
                      >
                        {p.status}
                      </span>
                      {p.reversalReason && (
                        <span className="block text-[10px] text-red-600 mt-0.5">
                          {p.reversalReason}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Farmer Modal */}
      {isEditModalOpen && (
        <FarmerModal
          farmer={farmer}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={(updated) => setFarmer(updated)}
        />
      )}
    </div>
  );
}
