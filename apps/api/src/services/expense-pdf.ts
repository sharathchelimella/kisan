import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import type { ExpenseAnalysis } from "@kisan/contracts";

type Language = "en" | "te" | "hi";
const require = createRequire(import.meta.url);
const labels = {
  en: { title: "Expense & Profit Analysis", period: "Reporting period", revenue: "Completed work revenue", collections: "Actual collections", expenses: "Total expenses", profit: "Estimated operating profit", margin: "Operating margin", category: "Expense category", equipment: "Equipment", trend: "Expense trend", general: "General business expense", note: "Estimated profit excludes unrecorded expenses, depreciation, financing costs and taxes." },
  te: { title: "ఖర్చు మరియు లాభ విశ్లేషణ", period: "నివేదిక కాలం", revenue: "పూర్తయిన పని ఆదాయం", collections: "వసూళ్లు", expenses: "మొత్తం ఖర్చులు", profit: "అంచనా నిర్వహణ లాభం", margin: "లాభ శాతం", category: "ఖర్చు వర్గం", equipment: "యంత్రం", trend: "ఖర్చుల ధోరణి", general: "సాధారణ వ్యాపార ఖర్చు", note: "నమోదుకాని ఖర్చులు, తరుగుదల, రుణ ఖర్చులు మరియు పన్నులు అంచనా లాభంలో లేవు." },
  hi: { title: "खर्च और लाभ विश्लेषण", period: "रिपोर्ट अवधि", revenue: "पूरे हुए काम की आय", collections: "प्राप्त राशि", expenses: "कुल खर्च", profit: "अनुमानित परिचालन लाभ", margin: "लाभ प्रतिशत", category: "खर्च की श्रेणी", equipment: "मशीन", trend: "खर्च का रुझान", general: "सामान्य व्यापार खर्च", note: "अनुमानित लाभ में दर्ज न किए गए खर्च, मूल्यह्रास, वित्त लागत और कर शामिल नहीं हैं।" },
} as const;
const categoryLabels = {
  en: { FUEL: "Fuel / Diesel", REPAIR: "Repair", SERVICE: "Service / Maintenance", SPARE_PARTS: "Spare Parts", DRIVER_WAGES: "Driver Wages", TRANSPORTATION: "Transportation", OTHER: "Other" },
  te: { FUEL: "ఇంధనం / డీజిల్", REPAIR: "మరమ్మత్తు", SERVICE: "సర్వీస్ / నిర్వహణ", SPARE_PARTS: "విడి భాగాలు", DRIVER_WAGES: "డ్రైవర్ వేతనం", TRANSPORTATION: "రవాణా", OTHER: "ఇతర" },
  hi: { FUEL: "ईंधन / डीज़ल", REPAIR: "मरम्मत", SERVICE: "सेवा / रखरखाव", SPARE_PARTS: "पुर्ज़े", DRIVER_WAGES: "ड्राइवर वेतन", TRANSPORTATION: "परिवहन", OTHER: "अन्य" },
} as const;
function fontPath(language: Language) {
  if (language === "te") return require.resolve("@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-400-normal.woff");
  if (language === "hi") return require.resolve("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff");
  return "Helvetica";
}
export async function expenseProfitPdf(input: {
  language: Language; from: string; to: string; revenuePaise: number; collectionsPaise: number; analysis: ExpenseAnalysis;
}): Promise<Buffer> {
  const { language, from, to, revenuePaise, collectionsPaise, analysis } = input;
  const t = labels[language];
  const money = (paise: number) => `INR ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(paise / 100)}`;
  const profitPaise = revenuePaise - analysis.summary.totalPaise;
  const margin = revenuePaise ? `${((profitPaise / revenuePaise) * 100).toFixed(1)}%` : "—";
  const doc = new PDFDocument({ size: "A4", margin: 42, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  doc.font(fontPath(language));
  doc.fillColor("#14532D").fontSize(16).text(t.title);
  doc.moveDown(0.35).fillColor("#647067").fontSize(9).text(t.period);
  doc.font("Helvetica").text(`${from} - ${to}`);
  doc.font(fontPath(language));
  doc.moveDown(0.8);
  const row = (label: string, value: string) => {
    if (doc.y > 730) doc.addPage();
    const y = doc.y;
    doc.font(/[^\u0020-\u007e]/.test(label) ? fontPath(language) : "Helvetica").fillColor("#425549").fontSize(10).text(label, 42, y, { width: 340 });
    doc.font("Helvetica").fillColor("#14251C").text(value, 390, y, { width: 160, align: "right" });
    doc.moveTo(42, doc.y + 5).lineTo(553, doc.y + 5).strokeColor("#E3ECE6").stroke();
    doc.moveDown(0.75);
  };
  row(t.revenue, money(revenuePaise)); row(t.collections, money(collectionsPaise));
  row(t.expenses, money(analysis.summary.totalPaise)); row(t.profit, money(profitPaise)); row(t.margin, margin);
  const section = (heading: string) => { if (doc.y > 700) doc.addPage(); doc.moveDown(0.6).font(fontPath(language)).fillColor("#14532D").fontSize(12).text(heading, 42, doc.y, { width: 500 }); doc.moveDown(0.3); };
  section(t.category);
  const driverCategories: Record<Language, Record<string, string>> = {
    en: { DRIVER_FOOD: "Food Allowance", DRIVER_TRAVEL: "Travel Allowance", DRIVER_ACCOMMODATION: "Driver Accommodation", DRIVER_MEDICAL: "Medical Allowance", DRIVER_OTHER: "Other Driver Expense" },
    te: { DRIVER_FOOD: "ఆహార భత్యం", DRIVER_TRAVEL: "ప్రయాణ భత్యం", DRIVER_ACCOMMODATION: "డ్రైవర్ వసతి", DRIVER_MEDICAL: "వైద్య భత్యం", DRIVER_OTHER: "ఇతర డ్రైవర్ ఖర్చు" },
    hi: { DRIVER_FOOD: "भोजन भत्ता", DRIVER_TRAVEL: "यात्रा भत्ता", DRIVER_ACCOMMODATION: "ड्राइवर आवास", DRIVER_MEDICAL: "चिकित्सा भत्ता", DRIVER_OTHER: "अन्य ड्राइवर खर्च" },
  };
  for (const item of analysis.categories) row(driverCategories[language][item.category] ?? (categoryLabels[language] as Record<string, string>)[item.category] ?? item.category, money(item.amountPaise));
  section(t.equipment);
  for (const item of analysis.equipment) row(item.equipmentId ? item.equipmentName : t.general, money(item.amountPaise));
  section(t.trend);
  for (const item of analysis.trend) row(item.period, money(item.amountPaise));
  doc.moveDown(0.7).font(fontPath(language)).fontSize(8).fillColor("#647067").text(t.note, 42, doc.y, { width: 500 });
  doc.end();
  return done;
}
