import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTranslation } from "react-i18next";
import type { ExpenseAnalysis, ExpenseCategory, Report } from "@kisan/contracts";
import { expensesClient } from "../../services/expenses";
import { reportClient } from "../../services/reports";
import { catalogClient } from "../../services/catalog";
import { subscribeDataSync } from "../../services/sync";
import { localizedCurrency } from "../../i18n/format";

const categoryIds: ExpenseCategory[] = ["FUEL", "REPAIR", "SERVICE", "SPARE_PARTS", "DRIVER_WAGES", "DRIVER_FOOD", "DRIVER_TRAVEL", "DRIVER_ACCOMMODATION", "DRIVER_MEDICAL", "DRIVER_OTHER", "TRANSPORTATION", "OTHER"];
const card = "rounded-xl border border-[#E2E8E5] bg-white p-4 shadow-sm";
const field = "min-h-10 rounded-lg border border-[#DCE6DE] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-green-700";
function initialRange() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 30);
  return { from: start.toISOString().slice(0, 10), to: today };
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export function ExpenseProfitReport() {
  const { t, i18n } = useTranslation();
  const [range, setRange] = useState(initialRange);
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [equipmentId, setEquipmentId] = useState("");
  const [groupBy, setGroupBy] = useState<"month" | "year">("month");
  const [equipment, setEquipment] = useState<Array<{ id: string; name: string }>>([]);
  const [analysis, setAnalysis] = useState<ExpenseAnalysis | null>(null);
  const [business, setBusiness] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const items: Array<{ id: string; name: string }> = [];
      for (let page = 1; page <= 20; page++) {
        const result = await catalogClient.equipment({ active: "all", page, pageSize: 100 });
        items.push(...result.items.map(({ id, name }) => ({ id, name })));
        if (items.length >= result.total) break;
      }
      if (active) setEquipment(items);
    };
    void load().catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => subscribeDataSync(["expenses", "jobs", "payments"], () => setRevision((value) => value + 1)), []);
  useEffect(() => {
    let active = true; setLoading(true); setError(false);
    const query = { from: range.from, to: range.to, ...(category && { category }), ...(equipmentId && { equipmentId }) };
    Promise.all([
      expensesClient.analysis(query, groupBy),
      reportClient.get({ from: range.from, to: range.to, asOf: range.to, groupBy, ...(equipmentId && { equipmentId }) }),
    ]).then(([expenseData, businessData]) => {
      if (active) { setAnalysis(expenseData); setBusiness(businessData); setLoading(false); }
    }).catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; };
  }, [range, category, equipmentId, groupBy, revision]);
  const revenue = business?.summary.workValuePaise ?? 0;
  const collections = business?.summary.collectionsPaise ?? 0;
  const expenses = analysis?.summary.totalPaise ?? 0;
  const profit = revenue - expenses;
  const margin = revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : null;
  async function exportReport(format: "csv" | "xlsx" | "pdf") {
    if (!analysis || !business) return;
    const rows: (string | number)[][] = [
      [t("expenses.report")], [t("expenses.from"), range.from], [t("expenses.to"), range.to],
      [t("expenses.workRevenue"), revenue / 100], [t("expenses.collections"), collections / 100],
      [t("expenses.total"), expenses / 100], [t("expenses.estimatedProfit"), profit / 100],
      [t("expenses.margin"), margin === null ? "—" : `${margin}%`], [],
      [t("expenses.byCategory"), t("expenses.amount")],
      ...analysis.categories.map((item) => [t(`expenses.categories.${item.category}`), item.amountPaise / 100]), [],
      [t("expenses.byEquipment"), t("expenses.amount")],
      ...analysis.equipment.map((item) => [item.equipmentId ? item.equipmentName : t("expenses.general"), item.amountPaise / 100]), [],
      [t("expenses.trend"), t("expenses.amount")],
      ...analysis.trend.map((item) => [item.period, item.amountPaise / 100]), [], [t("expenses.reportNote")],
    ];
    const name = `kisan-expense-profit-${range.from}-${range.to}`;
    if (format === "pdf" && expensesClient.exportPdf) {
      download(await expensesClient.exportPdf({ from: range.from, to: range.to, ...(category && { category }), ...(equipmentId && { equipmentId }) }, groupBy, i18n.resolvedLanguage ?? "en"), `${name}.pdf`);
      return;
    }
    if (format === "csv") {
      const csv = "\uFEFF" + rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
      download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${name}.csv`); return;
    }
    if (format === "xlsx") {
      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(t("expenses.report").slice(0, 30));
      rows.forEach((row) => sheet.addRow(row));
      sheet.columns = [{ width: 38 }, { width: 25 }];
      sheet.getRow(1).font = { bold: true, size: 15 };
      download(new Blob([await workbook.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`); return;
    }
    const { jsPDF } = await import("jspdf");
    const preview = document.createElement("div");
    preview.lang = i18n.resolvedLanguage ?? "en";
    preview.style.cssText = `position:fixed;left:0;top:0;z-index:-1;width:720px;padding:28px;background:#fff;color:#14251c;font:14px ${preview.lang === "te" ? "'Noto Sans Telugu'" : preview.lang === "hi" ? "'Noto Sans Devanagari'" : "'Inter Variable'"},sans-serif;`;
    for (const [index, row] of rows.entries()) {
      const line = document.createElement("div");
      line.style.cssText = index === 0 ? "font-size:22px;font-weight:700;color:#14532d;margin-bottom:18px" : row.length === 0 ? "height:12px" : "display:flex;justify-content:space-between;gap:20px;padding:7px 0;border-bottom:1px solid #e3ece6";
      const name = document.createElement("span"); name.textContent = String(row[0] ?? ""); line.appendChild(name);
      if (row.length > 1) {
        const value = document.createElement("strong");
        value.textContent = typeof row[1] === "number" ? localizedCurrency(Math.round(row[1] * 100)) : String(row[1]);
        line.appendChild(value);
      }
      preview.appendChild(line);
    }
    document.body.appendChild(preview);
    try {
      await document.fonts.ready;
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(preview, { scale: 1, backgroundColor: "#ffffff" });
      const doc = new jsPDF();
      const width = 190;
      const height = canvas.height * width / canvas.width;
      const pageHeight = doc.internal.pageSize.getHeight() - 20;
      const image = canvas.toDataURL("image/png");
      for (let page = 0; page * pageHeight < height; page++) {
        if (page) doc.addPage();
        doc.addImage(image, "PNG", 10, 10 - page * pageHeight, width, height);
      }
      download(doc.output("blob"), `${name}.pdf`);
    } finally { preview.remove(); }
  }
  const stats = [
    ["workRevenue", localizedCurrency(revenue), "text-[#14251C]"], ["collections", localizedCurrency(collections), "text-blue-700"],
    ["total", localizedCurrency(expenses), "text-red-700"], ["estimatedProfit", localizedCurrency(profit), profit < 0 ? "text-red-700" : "text-green-700"],
    ["margin", margin === null ? "—" : `${margin}%`, margin !== null && margin < 0 ? "text-red-700" : "text-green-700"],
  ] as const;
  return <div className="space-y-4" lang={i18n.resolvedLanguage}>
    <div className={`${card} flex flex-wrap items-center gap-2`}>
      <label className="text-xs font-semibold text-[#526258]">{t("expenses.from")}<input type="date" className={`${field} ml-1`} value={range.from} max={range.to} onChange={(event) => setRange((old) => ({ ...old, from: event.target.value }))} /></label>
      <label className="text-xs font-semibold text-[#526258]">{t("expenses.to")}<input type="date" className={`${field} ml-1`} value={range.to} min={range.from} onChange={(event) => setRange((old) => ({ ...old, to: event.target.value }))} /></label>
      <select className={field} aria-label={t("expenses.category")} value={category} onChange={(event) => setCategory(event.target.value as ExpenseCategory | "")}><option value="">{t("expenses.allCategories")}</option>{categoryIds.map((item) => <option key={item} value={item}>{t(`expenses.categories.${item}`)}</option>)}</select>
      <select className={field} aria-label={t("expenses.equipment")} value={equipmentId} onChange={(event) => setEquipmentId(event.target.value)}><option value="">{t("expenses.allEquipment")}</option>{equipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <select className={field} aria-label={t("expenses.trend")} value={groupBy} onChange={(event) => setGroupBy(event.target.value as "month" | "year")}><option value="month">{t("expenses.monthly")}</option><option value="year">{t("expenses.yearly")}</option></select>
      <div className="ml-auto flex gap-1.5">{(["pdf", "xlsx", "csv"] as const).map((format) => <button type="button" key={format} disabled={!analysis || loading} onClick={() => void exportReport(format)} className="rounded-lg border border-green-700 px-2.5 py-2 text-xs font-bold uppercase text-green-800 disabled:opacity-40">{format === "xlsx" ? "Excel" : format}</button>)}</div>
    </div>
    <p className="text-xs text-[#62746A]">{range.from} – {range.to} · {t("expenses.reportNote")}</p>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("expenses.loadError")}</p>}
    {loading && !analysis ? <div className="grid animate-pulse gap-3 sm:grid-cols-2 lg:grid-cols-5">{[1,2,3,4,5].map((key) => <div key={key} className="h-24 rounded-xl bg-green-50" />)}</div> : <>
      <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{stats.map(([key, value, tone]) => <div key={key} className={card}><p className="text-xs text-[#65756C]">{t(`expenses.${key}`)}</p><p className={`mt-1 text-xl font-bold tabular-nums ${tone}`}>{value}</p></div>)}</section>
      <div className="grid gap-4 lg:grid-cols-2"><section className={card}><h2 className="mb-3 text-base font-bold">{t("expenses.trend")}</h2>{analysis?.trend.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={analysis.trend}><CartesianGrid vertical={false} stroke="#E8EFEA" /><XAxis dataKey="period" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={(value: number) => `${Math.round(value / 100000)}k`} /><Tooltip formatter={(value) => localizedCurrency(Number(value ?? 0))} /><Bar dataKey="amountPaise" name={t("expenses.total")} fill="#15803D" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer></div> : <p className="py-10 text-center text-sm text-[#64756B]">{t("expenses.noReport")}</p>}</section><section className={card}><h2 className="mb-3 text-base font-bold">{t("expenses.byCategory")}</h2><div className="space-y-2">{analysis?.categories.map((item) => <div key={item.category} className="flex justify-between gap-2 border-b border-[#EBF0ED] py-2 text-sm"><span>{t(`expenses.categories.${item.category}`)}</span><strong className="tabular-nums">{localizedCurrency(item.amountPaise)}</strong></div>)}</div></section></div>
      <div className="grid gap-4 lg:grid-cols-2"><section className={card}><h2 className="mb-3 text-base font-bold">{t("expenses.byEquipment")}</h2><div className="space-y-2">{analysis?.equipment.map((item) => <div key={item.equipmentId ?? "general"} className="flex justify-between gap-2 border-b border-[#EBF0ED] py-2 text-sm"><span>{item.equipmentId ? item.equipmentName : t("expenses.general")}</span><strong className="tabular-nums">{localizedCurrency(item.amountPaise)}</strong></div>)}</div></section><section className={card}><h2 className="mb-3 text-base font-bold">{t("expenses.cashFlow")}</h2><div className="space-y-2 text-sm"><div className="flex justify-between"><span>{t("expenses.collections")}</span><strong>{localizedCurrency(collections)}</strong></div><div className="flex justify-between"><span>{t("expenses.paidExpenses")}</span><strong>{localizedCurrency(expenses)}</strong></div><div className="flex justify-between border-t pt-2 font-bold"><span>{t("expenses.cashFlow")}</span><span>{localizedCurrency(collections - expenses)}</span></div></div></section></div>
    </>}
  </div>;
}
