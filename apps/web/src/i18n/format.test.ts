import { beforeAll, describe, expect, it } from "vitest";
import i18n from "i18next";
import { farmerAccountResources } from "./farmer-account";
import { localizedWorkBillingDisplay } from "./format";

beforeAll(async () => {
  await i18n.init({
    lng: "en",
    fallbackLng: "en",
    resources: {
      en: { translation: { farmerAccount: farmerAccountResources.en } },
      te: { translation: { farmerAccount: farmerAccountResources.te } },
      hi: { translation: { farmerAccount: farmerAccountResources.hi } },
    },
    interpolation: { escapeValue: false },
  });
});

describe("historical work billing display", () => {
  it("keeps recorded minutes in the hourly quantity", () => {
    expect(
      localizedWorkBillingDisplay({
        unit: "HOUR",
        quantity: "3.5",
        totalMinutes: 210,
      }),
    ).toMatchObject({
      quantityLabel: "Total Hours",
      quantityValue: "3 Hours 30 Minutes",
      rateLabel: "Rate per Hour",
      rateUnit: "Hour",
    });
  });

  it("uses the saved acre and trip units", () => {
    expect(
      localizedWorkBillingDisplay({ unit: "ACRE", quantity: "4" }),
    ).toMatchObject({ quantityValue: "4 Acres", rateLabel: "Rate per Acre" });
    expect(
      localizedWorkBillingDisplay({ unit: "TRIP", quantity: "3" }),
    ).toMatchObject({ quantityValue: "3 Trips", rateLabel: "Rate per Trip" });
  });
});
