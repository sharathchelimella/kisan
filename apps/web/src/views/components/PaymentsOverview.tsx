import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { Banknote, CheckCircle2, Clock3, Search, Users } from "lucide-react";
import type { Farmer } from "@kisan/contracts";
import { buildPaymentsOverview } from "../../models/payments-overview";
import { listAllFarmers } from "../../services/farmers";
import { paymentClient, type DueItem } from "../../services/payments";
import { subscribeDataSync } from "../../services/sync";
import { localizedCurrency } from "../../i18n/format";

const money = localizedCurrency;

async function allCurrentDues() {
  const items: DueItem[] = [];
  for (let page = 1; ; page++) {
    const result = await paymentClient.dues({ page, pageSize: 100 });
    items.push(...result.items);
    if (page * 100 >= result.total || !result.items.length) break;
  }
  return items;
}

type BalanceFilter = "OUTSTANDING" | "SETTLED" | "ALL";

export function PaymentsOverview() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [dues, setDues] = useState<DueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [village, setVillage] = useState(() => params.get("village") ?? "ALL");
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>(() => {
    const requested = params.get("balance");
    return requested === "SETTLED" || requested === "ALL"
      ? requested
      : "OUTSTANDING";
  });

  function collectionPath(farmerId: string) {
    const next = new URLSearchParams();
    if (search.trim()) next.set("q", search.trim());
    if (village !== "ALL") next.set("village", village);
    if (balanceFilter !== "OUTSTANDING") next.set("balance", balanceFilter);
    next.set("farmerId", farmerId);
    return `/payments?${next}`;
  }

  useEffect(
    () =>
      subscribeDataSync(["payments", "invoices", "jobs", "farmers"], () =>
        setRevision((value) => value + 1),
      ),
    [],
  );

  useEffect(() => {
    let live = true;
    setLoading(true);
    void Promise.all([listAllFarmers(), allCurrentDues()])
      .then(([farmerRecords, dueRecords]) => {
        if (!live) return;
        setFarmers(farmerRecords);
        setDues(dueRecords);
        setError("");
      })
      .catch(() => {
        if (live) setError(t("collection.loadError"));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [revision, t]);

  const overview = useMemo(
    () => buildPaymentsOverview(farmers, dues),
    [farmers, dues],
  );
  const villages = useMemo(
    () =>
      [
        ...new Set(
          overview.farmers.map((farmer) => farmer.village).filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [overview.farmers],
  );
  const visibleFarmers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return overview.farmers.filter((farmer) => {
      if (village !== "ALL" && farmer.village !== village) return false;
      if (balanceFilter === "OUTSTANDING" && farmer.pendingPaise <= 0)
        return false;
      if (balanceFilter === "SETTLED" && farmer.pendingPaise > 0) return false;
      return (
        !query ||
        farmer.name.toLocaleLowerCase().includes(query) ||
        farmer.village.toLocaleLowerCase().includes(query) ||
        farmer.mobile?.includes(query)
      );
    });
  }, [overview.farmers, search, village, balanceFilter]);

  const cards = [
    {
      label: t("collection.totalOutstanding"),
      value: money(overview.totalOutstandingPaise),
      icon: Banknote,
      color: "text-red-700 bg-red-50",
    },
    {
      label: t("collection.farmersWithDues"),
      value: String(overview.farmersWithDues),
      icon: Users,
      color: "text-green-700 bg-green-50",
    },
    {
      label: t("collection.unpaidWorks"),
      value: String(overview.unpaidWorks),
      icon: Clock3,
      color: "text-amber-700 bg-amber-50",
    },
    {
      label: t("collection.partialWorks"),
      value: String(overview.partiallyPaidWorks),
      icon: CheckCircle2,
      color: "text-blue-700 bg-blue-50",
    },
  ];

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
      <p className="mt-1 text-sm text-[#607064]">
        {t("collection.description")}
      </p>
      <p className="mt-1 text-xs text-[#607064]">
        {t("collection.cutoffNote")}
      </p>

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRevision((value) => value + 1)}
            className="ml-auto font-semibold underline"
          >
            {t("collection.retry")}
          </button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="min-w-0 rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}
              >
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-[#52675A]">
                {label}
              </span>
            </div>
            <strong className="mt-2 block text-xl font-extrabold tabular-nums text-[#14251C] sm:text-2xl">
              {loading ? (
                <span className="block h-7 w-20 animate-pulse rounded bg-[#EFF5F0]" />
              ) : (
                value
              )}
            </strong>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[#DCE8DF] bg-white p-3 shadow-sm">
        <label className="flex min-h-11 min-w-[230px] flex-1 items-center gap-2 rounded-xl border border-[#D7E3DB] px-3 text-[#55715E] focus-within:border-[#15803D] focus-within:ring-2 focus-within:ring-green-100">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t("collection.searchLabel")}
            placeholder={t("collection.search")}
            className="w-full bg-transparent text-sm text-[#14251C] outline-none"
          />
        </label>
        <select
          aria-label={t("collection.villageFilter")}
          value={village}
          onChange={(event) => setVillage(event.target.value)}
          className="min-h-11 min-w-[135px] rounded-xl border border-[#D7E3DB] bg-white px-3 text-sm font-semibold text-[#174B2A]"
        >
          <option value="ALL">{t("collection.allVillages")}</option>
          {villages.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("collection.balanceFilter")}
          value={balanceFilter}
          onChange={(event) =>
            setBalanceFilter(event.target.value as BalanceFilter)
          }
          className="min-h-11 min-w-[175px] rounded-xl border border-[#D7E3DB] bg-white px-3 text-sm font-semibold text-[#174B2A]"
        >
          <option value="OUTSTANDING">
            {t("collection.outstandingFarmers")}
          </option>
          <option value="SETTLED">{t("collection.settledFarmers")}</option>
          <option value="ALL">{t("collection.allFarmers")}</option>
        </select>
        {(search || village !== "ALL" || balanceFilter !== "OUTSTANDING") && (
          <button
            type="button"
            onClick={() => {
              setParams(new URLSearchParams(), { replace: true });
              setSearch("");
              setVillage("ALL");
              setBalanceFilter("OUTSTANDING");
            }}
            className="min-h-11 px-2 text-sm font-semibold text-[#16703A] hover:underline"
          >
            {t("collection.clearFilters")}
          </button>
        )}
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-[#DCE8DF] bg-white shadow-sm">
        <div className="border-b border-[#E7EEE8] px-4 py-3.5">
          <h2 className="text-base font-bold text-[#14251C]">
            {t("collection.outstandingFarmers")}
          </h2>
          <p className="mt-0.5 text-xs text-[#607064]">
            {t("collection.balanceNote")}
          </p>
        </div>
        {loading ? (
          <div
            role="status"
            aria-label={t("collection.loadingBalances")}
            className="space-y-3 p-4"
          >
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-14 animate-pulse rounded-lg bg-[#EFF5F0]"
              />
            ))}
          </div>
        ) : visibleFarmers.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-[#607064]">
            {overview.farmers.length === 0
              ? t("collection.noFarmers")
              : t("collection.noMatches")}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F3F8F4] text-xs font-semibold text-[#486452]">
                  <tr>
                    <th className="px-3 py-3">{t("collection.serial")}</th>
                    <th className="px-3 py-3">{t("collection.farmerName")}</th>
                    <th className="px-3 py-3">{t("collection.phone")}</th>
                    <th className="px-3 py-3">{t("collection.village")}</th>
                    <th className="px-3 py-3 text-center">
                      {t("collection.outstandingWorks")}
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
                    <th className="px-3 py-3 text-center">
                      {t("collection.action")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EEE8]">
                  {visibleFarmers.map((farmer, index) => (
                    <tr key={farmer.farmerId} className="hover:bg-[#FAFCFA]">
                      <td className="px-3 py-3 text-[#607064]">{index + 1}</td>
                      <td className="px-3 py-3 font-bold text-[#14251C]">
                        {farmer.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[#405647]">
                        {farmer.mobile ? `+91 ${farmer.mobile}` : "—"}
                      </td>
                      <td className="px-3 py-3 text-[#405647]">
                        {farmer.village || "—"}
                      </td>
                      <td className="px-3 py-3 text-center font-semibold tabular-nums">
                        {farmer.works}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                        {money(farmer.totalPaise)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-green-700">
                        {money(farmer.paidPaise)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-red-700">
                        {money(farmer.pendingPaise)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Link
                          to={
                            farmer.pendingPaise > 0
                              ? collectionPath(farmer.farmerId)
                              : `/farmers/${encodeURIComponent(farmer.farmerId)}`
                          }
                          className="inline-flex min-h-9 items-center justify-center rounded-lg bg-[#15803D] px-3 text-xs font-bold text-white hover:bg-[#116D35]"
                        >
                          {farmer.pendingPaise > 0
                            ? t("collection.collectPayment")
                            : t("collection.viewDetails")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-[#E7EEE8] lg:hidden">
              {visibleFarmers.map((farmer, index) => (
                <article key={farmer.farmerId} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#14251C]">
                        {index + 1}. {farmer.name}
                      </h3>
                      <p className="text-xs text-[#607064]">
                        {farmer.village || "—"} ·{" "}
                        {farmer.mobile ? `+91 ${farmer.mobile}` : "—"}
                      </p>
                    </div>
                    <strong className="shrink-0 font-bold tabular-nums text-red-700">
                      {money(farmer.pendingPaise)}
                    </strong>
                  </div>
                  <p className="mt-2 text-xs text-[#607064]">
                    {t("collection.outstandingCount", {
                      count: farmer.works,
                      total: money(farmer.totalPaise),
                      paid: money(farmer.paidPaise),
                    })}
                  </p>
                  <Link
                    to={
                      farmer.pendingPaise > 0
                        ? collectionPath(farmer.farmerId)
                        : `/farmers/${encodeURIComponent(farmer.farmerId)}`
                    }
                    className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-[#15803D] px-3 text-xs font-bold text-white"
                  >
                    {farmer.pendingPaise > 0
                      ? t("collection.collectPayment")
                      : t("collection.viewDetails")}
                  </Link>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
