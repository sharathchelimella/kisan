import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import type { Report } from "@kisan/contracts";

export type ReportCategory = "business" | "fleet" | "collection";
export const reportCategory = (value: unknown): ReportCategory =>
  value === "fleet" || value === "collection" ? value : "business";
const rupees = (paise: number) => paise / 100;
const title = (category: ReportCategory) =>
  ({
    business: "Business Performance",
    fleet: "Fleet Analysis",
    collection: "Collection Analysis",
  })[category];
export function reportExportRows(
  report: Report,
  category: ReportCategory,
): (string | number)[][] {
  const rows: (string | number)[][] = [
    [report.businessName],
    [title(category)],
    ["Reporting period", `${report.query.from} to ${report.query.to}`],
    ["Reporting cutoff", report.query.asOf],
    ["Group by", report.query.groupBy],
    [
      "Filters",
      [
        "farmerId",
        "village",
        "serviceId",
        "equipmentId",
        "tractorId",
        "implementId",
        "invoiceStatus",
        "paymentMethod",
      ]
        .map((key) => {
          const value = report.query[key as keyof Report["query"]];
          return value ? `${key}: ${value}` : "";
        })
        .filter(Boolean)
        .join("; ") || "None",
    ],
    [],
  ];
  if (category === "business") {
    rows.push(
      ["Completed work value (INR)", rupees(report.summary.workValuePaise)],
      ["Collections in period (INR)", rupees(report.summary.collectionsPaise)],
      ["Completed jobs", report.summary.workCount],
      [],
      [
        "Service",
        "Work value (INR)",
        "Completed jobs",
        "Acres",
        "Billable hours",
        "Trips",
      ],
      ...report.services.map((row) => [
        row.serviceName,
        rupees(row.workValuePaise),
        row.workCount,
        row.serviceAcres,
        row.billableHours,
        row.trips,
      ]),
      [],
      [
        "Village",
        "Active farmers",
        "Completed jobs",
        "Work value (INR)",
        "Average work value (INR)",
      ],
      ...report.villages.map((row) => [
        row.village,
        row.activeFarmers,
        row.completedJobs,
        rupees(row.workValuePaise),
        rupees(row.avgWorkValuePaise),
      ]),
      [],
      [
        "Work date",
        "Farmer",
        "Village",
        "Service",
        "Machinery",
        "Unit",
        "Quantity",
        "Amount (INR)",
        "Job ID",
      ],
      ...report.workRecords.map((row) => [
        row.workDate,
        row.farmerName,
        row.village,
        row.serviceName,
        row.equipmentNames.join(" + "),
        row.unit,
        row.quantity,
        rupees(row.amountPaise),
        row.jobId,
      ]),
    );
  } else if (category === "fleet") {
    rows.push(
      [
        "Equipment used",
        report.equipment.filter((row) => (row.completedJobs ?? 0) > 0).length,
      ],
      ["Recorded operating hours", report.analytics?.totalOperatingHours ?? 0],
      [
        "Fleet utilization (%)",
        report.analytics?.fleetUtilizationPct ?? "Unavailable",
      ],
      ["Associated work values overlap and must not be added together."],
      [],
      [
        "Equipment",
        "Completed jobs",
        "Operating hours",
        "Service-acres",
        "Trips",
        "Associated work value (INR)",
        "Utilization (%)",
      ],
      ...report.equipment.map((row) => [
        row.equipmentName ?? row.equipmentId,
        row.completedJobs ?? 0,
        row.operatingHours ?? 0,
        row.serviceAcres ?? 0,
        row.trips ?? 0,
        rupees(row.associatedWorkPaise ?? 0),
        row.utilizationPct ?? "Unavailable",
      ]),
    );
  } else {
    const analysis = report.collectionAnalysis;
    rows.push(
      ["Invoice cohort billed (INR)", rupees(analysis?.billedPaise ?? 0)],
      ["Collected by cutoff (INR)", rupees(analysis?.collectedPaise ?? 0)],
      ["Outstanding by cutoff (INR)", rupees(analysis?.outstandingPaise ?? 0)],
      ["Collection rate (%)", analysis?.collectionRatePct ?? "Unavailable"],
      [
        "Weighted average payment days",
        analysis?.weightedAvgPaymentDays ?? "Unavailable",
      ],
      [],
      ["Outstanding age from issue date", "Invoices", "Amount (INR)"],
      ...(analysis?.aging ?? []).map((row) => [
        row.label,
        row.count,
        rupees(row.amountPaise),
      ]),
      [],
      ["Payment method", "Collections in period (INR)"],
      ...report.collectionsByMethod.map((row) => [
        row.method,
        rupees(row.collectionsPaise),
      ]),
      [],
      [
        "Farmer",
        "Village",
        "Outstanding works",
        "Oldest work",
        "Pending (INR)",
      ],
      ...(analysis?.farmers ?? []).map((row) => [
        row.farmerName,
        row.village,
        row.outstandingWorks,
        row.oldestOutstandingWork,
        rupees(row.pendingPaise),
      ]),
    );
  }
  return rows;
}

const csvCell = (value: string | number) => {
  const raw = String(value);
  const safe =
    typeof value === "string" && /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};
export function reportCategoryCsv(report: Report, category: ReportCategory) {
  return (
    "\uFEFF" +
    reportExportRows(report, category)
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n") +
    "\r\n"
  );
}
export async function reportXlsx(report: Report, category: ReportCategory) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Kisan Machinery Manager";
  const sheet = workbook.addWorksheet(title(category));
  const rows = reportExportRows(report, category);
  for (const row of rows) sheet.addRow(row);
  sheet.columns = Array.from(
    {
      length: rows.reduce((max, row) => Math.max(max, row.length), 1),
    },
    (_, index) => ({ width: index === 0 ? 28 : 20 }),
  );
  sheet.getRow(1).font = { bold: true, size: 16, color: { argb: "FF064B35" } };
  sheet.getRow(2).font = { bold: true, size: 13, color: { argb: "FF15803D" } };
  sheet.views = [{ state: "frozen", ySplit: 6 }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
export function reportPdf(
  report: Report,
  category: ReportCategory,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 38,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    const width = pdf.page.width - 76;
    const bottom = pdf.page.height - 50;
    const rows = reportExportRows(report, category);
    pdf.rect(0, 0, pdf.page.width, 101).fill("#064B35");
    pdf
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(18)
      .text(report.businessName, 38, 25, { width });
    pdf.fontSize(12).text(title(category), 38, 59);
    pdf
      .fillColor("#17251C")
      .font("Helvetica")
      .fontSize(9)
      .text(
        `${report.query.from} to ${report.query.to}  |  Reporting cutoff: ${report.query.asOf}  |  Grouped ${report.query.groupBy}`,
        38,
        115,
      );
    pdf
      .fontSize(8)
      .fillColor("#526258")
      .text(`Applied filters: ${rows[5]?.[1] ?? "None"}`, 38, 133, { width });
    let y = 159;
    let tableColumns = 0;
    let rowIndex = 0;
    const headers = new Set([
      "Service",
      "Village",
      "Work date",
      "Equipment",
      "Outstanding age from issue date",
      "Payment method",
      "Farmer",
    ]);
    const nextPage = () => {
      pdf.addPage();
      y = 40;
      rowIndex = 0;
    };
    for (const row of rows.slice(7)) {
      if (!row.length) {
        y += 12;
        tableColumns = 0;
        continue;
      }
      if (row.length === 1) {
        if (y + 28 > bottom) nextPage();
        pdf
          .fillColor("#526258")
          .font("Helvetica-Oblique")
          .fontSize(8)
          .text(String(row[0]), 42, y, { width: width - 8 });
        y += 27;
        continue;
      }
      if (row.length === 2) {
        if (y + 31 > bottom) nextPage();
        pdf.roundedRect(38, y, width, 27, 5).fill("#F1F7F2");
        pdf
          .fillColor("#526258")
          .font("Helvetica")
          .fontSize(9)
          .text(String(row[0]), 48, y + 8, { width: width * 0.68 });
        pdf
          .fillColor("#064B35")
          .font("Helvetica-Bold")
          .text(String(row[1]), 48 + width * 0.68, y + 8, {
            width: width * 0.28,
            align: "right",
          });
        y += 32;
        continue;
      }
      const isHeader =
        headers.has(String(row[0])) || row.length !== tableColumns;
      if (isHeader) {
        tableColumns = row.length;
        rowIndex = 0;
      }
      const firstWidth = row.length > 4 ? width * 0.19 : width / row.length;
      const otherWidth = (width - firstWidth) / (row.length - 1);
      const widths = row.map((_, index) =>
        index === 0 ? firstWidth : otherWidth,
      );
      pdf
        .font(isHeader ? "Helvetica-Bold" : "Helvetica")
        .fontSize(isHeader ? 8 : 8.5);
      const heights = row.map((cell, index) =>
        pdf.heightOfString(String(cell), { width: widths[index] - 12 }),
      );
      const height = Math.max(27, ...heights.map((value) => value + 12));
      if (y + height > bottom) nextPage();
      pdf
        .rect(38, y, width, height)
        .fill(isHeader ? "#E8F3EA" : rowIndex % 2 ? "#F8FAF8" : "#FFFFFF");
      let x = 38;
      row.forEach((cell, index) => {
        pdf
          .fillColor(isHeader ? "#064B35" : "#17251C")
          .font(isHeader ? "Helvetica-Bold" : "Helvetica")
          .text(String(cell), x + 6, y + 7, {
            width: widths[index] - 12,
            height: height - 10,
          });
        x += widths[index];
      });
      y += height;
      rowIndex += 1;
    }
    const range = pdf.bufferedPageRange();
    for (let index = 0; index < range.count; index++) {
      pdf.switchToPage(range.start + index);
      pdf
        .fillColor("#647067")
        .font("Helvetica")
        .fontSize(8)
        .text(
          `Kisan Machinery Manager  |  Page ${index + 1} of ${range.count}`,
          38,
          pdf.page.height - 52,
          { width, align: "right", lineBreak: false },
        );
    }
    pdf.end();
  });
}
