import PDFDocument from "pdfkit";
import type { FarmerStatement } from "@kisan/contracts";
import {
  farmerWorkRecords,
  farmerWorkBillingDisplay,
  filterFarmerWorkRecords,
  formatTime12h,
  summarizeFarmerWorkRecords,
  type FarmerWorkFilter,
} from "@kisan/domain";

const money = (paise: number) => `INR ${(paise / 100).toFixed(2)}`;

export function renderFarmerStatementPdf(
  statement: FarmerStatement,
  filter: FarmerWorkFilter = {},
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 42, bufferPages: true });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);

    const allRecords = farmerWorkRecords(statement);
    const records = filterFarmerWorkRecords(allRecords, filter).sort(
      (a, b) =>
        b.workDate.localeCompare(a.workDate) || a.key.localeCompare(b.key),
    );
    const summary = summarizeFarmerWorkRecords(records);
    const filtered = Boolean(filter.year || filter.service || filter.status);
    const ensure = (height: number) => {
      if (pdf.y + height > 760) pdf.addPage();
    };
    const labelValue = (label: string, value: string) => {
      pdf.font("Helvetica-Bold").text(`${label}: `, { continued: true });
      pdf.font("Helvetica").text(value);
    };

    pdf.rect(0, 0, 595, 108).fill("#064B35");
    pdf
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(18)
      .text(statement.ownerSnapshot.name, 42, 28, { width: 510 });
    pdf
      .font("Helvetica")
      .fontSize(9)
      .text(
        [statement.ownerSnapshot.address, statement.ownerSnapshot.phone]
          .filter(Boolean)
          .join(" | "),
        42,
        58,
        { width: 510 },
      );
    pdf.fontSize(11).text("Farmer account statement", 42, 82);

    pdf.fillColor("#17251C").y = 126;
    pdf.font("Helvetica-Bold").fontSize(13).text(statement.farmer.name);
    pdf
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#526258")
      .text(
        `Farmer ID: ${statement.farmer.id}  |  Village: ${statement.farmer.village}${statement.farmer.mobile ? `  |  Phone: ${statement.farmer.mobile}` : ""}`,
      );
    pdf.moveDown(0.7);
    pdf
      .fillColor("#17251C")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(filtered ? "Scope: Current filters" : "Scope: Complete account");
    pdf
      .font("Helvetica")
      .fontSize(9)
      .text(
        `Work year: ${filter.year || "All Years"}  |  Work type: ${filter.service || "All Works"}  |  Payment status: ${filter.status || "All Statuses"}`,
      );
    pdf.moveDown(0.6);

    pdf
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#064B35")
      .text("Lifetime account totals");
    pdf
      .fillColor("#17251C")
      .font("Helvetica")
      .fontSize(9)
      .text(
        `Completed jobs: ${statement.kpis.completedWorks}  |  Total: ${money(statement.kpis.totalAmountPaise)}  |  Paid: ${money(statement.kpis.totalPaidPaise)}  |  Pending: ${money(statement.kpis.pendingAmountPaise)}`,
      );
    pdf.moveDown(0.6);
    pdf
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#064B35")
      .text(filtered ? "Filtered work totals" : "Work record totals");
    pdf
      .fillColor("#17251C")
      .font("Helvetica")
      .fontSize(9)
      .text(
        `${summary.recordCount} service records across ${summary.completedWorks} completed jobs  |  Total: ${money(summary.totalPaise)}  |  Paid: ${money(summary.paidPaise)}  |  Pending: ${summary.pendingPaise === null ? "Requires reconciliation" : money(summary.pendingPaise)}`,
      );
    pdf.moveDown(0.8);
    pdf.moveTo(42, pdf.y).lineTo(553, pdf.y).strokeColor("#DDE8E0").stroke();
    pdf.moveDown(0.6);
    pdf
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor("#17251C")
      .text("Work & Payment History");
    pdf.moveDown(0.5);

    if (records.length === 0) {
      pdf
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#526258")
        .text("No work records match this scope.");
    }
    for (const record of records) {
      ensure(150 + record.payments.length * 17 + (record.notes ? 15 : 0));
      const billing = farmerWorkBillingDisplay(record);
      const top = pdf.y;
      pdf.roundedRect(42, top, 511, 29, 6).fill("#EAF5EC");
      pdf
        .fillColor("#064B35")
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(record.serviceName, 52, top + 8, { width: 320 });
      pdf
        .font("Helvetica")
        .fontSize(8)
        .text(record.workDate, 405, top + 9, { width: 135, align: "right" });
      pdf.y = top + 37;
      pdf.x = 42;
      pdf.fillColor("#17251C").fontSize(8);
      labelValue("Work", record.jobId);
      labelValue(
        "Machinery",
        record.equipmentNames.join(" + ") || "Not recorded",
      );
      labelValue(
        "Location",
        [record.village, record.fieldLocation].filter(Boolean).join(" - "),
      );
      labelValue(billing.quantityLabel, billing.quantityValue);
      labelValue(billing.rateLabel, money(record.ratePaise));
      if (record.unit !== "HOUR" && record.operatingHours)
        labelValue("Actual operating hours", record.operatingHours);
      if (record.unit === "HOUR") {
        if (record.startTime)
          labelValue("Start time", formatTime12h(record.startTime));
        if (record.endTime)
          labelValue("End time", formatTime12h(record.endTime));
        if (record.endDate && record.endDate !== record.workDate)
          labelValue("End date", record.endDate);
      }
      if (record.notes) labelValue("Notes", record.notes);
      if (record.invoiceNumber) labelValue("Invoice", record.invoiceNumber);
      pdf
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(
          `Total ${money(record.totalPaise)}   Paid ${money(record.paidPaise)}   Pending ${record.pendingPaise === null ? "Reconciliation needed" : money(record.pendingPaise)}`,
        );
      pdf.moveDown(0.3);
      pdf
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#064B35")
        .text("Payments received");
      pdf.fillColor("#17251C");
      if (record.payments.length === 0) {
        pdf
          .font("Helvetica")
          .fontSize(8)
          .text("No payments received for this work yet.");
      } else {
        for (const payment of record.payments) {
          ensure(24);
          pdf
            .font("Helvetica")
            .fontSize(8)
            .text(
              `${payment.paymentDate}  |  ${payment.reference || payment.receiptId}  |  ${payment.method}  |  ${money(payment.amountPaise)}  |  Remaining ${money(payment.balanceAfterPaise)}${payment.status === "REVERSED" ? "  |  REVERSED" : ""}`,
            );
          if (payment.note || payment.reversalReason) {
            pdf
              .fillColor("#526258")
              .text(
                [payment.note, payment.reversalReason]
                  .filter(Boolean)
                  .join(" | "),
                { indent: 10 },
              );
            pdf.fillColor("#17251C");
          }
        }
      }
      if (record.unattributedPayments.length) {
        ensure(25);
        pdf
          .font("Helvetica-Bold")
          .fontSize(8)
          .fillColor("#995C00")
          .text("Unallocated invoice payments - reconciliation required:");
        pdf.font("Helvetica").fillColor("#17251C");
        for (const payment of record.unattributedPayments) {
          ensure(20);
          pdf.text(
            `${payment.paymentDate}  |  ${payment.reference || payment.receiptId}  |  ${money(payment.amountPaise)}`,
          );
        }
      }
      pdf.moveDown(0.8);
      pdf.moveTo(42, pdf.y).lineTo(553, pdf.y).strokeColor("#E7EEE8").stroke();
      pdf.moveDown(0.7);
    }

    if (!filtered && statement.ledger.length) {
      ensure(70);
      pdf
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor("#17251C")
        .text("Chronological ledger (reconciliation appendix)");
      pdf.moveDown(0.3);
      for (const row of statement.ledger) {
        ensure(20);
        pdf
          .font("Helvetica")
          .fontSize(8)
          .text(
            `${row.date}  |  ${row.reference}  |  ${row.type}  |  Balance ${money(row.runningBalancePaise)}`,
          );
      }
    }

    ensure(40);
    pdf.moveDown(0.7);
    pdf
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#064B35")
      .text(
        `Lifetime closing balance: ${money(statement.kpis.pendingAmountPaise)}`,
      );

    const range = pdf.bufferedPageRange();
    for (let index = 0; index < range.count; index++) {
      pdf.switchToPage(range.start + index);
      pdf
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#647067")
        .text(
          `Kisan Machinery Manager  |  Page ${index + 1} of ${range.count}`,
          42,
          775,
          { width: 511, align: "right", lineBreak: false },
        );
    }
    pdf.end();
  });
}
