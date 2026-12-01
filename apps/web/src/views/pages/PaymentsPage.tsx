import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, X } from "lucide-react";
import {
  equipmentImagePath,
  type Equipment,
  type Farmer,
  type PaymentMethod,
} from "@kisan/contracts";
import { istDateString } from "@kisan/domain";
import {
  localizedCurrency,
  localizedDate,
  localizedWorkBillingDisplay,
} from "../../i18n/format";
import { catalogClient } from "../../services/catalog";
import { farmersClient } from "../../services/farmers";
import {
  buildWorkOptionsFromDues,
  paymentClient,
  type DueItem,
  type SelectedWorkOption,
} from "../../services/payments";
import { subscribeDataSync } from "../../services/sync";
import { validatePaymentEntries } from "../../models/payment-entry";
import { PaymentsOverview } from "../components/PaymentsOverview";

const money = localizedCurrency;

async function farmerDues(farmerId: string) {
  const items: DueItem[] = [];
  for (let page = 1; ; page += 1) {
    const result = await paymentClient.dues({ farmerId, page, pageSize: 100 });
    items.push(...result.items);
    if (page * 100 >= result.total || !result.items.length) break;
  }
  return items;
}

async function equipmentCatalog() {
  const items: Equipment[] = [];
  for (let page = 1; ; page += 1) {
    const result = await catalogClient.equipment({
      active: "all",
      page,
      pageSize: 100,
    });
    items.push(...result.items);
    if (page * 100 >= result.total || !result.items.length) break;
  }
  return items;
}

function workQuantity(work: SelectedWorkOption) {
  const line = work.line;
  if (!line) return work.quantityLabel;
  return localizedWorkBillingDisplay(line).quantityValue;
}

function workRate(work: SelectedWorkOption) {
  if (!work.line) return null;
  const billing = localizedWorkBillingDisplay(work.line);
  return `${billing.rateLabel}: ${money(work.line.ratePaise)}`;
}

function workImage(work: SelectedWorkOption, equipment: Equipment[]) {
  const assets = (work.line?.equipmentIds ?? [])
    .map((id) => equipment.find((asset) => asset.id === id))
    .filter((asset): asset is Equipment => Boolean(asset));
  const asset = assets.find((entry) => entry.kind !== "TRACTOR") ?? assets[0];
  if (asset) return equipmentImagePath(asset.kind, asset.photoDataUrl);
  const label = `${work.machineryLabel} ${work.serviceName}`.toLowerCase();
  const kind =
    label.includes("trolley") || label.includes("trailer")
      ? "TROLLEY"
      : label.includes("rotavator")
        ? "ROTAVATOR"
        : label.includes("plough")
          ? "PLOUGH"
          : label.includes("harrow")
            ? "HARROW"
            : label.includes("cultivator")
              ? "CULTIVATOR"
              : "TRACTOR";
  return equipmentImagePath(kind);
}

function AmountField({
  work,
  value,
  error,
  id,
  onChange,
}: {
  work: SelectedWorkOption;
  value: string;
  error?: string;
  id: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-w-[122px]">
      <label className="sr-only" htmlFor={id}>
        {t("collection.enterAmountFor", {
          work: work.machineryLabel,
          date: localizedDate(work.workDate),
        })}
      </label>
      <div className="flex items-center rounded-lg border border-[#C9DAD0] bg-white focus-within:border-[#15803D] focus-within:ring-2 focus-within:ring-green-100">
        <span className="pl-2.5 text-sm text-[#53705C]">₹</span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder="0.00"
          className="w-full min-w-0 h-10 px-2 text-sm font-semibold text-[#14251C] outline-none rounded-r-lg"
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs leading-4 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function PaymentsPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const urlFarmerId = params.get("farmerId");
  const urlInvoiceId = params.get("invoiceId");

  const [selectedFarmer, setSelectedFarmer] = useState<Farmer | null>(null);
  const [dues, setDues] = useState<DueItem[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [duesLoading, setDuesLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [paymentDate, setPaymentDate] = useState(istDateString(new Date()));
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{
    receiptId: string;
    amountPaise: number;
  } | null>(null);
  const selectedFarmerId = selectedFarmer?.id;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const postingRef = useRef(false);
  const attemptKey = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    if (!urlFarmerId && !urlInvoiceId) {
      setSelectedFarmer(null);
      return;
    }
    void (async () => {
      let farmerId = urlFarmerId;
      if (!farmerId && urlInvoiceId) {
        for (let page = 1; !farmerId; page += 1) {
          const result = await paymentClient.dues({ page, pageSize: 100 });
          farmerId =
            result.items.find((item) => item.invoiceId === urlInvoiceId)
              ?.farmerId ?? null;
          if (page * 100 >= result.total || !result.items.length) break;
        }
      }
      if (!farmerId)
        throw new Error("The selected work is no longer outstanding.");
      const farmer = await farmersClient.get(farmerId);
      if (live) setSelectedFarmer(farmer);
    })().catch((cause) => {
      if (live)
        setError(
          cause instanceof Error ? cause.message : "Could not find farmer.",
        );
    });
    return () => {
      live = false;
    };
  }, [urlFarmerId, urlInvoiceId]);

  const loadSelected = useCallback(async (farmerId: string) => {
    const [records, assets] = await Promise.all([
      farmerDues(farmerId),
      equipmentCatalog().catch(() => [] as Equipment[]),
    ]);
    return { records, assets };
  }, []);

  useEffect(() => {
    if (!selectedFarmerId) {
      setDues([]);
      return;
    }
    let live = true;
    setDues([]);
    setDuesLoading(true);
    void loadSelected(selectedFarmerId)
      .then(({ records, assets }) => {
        if (!live) return;
        setDues(records);
        setEquipment(assets);
        setError("");
      })
      .catch(() => {
        if (live) setError("Could not load outstanding works. Please retry.");
      })
      .finally(() => {
        if (live) setDuesLoading(false);
      });
    return () => {
      live = false;
    };
  }, [selectedFarmerId, revision, loadSelected]);

  useEffect(
    () =>
      subscribeDataSync(
        ["payments", "invoices", "jobs", "equipment", "farmers"],
        () => {
          setRevision((value) => value + 1);
        },
      ),
    [],
  );

  useEffect(() => {
    if (confirmOpen && dialogRef.current && !dialogRef.current.open)
      dialogRef.current.showModal();
  }, [confirmOpen]);

  const works = useMemo(
    () => buildWorkOptionsFromDues(dues).filter((work) => work.duePaise > 0),
    [dues],
  );
  const pendingPaise = useMemo(
    () => dues.reduce((sum, invoice) => sum + invoice.duePaise, 0),
    [dues],
  );
  const invoiceDueById = useMemo(
    () =>
      Object.fromEntries(
        dues.map((invoice) => [invoice.invoiceId, invoice.duePaise]),
      ),
    [dues],
  );
  const entry = useMemo(
    () => validatePaymentEntries(works, amounts, invoiceDueById),
    [works, amounts, invoiceDueById],
  );
  const hasEntryErrors = Object.keys(entry.errors).length > 0;
  const canRecord =
    !busy &&
    !duesLoading &&
    Boolean(selectedFarmer) &&
    entry.totalPaise > 0 &&
    entry.totalPaise <= pendingPaise &&
    !hasEntryErrors &&
    Boolean(paymentDate) &&
    Boolean(method);

  function changeAmount(key: string, value: string) {
    setAmounts((current) => ({ ...current, [key]: value }));
    setError("");
    attemptKey.current = null;
  }

  async function recordPayment() {
    if (
      !selectedFarmer ||
      !canRecord ||
      postingRef.current ||
      !paymentClient.postFarmer
    )
      return;
    postingRef.current = true;
    setBusy(true);
    setError("");
    attemptKey.current ??= crypto.randomUUID();
    try {
      const result = await paymentClient.postFarmer(
        {
          farmerId: selectedFarmer.id,
          amountPaise: entry.totalPaise,
          method: method as PaymentMethod,
          paymentDate,
          allocationMode: "MANUAL",
          allocations: entry.allocations.map(({ work, amountPaise }) => ({
            invoiceId: work.invoiceId,
            ...(work.jobId && { jobId: work.jobId }),
            ...(work.lineId && { lineId: work.lineId }),
            serviceName: work.serviceName,
            amountPaise,
          })),
          ...(reference.trim() && { reference: reference.trim() }),
          ...(note.trim() && { note: note.trim() }),
        },
        attemptKey.current,
      );
      setSuccess({
        receiptId: result.receipt.id,
        amountPaise: entry.totalPaise,
      });
      setConfirmOpen(false);
      setAmounts({});
      setReference("");
      setNote("");
      setMethod("");
      attemptKey.current = null;
      setRevision((value) => value + 1);
    } catch (cause) {
      setConfirmOpen(false);
      setError(
        cause instanceof Error ? cause.message : t("collection.recordError"),
      );
      setRevision((value) => value + 1);
    } finally {
      postingRef.current = false;
      setBusy(false);
    }
  }

  const backParams = new URLSearchParams(params);
  backParams.delete("farmerId");
  backParams.delete("invoiceId");
  backParams.delete("lineId");
  const backToOverview = `/payments${backParams.size ? `?${backParams}` : ""}`;

  if (!urlFarmerId && !urlInvoiceId) return <PaymentsOverview />;
  if (!selectedFarmer)
    return (
      <section
        className="mx-auto max-w-[1536px] pb-12"
        aria-labelledby="payments-heading"
      >
        <h1
          id="payments-heading"
          className="text-[1.75rem] font-extrabold tracking-tight text-[#14251C]"
        >
          {t("collection.title")}
        </h1>
        <Link
          to={backToOverview}
          className="mt-1 inline-block text-sm font-semibold text-[#16703A] hover:underline"
        >
          {t("collection.back")}
        </Link>
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </p>
        ) : (
          <div
            role="status"
            className="mt-4 space-y-3 rounded-2xl border border-[#DCE8DF] bg-white p-5"
          >
            <span className="sr-only">{t("collection.loadingFarmer")}</span>
            <div className="h-12 w-1/2 animate-pulse rounded-lg bg-[#EFF5F0]" />
            <div className="h-20 animate-pulse rounded-lg bg-[#EFF5F0]" />
          </div>
        )}
      </section>
    );

  return (
    <section
      className="mx-auto max-w-[1536px] pb-12"
      aria-labelledby="payments-heading"
    >
      <h1
        id="payments-heading"
        className="text-[1.75rem] font-extrabold tracking-tight text-[#14251C]"
      >
        {t("collection.title")}
      </h1>
      <Link
        to={backToOverview}
        onClick={(event) => {
          if (busy || confirmOpen) {
            event.preventDefault();
            return;
          }
          if (
            Object.values(amounts).some((value) => value.trim()) &&
            !window.confirm(t("collection.discard"))
          )
            event.preventDefault();
        }}
        className="mt-1 inline-block text-sm font-semibold text-[#16703A] hover:underline"
      >
        {t("collection.back")}
      </Link>

      {error && (
        <div
          role="alert"
          className="mt-4 max-w-3xl rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="mt-4 flex max-w-3xl items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900"
        >
          <CheckCircle2 size={18} aria-hidden="true" />{" "}
          {t("collection.recorded", { amount: money(success.amountPaise) })}
          <button
            type="button"
            className="ml-auto font-semibold underline"
            onClick={() =>
              navigate(`/payments/${encodeURIComponent(success.receiptId)}`)
            }
          >
            {t("collection.viewReceipt")}
          </button>
          <button
            type="button"
            aria-label={t("collection.dismissSuccess")}
            onClick={() => setSuccess(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {selectedFarmer && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm sm:flex sm:gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[#E2F5E5] text-xl font-bold text-[#116B2E]">
              {selectedFarmer.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-[#14251C]">
                {selectedFarmer.name}
              </h2>
              <p className="text-sm text-[#607064]">
                {selectedFarmer.village}
                {selectedFarmer.mobile ? ` · ${selectedFarmer.mobile}` : ""}
              </p>
            </div>
            <div className="col-span-2 flex items-center justify-between rounded-xl bg-red-50 px-4 py-2.5 sm:block sm:text-right">
              <span className="block text-xs font-semibold text-red-800">
                {t("collection.totalPending")}
              </span>
              <strong className="text-xl font-extrabold tabular-nums text-red-700">
                {duesLoading ? "—" : money(pendingPaise)}
              </strong>
            </div>
          </div>

          {duesLoading ? (
            <div
              role="status"
              className="space-y-3 rounded-2xl border border-[#DCE8DF] bg-white p-5"
            >
              <div className="h-10 animate-pulse rounded-lg bg-[#EFF5F0]" />
              <div className="h-20 animate-pulse rounded-lg bg-[#EFF5F0]" />
              <div className="h-20 animate-pulse rounded-lg bg-[#EFF5F0]" />
            </div>
          ) : works.length ? (
            <>
              <div className="overflow-hidden rounded-2xl border border-[#DCE8DF] bg-white shadow-sm">
                <div className="border-b border-[#E7EEE8] px-4 py-3.5">
                  <h3 className="text-base font-bold text-[#14251C]">
                    {t("collection.outstandingWorks")}
                  </h3>
                </div>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F3F8F4] text-xs font-semibold text-[#486452]">
                      <tr>
                        <th className="px-4 py-3">
                          {t("collection.workService")}
                        </th>
                        <th className="px-3 py-3">
                          {t("collection.workDate")}
                        </th>
                        <th className="px-3 py-3">
                          {t("collection.totalQuantity")}
                        </th>
                        <th className="px-3 py-3 text-right">
                          {t("collection.totalAmount")}
                        </th>
                        <th className="px-3 py-3 text-right">
                          {t("collection.paidAmount")}
                        </th>
                        <th className="px-3 py-3 text-right">
                          {t("collection.pendingAmount")}
                        </th>
                        <th className="px-4 py-3">
                          {t("collection.enterAmount")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7EEE8]">
                      {works.map((work) => (
                        <tr
                          key={work.key}
                          className="align-top hover:bg-[#FAFCFA]"
                        >
                          <td className="px-4 py-3">
                            <div className="flex min-w-[180px] items-center gap-2.5">
                              <img
                                src={workImage(work, equipment)}
                                alt=""
                                className="h-12 w-16 shrink-0 rounded-lg object-cover"
                              />
                              <div>
                                <strong className="block leading-5 text-[#14251C]">
                                  {work.machineryLabel}
                                </strong>
                                {work.serviceName !== work.machineryLabel && (
                                  <small className="block text-xs text-[#607064]">
                                    {work.serviceName}
                                  </small>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-[#405647]">
                            {localizedDate(work.workDate)}
                          </td>
                          <td className="px-3 py-4">
                            <strong className="block whitespace-nowrap font-semibold text-[#14251C]">
                              {workQuantity(work)}
                            </strong>
                            {workRate(work) && (
                              <small className="block whitespace-nowrap text-xs text-[#64748B]">
                                {workRate(work)}
                              </small>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-right font-semibold tabular-nums text-[#14251C]">
                            {money(work.totalPaise)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-right font-semibold tabular-nums text-green-700">
                            {money(work.paidPaise)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-right font-bold tabular-nums text-red-700">
                            {money(work.duePaise)}
                          </td>
                          <td className="px-4 py-3">
                            <AmountField
                              id={`amount-desktop-${work.key}`}
                              work={work}
                              value={amounts[work.key] ?? ""}
                              error={entry.errors[work.key]}
                              onChange={(value) =>
                                changeAmount(work.key, value)
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="divide-y divide-[#E7EEE8] lg:hidden">
                  {works.map((work) => (
                    <article key={work.key} className="p-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={workImage(work, equipment)}
                          alt=""
                          className="h-16 w-20 shrink-0 rounded-lg object-cover"
                        />
                        <div>
                          <h4 className="font-bold leading-5 text-[#14251C]">
                            {work.machineryLabel}
                          </h4>
                          {work.serviceName !== work.machineryLabel && (
                            <p className="text-xs text-[#607064]">
                              {work.serviceName}
                            </p>
                          )}
                          <time className="text-xs text-[#64748B]">
                            {localizedDate(work.workDate)}
                          </time>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <span className="block text-[#64748B]">
                            {t("collection.totalQuantity")}
                          </span>
                          <strong className="text-sm text-[#14251C]">
                            {workQuantity(work)}
                          </strong>
                          {workRate(work) && (
                            <small className="block text-[#64748B]">
                              {workRate(work)}
                            </small>
                          )}
                        </div>
                        <div>
                          <span className="block text-[#64748B]">
                            {t("collection.totalAmount")}
                          </span>
                          <strong className="text-sm text-[#14251C]">
                            {money(work.totalPaise)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[#64748B]">
                            {t("collection.paidAmount")}
                          </span>
                          <strong className="text-sm text-green-700">
                            {money(work.paidPaise)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[#64748B]">
                            {t("collection.pendingAmount")}
                          </span>
                          <strong className="text-sm text-red-700">
                            {money(work.duePaise)}
                          </strong>
                        </div>
                      </div>
                      <div className="mt-3">
                        <AmountField
                          id={`amount-mobile-${work.key}`}
                          work={work}
                          value={amounts[work.key] ?? ""}
                          error={entry.errors[work.key]}
                          onChange={(value) => changeAmount(work.key, value)}
                        />
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(310px,.75fr)]">
                <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#14251C]">
                      {t("collection.paymentSummary")}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAmounts({});
                        attemptKey.current = null;
                      }}
                      className="text-xs font-semibold text-[#16703A] hover:underline"
                    >
                      {t("collection.clearAmounts")}
                    </button>
                  </div>
                  <div className="mt-3 flex justify-between border-t border-[#E7EEE8] pt-3 text-sm">
                    <span>{t("collection.totalPayment")}</span>
                    <strong className="text-lg tabular-nums text-green-700">
                      {money(entry.totalPaise)}
                    </strong>
                  </div>
                  <div className="mt-2 flex justify-between text-sm">
                    <span>{t("collection.pendingAfter")}</span>
                    <strong className="tabular-nums text-red-700">
                      {money(Math.max(0, pendingPaise - entry.totalPaise))}
                    </strong>
                  </div>
                  {entry.totalPaise > pendingPaise && (
                    <p className="mt-2 text-xs text-red-700">
                      {t("collection.exceedsBalance")}
                    </p>
                  )}
                  {dues.some((invoice) => invoice.hasUnattributedPayments) && (
                    <p className="mt-2 text-xs text-amber-800">
                      {t("collection.unattributed")}
                    </p>
                  )}
                </div>
                <div className="rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm">
                  <h3 className="text-base font-bold text-[#14251C]">
                    {t("collection.paymentDetails")}
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs font-semibold text-[#486452]">
                      {t("collection.paymentDate")}
                      <input
                        type="date"
                        required
                        aria-invalid={entry.totalPaise > 0 && !paymentDate}
                        value={paymentDate}
                        onChange={(event) => {
                          setPaymentDate(event.target.value);
                          attemptKey.current = null;
                        }}
                        className="min-h-10 rounded-lg border border-[#C9DAD0] px-3 text-sm text-[#14251C]"
                      />
                      {entry.totalPaise > 0 && !paymentDate && (
                        <small className="text-xs font-normal text-red-700">
                          {t("collection.chooseDate")}
                        </small>
                      )}
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#486452]">
                      {t("collection.paymentMethod")}
                      <select
                        required
                        aria-invalid={entry.totalPaise > 0 && !method}
                        value={method}
                        onChange={(event) => {
                          setMethod(event.target.value as PaymentMethod | "");
                          attemptKey.current = null;
                        }}
                        className="min-h-10 rounded-lg border border-[#C9DAD0] px-3 text-sm text-[#14251C]"
                      >
                        <option value="">{t("collection.selectMethod")}</option>
                        <option value="CASH">{t("collection.cash")}</option>
                        <option value="UPI">{t("collection.upi")}</option>
                        <option value="BANK">{t("collection.bank")}</option>
                        <option value="OTHER">{t("collection.other")}</option>
                      </select>
                      {entry.totalPaise > 0 && !method && (
                        <small className="text-xs font-normal text-red-700">
                          {t("collection.chooseMethod")}
                        </small>
                      )}
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#486452]">
                      <span>
                        {t("collection.reference")}{" "}
                        <span className="font-normal">
                          {t("collection.optional")}
                        </span>
                      </span>
                      <input
                        type="text"
                        value={reference}
                        onChange={(event) => {
                          setReference(event.target.value);
                          attemptKey.current = null;
                        }}
                        maxLength={120}
                        className="min-h-10 rounded-lg border border-[#C9DAD0] px-3 text-sm text-[#14251C]"
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#486452]">
                      <span>
                        {t("collection.notes")}{" "}
                        <span className="font-normal">
                          {t("collection.optional")}
                        </span>
                      </span>
                      <input
                        type="text"
                        value={note}
                        onChange={(event) => {
                          setNote(event.target.value);
                          attemptKey.current = null;
                        }}
                        maxLength={500}
                        className="min-h-10 rounded-lg border border-[#C9DAD0] px-3 text-sm text-[#14251C]"
                      />
                    </label>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={!canRecord}
                onClick={() => setConfirmOpen(true)}
                className="min-h-12 w-full rounded-xl bg-[#15803D] px-6 text-base font-bold text-white shadow-sm hover:bg-[#116D35] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {t("collection.recordPayment", {
                  amount: money(entry.totalPaise),
                })}
              </button>
            </>
          ) : (
            <div className="rounded-2xl border border-[#DCE8DF] bg-white p-8 text-center text-sm text-[#607064]">
              {t("collection.noOutstanding")}{" "}
              <Link
                to={`/farmers/${encodeURIComponent(selectedFarmer.id)}`}
                className="font-semibold text-[#16703A] underline"
              >
                {t("collection.farmerDetails")}
              </Link>
              .
            </div>
          )}
        </div>
      )}

      {confirmOpen && selectedFarmer && (
        <dialog
          ref={dialogRef}
          aria-labelledby="payment-confirm-heading"
          onCancel={() => setConfirmOpen(false)}
          className="w-[min(92vw,520px)] rounded-2xl border border-[#DCE8DF] bg-white p-0 text-[#14251C] shadow-2xl backdrop:bg-[#0C2719A6]"
        >
          <div className="border-b border-[#E7EEE8] px-5 py-4">
            <h2 id="payment-confirm-heading" className="text-lg font-bold">
              {t("collection.confirmPayment")}
            </h2>
            <p className="mt-1 text-sm text-[#607064]">{selectedFarmer.name}</p>
          </div>
          <div className="max-h-[50vh] overflow-y-auto px-5 py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#607064]">
              {t("collection.selectedWorks")}
            </p>
            <ul className="space-y-2">
              {entry.allocations.map(({ work, amountPaise }) => (
                <li
                  key={work.key}
                  className="flex justify-between gap-3 text-sm"
                >
                  <span>
                    {work.machineryLabel}
                    {work.serviceName !== work.machineryLabel
                      ? ` · ${work.serviceName}`
                      : ""}
                  </span>
                  <strong className="shrink-0 tabular-nums">
                    {money(amountPaise)}
                  </strong>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-2 border-t border-[#E7EEE8] pt-3 text-sm">
              <p className="flex justify-between">
                <span>{t("collection.totalPayment")}</span>
                <strong className="text-green-700">
                  {money(entry.totalPaise)}
                </strong>
              </p>
              <p className="flex justify-between">
                <span>{t("collection.paymentMethod")}</span>
                <strong>
                  {method === "BANK"
                    ? t("collection.bank")
                    : method === "CASH"
                      ? t("collection.cash")
                      : method === "OTHER"
                        ? t("collection.other")
                        : t("collection.upi")}
                </strong>
              </p>
              <p className="flex justify-between">
                <span>{t("collection.remainingOutstanding")}</span>
                <strong className="text-red-700">
                  {money(Math.max(0, pendingPaise - entry.totalPaise))}
                </strong>
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E7EEE8] px-5 py-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
              className="min-h-10 rounded-lg border border-[#D7E3DB] px-4 text-sm font-semibold"
            >
              {t("collection.cancel")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void recordPayment()}
              className="min-h-10 rounded-lg bg-[#15803D] px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy
                ? t("collection.recording")
                : t("collection.confirmAmount", {
                    amount: money(entry.totalPaise),
                  })}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
