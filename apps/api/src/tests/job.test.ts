import { expect, it } from "vitest";
import {
  createJobService,
  JobReferenceError,
  JobPricingError,
} from "../services/job.service";
import { memoryJobPorts } from "./memory-jobs";

const farmerId = "DEMO-farmer";
const serviceId = "DEMO-service";
const equipmentIds = ["DEMO-tractor", "DEMO-rotavator"];
const ports = memoryJobPorts(
  [{ id: farmerId, name: "DEMO Farmer", village: "DEMO Village" }],
  [
    {
      id: serviceId,
      name: "DEMO Field preparation",
      unit: "ACRE",
      defaultRatePaise: 150000,
      equipmentIds,
    },
  ],
);
const save = createJobService(ports);
const base = {
  farmerId,
  workDate: "2026-11-24",
  village: "DEMO Village",
  state: "COMPLETED",
  lines: [
    {
      serviceId,
      equipmentIds,
      unit: "ACRE",
      quantity: "3.5",
      pricingMode: "CUSTOM_RATE",
      agreedRatePaise: 170000,
    },
  ],
};
it("auto-bills completed work, leaves draft unbilled, and deduplicates repeat submissions", async () => {
  const job = await save("DEMO-business", "DEMO-owner", base, "work-idem-001");
  expect(job.id).toBeTruthy();
  expect(job.state).toBe("BILLED");
  expect(job.invoiceId).toBeTruthy();
  expect(job.invoiceNumber).toBe("KMM-000001");
  expect(job.totalPaise).toBe(595000);
  expect(job.lines[0].defaultRateSnapshotPaise).toBe(150000);
  expect(job.lines[0].totalPaise).toBe(595000);
  expect(job.completedAt).toBeTruthy();
  expect(ports.jobs).toHaveLength(1);

  const duplicate = await save("DEMO-business", "DEMO-owner", base, "work-idem-001");
  expect(duplicate.id).toBe(job.id);
  expect(duplicate.invoiceId).toBe(job.invoiceId);
  expect(ports.jobs).toHaveLength(1);

  const draft = await save("DEMO-business", "DEMO-owner", {
    ...base,
    state: "DRAFT",
  }, "work-idem-002");
  expect(draft.state).toBe("DRAFT");
  expect(draft.invoiceId).toBeNull();
  expect(ports.jobs).toHaveLength(2);
});
it("rejects forged service references and invalid pricing", async () => {
  await expect(
    save("DEMO-business", "DEMO-owner", {
      ...base,
      lines: [{ ...base.lines[0], serviceId: "foreign" }],
    }),
  ).rejects.toBeInstanceOf(JobReferenceError);
  await expect(
    save("DEMO-business", "DEMO-owner", {
      ...base,
      lines: [{ ...base.lines[0], equipmentIds: ["foreign"] }],
    }),
  ).rejects.toBeInstanceOf(JobReferenceError);
  await expect(
    save("DEMO-business", "DEMO-owner", {
      ...base,
      lines: [{ ...base.lines[0], quantity: "0" }],
    }),
  ).rejects.toThrow();
  const fixed = memoryJobPorts(
    [{ id: farmerId, name: "DEMO", village: "DEMO" }],
    [
      {
        id: serviceId,
        name: "DEMO fixed",
        unit: "FIXED",
        defaultRatePaise: 10000,
        equipmentIds,
      },
    ],
  );
  await expect(
    createJobService(fixed)("DEMO-business", "DEMO-owner", {
      ...base,
      lines: [
        {
          serviceId,
          equipmentIds,
          unit: "FIXED",
          quantity: "2",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    }),
  ).rejects.toBeInstanceOf(JobPricingError);
});

it("calculates dynamic Acres and Hours on backend independently, handles overnight work, and enforces unit-specific default rates", async () => {
  const dualServiceId = "dual-service";
  const acreOnlyCustomHourId = "acre-only-custom-hour";
  const dualPorts = memoryJobPorts(
    [{ id: farmerId, name: "DEMO Farmer", village: "DEMO Village" }],
    [
      {
        id: dualServiceId,
        name: "Tractor + Rotavator",
        unit: "ACRE",
        defaultRatePaise: 150_000,
        supportedUnits: ["ACRE", "HOUR"],
        hourlyRatePaise: 80_000,
        equipmentIds,
      },
      {
        id: acreOnlyCustomHourId,
        name: "Rotavator Without Hourly Default",
        unit: "ACRE",
        defaultRatePaise: 150_000,
        supportedUnits: ["ACRE", "HOUR"],
        equipmentIds,
      },
    ],
  );
  const saveDual = createJobService(dualPorts);

  // 1. Acres 3.50 @ ₹1,500 = ₹5,250, no invented operatingHours
  const acreJob = await saveDual("biz-1", "owner-1", {
    farmerId,
    workDate: "2026-11-29",
    village: "DEMO Village",
    state: "COMPLETED",
    lines: [
      {
        serviceId: dualServiceId,
        equipmentIds,
        unit: "ACRE",
        quantity: "3.50",
        startTime: "09:00",
        endTime: "12:00",
        pricingMode: "DEFAULT_RATE",
      },
    ],
  });
  expect(acreJob.totalPaise).toBe(525_000);
  expect(acreJob.lines[0].operatingHours).toBeUndefined();
  expect(acreJob.lines[0].startTime).toBeUndefined();

  // 2. Hours 09:00–12:30 @ ₹800/Hr (ignores forged client quantity="1")
  const hourJob = await saveDual("biz-1", "owner-1", {
    farmerId,
    workDate: "2026-11-29",
    village: "DEMO Village",
    state: "COMPLETED",
    lines: [
      {
        serviceId: dualServiceId,
        equipmentIds,
        unit: "HOUR",
        quantity: "1",
        startTime: "09:00",
        endTime: "12:30",
        pricingMode: "DEFAULT_RATE",
      },
    ],
  });
  expect(hourJob.totalPaise).toBe(280_000);
  expect(hourJob.lines[0].totalMinutes).toBe(210);
  expect(hourJob.lines[0].quantity).toBe("3.50");
  expect(hourJob.lines[0].operatingHours).toBe("3.5");
  expect(hourJob.lines[0].defaultRateSnapshotPaise).toBe(80_000);

  // 3. Overnight rejected without endsNextDay, accepted with endsNextDay
  await expect(
    saveDual("biz-1", "owner-1", {
      farmerId,
      workDate: "2026-11-29",
      village: "DEMO Village",
      state: "COMPLETED",
      lines: [
        {
          serviceId: dualServiceId,
          equipmentIds,
          unit: "HOUR",
          quantity: "1",
          startTime: "22:00",
          endTime: "02:00",
          endsNextDay: false,
          pricingMode: "DEFAULT_RATE",
        },
      ],
    }),
  ).rejects.toBeInstanceOf(JobPricingError);

  const overnightJob = await saveDual("biz-1", "owner-1", {
    farmerId,
    workDate: "2026-11-29",
    village: "DEMO Village",
    state: "COMPLETED",
    lines: [
      {
        serviceId: dualServiceId,
        equipmentIds,
        unit: "HOUR",
        quantity: "4",
        startTime: "22:00",
        endTime: "02:00",
        endsNextDay: true,
        pricingMode: "DEFAULT_RATE",
      },
    ],
  });
  expect(overnightJob.totalPaise).toBe(320_000);
  expect(overnightJob.lines[0].endDate).toBe("2026-11-30");
  expect(overnightJob.lines[0].endsNextDay).toBe(true);
  expect(overnightJob.lines[0].operatingHours).toBe("4");

  // 4. Do NOT reuse acre default rate when hourly default rate is absent
  await expect(
    saveDual("biz-1", "owner-1", {
      farmerId,
      workDate: "2026-11-29",
      village: "DEMO Village",
      state: "COMPLETED",
      lines: [
        {
          serviceId: acreOnlyCustomHourId,
          equipmentIds,
          unit: "HOUR",
          quantity: "3.5",
          startTime: "08:15",
          endTime: "11:45",
          pricingMode: "DEFAULT_RATE",
        },
      ],
    }),
  ).rejects.toBeInstanceOf(JobPricingError);

  const customHourJob = await saveDual("biz-1", "owner-1", {
    farmerId,
    workDate: "2026-11-29",
    village: "DEMO Village",
    state: "COMPLETED",
    lines: [
      {
        serviceId: acreOnlyCustomHourId,
        equipmentIds,
        unit: "HOUR",
        quantity: "3.5",
        startTime: "08:15",
        endTime: "11:45",
        pricingMode: "CUSTOM_RATE",
        agreedRatePaise: 100_000,
      },
    ],
  });
  expect(customHourJob.totalPaise).toBe(350_000);
  expect(customHourJob.lines[0].defaultRateSnapshotPaise).toBe(0);
});
