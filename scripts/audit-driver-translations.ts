import { driverResources } from "../apps/web/src/i18n/drivers";

for (const language of ["te", "hi"] as const) {
  const missing = Object.keys(driverResources.en).filter((key) =>
    (driverResources[language] as Record<string, string>)[key] === driverResources.en[key as keyof typeof driverResources.en],
  );
  process.stdout.write(`${language}: ${missing.join(", ")}\n`);
  if (missing.length) process.exitCode = 1;
}
