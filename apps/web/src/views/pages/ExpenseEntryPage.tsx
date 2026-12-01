import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Banknote, Check, CheckCircle2, CreditCard, FileText, Fuel, Layers, Settings2, Smartphone, Upload, Wallet, Wrench, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { expenseInputSchema, type Equipment, type Expense, type ExpenseCategory, type ExpenseInput } from "@kisan/contracts";
import { catalogClient } from "../../services/catalog";
import { expensesClient } from "../../services/expenses";
import { driversClient } from "../../services/drivers";
import type { Driver } from "@kisan/contracts";
import { localizedCurrency, localizedDate } from "../../i18n/format";

const categories: ExpenseCategory[] = ["FUEL", "REPAIR", "SERVICE", "SPARE_PARTS", "DRIVER_WAGES", "DRIVER_FOOD", "DRIVER_TRAVEL", "DRIVER_ACCOMMODATION", "DRIVER_MEDICAL", "DRIVER_OTHER", "TRANSPORTATION", "OTHER"];
const iconByCategory = { FUEL: Fuel, REPAIR: Wrench, SERVICE: Settings2, SPARE_PARTS: Layers, DRIVER_WAGES: Wallet, DRIVER_FOOD: Wallet, DRIVER_TRAVEL: Wallet, DRIVER_ACCOMMODATION: Wallet, DRIVER_MEDICAL: Wallet, DRIVER_OTHER: Wallet, TRANSPORTATION: Wallet, OTHER: Wallet } as const;
const card = "rounded-xl border border-[#E0E9E2] bg-white p-4 shadow-sm md:p-5";
const inputClass = "min-h-10 w-full rounded-lg border border-[#D6E2D9] bg-white px-3 text-sm text-[#14251C] focus-visible:outline-2 focus-visible:outline-[#15803D] disabled:bg-[#F8FAF8]";
const labelClass = "mb-1.5 block text-xs font-semibold text-[#425549]";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function toPaise(text: string): number | undefined {
  if (!/^\d+(?:\.\d{1,2})?$/.test(text.trim())) return undefined;
  const [rupees, paise = ""] = text.trim().split(".");
  const value = Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
  return Number.isSafeInteger(value) ? value : undefined;
}
function toRupees(paise?: number) { return paise === undefined ? "" : (paise / 100).toFixed(paise % 100 ? 2 : 0); }
const empty = (): ExpenseInput => ({ expenseDate: today(), equipmentId: null, status: "POSTED" });

export function ExpenseEntryPage({ mode }: { mode: "new" | "edit" | "view" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const readOnly = mode === "view";
  const [form, setForm] = useState<ExpenseInput>(() => ({ ...empty(), ...(params.get("driverId") && { driverId: params.get("driverId"), category: "DRIVER_FOOD" }) }));
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [amount, setAmount] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [equipmentSearch, setEquipmentSearch] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [recent, setRecent] = useState<Expense[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [record, setRecord] = useState<Expense | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState((location.state as { message?: string } | null)?.message ?? "");
  const [uploading, setUploading] = useState(false);
  const update = <K extends keyof ExpenseInput>(key: K, value: ExpenseInput[K]) => { setForm((old) => ({ ...old, [key]: value })); setDirty(true); setSuccess(""); };
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file); setFilePreview(url);
    return () => { URL.revokeObjectURL(url); setFilePreview(""); };
  }, [file]);

  useEffect(() => {
    let active = true;
    (async () => {
      const list: Equipment[] = [];
      for (let page = 1; page <= 20; page++) {
        const result = await catalogClient.equipment({ active: "all", page, pageSize: 100 });
        list.push(...result.items);
        if (list.length >= result.total) break;
      }
      if (active) setEquipment(list);
    })().catch(() => {});
    expensesClient.list({ page: 1, pageSize: 3, sort: "created_desc" }).then((result) => { if (active) setRecent(result.items); }).catch(() => {});
    driversClient.list().then((result) => { if (active) setDrivers(result); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!id) return;
    let active = true;
    expensesClient.get(id).then((item) => {
      if (!active) return;
      setRecord(item);
      setForm({ expenseDate: item.expenseDate, category: item.category, title: item.title, equipmentId: item.equipmentId ?? null, driverId: item.driverId ?? null, amountPaise: item.amountPaise, quantity: item.quantity, quantityUnit: item.quantityUnit, unitPricePaise: item.unitPricePaise, method: item.method, notes: item.notes, status: item.status === "DRAFT" ? "DRAFT" : "POSTED" });
      setAmount(toRupees(item.amountPaise)); setUnitPrice(toRupees(item.unitPricePaise)); setLoading(false);
    }).catch(() => { if (active) { setError("LOAD_ERROR"); setLoading(false); } });
    return () => { active = false; };
  }, [id]);
  const quantityEnabled = form.category === "FUEL" || form.category === "SPARE_PARTS";
  const driverRelated = Boolean(form.category?.startsWith("DRIVER_")) || (form.category === "FUEL" && Boolean(form.driverId));
  const selectedEquipment = equipment.find((item) => item.id === form.equipmentId);
  const visibleEquipment = useMemo(() => equipment.filter((item) => item.name.toLowerCase().includes(equipmentSearch.toLowerCase())), [equipment, equipmentSearch]);
  const visibleCategories = categories.filter((category) => t(`expenses.categories.${category}`).toLowerCase().includes(categorySearch.toLowerCase()));
  const computedAmount = form.quantity && unitPrice ? Math.round(form.quantity * (toPaise(unitPrice) ?? 0)) : undefined;
  function changeQuantity(value: string) {
    const quantity = value === "" ? undefined : Number(value);
    const price = toPaise(unitPrice);
    setForm((old) => ({ ...old, quantity, quantityUnit: old.category === "FUEL" ? "LITRE" : "UNIT", ...(quantity && price ? { amountPaise: Math.round(quantity * price) } : {}) }));
    if (quantity && price) setAmount(toRupees(Math.round(quantity * price)));
    setDirty(true);
  }
  function changeUnitPrice(value: string) {
    setUnitPrice(value);
    const price = toPaise(value);
    setForm((old) => ({ ...old, unitPricePaise: price, ...(old.quantity && price ? { amountPaise: Math.round(old.quantity * price) } : {}) }));
    if (form.quantity && price) setAmount(toRupees(Math.round(form.quantity * price)));
    setDirty(true);
  }
  function changeAmount(value: string) { setAmount(value); update("amountPaise", toPaise(value)); }
  function chooseFile(selected?: File) {
    if (!selected) return;
    if (!(["image/jpeg", "image/png", "application/pdf"].includes(selected.type)) || selected.size > 5 * 1024 * 1024) { setError(t("expenses.invalidReceipt")); return; }
    setFile(selected); setDirty(true); setError("");
  }
  function leave() { if (!dirty || window.confirm(t("expenses.discard"))) navigate("/expenses"); }
  async function save(status: "DRAFT" | "POSTED") {
    if (saving) return;
    if (status === "POSTED" && form.category === "DRIVER_WAGES") { setError(t("drivers.wageWorkflow")); return; }
    const payload: ExpenseInput = { ...form, status, amountPaise: toPaise(amount), unitPricePaise: unitPrice ? toPaise(unitPrice) : undefined };
    if (!quantityEnabled) { payload.quantity = undefined; payload.quantityUnit = undefined; payload.unitPricePaise = undefined; }
    const parsed = expenseInputSchema.safeParse(payload);
    if (!parsed.success) { setError(status === "POSTED" && (payload.amountPaise === undefined || payload.amountPaise <= 0) ? t("expenses.invalidAmount") : t("expenses.required")); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      let saved = await expensesClient.save(parsed.data, id ?? record?.id);
      setRecord(saved);
      if (file) { setUploading(true); saved = await expensesClient.attach(saved.id, file); setUploading(false); }
      setRecord(saved); setDirty(false); setFile(null);
      setSuccess(status === "DRAFT" ? t("expenses.draftSuccess") : t("expenses.savedSuccess"));
      const latest = await expensesClient.list({ page: 1, pageSize: 3, sort: "created_desc" });
      setRecent(latest.items);
      if (status === "DRAFT") navigate("/expenses", { state: { message: t("expenses.draftSuccess"), view: status } });
      else navigate(`/expenses/${saved.id}`, { replace: mode === "new", state: { message: t("expenses.savedSuccess") } });
    } catch (caught) { setError(caught instanceof Error ? caught.message : t("expenses.loadError")); }
    finally { setSaving(false); setUploading(false); }
  }
  const title = mode === "new" ? t("expenses.add") : mode === "edit" ? t("expenses.edit") : t("expenses.details");
  const CategoryIcon = iconByCategory[form.category ?? "OTHER"];
  return <div className="space-y-4 pb-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-start gap-3"><button type="button" onClick={leave} aria-label={t("expenses.back")} className="mt-1 rounded-lg border border-[#DCE6DE] p-2 text-green-800 hover:bg-green-50"><ArrowLeft size={19} /></button><div><h1 className="text-2xl font-bold tracking-tight md:text-[28px]">{title}</h1><p className="text-sm text-[#65756C]">{t("expenses.addSubtitle")}</p></div></div>{readOnly && record && <div className="flex gap-2">{record.status !== "VOID" && <Link to={`/expenses/${id}/edit`} className="rounded-lg border border-green-700 px-4 py-2 text-sm font-semibold text-green-800">{t("expenses.editAction")}</Link>}<Link to="/expenses/add" className="rounded-lg bg-[#166534] px-4 py-2 text-sm font-semibold text-white">{t("expenses.add")}</Link></div>}</header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error === "LOAD_ERROR" ? t("expenses.loadError") : error}</p>}
    {success && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{success}</p>}
    {loading ? <div className={`${card} h-96 animate-pulse bg-[#F3F7F4]`} /> : <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(300px,2fr)]">
      <section className={card}><h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><span className="rounded-lg bg-green-50 p-2 text-green-700"><Wallet size={19} /></span>{t("expenses.expenseDetails")}</h2><div className="grid gap-4 sm:grid-cols-2">
        <label><span className={labelClass}>{t("expenses.expenseDate")} *</span><input className={inputClass} type="date" disabled={readOnly} value={form.expenseDate ?? ""} onChange={(event) => update("expenseDate", event.target.value)} /></label>
        <div><label className={labelClass} htmlFor="expense-category-search">{t("expenses.category")} *</label><input id="expense-category-search" aria-label={t("expenses.category")} className={`${inputClass} mb-1.5`} disabled={readOnly} value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} placeholder={t("expenses.category")} /><select className={inputClass} disabled={readOnly} value={form.category ?? ""} onChange={(event) => { const value = event.target.value as ExpenseCategory; setForm((old) => ({ ...old, category: value || undefined, quantity: undefined, quantityUnit: undefined, unitPricePaise: undefined })); setUnitPrice(""); setDirty(true); }} aria-label={`${t("expenses.category")} *`}><option value="">{t("expenses.allCategories")}</option>{form.category && !visibleCategories.includes(form.category) && <option value={form.category}>{t(`expenses.categories.${form.category}`)}</option>}{visibleCategories.map((category) => <option key={category} value={category}>{t(`expenses.categories.${category}`)}</option>)}</select></div>
        <label><span className={labelClass}>{t("expenses.titleField")} *</span><input className={inputClass} disabled={readOnly} value={form.title ?? ""} onChange={(event) => update("title", event.target.value)} placeholder={t("expenses.titlePlaceholder")} maxLength={120} /></label>
        <div><label className={labelClass} htmlFor="expense-equipment-search">{t("expenses.equipment")}</label><input id="expense-equipment-search" className={`${inputClass} mb-1.5`} disabled={readOnly} value={equipmentSearch} onChange={(event) => setEquipmentSearch(event.target.value)} placeholder={t("expenses.searchEquipment")} /><select className={inputClass} disabled={readOnly} value={form.equipmentId ?? ""} onChange={(event) => update("equipmentId", event.target.value || null)} aria-label={t("expenses.equipment")}><option value="">{t("expenses.general")}</option>{selectedEquipment && !visibleEquipment.some((item) => item.id === selectedEquipment.id) && <option value={selectedEquipment.id}>{selectedEquipment.name}</option>}{visibleEquipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        {driverRelated && <label className="sm:col-span-2"><span className={labelClass}>{t("drivers.driver")} *</span><select className={inputClass} disabled={readOnly} value={form.driverId ?? ""} onChange={(event) => update("driverId", event.target.value || null)}><option value="">{t("drivers.selectDriver")}</option>{drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label>}
        {form.category === "DRIVER_WAGES" && <p className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{t("drivers.wageWorkflow")} {form.driverId && <Link className="font-semibold underline" to={`/drivers/${form.driverId}`}>{t("drivers.profile")}</Link>}</p>}
        {quantityEnabled && <div><label><span className={labelClass}>{t(form.category === "FUEL" ? "expenses.quantityLitres" : "expenses.quantityUnits")}</span><input className={inputClass} disabled={readOnly} type="number" min="0" step="0.01" value={form.quantity ?? ""} onChange={(event) => changeQuantity(event.target.value)} /></label><label className="mt-2 block"><span className={labelClass}>{t(form.category === "FUEL" ? "expenses.priceLitre" : "expenses.priceUnit")}</span><input className={inputClass} disabled={readOnly} type="number" min="0" step="0.01" value={unitPrice} onChange={(event) => changeUnitPrice(event.target.value)} /></label></div>}
        <label className={quantityEnabled ? "" : "sm:col-span-2"}><span className={labelClass}>{t("expenses.amount")} (₹) *</span><input className={inputClass} disabled={readOnly || Boolean(computedAmount)} inputMode="decimal" value={amount} onChange={(event) => changeAmount(event.target.value)} placeholder="0.00" /></label>
        <div className="sm:col-span-2"><span className={labelClass}>{t("expenses.paymentMethod")} *</span><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(["CASH", "UPI", "BANK", "OTHER"] as const).map((method) => { const Icon = { CASH: Banknote, UPI: Smartphone, BANK: CreditCard, OTHER: Wallet }[method]; return <button key={method} type="button" disabled={readOnly} onClick={() => update("method", method)} className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-green-600 ${form.method === method ? "border-green-700 bg-green-50 text-green-800" : "border-[#DCE6DE] text-[#56675D] hover:bg-green-50"}`}><Icon size={15} />{t(`expenses.methods.${method}`)}</button>; })}</div></div>
        <label className="sm:col-span-2"><span className={labelClass}>{t("expenses.notes")}</span><textarea className={`${inputClass} min-h-20 py-2`} disabled={readOnly} value={form.notes ?? ""} onChange={(event) => update("notes", event.target.value)} placeholder={t("expenses.notePlaceholder")} maxLength={2000} /></label>
        <div className="sm:col-span-2">
          <span className={labelClass}>{t("expenses.uploadReceipt")}</span>
          {!readOnly && <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }} className="flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#BDD5C4] bg-[#FAFCFA] text-xs text-[#637469] hover:border-green-600"><Upload size={18} className="mb-1 text-green-700" />{t("expenses.uploadHelp")}<input className="sr-only" type="file" accept="image/jpeg,image/png,application/pdf" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>}
          {file && <div className="mt-2 flex items-center gap-2 text-xs">{filePreview ? <img src={filePreview} alt="" className="h-10 w-10 rounded object-cover" /> : <FileText size={17} />}<span className="min-w-0 flex-1 truncate">{file.name} · {(file.size / 1024).toFixed(0)} KB · {t(uploading ? "expenses.uploadProgress" : "expenses.receiptReady")}</span><button type="button" onClick={() => setFile(null)} aria-label={t("expenses.removeReceipt")}><X size={15} /></button></div>}
          {record?.receipt && !file && <div className="mt-2 flex items-center gap-2 text-xs text-green-700"><CheckCircle2 size={15} /><span className="min-w-0 truncate">{record.receipt.fileName} · {t("expenses.receiptSaved")}</span><a href={expensesClient.receiptUrl(record.id)} target="_blank" rel="noreferrer" className="ml-auto shrink-0 underline">{t("expenses.receiptView")}</a>{!readOnly && <button type="button" onClick={async () => { setRecord(await expensesClient.removeReceipt(record.id)); }} className="shrink-0 underline">{t("expenses.removeReceipt")}</button>}</div>}
        </div>
      </div>{!readOnly && <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#E8EFEA] pt-4"><button type="button" onClick={leave} className="min-h-10 rounded-lg border border-[#DCE6DE] px-4 text-sm font-semibold">{t("expenses.cancel")}</button><button type="button" disabled={saving} onClick={() => void save("DRAFT")} className="min-h-10 rounded-lg border border-green-700 bg-green-50 px-4 text-sm font-semibold text-green-800 disabled:opacity-50">{t("expenses.saveDraft")}</button><button type="button" disabled={saving} onClick={() => void save("POSTED")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white disabled:opacity-50"><Check size={16} />{saving ? t("expenses.saving") : mode === "edit" ? t("expenses.saveChanges") : t("expenses.saveExpense")}</button></div>}</section>
      <aside className="space-y-4"><section className={card}><div className="flex items-center justify-between"><h2 className="text-base font-bold">{t("expenses.preview")}</h2><span className="rounded-full bg-[#EAF4EC] px-2 py-0.5 text-xs font-semibold text-green-800">{record?.status === "VOID" ? t("expenses.void") : record && !dirty ? t(record.status === "DRAFT" ? "expenses.draft" : "expenses.saved") : t("expenses.draft")}</span></div><div className="mt-4 flex items-center gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-700"><CategoryIcon size={19} /></span><div><p className="text-xs text-[#65756C]">{form.category ? t(`expenses.categories.${form.category}`) : t("expenses.category")}</p><p className="font-semibold">{form.title || t("expenses.titlePlaceholder")}</p></div></div><dl className="mt-4 space-y-2 border-t border-[#EAF0EB] pt-3 text-sm">{[["equipment", selectedEquipment?.name || record?.equipmentName || t("expenses.general")], ["date", form.expenseDate ? localizedDate(form.expenseDate) : "—"], ...(quantityEnabled && form.quantity ? [["quantity", `${form.quantity} ${form.category === "FUEL" ? "L" : ""}`]] : []), ["paymentMethod", form.method ? t(`expenses.methods.${form.method}`) : "—"], ...(form.notes ? [["notes", form.notes]] : [])].map(([key, value], index) => <div className="flex justify-between gap-3" key={`${key}-${index}`}><dt className="shrink-0 text-[#65756C]">{t(`expenses.${key}`)}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl><div className="mt-4 rounded-lg bg-[#F1F8F2] p-3"><p className="text-xs font-semibold text-green-800">{t("expenses.amount")}</p><p className="text-2xl font-bold tabular-nums text-[#14532D]">{form.amountPaise ? localizedCurrency(form.amountPaise) : localizedCurrency(0)}</p></div></section><section className={card}><h2 className="text-base font-bold">{t("expenses.recent")}</h2>{recent.length ? <div className="mt-2 divide-y divide-[#ECF0ED]">{recent.map((item) => { const Icon = iconByCategory[item.category ?? "OTHER"]; return <Link to={`/expenses/${item.id}`} key={item.id} className="flex items-center gap-2 py-2.5 text-xs hover:text-green-700"><span className="rounded-lg bg-green-50 p-1.5 text-green-700"><Icon size={15} /></span><span className="min-w-0 flex-1"><strong className="block truncate">{item.title}</strong><span className="text-[#748379]">{item.expenseDate && localizedDate(item.expenseDate)}</span></span><strong className="tabular-nums">{localizedCurrency(item.amountPaise ?? 0)}</strong></Link>; })}</div> : <p className="mt-2 text-xs text-[#65756C]">{t("expenses.noRecent")}</p>}</section></aside>
    </div>}
  </div>;
}

