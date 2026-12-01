import type { Report } from "@kisan/contracts";

type Category = "business" | "fleet" | "collection";
const rowsFor = (report: Report, category: Category): (string | number)[][] => {
  const rows: (string | number)[][] = [
    [report.businessName],
    [
      category === "business"
        ? "Business Performance"
        : category === "fleet"
          ? "Fleet Analysis"
          : "Collection Analysis",
    ],
    ["Period", `${report.query.from} to ${report.query.to}`],
    ["Cutoff", report.query.asOf],
    [
      "Filters",
      Object.entries(report.query)
        .filter(([key]) => !["from", "to", "asOf", "groupBy"].includes(key))
        .map(([key, value]) => `${key}: ${value}`)
        .join("; ") || "None",
    ],
    [],
  ];
  if (category === "business")
    rows.push(
      ["Completed Work (INR)", report.summary.workValuePaise / 100],
      ["Collections (INR)", report.summary.collectionsPaise / 100],
      ["Completed Jobs", report.summary.workCount],
      [],
      ["Service", "Value (INR)", "Jobs", "Acres", "Hours", "Trips"],
      ...report.services.map((row) => [
        row.serviceName,
        row.workValuePaise / 100,
        row.workCount,
        row.serviceAcres,
        row.billableHours,
        row.trips,
      ]),
      [],
      ["Village", "Active Farmers", "Jobs", "Value (INR)", "Average (INR)"],
      ...report.villages.map((row) => [
        row.village,
        row.activeFarmers,
        row.completedJobs,
        row.workValuePaise / 100,
        row.avgWorkValuePaise / 100,
      ]),
      [],
      ["Date", "Farmer", "Village", "Service", "Machinery", "Amount (INR)"],
      ...report.workRecords.map((row) => [
        row.workDate,
        row.farmerName,
        row.village,
        row.serviceName,
        row.equipmentNames.join(" + "),
        row.amountPaise / 100,
      ]),
    );
  if (category === "fleet")
    rows.push(
      ["Associated equipment values overlap; do not sum rows."],
      [],
      [
        "Equipment",
        "Jobs",
        "Hours",
        "Acres",
        "Trips",
        "Associated Value (INR)",
        "Utilization (%)",
      ],
      ...report.equipment.map((row) => [
        row.equipmentName ?? row.equipmentId,
        row.completedJobs ?? 0,
        row.operatingHours ?? 0,
        row.serviceAcres ?? 0,
        row.trips ?? 0,
        (row.associatedWorkPaise ?? 0) / 100,
        row.utilizationPct ?? "Unavailable",
      ]),
    );
  if (category === "collection")
    rows.push(
      [
        "Cohort Billed (INR)",
        (report.collectionAnalysis?.billedPaise ?? 0) / 100,
      ],
      [
        "Collected (INR)",
        (report.collectionAnalysis?.collectedPaise ?? 0) / 100,
      ],
      [
        "Outstanding (INR)",
        (report.collectionAnalysis?.outstandingPaise ?? 0) / 100,
      ],
      [
        "Collection Rate (%)",
        report.collectionAnalysis?.collectionRatePct ?? "Unavailable",
      ],
      [],
      ["Age", "Invoices", "Outstanding (INR)"],
      ...(report.collectionAnalysis?.aging ?? []).map((row) => [
        row.label,
        row.count,
        row.amountPaise / 100,
      ]),
      [],
      ["Method", "Collections (INR)"],
      ...report.collectionsByMethod.map((row) => [
        row.method,
        row.collectionsPaise / 100,
      ]),
      [],
      [
        "Farmer",
        "Village",
        "Outstanding Works",
        "Oldest Work",
        "Pending (INR)",
      ],
      ...(report.collectionAnalysis?.farmers ?? []).map((row) => [
        row.farmerName,
        row.village,
        row.outstandingWorks,
        row.oldestOutstandingWork,
        row.pendingPaise / 100,
      ]),
    );
  return rows;
};
const csvCell = (value: string | number) => {
  const raw = String(value);
  const safe =
    typeof value === "string" && /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};
export async function demoReportExport(
  report: Report,
  category: Category,
  format: "csv" | "xlsx" | "pdf",
): Promise<Blob> {
  const rows = rowsFor(report, category);
  if (format === "csv")
    return new Blob(
      ["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
  if (format === "xlsx") {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Report");
    for (const row of rows) sheet.addRow(row);
    sheet.columns = Array.from({ length: 9 }, (_, index) => ({
      width: index === 0 ? 28 : 20,
    }));
    sheet.getRow(1).font = {
      bold: true,
      size: 16,
      color: { argb: "FF064B35" },
    };
    const bytes = await workbook.xlsx.writeBuffer();
    return new Blob([bytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  pdf.setFillColor(6, 75, 53);
  pdf.rect(0, 0, 210, 33, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(16);
  pdf.text(report.businessName, 12, 14);
  pdf.setFontSize(11);
  pdf.text(String(rows[1][0]), 12, 24);
  pdf.setTextColor(23, 37, 28);
  pdf.setFontSize(8);
  let y = 42;
  for (const row of rows.slice(2)) {
    if (y > 277) {
      pdf.addPage();
      y = 18;
    }
    if (!row.length) {
      y += 3;
      continue;
    }
    const text = row.map(String).join("  |  ");
    const lines = pdf.splitTextToSize(text, 185) as string[];
    pdf.text(lines, 12, y);
    y += Math.max(5, lines.length * 4);
  }
  return pdf.output("blob");
}
