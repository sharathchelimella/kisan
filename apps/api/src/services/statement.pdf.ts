import PDFDocument from "pdfkit";
import type { FarmerStatement } from "@kisan/contracts";

const money = (paise: number) => `INR ${(paise / 100).toFixed(2)}`;

export function renderFarmerStatementPdf(
  statement: FarmerStatement,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);

    pdf.fontSize(18).text(statement.ownerSnapshot.name);
    if (statement.ownerSnapshot.address || statement.ownerSnapshot.phone) {
      pdf
        .fontSize(9)
        .text(
          [statement.ownerSnapshot.address, statement.ownerSnapshot.phone]
            .filter(Boolean)
            .join(" | "),
        );
    }

    pdf.moveDown(0.8);
    pdf.fontSize(14).text(`Farmer Account Statement (Khata)`);
    pdf
      .fontSize(10)
      .text(
        `Farmer: ${statement.farmer.name}    Village: ${statement.farmer.village}${
          statement.farmer.mobile ? `    Phone: ${statement.farmer.mobile}` : ""
        }`,
      );

    pdf.moveDown(0.6);
    pdf
      .fontSize(10)
      .text(
        `Completed Works: ${statement.kpis.completedWorks}    Total Amount: ${money(statement.kpis.totalAmountPaise)}    Total Paid: ${money(statement.kpis.totalPaidPaise)}    Pending Amount: ${money(statement.kpis.pendingAmountPaise)}`,
      );

    pdf.moveDown(0.8);
    pdf.fontSize(12).text("Completed Works & Generated Bills");
    pdf.moveDown(0.3);
    for (const work of statement.works) {
      const equip = work.equipmentNames.length
        ? ` (${work.equipmentNames.join(", ")})`
        : "";
      const invLabel = work.invoiceNumber ? ` [${work.invoiceNumber}]` : "";
      pdf
        .fontSize(9)
        .text(
          `${work.workDate} | ${work.services.join(", ")}${equip}${invLabel} | Amount: ${money(work.totalPaise)} | Paid: ${money(work.paidPaise)} | Pending: ${money(work.duePaise)}`,
        );
    }

    pdf.moveDown(0.8);
    pdf.fontSize(12).text("Chronological Account Ledger");
    pdf.moveDown(0.3);
    for (const row of statement.ledger) {
      const amt =
        row.debitPaise > 0
          ? `Dr ${money(row.debitPaise)}`
          : `Cr ${money(row.creditPaise)}`;
      pdf
        .fontSize(9)
        .text(
          `${row.date} | ${row.reference} | ${row.description} | ${amt} | Balance: ${money(row.runningBalancePaise)}`,
        );
    }

    pdf.moveDown(0.8);
    pdf
      .fontSize(11)
      .text(
        `Final Financial Summary — Billed: ${money(statement.summary.totalBilledPaise)} | Adjustments: ${money(statement.summary.totalAdjustmentsPaise)} | Paid: ${money(statement.summary.totalPaidPaise)} | Pending Amount: ${money(statement.summary.pendingAmountPaise)}`,
      );

    pdf.end();
  });
}
