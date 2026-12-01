import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, it } from "vitest";
import { demoDb } from "../../../web/src/mocks/demo-db";
import { renderFarmerStatementPdf } from "../services/statement.pdf";

async function textOf(pdf: Buffer) {
  const document = await getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: true,
  }).promise;
  const pages: string[] = [];
  for (let page = 1; page <= document.numPages; page++) {
    const content = await (await document.getPage(page)).getTextContent();
    pages.push(
      content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
    );
  }
  return pages.join(" ");
}

it("renders work-wise payments and honors the selected PDF scope", async () => {
  const statement = demoDb.farmers.statement("DEMO-farmer-1");
  if (!statement) throw new Error("Demo farmer missing");
  const complete = await renderFarmerStatementPdf(statement);
  expect(complete.subarray(0, 4).toString()).toBe("%PDF");
  const completeText = await textOf(complete);
  expect(completeText).toContain("Work & Payment History");
  expect(completeText).toContain("Total Acres:");
  expect(completeText).toContain("Rate per Acre:");
  expect(completeText).toContain("Total Trips:");
  expect(completeText).toContain("Rate per Trip:");
  expect(completeText).toContain("Payments received");
  expect(completeText).toContain("Chronological ledger");
  expect(completeText).toContain("INR 9600.00");

  const filtered = await renderFarmerStatementPdf(statement, {
    service: "Tractor + Cultivator",
  });
  const filteredText = await textOf(filtered);
  expect(filteredText).toContain("Scope: Current filters");
  expect(filteredText).toContain("Tractor + Cultivator");
  expect(filteredText).not.toContain("Chronological ledger");
  expect(filteredText).toContain("Lifetime closing balance: INR 9600.00");

  if (process.env.KISAN_PDF_OUTPUT) {
    await mkdir(dirname(process.env.KISAN_PDF_OUTPUT), { recursive: true });
    await writeFile(process.env.KISAN_PDF_OUTPUT, complete);
  }
});
