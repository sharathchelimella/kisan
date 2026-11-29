import { beforeEach, describe, expect, it, vi } from "vitest";
import { istDateString } from "@kisan/domain";
import { demoDb, resetDemoDb } from "../mocks/demo-db";
import { demoCatalog } from "../mocks/catalog";
import { demoFarmersClient } from "../mocks/farmers";
import { demoJobClient } from "../mocks/jobs";
import { demoInvoicesClient } from "../services/invoices";
import { demoPaymentsClient } from "../services/payments";
import { subscribeDataSync } from "../services/sync";

describe("DEMO automatic billing and farmer Khata single-source synchronization", () => {
  const today = istDateString(new Date());
  const from = `${today.slice(0, 7)}-01`;
  const to = today;

  beforeEach(() => {
    resetDemoDb();
  });

  it("Test 1 & 2: newly registered farmer & equipment appear immediately and start at zero utilization / Not enough data", async () => {
    const syncSpy = vi.fn();
    const unsub = subscribeDataSync("all", syncSpy);

    const newFarmer = await demoFarmersClient.save({
      name: "Kiran Patel",
      village: "Gajwel",
      mobile: "9988776655",
    });
    const newHarrow = await demoCatalog.saveEquipment({
      name: "Disc Harrow Pro",
      kind: "HARROW",
      active: true,
      status: "ACTIVE",
    });

    const farmerPage = await demoFarmersClient.list({
      page: 1,
      pageSize: 20,
      archived: "false",
    });
    expect(farmerPage.items.some((f) => f.id === newFarmer.id)).toBe(true);
    expect(farmerPage.summary?.totalFarmers).toBe(3);

    const dashboard = demoDb.dashboard({ from, to, asOf: to });
    expect(dashboard.farmerCount).toBe(3);
    const harrowStat = (dashboard.machineryStats ?? []).find(
      (m) => m.equipmentId === newHarrow.id,
    );
    expect(harrowStat).toBeDefined();
    expect(harrowStat?.worksCount).toBe(0);
    expect(harrowStat?.operatingHours).toBe(0);
    expect(harrowStat?.utilizationPct).toBeUndefined();

    await demoCatalog.saveEquipment(
      {
        ...newHarrow,
        availabilityRecords: [{ from, to, hours: 100 }],
      },
      newHarrow.id,
    );
    const dashAfterHours = demoDb.dashboard({ from, to, asOf: to });
    expect(
      (dashAfterHours.machineryStats ?? []).find(
        (m) => m.equipmentId === newHarrow.id,
      )?.utilizationPct,
    ).toBe(0);
    expect(syncSpy).toHaveBeenCalled();
    unsub();
  });

  it("Test 3: completed work auto-generates invoice, prevents double counting, and updates farmer balance immediately", async () => {
    const farmer = await demoFarmersClient.save({
      name: "Suresh Goud",
      village: "Siddipet",
      mobile: "9123456789",
    });
    const tractor = await demoCatalog.saveEquipment({
      name: "Mahindra 575 DI",
      kind: "TRACTOR",
      active: true,
      status: "ACTIVE",
      availabilityRecords: [{ from, to, hours: 10 }],
    });
    const plough = await demoCatalog.saveEquipment({
      name: "Hydraulic Plough",
      kind: "PLOUGH",
      active: true,
      status: "ACTIVE",
      availabilityRecords: [{ from, to, hours: 10 }],
    });
    const service = await demoCatalog.saveService({
      name: "Deep Plough Combo",
      unit: "ACRE",
      defaultRatePaise: 150000,
      equipmentIds: [tractor.id, plough.id],
      active: true,
    });

    const dashBefore = demoDb.dashboard({ from, to, asOf: to });

    const jobInput = {
      farmerId: farmer.id,
      workDate: to,
      village: farmer.village,
      state: "COMPLETED" as const,
      lines: [
        {
          serviceId: service.id,
          equipmentIds: [tractor.id, plough.id],
          unit: "ACRE" as const,
          quantity: "4",
          operatingHours: "3",
          pricingMode: "DEFAULT_RATE" as const,
        },
      ],
    };

    const saved = await demoJobClient.save(jobInput, "demo-auto-bill-key-1");
    expect(saved.state).toBe("BILLED");
    expect(saved.invoiceId).toBeTruthy();
    expect(saved.invoiceNumber).toBe("KMM-000006");
    expect(saved.updatedFarmerPendingPaise).toBe(600000);

    // Duplicate save with identical idempotency key returns same job without duplicate bill
    const retried = await demoJobClient.save(jobInput, "demo-auto-bill-key-1");
    expect(retried.id).toBe(saved.id);
    expect(retried.invoiceId).toBe(saved.invoiceId);

    const dashAfter = demoDb.dashboard({ from, to, asOf: to });
    expect(dashAfter.completedJobCount).toBe(dashBefore.completedJobCount + 1);
    expect(dashAfter.workValuePaise).toBe(dashBefore.workValuePaise + 600000);
    expect(dashAfter.outstandingPaise).toBe(dashBefore.outstandingPaise + 600000);

    const farmerDetail = await demoFarmersClient.get(farmer.id);
    expect(farmerDetail.totalWorks).toBe(1);
    expect(farmerDetail.totalAmountPaise).toBe(600000);
    expect(farmerDetail.paidAmountPaise).toBe(0);
    expect(farmerDetail.pendingAmountPaise).toBe(600000);

    const tractorStat = (dashAfter.machineryStats ?? []).find(
      (m) => m.equipmentId === tractor.id,
    );
    const ploughStat = (dashAfter.machineryStats ?? []).find(
      (m) => m.equipmentId === plough.id,
    );
    expect(tractorStat?.worksCount).toBe(1);
    expect(ploughStat?.worksCount).toBe(1);
    expect(tractorStat?.associatedWorkPaise).toBe(600000);
    expect(ploughStat?.associatedWorkPaise).toBe(600000);
    expect(tractorStat?.utilizationPct).toBe(30);
    expect(ploughStat?.utilizationPct).toBe(30);

    const report = demoDb.report({ from, to, asOf: to, groupBy: "month" });
    expect(report.summary.workCount).toBe(dashAfter.completedJobCount);
    expect(report.summary.workValuePaise).toBe(dashAfter.workValuePaise);
    expect(report.summary.outstandingPaise).toBe(dashAfter.outstandingPaise);
  });

  it("Test 4, 5, 6 & 7: Section 15 fixture, multi-invoice farmer payment, reversal, and unpaid cancellation sync", async () => {
    const dashInit = demoDb.dashboard({ from, to, asOf: to });
    expect(dashInit.completedJobCount).toBe(5);
    expect(dashInit.workValuePaise).toBe(2360000);
    expect(dashInit.collectionsPaise).toBe(1400000);
    expect(dashInit.outstandingPaise).toBe(960000);

    const raviStmt = demoDb.farmers.statement("DEMO-farmer-1")!;
    expect(raviStmt.kpis).toEqual({
      completedWorks: 5,
      totalAmountPaise: 2360000,
      totalPaidPaise: 1400000,
      pendingAmountPaise: 960000,
    });
    expect(raviStmt.ledger.at(-1)?.runningBalancePaise).toBe(960000);

    // Farmer lump-sum ₹5,000 oldest-first allocates ₹2,600 to KMM-000003 (PAID) and ₹2,400 to KMM-000004 (PARTIAL)
    const lump = await demoPaymentsClient.postFarmer!(
      {
        farmerId: "DEMO-farmer-1",
        amountPaise: 500000,
        method: "UPI",
        paymentDate: to,
        allocationMode: "OLDEST_FIRST",
      },
      "key-farmer-lump-1",
    );
    expect(lump.receipt.allocations).toHaveLength(2);
    let dashPay = demoDb.dashboard({ from, to, asOf: to });
    expect(dashPay.collectionsPaise).toBe(1900000);
    expect(dashPay.outstandingPaise).toBe(460000);

    // Reverse lump-sum payment -> restores both invoices cleanly
    await demoPaymentsClient.reverse(lump.receipt.id, "Mistake");
    dashPay = demoDb.dashboard({ from, to, asOf: to });
    expect(dashPay.collectionsPaise).toBe(1400000);
    expect(dashPay.outstandingPaise).toBe(960000);

    // Draft job creates zero financial charge; cancelling an unpaid billed work voids invoice & marks job CANCELLED
    const draft = await demoJobClient.save({
      farmerId: "DEMO-farmer-2",
      workDate: to,
      village: "Narsapur",
      state: "DRAFT",
      lines: [
        {
          serviceId: "DEMO-service-3",
          equipmentIds: ["DEMO-tractor", "DEMO-rotavator"],
          unit: "ACRE",
          quantity: "2",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    });
    expect(draft.state).toBe("DRAFT");
    expect(demoDb.dashboard({ from, to, asOf: to }).workValuePaise).toBe(2360000);

    const completed = demoDb.jobs.complete(draft.id);
    expect(completed.state).toBe("BILLED");
    expect(demoDb.dashboard({ from, to, asOf: to }).workValuePaise).toBe(2660000);

    await demoInvoicesClient.void(completed.invoiceId!, "Cancelled bill");
    const afterVoid = demoDb.dashboard({ from, to, asOf: to });
    expect(afterVoid.workValuePaise).toBe(2360000);
    expect(afterVoid.outstandingPaise).toBe(960000);
    expect(demoDb.jobs.get(draft.id)?.state).toBe("CANCELLED");
  });

  it("Test 9 & 10: archived implement removed from new work & report filters match Dashboard", async () => {
    const allEquipment = await demoCatalog.equipment({
      active: "all",
      page: 1,
      pageSize: 50,
    });
    const plough = allEquipment.items.find((e) => e.kind === "PLOUGH")!;
    await demoCatalog.saveEquipment({ ...plough, active: false, status: "INACTIVE" }, plough.id);

    const eligible = await demoJobClient.services();
    expect(eligible.some((s) => s.equipmentIds.includes(plough.id))).toBe(false);

    const comboReport = demoDb.report({
      from,
      to,
      asOf: to,
      groupBy: "month",
      tractorId: "DEMO-tractor",
      implementId: "DEMO-trolley",
    });
    expect(comboReport.summary.workCount).toBe(1);
    expect(comboReport.summary.workValuePaise).toBe(600000);
  });

  it("Section 17 DEMO workflows: work-specific partial/full, multi-service line targeting, reversal, overpayment rejection, and service report sync", async () => {
    const farmer = await demoFarmersClient.save({
      name: "Section17 Ravi",
      village: "Narsapur",
      mobile: "9777711111",
    });
    const services = await demoJobClient.services();
    const ploughSvc = services.find((s) => /Plough/i.test(s.name))!;
    const rotSvc = services.find((s) => /Rotavator/i.test(s.name))!;
    const cultSvc = services.find((s) => /Cultivator/i.test(s.name))!;

    // Create 3 standalone works: Ploughing ₹6,000, Rotavator ₹4,500, Cultivator ₹3,000 (initial ₹1,000 paid)
    const job1 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: ploughSvc.id,
            equipmentIds: ploughSvc.equipmentIds,
            unit: "ACRE",
            quantity: "4",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 150000,
          },
        ],
      },
      "s17-job-1",
    );
    const job2 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotSvc.id,
            equipmentIds: rotSvc.equipmentIds,
            unit: "ACRE",
            quantity: "3",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 150000,
          },
        ],
      },
      "s17-job-2",
    );
    const job3 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: cultSvc.id,
            equipmentIds: cultSvc.equipmentIds,
            unit: "ACRE",
            quantity: "2",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 150000,
          },
        ],
      },
      "s17-job-3",
    );

    const farmerDuesInit = (
      await demoPaymentsClient.dues({ farmerId: farmer.id, page: 1, pageSize: 20 })
    ).items;
    const rotLine1 = farmerDuesInit.find((d) => d.invoiceId === job2.invoiceId)!.lines![0];
    const cultLine1 = farmerDuesInit.find((d) => d.invoiceId === job3.invoiceId)!.lines![0];

    await demoPaymentsClient.post(
      {
        invoiceId: job3.invoiceId!,
        lineId: cultLine1.lineId,
        jobId: job3.id,
        amountPaise: 100000,
        method: "CASH",
        paymentDate: to,
      },
      "s17-cult-init",
    );

    // 1. Partial ₹3,000 on Rotavator
    const partRot = await demoPaymentsClient.post(
      {
        invoiceId: job2.invoiceId!,
        lineId: rotLine1.lineId,
        jobId: job2.id,
        amountPaise: 300000,
        method: "UPI",
        paymentDate: to,
        reference: "DEMO-ROT-1",
      },
      "s17-rot-part",
    );
    expect(partRot.invoice.paidPaise).toBe(300000);
    expect(partRot.invoice.duePaise).toBe(150000);
    expect(partRot.invoice.status).toBe("PARTIAL");

    // 2. Full remaining ₹1,500 on Rotavator + 6. Exclude paid work from UNPAID query
    const fullRot = await demoPaymentsClient.post(
      {
        invoiceId: job2.invoiceId!,
        lineId: rotLine1.lineId,
        jobId: job2.id,
        amountPaise: 150000,
        method: "CASH",
        paymentDate: to,
      },
      "s17-rot-full",
    );
    expect(fullRot.invoice.status).toBe("PAID");
    expect(fullRot.invoice.duePaise).toBe(0);

    const unpaidList = (
      await demoPaymentsClient.dues({ farmerId: farmer.id, status: "UNPAID", page: 1, pageSize: 20 })
    ).items;
    expect(unpaidList.some((d) => d.invoiceId === job2.invoiceId)).toBe(false);

    // 5. Reject overpayment
    await expect(
      demoPaymentsClient.post(
        {
          invoiceId: job2.invoiceId!,
          lineId: rotLine1.lineId,
          amountPaise: 5000,
          method: "CASH",
          paymentDate: to,
        },
        "s17-over-1",
      ),
    ).rejects.toThrow();

    // 3. Multi-service bill (Ploughing ₹3,600 + Rotavator ₹4,500) -> pay only Rotavator ₹4,500
    const farmer2 = await demoFarmersClient.save({
      name: "Section17 MultiFarmer",
      village: "Siddipet",
      mobile: "9777733333",
    });
    const multiJob = await demoJobClient.save(
      {
        farmerId: farmer2.id,
        workDate: to,
        village: farmer2.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: ploughSvc.id,
            equipmentIds: ploughSvc.equipmentIds,
            unit: ploughSvc.unit,
            quantity: "2",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 180000,
          },
          {
            serviceId: rotSvc.id,
            equipmentIds: rotSvc.equipmentIds,
            unit: rotSvc.unit,
            quantity: "2",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 225000,
          },
        ],
      },
      "s17-multi-job",
    );
    const multiInv = (await demoInvoicesClient.get(multiJob.invoiceId!))!;
    const mPlough = multiInv.lines.find((l) => l.serviceId === ploughSvc.id)!;
    const mRot = multiInv.lines.find((l) => l.serviceId === rotSvc.id)!;

    const payMultiRot = await demoPaymentsClient.post(
      {
        invoiceId: multiInv.id,
        lineId: mRot.lineId,
        jobId: multiJob.id,
        amountPaise: 450000,
        method: "BANK",
        paymentDate: to,
      },
      "s17-multi-pay-rot",
    );
    expect(payMultiRot.invoice.status).toBe("PARTIAL");
    expect(payMultiRot.invoice.paidPaise).toBe(450000);
    expect(payMultiRot.invoice.duePaise).toBe(360000);

    const invDetailAfter = (await demoInvoicesClient.get(multiInv.id))!;
    expect(invDetailAfter.lines.find((l) => l.lineId === mRot.lineId)?.status).toBe("PAID");
    expect(invDetailAfter.lines.find((l) => l.lineId === mPlough.lineId)?.status).toBe("UNPAID");
    expect(invDetailAfter.lines.find((l) => l.lineId === mPlough.lineId)?.duePaise).toBe(360000);

    // Verify Reports attribute collections directly to Rotavator rather than proportional split
    const repBeforeRev = demoDb.report({ from, to, asOf: to, groupBy: "month", farmerId: farmer2.id });
    const rotRepRow = repBeforeRev.services.find((s) => s.serviceId === rotSvc.id);
    const ploughRepRow = repBeforeRev.services.find((s) => s.serviceId === ploughSvc.id);
    expect(repBeforeRev.summary.collectionsPaise).toBe(450000);
    expect(rotRepRow?.workValuePaise).toBe(450000);
    expect(rotRepRow?.estimatedOutstandingPaise).toBe(0);
    expect(ploughRepRow?.workValuePaise).toBe(360000);
    expect(ploughRepRow?.estimatedOutstandingPaise).toBe(360000);

    // 4. Reverse multi-service line payment -> restores ₹8,100 UNPAID
    await demoPaymentsClient.reverse(payMultiRot.receipt.id, "Check reversal");
    const invAfterRev = (await demoInvoicesClient.get(multiInv.id))!;
    expect(invAfterRev.status).toBe("UNPAID");
    expect(invAfterRev.duePaise).toBe(810000);

    // Verify Farmer statement per-work payments array
    const stmt = demoDb.farmers.statement(farmer.id)!;
    const w2 = stmt.works.find((w) => w.jobId === job2.id)!;
    expect(w2.payments?.length).toBe(2);
    expect(w2.payments?.[0].amountPaise).toBe(300000);
    expect(w2.payments?.[1].amountPaise).toBe(150000);
    expect(w2.payments?.[1].balanceAfterPaise).toBe(0);

    // Manual split on Farmer Account across specific works
    await demoPaymentsClient.postFarmer!(
      {
        farmerId: farmer.id,
        amountPaise: 300000,
        method: "UPI",
        paymentDate: to,
        allocationMode: "MANUAL",
        allocations: [
          {
            invoiceId: job1.invoiceId!,
            jobId: job1.id,
            lineId: farmerDuesInit.find((d) => d.invoiceId === job1.invoiceId)!.lines![0].lineId,
            serviceName: ploughSvc.name,
            amountPaise: 200000,
          },
          {
            invoiceId: job3.invoiceId!,
            jobId: job3.id,
            lineId: cultLine1.lineId,
            serviceName: cultSvc.name,
            amountPaise: 100000,
          },
        ],
      },
      "s17-manual-split",
    );
    const stmtAfterManual = demoDb.farmers.statement(farmer.id)!;
    expect(stmtAfterManual.kpis.totalPaidPaise).toBe(850000);
    expect(stmtAfterManual.kpis.pendingAmountPaise).toBe(500000);
  });

  it("Section 12 Dynamic Acres & Hours scenarios sync work, auto-bills, farmer balances, reports, and machinery utilization", async () => {
    const farmer = await demoFarmersClient.save({
      name: "Section12 Farmer",
      village: "Narsapur",
      mobile: "9666611111",
    });
    const services = await demoJobClient.services();
    const rotavatorSvc = services.find((s) => s.id === "DEMO-service-3")!;
    expect(rotavatorSvc.defaultRatePaise).toBe(150_000);
    expect(rotavatorSvc.hourlyRatePaise).toBe(80_000);
    expect(rotavatorSvc.supportedUnits).toEqual(["ACRE", "HOUR"]);

    // 1. Acres: 3.50 Acres × ₹1,500 = ₹5,250
    const j1 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotavatorSvc.id,
            equipmentIds: rotavatorSvc.equipmentIds,
            unit: "ACRE",
            quantity: "3.50",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
      "s12-acres-1",
    );
    expect(j1.totalPaise).toBe(525_000);
    expect(j1.lines[0].operatingHours).toBeUndefined();

    // 2. Hours: 09:00 AM – 12:30 PM @ ₹800/Hr = ₹2,800 (3.50 Hours)
    const j2 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotavatorSvc.id,
            equipmentIds: rotavatorSvc.equipmentIds,
            unit: "HOUR",
            quantity: "3.50",
            startTime: "09:00",
            endTime: "12:30",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
      "s12-hours-2",
    );
    expect(j2.totalPaise).toBe(280_000);
    expect(j2.lines[0].totalMinutes).toBe(210);
    expect(j2.lines[0].operatingHours).toBe("3.5");

    // 3. Hours: 10:00 AM – 10:45 AM @ ₹800/Hr = ₹600
    const j3 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotavatorSvc.id,
            equipmentIds: rotavatorSvc.equipmentIds,
            unit: "HOUR",
            quantity: "0.75",
            startTime: "10:00",
            endTime: "10:45",
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
      "s12-hours-3",
    );
    expect(j3.totalPaise).toBe(60_000);

    // 4. Hours: 08:15 AM – 11:45 AM @ ₹1,000/Hr = ₹3,500
    const j4 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotavatorSvc.id,
            equipmentIds: rotavatorSvc.equipmentIds,
            unit: "HOUR",
            quantity: "3.50",
            startTime: "08:15",
            endTime: "11:45",
            pricingMode: "CUSTOM_RATE",
            agreedRatePaise: 100_000,
          },
        ],
      },
      "s12-hours-4",
    );
    expect(j4.totalPaise).toBe(350_000);

    // 5. Overnight Hours: 10:00 PM – 02:00 AM next day @ ₹800/Hr = ₹3,200
    const j5 = await demoJobClient.save(
      {
        farmerId: farmer.id,
        workDate: to,
        village: farmer.village,
        state: "COMPLETED",
        lines: [
          {
            serviceId: rotavatorSvc.id,
            equipmentIds: rotavatorSvc.equipmentIds,
            unit: "HOUR",
            quantity: "4",
            startTime: "22:00",
            endTime: "02:00",
            endsNextDay: true,
            pricingMode: "DEFAULT_RATE",
          },
        ],
      },
      "s12-hours-5",
    );
    expect(j5.totalPaise).toBe(320_000);
    expect(j5.lines[0].endsNextDay).toBe(true);
    expect(j5.lines[0].operatingHours).toBe("4");

    // Farmer balance = 5250 + 2800 + 600 + 3500 + 3200 = ₹15,350 (1,535,000 paise)
    const stmt = demoDb.farmers.statement(farmer.id)!;
    expect(stmt.kpis.completedWorks).toBe(5);
    expect(stmt.kpis.totalAmountPaise).toBe(1_535_000);
    expect(stmt.kpis.pendingAmountPaise).toBe(1_535_000);
    const overnightLineSummary = stmt.works.find((w) => w.jobId === j5.id)?.linesSummary[0];
    expect(overnightLineSummary?.startTime).toBe("22:00");
    expect(overnightLineSummary?.endTime).toBe("02:00");
    expect(overnightLineSummary?.endsNextDay).toBe(true);
    expect(overnightLineSummary?.totalMinutes).toBe(240);

    // Machinery analytics reflects auto-recorded hourly operating hours (3.5 + 0.75 + 3.5 + 4 = 11.75 -> 11.8 rounded to 0.1h on Tractor & Rotavator without double counting revenue)
    const rep = demoDb.report({ from, to, asOf: to, groupBy: "month", farmerId: farmer.id });
    expect(rep.summary.workCount).toBe(5);
    expect(rep.summary.workValuePaise).toBe(1_535_000);
    const rotEq = rep.equipment.find((e) => e.equipmentId === "DEMO-rotavator");
    expect(rotEq?.operatingHours).toBe(11.8);
  });
});
