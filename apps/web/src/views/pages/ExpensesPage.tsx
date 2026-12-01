import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CalendarDays, Fuel, Wrench, Settings2, Layers, Wallet, Plus, Search, MoreVertical, ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Equipment, Expense, ExpenseCategory, ExpenseQuery, ExpenseSummary } from "@kisan/contracts";
import { catalogClient } from "../../services/catalog";
import { expensesClient } from "../../services/expenses";
import { localizedCurrency, localizedDate } from "../../i18n/format";

const categories: ExpenseCategory[] = ["FUEL", "REPAIR", "SERVICE", "SPARE_PARTS", "DRIVER_WAGES", "DRIVER_FOOD", "DRIVER_TRAVEL", "DRIVER_ACCOMMODATION", "DRIVER_MEDICAL", "DRIVER_OTHER", "TRANSPORTATION", "OTHER"];
const iconByCategory = { FUEL: Fuel, REPAIR: Wrench, SERVICE: Settings2, SPARE_PARTS: Layers, DRIVER_WAGES: Wallet, DRIVER_FOOD: Wallet, DRIVER_TRAVEL: Wallet, DRIVER_ACCOMMODATION: Wallet, DRIVER_MEDICAL: Wallet, DRIVER_OTHER: Wallet, TRANSPORTATION: Wallet, OTHER: Wallet } as const;
const toneByCategory = { FUEL: "bg-amber-50 text-amber-700", REPAIR: "bg-red-50 text-red-600", SERVICE: "bg-blue-50 text-blue-700", SPARE_PARTS: "bg-violet-50 text-violet-700", DRIVER_WAGES: "bg-emerald-50 text-emerald-700", DRIVER_FOOD: "bg-emerald-50 text-emerald-700", DRIVER_TRAVEL: "bg-emerald-50 text-emerald-700", DRIVER_ACCOMMODATION: "bg-emerald-50 text-emerald-700", DRIVER_MEDICAL: "bg-emerald-50 text-emerald-700", DRIVER_OTHER: "bg-emerald-50 text-emerald-700", TRANSPORTATION: "bg-teal-50 text-teal-700", OTHER: "bg-violet-50 text-violet-700" } as const;
const card = "rounded-xl border border-[#E2E8E5] bg-white shadow-sm";
const field = "min-h-10 rounded-lg border border-[#DDE6E0] bg-white px-3 text-sm text-[#14251C] focus-visible:outline-2 focus-visible:outline-[#15803D]";
const initialSummary: ExpenseSummary = { totalPaise: 0, fuelPaise: 0, repairPaise: 0, servicePaise: 0, otherPaise: 0, count: 0 };

export function ExpensesPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const message = (location.state as { message?: string } | null)?.message;
  const [filters, setFilters] = useState<Partial<ExpenseQuery>>({ sort: "date_desc", page: 1, pageSize: 5 });
  const [view, setView] = useState<"POSTED" | "DRAFT">((location.state as { view?: "POSTED" | "DRAFT" } | null)?.view ?? "POSTED");
  const [items, setItems] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(initialSummary);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const setFilter = (key: keyof ExpenseQuery, value: string) => setFilters((old) => ({ ...old, [key]: value || undefined, page: 1 }));
  useEffect(() => {
    let active = true;
    (async () => {
      const results: Equipment[] = [];
      for (let page = 1; page <= 20; page++) {
        const result = await catalogClient.equipment({ active: "all", page, pageSize: 100 });
        results.push(...result.items);
        if (results.length >= result.total) break;
      }
      if (active) setEquipment(results);
    })().catch(() => { if (active) setEquipment([]); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    Promise.all([
      expensesClient.list({ ...filters, status: view }),
      expensesClient.summary({ from: filters.from, to: filters.to, category: filters.category, equipmentId: filters.equipmentId }),
    ]).then(([list, totals]) => {
      if (!active) return;
      setItems(list.items); setTotal(list.total); setSummary(totals); setLoading(false);
    }).catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; };
  }, [filters, view, revision]);
  const hasFilters = Boolean(filters.from || filters.to || filters.category || filters.equipmentId || filters.q);
  const page = filters.page ?? 1, pageSize = filters.pageSize ?? 5;
  const voidItem = async (item: Expense) => {
    setMenuId(null);
    if (!window.confirm(t("expenses.deleteConfirm"))) return;
    await expensesClient.void(item.id);
    setRevision((value) => value + 1);
  };
  const stats = [
    ["total", summary.totalPaise, Wallet, "bg-green-50 text-green-700"],
    ["fuel", summary.fuelPaise, Fuel, "bg-amber-50 text-amber-600"],
    ["repair", summary.repairPaise, Wrench, "bg-red-50 text-red-600"],
    ["service", summary.servicePaise, Settings2, "bg-blue-50 text-blue-700"],
    ["other", summary.otherPaise, Layers, "bg-violet-50 text-violet-700"],
  ] as const;
  return <div className="space-y-4 pb-5">
    {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-50 text-green-700"><Wallet size={23} /></span>
        <div><h1 className="text-2xl font-bold tracking-tight text-[#102318] md:text-[28px]">{t("expenses.title")}</h1><p className="text-sm text-[#62736A]">{t("expenses.subtitle")}</p></div>
      </div>
      <Link to="/expenses/add" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#14532D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534]"><Plus size={17} />{t("expenses.add")}</Link>
    </header>
    <section aria-label={t("expenses.scope")} className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {stats.map(([key, value, Icon, tone]) => <div key={key} className={`${card} ${key === "total" ? "col-span-2 sm:col-span-1" : ""} flex items-center gap-2.5 px-3 py-3.5`}><span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={19} /></span><div className="min-w-0"><p className="text-xs font-semibold text-[#33473B]">{t(`expenses.${key}`)}</p><p className="truncate text-base font-bold tabular-nums text-[#12251A] md:text-lg">{localizedCurrency(value)}</p></div></div>)}
    </section>
    <p className="-mt-2 text-xs text-[#68796F]">{t("expenses.scope")} Â· {filters.from || filters.to ? `${filters.from || "â€¦"} â€“ ${filters.to || "â€¦"}` : t("expenses.allDates")}</p>
    <section className={`${card} flex flex-wrap items-center gap-2 p-3`} aria-label={t("expenses.clearFilters")}>
      <div className="flex w-full items-center gap-2 sm:w-auto"><CalendarDays size={15} className="hidden shrink-0 text-[#56675D] sm:block" /><input className={`${field} min-w-0 flex-1 sm:w-40`} type="date" value={filters.from ?? ""} onChange={(event) => setFilter("from", event.target.value)} aria-label={t("expenses.from")} /><span className="text-xs text-[#8A9990]">â€“</span><input className={`${field} min-w-0 flex-1 sm:w-40`} type="date" value={filters.to ?? ""} onChange={(event) => setFilter("to", event.target.value)} aria-label={t("expenses.to")} /></div>
      <select className={field} value={filters.category ?? ""} onChange={(event) => setFilter("category", event.target.value)} aria-label={t("expenses.category")}><option value="">{t("expenses.allCategories")}</option>{categories.map((category) => <option key={category} value={category}>{t(`expenses.categories.${category}`)}</option>)}</select>
      <select className={field} value={filters.equipmentId ?? ""} onChange={(event) => setFilter("equipmentId", event.target.value)} aria-label={t("expenses.equipment")}><option value="">{t("expenses.allEquipment")}</option>{equipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <div className="relative min-w-[180px] flex-1 lg:max-w-xs lg:ml-auto"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-[#65766C]" /><input className={`${field} w-full pl-9`} value={filters.q ?? ""} onChange={(event) => setFilter("q", event.target.value)} placeholder={t("expenses.search")} aria-label={t("expenses.search")} /></div>
      {hasFilters && <button type="button" className="text-xs font-semibold text-green-700 hover:underline" onClick={() => setFilters({ sort: filters.sort, page: 1, pageSize })}>{t("expenses.clearFilters")}</button>}
    </section>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8EEEA] px-4 py-3">
        <div className="flex rounded-lg bg-[#F1F6F2] p-0.5 text-xs font-semibold"><button type="button" className={`rounded-md px-3 py-1.5 ${view === "POSTED" ? "bg-white text-green-800 shadow-sm" : "text-[#66766C]"}`} onClick={() => { setView("POSTED"); setFilters((old) => ({ ...old, page: 1 })); }}>{t("expenses.posted")}</button><button type="button" className={`rounded-md px-3 py-1.5 ${view === "DRAFT" ? "bg-white text-green-800 shadow-sm" : "text-[#66766C]"}`} onClick={() => { setView("DRAFT"); setFilters((old) => ({ ...old, page: 1 })); }}>{t("expenses.drafts")}</button></div>
        <select className={field} value={filters.sort} onChange={(event) => setFilter("sort", event.target.value)} aria-label={t("expenses.date")}><option value="date_desc">{t("expenses.sortDateNewest")}</option><option value="date_asc">{t("expenses.sortDateOldest")}</option><option value="amount_desc">{t("expenses.sortAmountHigh")}</option><option value="amount_asc">{t("expenses.sortAmountLow")}</option></select>
      </div>
      {error ? <div className="p-8 text-center"><p role="alert">{t("expenses.loadError")}</p><button onClick={() => setRevision((value) => value + 1)} className="mt-2 text-green-700 underline">{t("expenses.retry")}</button></div> : loading ? <div className="animate-pulse space-y-3 p-4">{[1,2,3,4].map((value) => <div key={value} className="h-12 rounded-lg bg-gray-100" />)}</div> : items.length === 0 ? <p className="p-8 text-center text-sm text-[#68796F]">{hasFilters ? t("expenses.noExpenses") : t("expenses.noExpensesYet")}</p> : <>
        <div className="hidden overflow-visible md:block"><table className="w-full table-fixed text-left text-sm"><thead className="bg-[#F7FAF8] text-xs font-semibold text-[#506157]"><tr><th className="w-[13%] px-4 py-3">{t("expenses.date")}</th><th className="w-[23%] px-3 py-3">{t("expenses.expenseDetails")}</th><th className="w-[15%] px-3 py-3">{t("expenses.category")}</th><th className="w-[16%] px-3 py-3">{t("expenses.equipment")}</th><th className="w-[14%] px-3 py-3 text-right">{t("expenses.amount")}</th><th className="px-3 py-3">{t("expenses.notes")}</th><th className="w-16 px-3 py-3 text-right">{t("expenses.actions")}</th></tr></thead><tbody>{items.map((item) => { const Icon = iconByCategory[item.category ?? "OTHER"]; return <tr key={item.id} className="border-t border-[#ECF0ED] hover:bg-[#FAFCFA]"><td className="px-4 py-3 text-[#52645A]">{item.expenseDate ? localizedDate(item.expenseDate) : "â€”"}</td><td className="px-3 py-3"><Link to={`/expenses/${item.id}`} className="flex items-center gap-2 font-semibold text-[#17251C] hover:text-green-700"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${toneByCategory[item.category ?? "OTHER"]}`}><Icon size={16} /></span><span className="truncate">{item.title || t("expenses.draft")}</span></Link></td><td className="px-3 py-3"><span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 text-xs font-semibold ${toneByCategory[item.category ?? "OTHER"]}`}>{item.category ? t(`expenses.categories.${item.category}`) : "â€”"}</span></td><td className="truncate px-3 py-3 text-[#34473B]">{item.equipmentName || t("expenses.general")}</td><td className="px-3 py-3 text-right font-bold tabular-nums">{item.amountPaise !== undefined ? localizedCurrency(item.amountPaise) : "â€”"}</td><td className="truncate px-3 py-3 text-xs text-[#56675D]" title={item.notes}>{item.notes || "â€”"}</td><td className="relative px-3 py-3 text-right"><button type="button" onClick={() => setMenuId(menuId === item.id ? null : item.id)} aria-label={t("expenses.actions")} aria-expanded={menuId === item.id} className="rounded-lg p-1.5 hover:bg-[#EAF3EB] focus-visible:outline-2 focus-visible:outline-green-600"><MoreVertical size={17} /></button>{menuId === item.id && <div className="absolute right-3 top-10 z-30 w-40 rounded-lg border border-[#DBE7DD] bg-white p-1 text-left shadow-lg"><Link className="block rounded px-2 py-2 text-xs hover:bg-green-50" to={`/expenses/${item.id}`}>{t("expenses.view")}</Link><Link className="block rounded px-2 py-2 text-xs hover:bg-green-50" to={`/expenses/${item.id}/edit`}>{t("expenses.editAction")}</Link>{item.receipt && <a className="block rounded px-2 py-2 text-xs hover:bg-green-50" href={expensesClient.receiptUrl(item.id)} target="_blank" rel="noreferrer">{t("expenses.receiptView")}</a>}<button className="w-full rounded border-t px-2 py-2 text-left text-xs text-red-700 hover:bg-red-50" onClick={() => void voidItem(item)}>{t("expenses.delete")}</button></div>}</td></tr>; })}</tbody></table></div>
        <div className="divide-y divide-[#ECF0ED] md:hidden">{items.map((item) => { const Icon = iconByCategory[item.category ?? "OTHER"]; return <div key={item.id} className="space-y-2 p-4"><div className="flex items-start justify-between gap-2"><Link className="flex min-w-0 items-center gap-2 font-semibold" to={`/expenses/${item.id}`}><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${toneByCategory[item.category ?? "OTHER"]}`}><Icon size={17} /></span><span className="truncate">{item.title || t("expenses.draft")}</span></Link><strong className="shrink-0 tabular-nums">{item.amountPaise !== undefined ? localizedCurrency(item.amountPaise) : "â€”"}</strong></div><p className="text-xs text-[#637469]">{item.expenseDate ? localizedDate(item.expenseDate) : "â€”"} Â· {item.category ? t(`expenses.categories.${item.category}`) : "â€”"} Â· {item.equipmentName || t("expenses.general")}</p><div className="flex gap-3 text-xs font-semibold"><Link to={`/expenses/${item.id}`}>{t("expenses.view")}</Link><Link to={`/expenses/${item.id}/edit`}>{t("expenses.editAction")}</Link><button className="text-red-700" onClick={() => void voidItem(item)}>{t("expenses.delete")}</button></div></div>; })}</div>
      </>}
      <footer className="flex items-center justify-between gap-2 border-t border-[#E8EEEA] px-4 py-3 text-xs text-[#637469]"><span>{t("expenses.showing", { from: total ? (page - 1) * pageSize + 1 : 0, to: Math.min(page * pageSize, total), total })}</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setFilters((old) => ({ ...old, page: page - 1 }))} className="rounded-lg border px-2 py-1.5 disabled:opacity-40" aria-label={t("expenses.previous")}><ArrowLeft size={15} /></button><button type="button" disabled={page * pageSize >= total} onClick={() => setFilters((old) => ({ ...old, page: page + 1 }))} className="rounded-lg border px-2 py-1.5 disabled:opacity-40" aria-label={t("expenses.next")}><ArrowRight size={15} /></button></div></footer>
    </section>
  </div>;
}

