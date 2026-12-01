import { expect, it } from "vitest";
import { authResources } from "./auth";
import { billingResources } from "./billing";
import { catalogResources } from "./catalog";
import { collectionResources } from "./collection";
import { expenseResources } from "./expenses";
import { dashboardResources } from "./dashboard";
import { farmerAccountResources } from "./farmer-account";
import { farmerResources } from "./farmers";
import { paymentResources } from "./payments";
import { recordResources } from "./records";
import { reportResources } from "./reports";
import { resources } from "./resources";
import { settingsResources } from "./settings";
import { shellResources } from "./shell";
import { workResources } from "./work";

function paths(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => paths(child, prefix ? `${prefix}.${key}` : key));
}

it("has matching English, Telugu and Hindi keys in every translation catalog", () => {
  const catalogs = [
    authResources, billingResources, catalogResources, collectionResources, expenseResources,
    dashboardResources, farmerAccountResources, farmerResources, paymentResources,
    recordResources, reportResources, resources, settingsResources, shellResources, workResources,
  ];
  for (const catalog of catalogs) {
    const english = paths(catalog.en);
    expect(paths(catalog.te).sort()).toEqual([...english].sort());
    expect(paths(catalog.hi).sort()).toEqual([...english].sort());
  }
});
