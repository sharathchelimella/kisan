import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Invoice } from "@kisan/contracts";
import { farmerWorkBillingDisplay, formatTime12h } from "@kisan/domain";
import {
  invoiceClient,
  type ExtendedInvoice,
  type InvoicePage as InvoicePageData,
} from "../../services/invoices";
import { subscribeDataSync } from "../../services/sync";
import { Button, Field, Loading } from "../components/ui";
import { ConfirmDialog } from "../components/common";
import { InvoiceHeaderBanner } from "../components/InvoiceHeaderBanner";
import { InvoiceStatusTabs } from "../components/InvoiceStatusTabs";
import { InvoiceFilterToolbar } from "../components/InvoiceFilterToolbar";
import { InvoiceDataTable } from "../components/InvoiceDataTable";
import { LiveInvoiceDetailsPanel } from "../components/LiveInvoiceDetailsPanel";
import { CheckCircle2 } from "lucide-react";

const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );

function toExtended(inv: Invoice | ExtendedInvoice): ExtendedInvoice {
  return {
    ...inv,
    workSummary:
      (inv as ExtendedInvoice).workSummary ||
      inv.lines.map((l) => l.serviceName).join(" + "),
    machineryType: (inv as ExtendedInvoice).machineryType || "Tractor",
    farmerPhone:
      (inv as ExtendedInvoice).farmerPhone ||
      inv.farmerSnapshot.mobile ||
      "+91 98765 43210",
  };
}

export function InvoicesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const farmerIdFilter = searchParams.get("farmerId") ?? "";

  const [activeTab, setActiveTab] = useState<
    "ALL" | "PAID" | "PENDING" | "PARTIAL"
  >("ALL");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState("");
  const [machinery, setMachinery] = useState("");
  const [village, setVillage] = useState("");
  const [status, setStatus] = useState("");

  // Pagination (8 items per page matching bills.jpeg)
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Data & loading states
  const [data, setData] = useState<InvoicePageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Dynamic tab counts
  const [counts, setCounts] = useState({
    all: 0,
    paid: 0,
    pending: 0,
    partial: 0,
  });

  // Selected invoice for right-hand live details panel
  const [selectedInvoice, setSelectedInvoice] =
    useState<ExtendedInvoice | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(true);

  // Void confirmation
  const [voidCandidate, setVoidCandidate] = useState<ExtendedInvoice | null>(
    null,
  );
  const [voidBusy, setVoidBusy] = useState(false);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Fetch invoices on criteria change
  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await invoiceClient.list({
        tab: activeTab,
        q: searchQuery,
        farmerId: farmerIdFilter || undefined,
        dateRange,
        machinery,
        village,
        status,
        page,
        pageSize,
      });

      const extendedItems = res.items.map(toExtended);
      setData({
        ...res,
        items: extendedItems,
      });
      if (res.counts) {
        setCounts(res.counts);
      } else {
        setCounts({
          all: res.total,
          paid: extendedItems.filter((i) => i.status === "PAID").length,
          pending: extendedItems.filter((i) => i.status === "UNPAID").length,
          partial: extendedItems.filter((i) => i.status === "PARTIAL").length,
        });
      }

      if (extendedItems.length > 0) {
        setSelectedInvoice((prev) => {
          if (!prev) return extendedItems[0];
          const exists = extendedItems.find((i) => i.id === prev.id);
          return exists || extendedItems[0];
        });
      } else {
        setSelectedInvoice(null);
      }

      setError(false);
    } catch (err) {
      console.error("Failed to load invoices", err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    searchQuery,
    farmerIdFilter,
    dateRange,
    machinery,
    village,
    status,
    page,
    pageSize,
  ]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    return subscribeDataSync(
      ["invoices", "payments", "jobs", "farmers"],
      () => {
        void loadInvoices();
      },
    );
  }, [loadInvoices]);

  // Handlers
  const handleSelectInvoice = (inv: ExtendedInvoice) => {
    setSelectedInvoice(inv);
    setIsDetailsOpen(true);
  };

  const handleRecordPayment = (inv: ExtendedInvoice) => {
    navigate(`/payments?invoiceId=${inv.id}`);
  };

  const handleViewFarmer = (farmerId?: string) => {
    if (farmerId) {
      navigate(`/farmers/${farmerId}`);
    } else {
      navigate("/farmers");
    }
  };

  const handleShareWhatsApp = (inv: ExtendedInvoice) => {
    const linesStr =
      inv.lines
        ?.map(
          (l) =>
            `${l.serviceName} (${farmerWorkBillingDisplay(l).quantityValue})`,
        )
        .join(", ") ||
      inv.workSummary ||
      "Farm Machinery Services";
    const total = (inv.totalPaise / 100).toLocaleString("en-IN");
    const paid = (inv.paidPaise / 100).toLocaleString("en-IN");
    const due = (inv.duePaise / 100).toLocaleString("en-IN");

    const message =
      `🚜 *Kisan Machinery Manager - Invoice ${inv.invoiceNumber}*\n\n` +
      `Farmer: *${inv.farmerSnapshot.name}*\n` +
      `Village: *${inv.farmerSnapshot.village}*\n` +
      `Work Date: *${inv.workDate}*\n` +
      `Services: *${linesStr}*\n` +
      `Total Amount: *₹${total}*\n` +
      `Amount Paid: *₹${paid}*\n` +
      `Pending Due: *₹${due}*\n` +
      `Status: *${inv.status}*\n\n` +
      `Thank you for using our farm machinery services!`;

    const phone = inv.farmerPhone?.replace(/[^0-9]/g, "") || "919876543210";
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
    showToast(`Shared Invoice ${inv.invoiceNumber} via WhatsApp`);
  };

  const handleShare = (inv: ExtendedInvoice) => {
    const text = `Invoice ${inv.invoiceNumber} - ${inv.farmerSnapshot.name} - ${money(inv.totalPaise)}`;
    if (navigator.share) {
      navigator
        .share({ title: `Invoice ${inv.invoiceNumber}`, text })
        .catch(() => {});
    } else {
      navigator.clipboard.writeText(text);
      showToast("Invoice link & summary copied to clipboard!");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const confirmVoidInvoice = async () => {
    if (!voidCandidate) return;
    setVoidBusy(true);
    try {
      await invoiceClient.void(voidCandidate.id, "Voided by user");
      showToast(`Bill ${voidCandidate.invoiceNumber} voided.`);
      setVoidCandidate(null);
      loadInvoices();
    } catch (e) {
      console.error(e);
      showToast("Could not void bill. Please try again.");
    } finally {
      setVoidBusy(false);
    }
  };

  return (
    <div className="w-full space-y-3.5 font-sans antialiased text-gray-800 pb-8">
      {/* 1. Rich Dark Green Header Banner matching bills.jpeg */}
      <InvoiceHeaderBanner />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-8 z-50 flex items-center gap-2 bg-[#064B35] text-white px-4 py-2.5 rounded-xl shadow-lg animate-fade-in text-sm font-medium"
        >
          <CheckCircle2
            size={18}
            className="text-emerald-400"
            aria-hidden="true"
          />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 2. Row 1: Status Tabs */}
      <InvoiceStatusTabs
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setPage(1);
        }}
        counts={counts}
      />

      {/* 3. Row 2: Search & Dropdown Filters matching bills.jpeg */}
      <InvoiceFilterToolbar
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          setPage(1);
        }}
        dateRange={dateRange}
        onDateRangeChange={(val) => {
          setDateRange(val);
          setPage(1);
        }}
        machinery={machinery}
        onMachineryChange={(val) => {
          setMachinery(val);
          setPage(1);
        }}
        village={village}
        onVillageChange={(val) => {
          setVillage(val);
          setPage(1);
        }}
        status={status}
        onStatusChange={(val) => {
          setStatus(val);
          setPage(1);
        }}
      />

      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 text-red-700 border border-red-200 text-sm"
        >
          Failed to load bills. Please try again.
        </div>
      )}

      {loading && !data && (
        <div className="py-8 flex justify-center">
          <Loading />
        </div>
      )}

      {/* 4. Row 3: Split-Screen Layout (60% Data Table / 40% Live Details Panel) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Unified Invoice Data Table */}
        <div
          className={
            isDetailsOpen && selectedInvoice
              ? "lg:col-span-7 xl:col-span-7"
              : "lg:col-span-12 xl:col-span-12"
          }
        >
          <InvoiceDataTable
            invoices={(data?.items || []).map(toExtended)}
            total={data?.total || 0}
            page={page}
            pageSize={pageSize}
            onPageChange={(p) => setPage(p)}
            selectedInvoiceId={selectedInvoice?.id || null}
            onSelectInvoice={handleSelectInvoice}
            onRecordPayment={handleRecordPayment}
            onViewFarmer={handleViewFarmer}
            onShareWhatsApp={handleShareWhatsApp}
            onDownloadPdf={handlePrint}
            onPrintInvoice={handlePrint}
            onVoidInvoice={(inv) => setVoidCandidate(inv)}
          />
        </div>

        {/* Right Column: Live Invoice Details Panel */}
        {isDetailsOpen && selectedInvoice && (
          <div className="lg:col-span-5 xl:col-span-5 sticky top-4">
            <LiveInvoiceDetailsPanel
              invoice={selectedInvoice}
              onClose={() => setIsDetailsOpen(false)}
              onShareWhatsApp={handleShareWhatsApp}
              onShare={handleShare}
              onPrint={handlePrint}
            />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(voidCandidate)}
        title="Void Bill"
        description={
          voidCandidate
            ? `Void unpaid Bill ${voidCandidate.invoiceNumber} and cancel its linked work record?`
            : ""
        }
        confirmLabel="Void Bill"
        cancelLabel="Cancel"
        busy={voidBusy}
        onConfirm={() => void confirmVoidInvoice()}
        onCancel={() => !voidBusy && setVoidCandidate(null)}
      />
    </div>
  );
}

/**
 * Single Invoice Detail Page (used when navigating to /invoices/:id directly)
 */
export function InvoicePage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<Invoice | ExtendedInvoice | null>(
    null,
  );
  const [error, setError] = useState(false);
  const [reason, setReason] = useState("");
  const [adjustAmountStr, setAdjustAmountStr] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  useEffect(() => {
    invoiceClient
      .get(id)
      .then(setInvoice)
      .catch(() => setError(true));
  }, [id]);

  async function pdf() {
    try {
      const blob = await invoiceClient.pdf(id);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      window.print();
    }
  }

  async function share() {
    const text = `${invoice?.invoiceNumber} · ${money(invoice?.totalPaise ?? 0)}`;
    if (navigator.share)
      await navigator.share({ title: invoice?.invoiceNumber, text });
    else await navigator.clipboard.writeText(text);
  }

  async function adjustInvoice() {
    if (!invoice || !invoiceClient.adjust) return;
    const rupees = parseFloat(adjustAmountStr);
    if (isNaN(rupees) || rupees <= 0 || adjustReason.trim().length < 3) return;
    try {
      const updated = await invoiceClient.adjust(
        id,
        Math.round(rupees * 100),
        adjustReason.trim(),
      );
      setInvoice(updated);
      setAdjustAmountStr("");
      setAdjustReason("");
      setError(false);
    } catch {
      setError(true);
    }
  }

  async function voidInvoice() {
    try {
      setInvoice(await invoiceClient.void(id, reason));
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <section className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          {t("billing.detail")}
        </h1>
        <button
          type="button"
          onClick={() => navigate("/invoices")}
          className="text-sm font-semibold text-[#087A32] hover:underline"
        >
          ← {t("billing.back")}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-red-600">
          {t("billing.loadError")}
        </p>
      )}
      {!invoice && !error && <Loading />}

      {invoice && (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-6">
          <div className="flex justify-between items-start border-b border-gray-100 pb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {invoice.invoiceNumber}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {invoice.farmerSnapshot.name} · {invoice.farmerSnapshot.village}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {invoice.ownerSnapshot.name}
              </p>
            </div>
            <div className="text-right">
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  invoice.status === "PAID"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {invoice.status}
              </span>
              <p className="text-xs text-gray-500 mt-1">{invoice.workDate}</p>
            </div>
          </div>

          <div className="divide-y divide-gray-100">
            {invoice.lines.map((line) => {
              const lineStatus =
                line.status ??
                (invoice.status === "PAID" && invoice.lines.length === 1
                  ? "PAID"
                  : (line.paidPaise ?? 0) > 0 && (line.duePaise ?? 0) === 0
                    ? "PAID"
                    : (line.paidPaise ?? 0) > 0
                      ? "PARTIAL"
                      : "UNPAID");
              const statusLabel =
                lineStatus === "PAID"
                  ? "Paid"
                  : lineStatus === "PARTIAL"
                    ? "Partial"
                    : "Unpaid";
              return (
                <div
                  key={line.lineId}
                  className="py-3 flex justify-between items-center gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-gray-800 text-sm">
                        {line.serviceName}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          lineStatus === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : lineStatus === "PARTIAL"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500">
                      {farmerWorkBillingDisplay(line).quantityValue}{" "}
                      {line.ratePaise !== undefined
                        ? `${farmerWorkBillingDisplay(line).rateLabel}: ${money(line.ratePaise)}`
                        : ""}
                    </p>
                    {line.unit === "HOUR" && line.startTime && line.endTime && (
                      <p className="text-[11px] text-gray-500">
                        {formatTime12h(line.startTime)} –{" "}
                        {formatTime12h(line.endTime)}
                        {line.endsNextDay ? " (Next Day)" : ""}
                      </p>
                    )}
                    {line.paidPaise !== undefined &&
                      line.duePaise !== undefined &&
                      (line.paidPaise > 0 || invoice.lines.length > 1) && (
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Paid: {money(line.paidPaise)} • Remaining:{" "}
                          {money(line.duePaise)}
                        </p>
                      )}
                  </div>
                  <span className="font-bold text-gray-900 text-sm shrink-0">
                    {money(line.amountPaise)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="bg-gray-50 p-4 rounded-xl space-y-2 border border-gray-100">
            <div className="flex justify-between font-bold text-base text-gray-900">
              <span>{t("work.total")}</span>
              <span>{money(invoice.totalPaise)}</span>
            </div>
            {(invoice.adjustmentPaise ?? 0) > 0 && (
              <div className="flex justify-between text-xs text-emerald-700 font-medium">
                <span>Credit / Adjustment ({invoice.adjustmentReason})</span>
                <span>− {money(invoice.adjustmentPaise ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm text-amber-700 font-semibold">
              <span>{t("billing.due")}</span>
              <span>{money(invoice.duePaise)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {invoice.lifecycle === "ISSUED" && invoice.duePaise > 0 && (
              <button
                type="button"
                className="button button-primary px-4 py-2 rounded-lg bg-[#087A32] text-white font-medium hover:bg-[#066328] transition-colors"
                onClick={() => navigate(`/payments?invoiceId=${invoice.id}`)}
              >
                {t("payments.collect")}
              </button>
            )}
            <Button onClick={pdf}>{t("billing.pdf")}</Button>
            <Button onClick={() => window.print()}>{t("billing.print")}</Button>
            <Button onClick={() => void share()}>{t("billing.share")}</Button>
          </div>

          {invoice.lifecycle === "ISSUED" &&
            invoice.duePaise > 0 &&
            invoiceClient.adjust && (
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <h3 className="text-sm font-bold text-gray-800">
                  Credit Note / Discount Adjustment
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Credit Amount (₹)"
                    value={adjustAmountStr}
                    onChange={(e) => setAdjustAmountStr(e.target.value)}
                  />
                  <Field
                    label="Adjustment Reason"
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                  />
                </div>
                <Button
                  disabled={
                    !adjustAmountStr ||
                    isNaN(parseFloat(adjustAmountStr)) ||
                    parseFloat(adjustAmountStr) <= 0 ||
                    parseFloat(adjustAmountStr) * 100 > invoice.duePaise ||
                    adjustReason.trim().length < 3
                  }
                  onClick={() => void adjustInvoice()}
                >
                  Apply Credit Adjustment
                </Button>
              </div>
            )}

          {invoice.lifecycle === "ISSUED" && invoice.paidPaise === 0 && (
            <div className="pt-4 border-t border-gray-100 space-y-3">
              <Field
                label={t("billing.voidReason")}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <button
                type="button"
                className="button button-danger px-4 py-2 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
                disabled={reason.trim().length < 3}
                onClick={voidInvoice}
              >
                {t("billing.void")}
              </button>
            </div>
          )}

          {invoice.lifecycle === "VOID" && (
            <p className="text-xs text-red-600 bg-red-50 p-3 rounded-lg border border-red-100">
              {t("billing.void")}: {invoice.voidReason}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
