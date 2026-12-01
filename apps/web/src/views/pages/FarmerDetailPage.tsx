import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Download,
  FileText,
  MapPin,
  Phone,
  Tractor,
  WalletCards,
} from "lucide-react";
import type { FarmerStatement } from "@kisan/contracts";
import {
  farmerWorkRecords,
  filterFarmerWorkRecords,
  formatTime12h,
  summarizeFarmerWorkRecords,
  type FarmerWorkRecord,
} from "@kisan/domain";
import { farmersClient } from "../../services/farmers";
import { subscribeDataSync } from "../../services/sync";
import {
  localizedCurrency,
  localizedDate,
  localizedStandardServiceName,
  localizedWorkBillingDisplay,
} from "../../i18n/format";
import { Loading } from "../components/ui";

const money = localizedCurrency;
const date = localizedDate;

function thumbnail(serviceName: string) {
  const name = serviceName.toLowerCase();
  if (/rotavator|rotary/.test(name)) return "/equipment/rotavator.webp";
  if (/plough|plow/.test(name)) return "/equipment/plough.webp";
  if (/cultivat/.test(name)) return "/equipment/cultivator.webp";
  if (/harrow/.test(name)) return "/equipment/harrow.webp";
  if (/trolley|transport|trailer/.test(name)) return "/equipment/trolley.webp";
  return "/equipment/tractor.webp";
}

function workLocation(record: FarmerWorkRecord, farmerVillage: string) {
  const normalize = (value: string) => value.trim().toLocaleLowerCase();
  const registered = normalize(farmerVillage);
  const workVillage = record.village.trim();
  const field = record.fieldLocation?.trim() ?? "";
  const distinctVillage = workVillage && normalize(workVillage) !== registered;
  const distinctField =
    field &&
    normalize(field) !== registered &&
    normalize(field) !== normalize(workVillage);
  return [distinctVillage ? workVillage : "", distinctField ? field : ""]
    .filter(Boolean)
    .join(" · ");
}

function showOperatingHours(record: FarmerWorkRecord) {
  if (!record.operatingHours) return false;
  if (record.unit.toUpperCase() !== "HOUR") return true;
  const actualMinutes = Math.round(Number(record.operatingHours) * 60);
  const billedMinutes =
    record.totalMinutes ?? Math.round(Number(record.quantity) * 60);
  return actualMinutes !== billedMinutes;
}

function WorkCard({
  record,
  expanded,
  onToggle,
  farmerId,
  farmerVillage,
}: {
  record: FarmerWorkRecord;
  expanded: boolean;
  onToggle: () => void;
  farmerId: string;
  farmerVillage: string;
}) {
  const { t } = useTranslation();
  const badgeClass = {
    PAID: "bg-green-100 text-green-800",
    PARTIAL: "bg-amber-100 text-amber-800",
    UNPAID: "bg-red-100 text-red-800",
    RECONCILIATION: "bg-slate-100 text-slate-700",
    VOID: "bg-slate-100 text-slate-700",
  }[record.status];
  const progress =
    record.totalPaise > 0
      ? Math.min(100, Math.round((record.paidPaise / record.totalPaise) * 100))
      : record.status === "VOID"
        ? 0
        : 100;
  const paymentLink =
    record.invoiceId && record.canCollect
      ? `/payments?farmerId=${encodeURIComponent(farmerId)}&invoiceId=${encodeURIComponent(record.invoiceId)}${record.lineId ? `&lineId=${encodeURIComponent(record.lineId)}` : ""}`
      : "";
  const billing = localizedWorkBillingDisplay(record);
  const location = workLocation(record, farmerVillage);
  const displayOperatingHours = showOperatingHours(record);
  const showTiming =
    record.unit === "HOUR" &&
    (record.startTime ||
      record.endTime ||
      (record.endDate && record.endDate !== record.workDate));

  return (
    <article
      data-testid="farmer-work-card"
      data-billing-unit={record.unit}
      className={`rounded-xl border bg-white shadow-xs transition-colors duration-200 motion-reduce:transition-none ${expanded ? "border-[#96C9A3]" : "border-[#DDE8E0] hover:border-[#AACFB3]"}`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={`work-${record.key.replace(/[^a-zA-Z0-9-]/g, "-")}`}
        onClick={onToggle}
        className="relative grid w-full grid-cols-3 gap-x-3 gap-y-3 p-4 text-left transition-colors duration-200 hover:bg-[#F8FCF8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D] motion-reduce:transition-none md:grid-cols-6 md:gap-x-4 xl:grid-cols-[minmax(205px,1.55fr)_minmax(180px,1.2fr)_repeat(3,minmax(92px,.7fr))_20px] xl:items-center xl:gap-x-3"
      >
        <div className="col-span-3 flex min-w-0 items-center gap-3 pr-5 md:col-span-3 xl:col-span-1 xl:pr-0">
          <img
            src={thumbnail(record.serviceName)}
            alt={t("farmerAccount.representativeMachinery")}
            className="h-14 w-16 flex-none rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 text-sm font-bold leading-snug text-[#17251C] md:text-[15px]">
                {localizedStandardServiceName(record.serviceName)}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badgeClass}`}
              >
                {t(
                  `farmerAccount.${({ PAID: "paid", PARTIAL: "partial", UNPAID: "unpaid", RECONCILIATION: "reconciliation", VOID: "void" } as const)[record.status]}`,
                )}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#647067]">
              {date(record.workDate)}
              {record.invoiceNumber ? ` · ${record.invoiceNumber}` : ""}
            </p>
          </div>
        </div>
        <div className="col-span-3 min-w-0 border-t border-[#EDF2EE] pt-2 text-xs md:col-span-3 md:border-t-0 md:pt-0 xl:col-span-1">
          <span className="block text-[11px] text-[#647067]">
            {billing.quantityLabel} · {billing.rateLabel}
          </span>
          <strong className="mt-1 block break-words text-sm font-bold text-[#17251C] tabular-nums">
            {billing.quantityValue}{" "}
            <span className="font-medium text-[#8A9B8E]">×</span>{" "}
            {money(record.ratePaise)}
            <span className="text-xs font-medium text-[#647067]">
              /{billing.rateUnit}
            </span>
          </strong>
        </div>
        <div className="col-span-1 border-t border-[#EDF2EE] pt-2 text-xs md:col-span-2 xl:col-span-1 xl:border-t-0 xl:pt-0">
          <span className="block text-[11px] text-[#647067]">
            {t("farmerAccount.totalShort")}
          </span>
          <strong className="mt-1 block text-sm font-bold text-[#17251C] tabular-nums md:text-base">
            {money(record.totalPaise)}
          </strong>
        </div>
        <div className="col-span-1 border-t border-[#EDF2EE] pt-2 text-xs md:col-span-2 xl:col-span-1 xl:border-t-0 xl:pt-0">
          <span className="block text-[11px] text-[#647067]">
            {t("farmerAccount.paidShort")}
          </span>
          <strong className="mt-1 block text-sm font-bold text-[#15803D] tabular-nums md:text-base">
            {money(record.paidPaise)}
          </strong>
        </div>
        <div className="col-span-1 border-t border-[#EDF2EE] pt-2 text-xs md:col-span-2 xl:col-span-1 xl:border-t-0 xl:pt-0">
          <span className="block text-[11px] text-[#647067]">
            {t("farmerAccount.pendingShort")}
          </span>
          <strong
            className={`mt-1 block text-sm font-bold tabular-nums md:text-base ${record.pendingPaise === 0 ? "text-[#15803D]" : "text-red-700"}`}
          >
            {record.pendingPaise === null
              ? t("farmerAccount.reconcile")
              : money(record.pendingPaise)}
          </strong>
          <span
            className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#E7F0E8]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label={t("farmerAccount.progressLabel", {
              service: localizedStandardServiceName(record.serviceName),
            })}
            title={t("farmerAccount.progress", { progress })}
          >
            <span
              className="block h-full rounded-full bg-[#16812F]"
              style={{ width: `${progress}%` }}
            />
          </span>
        </div>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`absolute right-4 top-4 text-[#52715D] transition-transform duration-200 motion-reduce:transition-none xl:static xl:col-span-1 ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      <div
        id={`work-${record.key.replace(/[^a-zA-Z0-9-]/g, "-")}`}
        className={`grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 border-t border-[#EDF2EE] px-4 pb-4 pt-3">
            {(location || displayOperatingHours || showTiming) && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                {location && (
                  <div>
                    <span className="text-[#647067]">
                      {t("farmerAccount.workLocation")}
                    </span>
                    <p className="font-semibold mt-1">{location}</p>
                  </div>
                )}
                {displayOperatingHours && (
                  <div>
                    <span className="text-[#647067]">
                      {t("farmerAccount.operatingHours")}
                    </span>
                    <p className="font-semibold mt-1">
                      {t("farmerAccount.operatingHoursValue", {
                        count: record.operatingHours,
                      })}
                    </p>
                  </div>
                )}
                {record.unit === "HOUR" &&
                  (record.startTime || record.endTime) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold tabular-nums">
                      {record.startTime && (
                        <span>
                          <span className="font-normal text-[#647067]">
                            {t("farmerAccount.startTime")}:
                          </span>{" "}
                          {formatTime12h(record.startTime)}
                        </span>
                      )}
                      {record.startTime && record.endTime && (
                        <span className="text-[#8AA08F]" aria-hidden="true">
                          →
                        </span>
                      )}
                      {record.endTime && (
                        <span>
                          <span className="font-normal text-[#647067]">
                            {t("farmerAccount.endTime")}:
                          </span>{" "}
                          {formatTime12h(record.endTime)}
                        </span>
                      )}
                    </div>
                  )}
                {record.unit === "HOUR" &&
                  record.endDate &&
                  record.endDate !== record.workDate && (
                    <div>
                      <span className="text-[#647067]">
                        {t("farmerAccount.endDate")}
                      </span>
                      <p className="font-semibold mt-1">
                        {date(record.endDate)}
                      </p>
                    </div>
                  )}
              </div>
            )}
            {record.notes && (
              <p className="text-xs text-[#55635A] bg-[#F8FBF8] rounded-lg p-3">
                {t("farmerAccount.notes")}: {record.notes}
              </p>
            )}
            {record.status === "RECONCILIATION" && (
              <div
                role="status"
                className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3"
              >
                <p>{t("farmerAccount.reconciliationNotice")}</p>
                {record.unattributedPayments.map((payment, index) => (
                  <p
                    key={`${payment.receiptId}-${index}`}
                    className="mt-1 font-semibold"
                  >
                    {t("farmerAccount.unallocated")}:{" "}
                    {payment.reference || payment.receiptId} ·{" "}
                    {date(payment.paymentDate)} · {money(payment.amountPaise)}
                    {payment.status === "REVERSED"
                      ? ` · ${t("farmerAccount.reversed")}`
                      : ""}
                  </p>
                ))}
              </div>
            )}
            {record.status === "VOID" && (
              <p className="text-xs text-slate-700 bg-slate-100 rounded-lg p-3">
                {t("farmerAccount.voidNotice")}
              </p>
            )}
            <div>
              <h4 className="mb-2 text-xs font-bold text-[#43594B]">
                {t("farmerAccount.paymentsReceived")}
              </h4>
              {record.payments.length === 0 ? (
                <p className="rounded-lg bg-[#F8FBF8] px-3 py-2 text-xs text-[#647067]">
                  {t("farmerAccount.noPayments")}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#E5ECE6]">
                  <table className="w-full min-w-[570px] text-left text-xs">
                    <thead className="bg-[#F0F7F1]">
                      <tr>
                        <th className="px-2.5 py-2">
                          {t("farmerAccount.paymentDate")}
                        </th>
                        <th className="px-2.5 py-2">
                          {t("farmerAccount.receipt")}
                        </th>
                        <th className="px-2.5 py-2">
                          {t("farmerAccount.method")}
                        </th>
                        <th className="px-2.5 py-2 text-right">
                          {t("farmerAccount.allocatedAmount")}
                        </th>
                        <th className="px-2.5 py-2 text-right">
                          {t("farmerAccount.remainingBalance")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {record.payments.map((payment, index) => (
                        <tr
                          key={`${payment.receiptId}-${index}`}
                          className="border-t border-[#EDF2EE]"
                        >
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {date(payment.paymentDate)}
                          </td>
                          <td className="px-2.5 py-2">
                            <Link
                              to={`/payments/${encodeURIComponent(payment.receiptId)}`}
                              className="text-[#15803D] font-semibold"
                            >
                              {payment.reference || payment.receiptId}
                            </Link>
                            {payment.status === "REVERSED" && (
                              <span className="block text-red-700 font-semibold">
                                {t("farmerAccount.reversed")}
                                {payment.reversalReason
                                  ? `: ${payment.reversalReason}`
                                  : ""}
                              </span>
                            )}
                            {payment.note && (
                              <span className="block text-[#647067]">
                                {payment.note}
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2">
                            {t(`farmerAccount.methods.${payment.method}`, {
                              defaultValue: payment.method,
                            })}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold">
                            {money(payment.amountPaise)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {money(payment.balanceAfterPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {(record.invoiceId ||
              (record.pendingPaise !== null &&
                record.pendingPaise > 0 &&
                paymentLink)) && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EDF2EE] pt-3">
                {record.invoiceId && (
                  <Link
                    to={`/invoices/${encodeURIComponent(record.invoiceId)}`}
                    className="px-3 py-2 rounded-lg border border-[#D6E7D9] text-[#115E29] text-xs font-semibold hover:bg-green-50"
                  >
                    <FileText size={13} className="inline mr-1" />
                    {t("farmerAccount.viewInvoice")}
                  </Link>
                )}
                {record.pendingPaise !== null &&
                  record.pendingPaise > 0 &&
                  paymentLink && (
                    <Link
                      to={paymentLink}
                      className="px-3 py-2 rounded-lg bg-[#087A32] text-white text-xs font-semibold hover:bg-[#066127]"
                    >
                      <WalletCards size={13} className="inline mr-1" />
                      {t("farmerAccount.collectPayment")}
                    </Link>
                  )}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function FarmerDetailPage() {
  const { t, i18n } = useTranslation();
  const { id = "" } = useParams();
  const [statement, setStatement] = useState<FarmerStatement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [year, setYear] = useState("");
  const [service, setService] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "pending">("newest");
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const pdfMenuRef = useRef<HTMLDivElement>(null);
  const [pdfError, setPdfError] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!pdfMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!pdfMenuRef.current?.contains(event.target as Node))
        setPdfMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPdfMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pdfMenuOpen]);

  useEffect(() => {
    let active = true;
    const load = () => {
      setLoading(true);
      farmersClient
        .statement?.(id)
        .then((data) => {
          if (!active) return;
          setStatement(data);
          setError(false);
          setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setError(true);
          setLoading(false);
        });
    };
    load();
    const unsubscribe = subscribeDataSync(
      ["farmers", "jobs", "invoices", "payments"],
      load,
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id]);

  const records = useMemo(
    () => (statement ? farmerWorkRecords(statement) : []),
    [statement],
  );
  const years = useMemo(
    () =>
      [...new Set(records.map((record) => record.workDate.slice(0, 4)))]
        .sort()
        .reverse(),
    [records],
  );
  const services = useMemo(
    () => [...new Set(records.map((record) => record.serviceName))].sort(),
    [records],
  );
  const filtered = useMemo(
    () =>
      filterFarmerWorkRecords(records, {
        ...(year && { year }),
        ...(service && { service }),
        ...(status && { status: status as "PAID" | "PARTIAL" | "UNPAID" }),
      }).sort((a, b) =>
        sort === "pending"
          ? (b.pendingPaise ?? -1) - (a.pendingPaise ?? -1) ||
            b.workDate.localeCompare(a.workDate)
          : sort === "oldest"
            ? a.workDate.localeCompare(b.workDate)
            : b.workDate.localeCompare(a.workDate),
      ),
    [records, year, service, status, sort],
  );
  const filteredSummary = useMemo(
    () => summarizeFarmerWorkRecords(filtered),
    [filtered],
  );
  const hasFilters = Boolean(year || service || status);
  const clearFilters = () => {
    setYear("");
    setService("");
    setStatus("");
  };

  async function downloadPdf(scope: "all" | "filtered") {
    if (!statement) return;
    setPdfMenuOpen(false);
    setPdfError("");
    setPdfLoading(true);
    try {
      if (!farmersClient.statementPdf) {
        window.print();
        return;
      }
      const blob = await farmersClient.statementPdf(
        statement.farmer.id,
        scope === "filtered" && hasFilters
          ? { year, service, status }
          : undefined,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `farmer-statement-${statement.farmer.id}${scope === "filtered" && hasFilters ? "-filtered" : ""}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (caught) {
      setPdfError(
        caught instanceof Error ? caught.message : t("farmerAccount.pdfFailed"),
      );
    } finally {
      setPdfLoading(false);
    }
  }

  if (loading)
    return (
      <div
        className="animate-pulse space-y-4"
        role="status"
        aria-label={t("loading")}
      >
        <span className="sr-only">
          <Loading />
        </span>
        <div className="h-24 rounded-xl bg-[#EAF2EB]" />
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-20 rounded-xl bg-[#EAF2EB]" />
          ))}
        </div>
        <div className="h-12 rounded-xl bg-[#EAF2EB]" />
        <div className="h-28 rounded-xl bg-[#EAF2EB]" />
        <div className="h-28 rounded-xl bg-[#EAF2EB]" />
      </div>
    );
  if (error || !statement)
    return (
      <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-red-700">
        {t("farmerAccount.unavailable")}
      </div>
    );
  const farmer = statement.farmer;
  const kpis = statement.kpis;

  return (
    <div className="space-y-4 animate-fade-in pb-8">
      <Link
        to="/farmers"
        className="inline-flex items-center gap-1 text-xs text-[#15803D] font-bold hover:underline"
      >
        <ArrowLeft size={15} />
        {t("farmerAccount.back")}
      </Link>
      <header className="flex flex-col gap-3 rounded-xl border border-[#E2E8E5] bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3 lg:items-center">
          <div className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-[#D5EED9] text-xl font-bold text-[#064B35]">
            {farmer.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-[#17251C] md:text-xl">
                {farmer.name}
              </h1>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-gray-100 text-[#647067]">
                {farmer.id}
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E4F6E4] text-[#15803D]">
                {farmer.archivedAt
                  ? t("farmerAccount.archived")
                  : t("farmerAccount.active")}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#647067]">
              <span className="inline-flex items-center gap-1">
                <Phone size={13} />
                {farmer.mobile || t("farmerAccount.notProvided")}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} />
                {farmer.village}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={13} />
                {t("farmerAccount.memberSince", {
                  date: farmer.createdAt
                    ? date(farmer.createdAt.slice(0, 10), i18n.language)
                    : t("farmerAccount.notRecorded"),
                })}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <div className="relative" ref={pdfMenuRef}>
            <button
              type="button"
              disabled={pdfLoading}
              aria-haspopup="menu"
              aria-expanded={pdfMenuOpen}
              aria-label={t("farmerAccount.downloadPdf")}
              onClick={() => setPdfMenuOpen((open) => !open)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#E2E8E5] bg-white px-3 text-xs font-semibold hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-[#15803D] disabled:opacity-60"
            >
              <Download size={14} className="text-[#15803D]" />
              {pdfLoading
                ? t("farmerAccount.downloading")
                : t("farmerAccount.downloadPdf")}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
            {pdfMenuOpen && (
              <div
                role="menu"
                aria-label={t("farmerAccount.pdfScope")}
                className="absolute right-0 z-20 mt-1 min-w-44 rounded-lg border border-[#DDE8E0] bg-white p-1 shadow-lg"
              >
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => void downloadPdf("all")}
                  className="block w-full rounded-md px-3 py-2 text-left text-xs hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-[#15803D]"
                >
                  {t("farmerAccount.completeAccount")}
                </button>
                <button
                  role="menuitem"
                  type="button"
                  disabled={!hasFilters}
                  onClick={() => void downloadPdf("filtered")}
                  className="block w-full rounded-md px-3 py-2 text-left text-xs hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-[#15803D] disabled:opacity-50"
                >
                  {t("farmerAccount.currentFilters")}
                </button>
              </div>
            )}
          </div>
          <Link
            to={`/jobs/new?farmerId=${encodeURIComponent(farmer.id)}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#087A32] px-3 text-xs font-semibold text-white hover:bg-[#066127]"
          >
            <Tractor size={14} />
            {t("farmerAccount.addWork")}
          </Link>
          <Link
            to={`/payments?farmerId=${encodeURIComponent(farmer.id)}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-[#064B35] hover:bg-emerald-100"
          >
            <WalletCards size={14} />
            {t("farmerAccount.collectPayment")}
          </Link>
        </div>
      </header>
      {pdfError && (
        <p role="alert" className="text-xs text-red-700">
          {pdfError}
        </p>
      )}
      <section
        aria-label={t("farmerAccount.lifetimeTotals")}
        className="space-y-2"
      >
        <h2 className="text-sm font-bold text-[#405647]">
          {t("farmerAccount.accountSummary")}
        </h2>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            [
              t("farmerAccount.completedWorks"),
              String(kpis.completedWorks),
              "text-[#17251C]",
            ],
            [
              t("farmerAccount.totalAmount"),
              money(kpis.totalAmountPaise),
              "text-[#17251C]",
            ],
            [
              t("farmerAccount.totalPaid"),
              money(kpis.totalPaidPaise),
              "text-[#15803D]",
            ],
            [
              t("farmerAccount.pendingAmount"),
              money(kpis.pendingAmountPaise),
              kpis.pendingAmountPaise > 0 ? "text-red-700" : "text-[#15803D]",
            ],
          ].map(([label, value, color]) => (
            <div
              key={label}
              className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-3 shadow-xs"
            >
              <p className="text-xs text-[#647067]">{label}</p>
              <strong className={`mt-1 block text-lg md:text-xl ${color}`}>
                {value}
              </strong>
            </div>
          ))}
        </div>
      </section>
      <section
        aria-label={t("farmerAccount.workFilters")}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8E5] bg-white p-2.5"
      >
        <label className="inline-flex items-center gap-2 text-xs">
          <CalendarDays size={15} className="text-[#15803D]" />
          <input
            aria-label={t("farmerAccount.filterYear")}
            list="farmer-work-years"
            value={year}
            onChange={(event) => setYear(event.target.value)}
            placeholder={t("farmerAccount.allYears")}
            className="w-28 px-2 py-2 rounded-lg border border-[#DDE8E0]"
          />
          <datalist id="farmer-work-years">
            {years.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </label>
        <label className="inline-flex items-center gap-2 text-xs">
          <Tractor size={15} className="text-[#15803D]" />
          <select
            aria-label={t("farmerAccount.filterWork")}
            value={service}
            onChange={(event) => setService(event.target.value)}
            className="max-w-[190px] px-2 py-2 rounded-lg border border-[#DDE8E0] bg-white"
          >
            <option value="">{t("farmerAccount.allWorks")}</option>
            {services.map((value) => (
              <option key={value} value={value}>
                {localizedStandardServiceName(value)}
              </option>
            ))}
          </select>
        </label>
        <select
          aria-label={t("farmerAccount.filterStatus")}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="px-2 py-2 rounded-lg border border-[#DDE8E0] bg-white text-xs"
        >
          <option value="">{t("farmerAccount.allStatuses")}</option>
          <option value="PAID">{t("farmerAccount.paid")}</option>
          <option value="PARTIAL">{t("farmerAccount.partial")}</option>
          <option value="UNPAID">{t("farmerAccount.unpaid")}</option>
        </select>
        <select
          aria-label={t("farmerAccount.sort")}
          value={sort}
          onChange={(event) => setSort(event.target.value as typeof sort)}
          className="px-2 py-2 rounded-lg border border-[#DDE8E0] bg-white text-xs"
        >
          <option value="newest">{t("farmerAccount.newest")}</option>
          <option value="oldest">{t("farmerAccount.oldest")}</option>
          <option value="pending">{t("farmerAccount.highestPending")}</option>
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-semibold text-[#15803D] hover:underline"
          >
            {t("farmerAccount.clearFilters")}
          </button>
        )}
      </section>
      <section aria-labelledby="work-history-title" className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2
            id="work-history-title"
            className="text-lg font-bold text-[#17251C]"
          >
            {t("farmerAccount.history")}
          </h2>
          <span aria-live="polite" className="rounded-full bg-[#E9F3EB] px-2.5 py-1 text-xs font-semibold text-[#405647]">
            {t("farmerAccount.showing", {
              shown: filtered.length,
              total: records.length,
              completed: filteredSummary.completedWorks,
            })}
          </span>
        </div>
        {hasFilters && (
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 rounded-xl border border-[#DDE8E0] bg-[#F1F8F2] px-3 py-2 text-xs">
            <span>
              {t("farmerAccount.filteredRecords")}{" "}
              <strong>{filteredSummary.recordCount}</strong>
            </span>
            <span>
              {t("farmerAccount.filteredTotal")}{" "}
              <strong>{money(filteredSummary.totalPaise)}</strong>
            </span>
            <span>
              {t("farmerAccount.filteredPaid")}{" "}
              <strong className="text-[#15803D]">
                {money(filteredSummary.paidPaise)}
              </strong>
            </span>
            <span>
              {t("farmerAccount.filteredPending")}{" "}
              <strong className="text-red-700">
                {filteredSummary.pendingPaise === null
                  ? t("farmerAccount.requiresReconciliation")
                  : money(filteredSummary.pendingPaise)}
              </strong>
            </span>
          </div>
        )}
        {filtered.length === 0 ? (
          <div className="p-8 text-center bg-white border border-[#E2E8E5] rounded-2xl">
            <p className="font-semibold text-[#17251C]">
              {t("farmerAccount.noMatches")}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 text-xs font-bold text-[#15803D] hover:underline"
              >
                {t("farmerAccount.clearFilters")}
              </button>
            )}
          </div>
        ) : (
          filtered.map((record) => (
            <WorkCard
              key={record.key}
              record={record}
              farmerId={farmer.id}
              farmerVillage={farmer.village}
              expanded={Boolean(expanded[record.key])}
              onToggle={() =>
                setExpanded((previous) => ({
                  ...previous,
                  [record.key]: !previous[record.key],
                }))
              }
            />
          ))
        )}
      </section>
    </div>
  );
}
