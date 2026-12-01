import { expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expenseProfitPdf } from "../services/expense-pdf";

const analysis = {
  summary: { totalPaise: 5509000, fuelPaise: 1359000, repairPaise: 850000, servicePaise: 1970000, otherPaise: 1330000, count: 10 },
  trend: [{ period: "2026-11", amountPaise: 5509000 }],
  categories: [{ category: "FUEL" as const, amountPaise: 1359000 }],
  equipment: [{ equipmentId: null, equipmentName: "General Business Expense", amountPaise: 1330000 }],
};
it.each([
  ["en", "Expense & Profit Analysis"],
  ["te", "లాభ"],
  ["hi", "लाभ"],
] as const)("exports readable %s PDF labels and exact totals", async (language, title) => {
  const pdf = await expenseProfitPdf({ language, from: "2026-11-01", to: "2026-11-30", revenuePaise: 10000000, collectionsPaise: 5000000, analysis });
  const loaded = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
  const page = await loaded.getPage(1);
  const text = (await page.getTextContent()).items.map((item) => "str" in item ? item.str : "").join(" ");
  expect(text).toContain(title);
  expect(text).toContain("55,090");
});
