import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { istDateString } from "@kisan/domain";
import {
  paymentClient,
  buildWorkOptionsFromDues,
  type DueItem,
  type SelectedWorkOption,
  type PaymentKpiSummary,
  type OutstandingFarmerItem,
} from "../../services/payments";
import type { Receipt } from "@kisan/contracts";
import { subscribeDataSync } from "../../services/sync";
import { PaymentHeaderBanner } from "../components/PaymentHeaderBanner";
import { PaymentKpis } from "../components/PaymentKpis";
import {
  CollectPaymentForm,
  type CollectPaymentSubmission,
} from "../components/CollectPaymentForm";
import { LiveBillDetails } from "../components/LiveBillDetails";
import { OutstandingBalancesPanel } from "../components/OutstandingBalancesPanel";
import { PaymentHistoryTable } from "../components/PaymentHistoryTable";
import { Loading } from "../components/ui";

export function PaymentsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  // Financial data states
  const [dues, setDues] = useState<DueItem[]>([]);
  const [receipts, setReceipts] = useState<
    (Receipt & {
      farmerName?: string;
      invoiceNumber?: string;
      workDescription?: string;
      paymentType?: "Full" | "Partial";
    })[]
  >([]);
  const [kpiSummary, setKpiSummary] = useState<PaymentKpiSummary>({
    totalWorkPaise: 0,
    totalPaidPaise: 0,
    pendingPaise: 0,
    totalBills: 0,
    paidBills: 0,
    pendingBills: 0,
    collectionPercent: 0,
    pendingPercent: 0,
  });
  const [outstandingFarmers, setOutstandingFarmers] = useState<OutstandingFarmerItem[]>([]);

  // Selection & UI state
  const [selectedWorkKey, setSelectedWorkKey] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [successMessage, setSuccessMessage] = useState<{
    receiptRef: string;
    amount: string;
    farmerName: string;
    receiptId: string;
    detail?: string;
  } | null>(null);

  const workOptions = useMemo(() => buildWorkOptionsFromDues(dues), [dues]);

  const selectedWork = useMemo<SelectedWorkOption | null>(() => {
    if (workOptions.length === 0) return null;
    if (selectedWorkKey) {
      const matched = workOptions.find((w) => w.key === selectedWorkKey);
      if (matched) return matched;
    }
    return workOptions.find((w) => w.duePaise > 0) ?? workOptions[0] ?? null;
  }, [workOptions, selectedWorkKey]);

  const farmerOverallPendingPaise = useMemo(() => {
    if (!selectedWork) return 0;
    return dues
      .filter((d) => d.farmerId === selectedWork.farmerId)
      .reduce((sum, d) => sum + d.duePaise, 0);
  }, [dues, selectedWork]);

  // Load all initial payment data
  const loadData = useCallback(
    async (preferredWorkKey?: string): Promise<SelectedWorkOption[]> => {
      try {
        const [duesRes, receiptsRes, summaryRes, outstandingRes] = await Promise.all([
          paymentClient.dues({ page: 1, pageSize: 200 }),
          paymentClient.receipts({ page: 1, pageSize: 50 }),
          paymentClient.summary ? paymentClient.summary() : Promise.resolve(null),
          paymentClient.outstandingBalances
            ? paymentClient.outstandingBalances()
            : Promise.resolve([]),
        ]);

        setDues(duesRes.items);
        setReceipts(receiptsRes.items);
        if (summaryRes) setKpiSummary(summaryRes);
        if (outstandingRes) setOutstandingFarmers(outstandingRes);

        const nextOptions = buildWorkOptionsFromDues(duesRes.items);
        const urlInvoiceId = params.get("invoiceId");
        const urlLineId = params.get("lineId");
        const urlFarmerId = params.get("farmerId");

        setSelectedWorkKey((prevKey) => {
          if (preferredWorkKey) {
            const preferred = nextOptions.find((w) => w.key === preferredWorkKey);
            if (preferred && preferred.duePaise > 0) return preferred.key;
            if (preferred) {
              return (
                nextOptions.find(
                  (w) => w.farmerId === preferred.farmerId && w.duePaise > 0,
                ) ??
                nextOptions.find((w) => w.duePaise > 0)
              )?.key ?? "";
            }
          }

          if (urlInvoiceId && urlLineId) {
            const exact = nextOptions.find(
              (w) => w.invoiceId === urlInvoiceId && w.lineId === urlLineId,
            );
            if (exact) return exact.key;
          }
          if (urlInvoiceId) {
            const matched =
              nextOptions.find(
                (w) => w.invoiceId === urlInvoiceId && w.duePaise > 0,
              ) ?? nextOptions.find((w) => w.invoiceId === urlInvoiceId);
            if (matched) return matched.key;
          }
          if (urlFarmerId) {
            const matched =
              nextOptions.find(
                (w) => w.farmerId === urlFarmerId && w.duePaise > 0,
              ) ?? nextOptions.find((w) => w.farmerId === urlFarmerId);
            if (matched) return matched.key;
          }

          if (prevKey) {
            const existing = nextOptions.find((w) => w.key === prevKey);
            if (existing && existing.duePaise > 0) return existing.key;
          }

          return (
            nextOptions.find((w) => w.duePaise > 0)?.key ??
            nextOptions[0]?.key ??
            ""
          );
        });

        setError("");
        return nextOptions;
      } catch (err) {
        console.error("Failed to load payment records:", err);
        setError("Failed to load payments data. Please check connection.");
        return [];
      } finally {
        setLoading(false);
      }
    },
    [params],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return subscribeDataSync(["payments", "invoices", "farmers"], () => {
      void loadData();
    });
  }, [loadData]);

  // Handle Recording Payment (Work/Service-Specific or Farmer Account Multi-Work)
  async function handleRecordPayment(data: CollectPaymentSubmission) {
    if (busy) return;
    setBusy(true);
    setError("");
    const idempotencyKey = crypto.randomUUID();
    const paymentDate = data.paymentDate || istDateString(new Date());
    const trimmedRef = data.reference?.trim() || undefined;
    const preferredKey =
      data.mode === "INVOICE"
        ? data.lineId
          ? `${data.invoiceId}::${data.lineId}`
          : data.invoiceId
        : selectedWork?.key;

    try {
      const result =
        data.mode === "FARMER" && paymentClient.postFarmer
          ? await paymentClient.postFarmer(
              {
                farmerId: data.farmerId,
                amountPaise: data.amountPaise,
                method: data.method,
                paymentDate,
                allocationMode: data.allocationMode,
                ...(data.allocations ? { allocations: data.allocations } : {}),
                ...(data.notes ? { note: data.notes } : {}),
                ...(trimmedRef ? { reference: trimmedRef } : {}),
              },
              idempotencyKey,
            )
          : await paymentClient.post(
              {
                invoiceId:
                  data.mode === "INVOICE"
                    ? data.invoiceId
                    : (selectedWork?.invoiceId ?? ""),
                ...(data.mode === "INVOICE" && data.lineId
                  ? { lineId: data.lineId }
                  : {}),
                ...(data.mode === "INVOICE" && data.jobId
                  ? { jobId: data.jobId }
                  : {}),
                amountPaise: data.amountPaise,
                method: data.method,
                paymentDate,
                ...(data.notes ? { note: data.notes } : {}),
                ...(trimmedRef ? { reference: trimmedRef } : {}),
              },
              idempotencyKey,
            );

      const farmerName =
        dues.find((d) => d.farmerId === data.farmerId)?.farmerName ||
        selectedWork?.farmerName ||
        "Farmer";

      const nextOptions = await loadData(preferredKey);
      const amountFormatted = (data.amountPaise / 100).toLocaleString("en-IN");

      let detail: string | undefined;
      if (data.mode === "INVOICE") {
        const updatedWork = preferredKey
          ? nextOptions.find((w) => w.key === preferredKey)
          : undefined;
        const remainingPaise = updatedWork
          ? updatedWork.duePaise
          : Math.max(0, result.invoice.duePaise);
        const serviceLabel =
          data.serviceName ||
          updatedWork?.serviceName ||
          selectedWork?.serviceName ||
          "selected";
        detail = `₹${amountFormatted} payment successfully recorded against ${serviceLabel} work. Remaining work balance: ₹${(
          remainingPaise / 100
        ).toLocaleString("en-IN")}.`;
      } else {
        const farmerRemainingPaise = nextOptions
          .filter((w) => w.farmerId === data.farmerId)
          .reduce((sum, w) => sum + w.duePaise, 0);
        detail = `₹${amountFormatted} payment received from ${farmerName}. Farmer's remaining outstanding balance: ₹${(
          farmerRemainingPaise / 100
        ).toLocaleString("en-IN")}.`;
      }

      setSuccessMessage({
        receiptRef: result.receipt.reference || result.receipt.id,
        amount: amountFormatted,
        farmerName,
        receiptId: result.receipt.id,
        detail,
      });
    } catch (err) {
      console.error("Payment failed:", err);
      setError(err instanceof Error ? err.message : "Payment submission failed.");
      throw err;
    } finally {
      setBusy(false);
    }
  }

  // Handle Selecting an Outstanding Farmer from bottom-left panel
  function handleSelectOutstandingFarmer(farmerId: string) {
    const matched =
      workOptions.find((w) => w.farmerId === farmerId && w.duePaise > 0) ??
      workOptions.find((w) => w.farmerId === farmerId);
    if (matched) {
      setSelectedWorkKey(matched.key);
    }
  }

  // Handle Navigating to full Outstanding Balances page
  function handleViewAllDues() {
    navigate("/payments/outstanding-balances");
  }

  // Handle clicking a receipt row in Payment History
  function handleSelectReceipt(receiptId: string) {
    navigate(`/payments/${encodeURIComponent(receiptId)}`);
  }

  if (loading && dues.length === 0) {
    return (
      <div className="py-20 flex justify-center items-center">
        <Loading />
      </div>
    );
  }

  return (
    <div className="max-w-[1536px] mx-auto pb-10">
      {/* 1. Header Banner matching payments.jpeg */}
      <PaymentHeaderBanner />

      {/* Success Notification Alert */}
      {successMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between shadow-xs animate-fade-in"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#16812F] shrink-0" aria-hidden="true" />
            <div>
              <span className="font-bold">Payment Recorded Successfully! </span>
              <span>
                {successMessage.detail
                  ? `${successMessage.detail} `
                  : `Received ₹ ${successMessage.amount} from ${successMessage.farmerName}. `}
                Receipt Ref: <strong>{successMessage.receiptRef}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectReceipt(successMessage.receiptId)}
              className="text-xs font-bold text-[#16812F] underline hover:text-[#075C2D]"
            >
              View Receipt
            </button>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              className="p-1 text-gray-400 hover:text-gray-600 rounded-lg transition-colors"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 2. Row 1: Four Financial KPI Cards */}
      <PaymentKpis summary={kpiSummary} />

      {/* 3. Row 2: Two-Column Form & Bill Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 mb-3.5 items-start">
        {/* Left Column: Collect Payment Form (~61% width) */}
        <div className="lg:col-span-7 xl:col-span-7">
          <CollectPaymentForm
            dues={dues}
            selectedWork={selectedWork}
            onSelectWork={(work) => setSelectedWorkKey(work.key)}
            onRecordPayment={handleRecordPayment}
            busy={busy}
          />
        </div>

        {/* Right Column: Live Work & Bill Details Panel (~39% width) */}
        <div className="lg:col-span-5 xl:col-span-5">
          <LiveBillDetails
            work={selectedWork}
            farmerOverallPendingPaise={farmerOverallPendingPaise}
          />
        </div>
      </div>

      {/* 4. Row 3: Two-Column Outstanding Balances & Payment History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Bottom Left Column: Outstanding Balances Panel (~27% width) */}
        <div className="lg:col-span-4 xl:col-span-3">
          <OutstandingBalancesPanel
            items={outstandingFarmers}
            onSelectFarmer={handleSelectOutstandingFarmer}
            onViewAllDues={handleViewAllDues}
          />
        </div>

        {/* Bottom Right Column: Payment History Table (~73% width) */}
        <div className="lg:col-span-8 xl:col-span-9">
          <PaymentHistoryTable
            receipts={receipts}
            onSelectReceipt={handleSelectReceipt}
          />
        </div>
      </div>
    </div>
  );
}
