import i18n from "i18next";

export function displayLocale(language = i18n.resolvedLanguage) {
  return language === "te" ? "te-IN" : language === "hi" ? "hi-IN" : "en-IN";
}

export function localizedCurrency(
  paise: number,
  language = i18n.resolvedLanguage,
) {
  return new Intl.NumberFormat(displayLocale(language), {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function localizedDate(value: string, language = i18n.resolvedLanguage) {
  return new Intl.DateTimeFormat(displayLocale(language), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function localizedWorkBillingDisplay(record: {
  unit: string;
  quantity: string;
  totalMinutes?: number;
}) {
  const t = i18n.t.bind(i18n);
  switch (record.unit.toUpperCase()) {
    case "ACRE":
      return {
        quantityLabel: t("farmerAccount.totalAcres"),
        quantityValue: t("farmerAccount.acres", { count: record.quantity }),
        rateLabel: t("farmerAccount.ratePerAcre"),
        rateUnit: t("farmerAccount.acreUnit"),
      };
    case "TRIP":
      return {
        quantityLabel: t("farmerAccount.totalTrips"),
        quantityValue: t("farmerAccount.trips", { count: record.quantity }),
        rateLabel: t("farmerAccount.ratePerTrip"),
        rateUnit: t("farmerAccount.tripUnit"),
      };
    case "HOUR": {
      const hours = record.totalMinutes
        ? Math.floor(record.totalMinutes / 60)
        : 0;
      const minutes = record.totalMinutes ? record.totalMinutes % 60 : 0;
      const quantityValue = !record.totalMinutes
        ? t("farmerAccount.hours", { count: record.quantity })
        : hours && minutes
          ? t("farmerAccount.hoursMinutes", { hours, minutes })
          : hours
            ? t("farmerAccount.hours", { count: hours })
            : t("farmerAccount.minutes", { count: minutes });
      return {
        quantityLabel: t("farmerAccount.totalHours"),
        quantityValue,
        rateLabel: t("farmerAccount.ratePerHour"),
        rateUnit: t("farmerAccount.hourUnit"),
      };
    }
    case "FIXED":
      return {
        quantityLabel: t("farmerAccount.billingQuantity"),
        quantityValue: t("farmerAccount.job", { count: record.quantity }),
        rateLabel: t("farmerAccount.ratePerJob"),
        rateUnit: t("farmerAccount.jobUnit"),
      };
    default:
      return {
        quantityLabel: t("farmerAccount.billingQuantity"),
        quantityValue: `${record.quantity} ${record.unit}`,
        rateLabel: t("farmerAccount.rate"),
        rateUnit: record.unit,
      };
  }
}

const standardServiceNames = new Set([
  "Tractor",
  "Plough",
  "Rotavator",
  "Cultivator",
  "Disc Harrow",
  "Trailer",
  "Trolley",
  "Ploughing",
  "Transportation",
]);

export function localizedStandardServiceName(name: string) {
  const demoPrefix = name.startsWith("DEMO ") ? "DEMO " : "";
  const baseName = demoPrefix ? name.slice(5) : name;
  const parts = baseName.split(" + ");
  if (!parts.every((part) => standardServiceNames.has(part))) return name;
  return (
    demoPrefix +
    parts.map((part) => i18n.t(`farmerAccount.services.${part}`)).join(" + ")
  );
}
