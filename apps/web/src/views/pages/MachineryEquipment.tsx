import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleCheck, Ellipsis, Plus, Search, Tractor, X } from "lucide-react";
import {
  type Equipment,
  type EquipmentInput,
  type EquipmentWork,
} from "@kisan/contracts";
import { farmerWorkBillingDisplay } from "@kisan/domain";
import { catalogClient } from "../../services/catalog";
import { subscribeDataSync } from "../../services/sync";
import { authClient } from "../../services/auth";
import { equipmentModelSuggestions } from "../../models/equipment-model-catalog";
import { ConfirmDialog } from "../components/common";

const categories = [
  {
    kind: "TRACTOR",
    label: "Tractor",
    image: "tractor",
    brands: [
      "Mahindra",
      "Swaraj",
      "John Deere",
      "Sonalika",
      "New Holland",
      "Massey Ferguson",
      "Eicher",
      "Farmtrac",
      "Kubota",
      "TAFE",
    ],
  },
  {
    kind: "ROTAVATOR",
    label: "Rotavator",
    image: "rotavator",
    brands: ["Shaktiman", "Fieldking", "Maschio Gaspardo"],
  },
  {
    kind: "PLOUGH",
    label: "MB Plough",
    image: "plough",
    brands: ["Fieldking", "Shaktiman", "Garud"],
  },
  {
    kind: "CULTIVATOR",
    label: "Cultivator",
    image: "cultivator",
    brands: ["Fieldking", "Shaktiman", "Garud"],
  },
  {
    kind: "HARROW",
    label: "Disc Harrow",
    image: "harrow",
    brands: ["Fieldking", "Shaktiman", "Maschio Gaspardo"],
  },
  {
    kind: "TROLLEY",
    label: "Trailer / Trolley",
    image: "trolley",
    brands: ["Swaraj", "Garud", "Other Brand"],
  },
  {
    kind: "CUSTOM",
    label: "Other Equipment",
    image: "other",
    brands: ["Other Brand"],
  },
] as const;
const imageFor = (kind: string) =>
  "/equipment/" +
  (categories.find((entry) => entry.kind === kind)?.image ?? "other") +
  ".webp";
const labelFor = (kind: string) =>
  categories.find((entry) => entry.kind === kind)?.label ?? kind;
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
const num = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
const emptyWork = (id: string): EquipmentWork => ({
  equipmentId: id,
  completedJobs: 0,
  associatedWorkPaise: 0,
  operatingHours: 0,
  operatingHoursComplete: true,
  serviceAcres: 0,
  trips: 0,
  trend: [],
  partners: [],
  history: [],
});
const statusLabel = (item: Equipment) =>
  !item.active
    ? "Archived"
    : item.status === "MAINTENANCE"
      ? "Under Maintenance"
      : item.status === "INACTIVE"
        ? "Inactive"
        : item.status === "AVAILABLE"
          ? "Available"
          : "Active";
function dateInZone(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
function bounds(
  period: string,
  timeZone: string,
  from: string,
  to: string,
): [string | undefined, string | undefined] {
  const today = dateInZone(timeZone);
  const [y, m, d] = today.split("-").map(Number);
  const day = (offset: number) =>
    new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
  if (period === "today") return [today, today];
  if (period === "week") {
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return [day(-((weekday + 6) % 7)), today];
  }
  if (period === "month") return [today.slice(0, 7) + "-01", today];
  if (period === "lastMonth") {
    const first = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
    return [first, new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10)];
  }
  if (period === "year") return [String(y) + "-01-01", today];
  if (period === "lastYear")
    return [String(y - 1) + "-01-01", String(y - 1) + "-12-31"];
  if (period === "custom") return [from || undefined, to || undefined];
  return [undefined, undefined];
}

async function imageData(file: File): Promise<string> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8_000_000
  )
    throw new Error("Choose a JPEG, PNG, or WebP photo under 8 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / bitmap.width, 900 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/webp", 0.76);
  if (data.length > 700000)
    throw new Error("Photo is still too large. Choose a smaller image.");
  return data;
}

function EquipmentWizard({
  item,
  onClose,
  onSaved,
}: {
  item?: Equipment;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState(item ? 4 : 1);
  const [form, setForm] = useState<EquipmentInput>({
    name: item?.name ?? "",
    kind: item?.kind ?? "TRACTOR",
    brand: item?.brand ?? "",
    model: item?.model ?? "",
    active: item?.active ?? true,
    status: item?.status ?? "ACTIVE",
    serialOrRegistration: item?.serialOrRegistration ?? "",
    serialNumber: item?.serialNumber ?? "",
    purchaseDate: item?.purchaseDate,
    purchaseCostPaise: item?.purchaseCostPaise,
    notes: item?.notes,
    lastServiceDate: item?.lastServiceDate,
    nextMaintenanceDate: item?.nextMaintenanceDate,
    horsepower: item?.horsepower,
    driveType: item?.driveType,
    implementSize: item?.implementSize,
    capacity: item?.capacity,
    photoDataUrl: item?.photoDataUrl,
  });
  const [cost, setCost] = useState(
    item?.purchaseCostPaise ? String(item.purchaseCostPaise / 100) : "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);
  const category =
    categories.find((entry) => entry.kind === form.kind) ?? categories[6];
  const update = (patch: Partial<EquipmentInput>) =>
    setForm((current) => ({ ...current, ...patch }));
  const next = () => {
    setError("");
    if (step === 4 && !form.name.trim()) {
      setError("Enter an equipment name.");
      return;
    }
    setStep((value) => Math.min(5, value + 1));
  };
  async function save() {
    setBusy(true);
    setError("");
    try {
      await catalogClient.saveEquipment(
        {
          ...form,
          name: form.name.trim(),
          brand: form.brand?.trim(),
          model: form.model?.trim(),
          purchaseCostPaise: cost ? Math.round(Number(cost) * 100) : undefined,
        },
        item?.id,
      );
      onSaved();
    } catch {
      setError("Could not save equipment. Check the details and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="machine-wizard-backdrop" role="presentation">
      <section
        className="machine-wizard"
        role="dialog"
        aria-modal="true"
        aria-label={item ? "Edit equipment" : "Add Equipment"}
      >
        <div className="machine-wizard-head">
          <div>
            <small>MY EQUIPMENT · STEP {step} OF 5</small>
            <h2>{item ? "Edit Equipment" : "Add Equipment"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="machine-steps">
          {["Category", "Brand", "Model", "Details", "Confirm"].map(
            (name, index) => (
              <span key={name} className={step === index + 1 ? "current" : ""}>
                {index + 1}. {name}
              </span>
            ),
          )}
        </div>
        {step === 1 && (
          <div className="machine-category-grid">
            {categories.map((entry) => (
              <button
                type="button"
                key={entry.kind}
                aria-pressed={form.kind === entry.kind}
                className={form.kind === entry.kind ? "chosen" : ""}
                onClick={() => update({ kind: entry.kind })}
              >
                <img
                  src={imageFor(entry.kind)}
                  alt=""
                  width={180}
                  height={90}
                />
                <strong>{entry.label}</strong>
                <small>Representative image</small>
              </button>
            ))}
          </div>
        )}
        {step === 2 && (
          <div>
            <p>
              Choose a brand for your {category.label.toLowerCase()}, or enter
              your own.
            </p>
            <div className="machine-brand-grid">
              {category.brands.map((brand) => (
                <button
                  key={brand}
                  type="button"
                  aria-pressed={form.brand === brand}
                  className={form.brand === brand ? "chosen" : ""}
                  onClick={() => update({ brand })}
                >
                  {brand}
                </button>
              ))}
            </div>
            <label>
              Other brand
              <input
                value={form.brand ?? ""}
                onChange={(event) => update({ brand: event.target.value })}
                placeholder="Enter brand…"
              />
            </label>
          </div>
        )}
        {step === 3 && (
          <div className="machine-form">
            <p>
              Enter the exact model from your machine. Its specifications can be
              added in the next step.
            </p>
            {(equipmentModelSuggestions[form.kind]?.[form.brand ?? ""] ?? [])
              .length > 0 && (
              <div className="machine-form-wide machine-brand-grid">
                {(
                  equipmentModelSuggestions[form.kind]?.[form.brand ?? ""] ?? []
                ).map((model) => (
                  <button
                    type="button"
                    key={model}
                    aria-pressed={form.model === model}
                    className={form.model === model ? "chosen" : ""}
                    onClick={() => update({ model })}
                  >
                    {model}
                  </button>
                ))}
              </div>
            )}
            <label>
              Model
              <input
                value={form.model ?? ""}
                onChange={(event) => update({ model: event.target.value })}
                placeholder="Model or custom equipment…"
              />
            </label>
          </div>
        )}
        {step === 4 && (
          <div className="machine-form">
            <label>
              Name *
              <input
                value={form.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="e.g. My 575 DI tractor…"
              />
            </label>
            <label>
              Registration number
              <input
                value={form.serialOrRegistration ?? ""}
                onChange={(event) =>
                  update({ serialOrRegistration: event.target.value })
                }
              />
            </label>
            <label>
              Serial number
              <input
                value={form.serialNumber ?? ""}
                onChange={(event) =>
                  update({ serialNumber: event.target.value })
                }
              />
            </label>
            <label>
              Purchase date
              <input
                type="date"
                value={form.purchaseDate ?? ""}
                onChange={(event) =>
                  update({ purchaseDate: event.target.value || undefined })
                }
              />
            </label>
            <label>
              Purchase cost (₹)
              <input
                type="number"
                min="0"
                step="0.01"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
              />
            </label>
            <label>
              Status
              <select
                value={form.status}
                onChange={(event) =>
                  update({
                    status: event.target.value as EquipmentInput["status"],
                  })
                }
              >
                <option value="ACTIVE">Active</option>
                <option value="AVAILABLE">Available</option>
                <option value="MAINTENANCE">Under Maintenance</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </label>
            <label>
              Horsepower
              <input
                type="number"
                min="0"
                value={form.horsepower ?? ""}
                onChange={(event) =>
                  update({
                    horsepower: event.target.value
                      ? Number(event.target.value)
                      : undefined,
                  })
                }
              />
            </label>
            <label>
              Drive type
              <input
                value={form.driveType ?? ""}
                onChange={(event) => update({ driveType: event.target.value })}
              />
            </label>
            <label>
              Implement size
              <input
                value={form.implementSize ?? ""}
                onChange={(event) =>
                  update({ implementSize: event.target.value })
                }
              />
            </label>
            <label>
              Capacity
              <input
                value={form.capacity ?? ""}
                onChange={(event) => update({ capacity: event.target.value })}
              />
            </label>
            <label>
              Last service date
              <input
                type="date"
                value={form.lastServiceDate ?? ""}
                onChange={(event) =>
                  update({ lastServiceDate: event.target.value || undefined })
                }
              />
            </label>
            <label>
              Next maintenance date
              <input
                type="date"
                value={form.nextMaintenanceDate ?? ""}
                onChange={(event) =>
                  update({
                    nextMaintenanceDate: event.target.value || undefined,
                  })
                }
              />
            </label>
            <label className="machine-form-wide">
              Notes
              <textarea
                value={form.notes ?? ""}
                onChange={(event) => update({ notes: event.target.value })}
              />
            </label>
            <label className="machine-form-wide">
              Actual equipment photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file)
                    void imageData(file).then(
                      (photoDataUrl) => {
                        update({ photoDataUrl });
                        setError("");
                      },
                      (reason) => setError(String(reason.message)),
                    );
                }}
              />
            </label>
          </div>
        )}
        {step === 5 && (
          <div className="machine-preview">
            <img
              src={form.photoDataUrl || imageFor(form.kind)}
              alt=""
              width={260}
              height={173}
            />
            <div>
              <h3>{form.name}</h3>
              <p>
                {form.brand} {form.model} · {labelFor(form.kind)}
              </p>
              <p>{form.serialOrRegistration || "No registration number"}</p>
              <p>
                {form.photoDataUrl ? "Owner photo" : "Representative image"}
              </p>
              <p>Performance begins at zero and updates from completed work.</p>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="machine-error">
            {error}
          </p>
        )}
        <div className="machine-wizard-actions">
          <button
            type="button"
            onClick={step === 1 ? onClose : () => setStep(step - 1)}
          >
            {step === 1 ? "Cancel" : "Back"}
          </button>
          <button
            type="button"
            onClick={step === 5 ? () => void save() : next}
            disabled={busy}
          >
            {step === 5 ? (busy ? "Saving…" : "Confirm and add") : "Continue"}
          </button>
        </div>
      </section>
    </div>
  );
}

function EquipmentDetails({
  item,
  work,
  all,
  period,
  setPeriod,
  from,
  setFrom,
  to,
  setTo,
  select,
  periodFrom,
  periodTo,
  saveAvailability,
  mobileOpen,
  closeMobile,
}: {
  item: Equipment;
  work: EquipmentWork;
  all: Equipment[];
  period: string;
  setPeriod: (value: string) => void;
  from: string;
  setFrom: (value: string) => void;
  to: string;
  setTo: (value: string) => void;
  select: (id: string) => void;
  periodFrom?: string;
  periodTo?: string;
  saveAvailability: (hours: number) => Promise<void>;
  mobileOpen: boolean;
  closeMobile: () => void;
}) {
  const [mode, setMode] = useState("workPaise");
  const [detailTab, setDetailTab] = useState<
    "overview" | "partners" | "history"
  >("overview");
  const [historyPage, setHistoryPage] = useState(1);
  const [configureHours, setConfigureHours] = useState(false);
  const [availableInput, setAvailableInput] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);
  const detailPanel = useRef<HTMLElement>(null);
  const closeMobileRef = useRef(closeMobile);
  closeMobileRef.current = closeMobile;
  useEffect(() => {
    if (!mobileOpen) return;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMobileRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);
  const series = work.trend;
  const isTractor = item.kind === "TRACTOR";
  const partners = work.partners.filter((entry) =>
    isTractor
      ? all.find((asset) => asset.id === entry.equipmentId)?.kind !== "TRACTOR"
      : all.find((asset) => asset.id === entry.equipmentId)?.kind === "TRACTOR",
  );
  const pageCount = Math.max(1, Math.ceil(work.history.length / 8));
  const safePage = Math.min(historyPage, pageCount);
  const history = work.history.slice((safePage - 1) * 8, safePage * 8);
  const chartMetrics = [
    ["workPaise", "Work value"],
    ["jobs", "Jobs"],
    ["hours", "Operating hours"],
    ...(work.serviceAcres > 0 ? [["acres", "Acres"]] : []),
    ...(work.trips > 0 ? [["trips", "Trips"]] : []),
  ];
  const chartMode = chartMetrics.some(([key]) => key === mode)
    ? mode
    : "workPaise";
  const maximum = Math.max(
    1,
    ...series.map((entry) => Number(entry[chartMode as keyof typeof entry])),
  );
  return (
    <aside
      ref={detailPanel}
      className={"machine-detail" + (mobileOpen ? " mobile-open" : "")}
      role={mobileOpen ? "dialog" : undefined}
      aria-modal={mobileOpen ? true : undefined}
      aria-label={`${item.name} analytics`}
      onKeyDown={(event) => {
        if (!mobileOpen || event.key !== "Tab") return;
        const controls = detailPanel.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)",
        );
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <button
        ref={closeButton}
        type="button"
        className="machine-mobile-close"
        aria-label="Close equipment details"
        onClick={closeMobile}
      >
        <X size={20} />
      </button>
      <div className="machine-detail-head">
        <img
          src={item.photoDataUrl || imageFor(item.kind)}
          width={140}
          height={85}
          alt={
            item.photoDataUrl
              ? item.name
              : "Representative " + labelFor(item.kind)
          }
        />
        <div>
          <h2>{item.name}</h2>
          <p>
            {[item.brand, item.model, labelFor(item.kind)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <span className="machine-pill">{statusLabel(item)}</span>
        </div>
      </div>
      {!item.photoDataUrl && (
        <small className="machine-image-note">Representative image</small>
      )}
      <div className="machine-period">
        <label>
          Reporting period
          <select
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="lastMonth">Last Month</option>
            <option value="year">This Year</option>
            <option value="lastYear">Last Year</option>
            <option value="custom">Custom Date Range</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
            <input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </>
        )}
      </div>
      <div
        className="machine-detail-tabs"
        role="tablist"
        aria-label="Equipment analytics sections"
      >
        {(["overview", "partners", "history"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={detailTab === tab}
            onClick={() => setDetailTab(tab)}
          >
            {tab === "overview"
              ? "Overview"
              : tab === "partners"
                ? isTractor
                  ? "Attached Tools"
                  : "Associated Tractors"
                : "Work History"}
          </button>
        ))}
      </div>
      {detailTab === "overview" && (
        <div role="tabpanel" className="machine-tab-panel">
          <div className="machine-metrics">
            <div>
              <small>Associated Work Value</small>
              <strong>{money(work.associatedWorkPaise)}</strong>
            </div>
            <div>
              <small>Completed Jobs</small>
              <strong>{work.completedJobs}</strong>
            </div>
            <div>
              <small>Actual Operating Hours</small>
              <strong>
                {num(work.operatingHours)}h
                {!work.operatingHoursComplete && " recorded"}
              </strong>
            </div>
            {work.serviceAcres > 0 && item.kind !== "TROLLEY" && (
              <div>
                <small>Service-Acres Worked</small>
                <strong>{num(work.serviceAcres)}</strong>
              </div>
            )}
            {work.trips > 0 && (
              <div>
                <small>Transport Trips</small>
                <strong>{num(work.trips)}</strong>
              </div>
            )}
            <div>
              <small>Equipment Utilization</small>
              <strong>
                {work.utilizationPct === undefined
                  ? "Unavailable"
                  : num(work.utilizationPct) + "%"}
              </strong>
            </div>
          </div>
          {work.utilizationPct !== undefined && (
            <div className="machine-utilization-track">
              <span
                style={{ width: Math.min(100, work.utilizationPct) + "%" }}
              />
            </div>
          )}
          {work.utilizationPct === undefined && (
            <p className="machine-note">
              Utilization needs complete job hours and available hours for this
              period.{" "}
              <button
                type="button"
                onClick={() => {
                  if (!periodFrom || !periodTo) setPeriod("month");
                  setConfigureHours(true);
                }}
              >
                Configure Available Hours
              </button>
            </p>
          )}
          {work.utilizationPct !== undefined && (
            <button
              type="button"
              className="machine-configure-link"
              onClick={() => {
                if (!periodFrom || !periodTo) setPeriod("month");
                setConfigureHours((value) => !value);
              }}
            >
              Configure Available Hours
            </button>
          )}
          {configureHours && periodFrom && periodTo && (
            <form
              className="machine-availability"
              onSubmit={(event) => {
                event.preventDefault();
                const hours = Number(availableInput);
                if (
                  !Number.isFinite(hours) ||
                  hours < 0 ||
                  availableInput === ""
                ) {
                  setAvailabilityError("Enter valid available hours.");
                  return;
                }
                void saveAvailability(hours).then(
                  () => {
                    setAvailabilityError("");
                    setAvailableInput("");
                  },
                  () => setAvailabilityError("Could not save available hours."),
                );
              }}
            >
              <label>
                Available hours · {periodFrom} to {periodTo}
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={availableInput}
                  onChange={(event) => setAvailableInput(event.target.value)}
                  placeholder={
                    work.availableHours === undefined
                      ? "Enter actual available hours"
                      : String(work.availableHours)
                  }
                />
              </label>
              <button type="submit">Save hours</button>
              {availabilityError && (
                <span role="alert">{availabilityError}</span>
              )}
            </form>
          )}
          <div className="machine-section-title">
            <h3>Equipment Usage Trend</h3>
            <select
              aria-label="Chart metric"
              value={chartMode}
              onChange={(event) => setMode(event.target.value)}
            >
              {chartMetrics.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {chartMode === "hours" && !work.operatingHoursComplete ? (
            <p className="machine-empty-chart">
              Only recorded operating hours are shown.
            </p>
          ) : series.length ? (
            <div className="machine-chart">
              {series.map((entry) => {
                const value = Number(entry[chartMode as keyof typeof entry]);
                return (
                  <div
                    key={entry.month}
                    title={
                      entry.month +
                      ": " +
                      (chartMode === "workPaise" ? money(value) : num(value))
                    }
                  >
                    <span>
                      {chartMode === "workPaise" ? money(value) : num(value)}
                    </span>
                    <i
                      style={{
                        height: Math.max(4, (100 * value) / maximum) + "%",
                      }}
                    />
                    <small>{entry.month.slice(5)}</small>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="machine-empty-chart">
              No completed work in this period.
            </p>
          )}
        </div>
      )}
      {detailTab === "partners" && (
        <div role="tabpanel" className="machine-tab-panel">
          {partners.length ? (
            <div className="machine-partners">
              {partners.map((entry) => {
                const partner = all.find(
                  (candidate) => candidate.id === entry.equipmentId,
                );
                return (
                  partner && (
                    <button
                      type="button"
                      key={partner.id}
                      onClick={() => select(partner.id)}
                    >
                      <img
                        src={partner.photoDataUrl || imageFor(partner.kind)}
                        alt=""
                        width={48}
                        height={38}
                        loading="lazy"
                      />
                      <span>
                        <strong>{partner.name}</strong>
                        <small>
                          {entry.jobs} jobs · {num(entry.hours)} recorded hours
                          ·{" "}
                          {entry.acres
                            ? num(entry.acres) + " service-acres"
                            : entry.trips
                              ? num(entry.trips) + " trips"
                              : "—"}
                        </small>
                      </span>
                      <b>{money(entry.workPaise)}</b>
                    </button>
                  )
                );
              })}
            </div>
          ) : (
            <p className="machine-muted">
              No linked completed work in this period.
            </p>
          )}
        </div>
      )}
      {detailTab === "history" && (
        <div role="tabpanel" className="machine-tab-panel">
          <div className="machine-section-title">
            <h3>Work History</h3>
            <span>{work.history.length} service lines</span>
          </div>
          <div className="machine-history">
            {work.history.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Work Date</th>
                    <th>Farmer</th>
                    <th>Tractor + Implement</th>
                    <th>Work Type</th>
                    <th>Quantity &amp; Rate</th>
                    <th>Duration</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry, index) => (
                    <tr key={entry.jobId + ":" + index}>
                      <td>
                        <Link to={`/jobs/${encodeURIComponent(entry.jobId)}`}>
                          {entry.date}
                        </Link>
                      </td>
                      <td>{entry.farmerName ?? entry.farmerId}</td>
                      <td>
                        {entry.equipmentIds
                          .map(
                            (id) =>
                              all.find((asset) => asset.id === id)?.name ?? id,
                          )
                          .join(" + ")}
                      </td>
                      <td>{entry.service}</td>
                      <td>
                        {farmerWorkBillingDisplay(entry).quantityValue} ·{" "}
                        {entry.ratePaise === undefined
                          ? "Agreed total"
                          : farmerWorkBillingDisplay(entry).rateLabel +
                            ": " +
                            money(entry.ratePaise)}
                      </td>
                      <td>
                        {entry.operatingHours === undefined
                          ? "—"
                          : num(entry.operatingHours) + "h"}
                      </td>
                      <td>
                        <strong>{money(entry.workPaise)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>No completed work in this period.</p>
            )}
          </div>
          {pageCount > 1 && (
            <div className="machine-history-pagination">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setHistoryPage(safePage - 1)}
              >
                Previous
              </button>
              <span>
                Page {safePage} of {pageCount}
              </span>
              <button
                type="button"
                disabled={safePage >= pageCount}
                onClick={() => setHistoryPage(safePage + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

export function MachineryEquipment() {
  const [searchParams] = useSearchParams();
  const urlEquipmentId = searchParams.get("equipmentId") ?? "";
  const [items, setItems] = useState<Equipment[]>([]);
  const [analytics, setAnalytics] =
    useState<Awaited<ReturnType<typeof catalogClient.analytics>>>();
  const [periodAnalytics, setPeriodAnalytics] =
    useState<Awaited<ReturnType<typeof catalogClient.analytics>>>();
  const [periodLoading, setPeriodLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(urlEquipmentId);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [editor, setEditor] = useState<Equipment | "new">();
  const [period, setPeriod] = useState("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [confirmArchiveItem, setConfirmArchiveItem] =
    useState<Equipment | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  useEffect(() => {
    return subscribeDataSync(["equipment", "services", "jobs"], () =>
      setRevision((value) => value + 1),
    );
  }, []);
  useEffect(() => {
    if (urlEquipmentId) {
      setSelected(urlEquipmentId);
    }
  }, [urlEquipmentId]);
  useEffect(() => {
    void authClient
      .me()
      .then((session) => {
        if (session?.business.timezone) setTimeZone(session.business.timezone);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(false);
    void (async () => {
      const result: Equipment[] = [];
      for (let page = 1; ; page++) {
        const batch = await catalogClient.equipment({
          active: "all",
          page,
          pageSize: 100,
        });
        result.push(...batch.items);
        if (page * 100 >= batch.total) break;
      }
      const stats = await catalogClient.analytics();
      if (live) {
        setItems(result);
        setAnalytics(stats);
        if (urlEquipmentId) {
          const requested = result.find((entry) => entry.id === urlEquipmentId);
          if (requested && !requested.active) {
            setStatus("archived");
          }
        }
        setSelected((value) => {
          if (
            urlEquipmentId &&
            result.some((entry) => entry.id === urlEquipmentId)
          ) {
            return urlEquipmentId;
          }
          if (result.some((entry) => entry.id === value)) {
            return value;
          }
          return (
            result.find((entry) => entry.active && entry.kind === "TRACTOR")
              ?.id ??
            result.find((entry) => entry.active)?.id ??
            result[0]?.id ??
            ""
          );
        });
        setLoading(false);
      }
    })().catch(() => {
      if (live) {
        setLoading(false);
        setError(true);
      }
    });
    return () => {
      live = false;
    };
  }, [revision, urlEquipmentId]);
  const [start, end] = bounds(period, timeZone, from, to);
  useEffect(() => {
    if (period === "all") {
      setPeriodAnalytics(undefined);
      setPeriodLoading(false);
      return;
    }
    let live = true;
    setPeriodAnalytics(undefined);
    setPeriodLoading(true);
    void catalogClient
      .analytics(start, end)
      .then((data) => {
        if (live) {
          setPeriodAnalytics(data);
          setPeriodLoading(false);
        }
      })
      .catch(() => {
        if (live) {
          setPeriodAnalytics(undefined);
          setPeriodLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [period, start, end, revision]);
  const visible = useMemo(
    () =>
      items.filter(
        (item) =>
          (status === "archived" ? !item.active : item.active) &&
          (category === "all" || item.kind === category) &&
          (status === "all" ||
            status === "archived" ||
            statusLabel(item).toLowerCase() === status) &&
          [
            item.name,
            item.brand,
            item.model,
            item.kind,
            labelFor(item.kind),
            item.id,
            item.serialOrRegistration,
            item.serialNumber,
          ].some((value) =>
            value?.toLowerCase().includes(search.toLowerCase()),
          ),
      ),
    [items, category, status, search],
  );
  const chosen = visible.find((item) => item.id === selected) ?? visible[0];
  const stats = period === "all" ? analytics : periodAnalytics;
  const work = chosen
    ? (stats?.byId[chosen.id] ?? emptyWork(chosen.id))
    : undefined;
  const activeItems = items.filter(
    (item) =>
      item.active &&
      item.status !== "INACTIVE" &&
      item.status !== "MAINTENANCE",
  );
  const activeCount = activeItems.length;
  const selectEquipment = (id: string) => {
    const asset = items.find((item) => item.id === id);
    if (!asset) return;
    setSearch("");
    setCategory("all");
    setStatus(asset.active ? "all" : "archived");
    setSelected(id);
    setMobileOpen(window.matchMedia("(max-width: 700px)").matches);
  };
  async function executeArchive(item: Equipment) {
    setArchiveBusy(true);
    try {
      const { id, ...input } = item;
      await catalogClient.saveEquipment(
        {
          ...input,
          active: !item.active,
          status: item.active ? "INACTIVE" : "ACTIVE",
        },
        id,
      );
      setConfirmArchiveItem(null);
      setRevision((value) => value + 1);
    } catch {
      setError(true);
    } finally {
      setArchiveBusy(false);
    }
  }
  return (
    <section className="machinery-page">
      <div className="machinery-hero">
        <div>
          <h1>Machinery &amp; Tools</h1>
          <p>
            Manage your equipment and review work associated with each asset.
          </p>
          <div
            className="machinery-summary"
            aria-label="Equipment inventory summary"
          >
            <span>
              Total Equipment <strong>{items.length}</strong>
            </span>
            <span>
              Active Equipment <strong>{activeCount}</strong>
            </span>
          </div>
        </div>
        <div className="machinery-fields" aria-hidden="true">
          <Tractor size={62} />
        </div>
      </div>
      <div className="machinery-toolbar">
        <div className="machinery-tabs">
          <button type="button" className="active" aria-pressed="true">
            Equipment
          </button>
          <Link to="/machinery?tab=services">Services</Link>
        </div>
        <label className="machine-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            name="equipmentSearch"
            autoComplete="off"
            aria-label="Search equipment by name or model"
            placeholder="Search equipment by name or model…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label="Category filter"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="all">All Equipment</option>
          {[...new Set(items.map((item) => item.kind))]
            .sort((a, b) => labelFor(a).localeCompare(labelFor(b)))
            .map((kind) => (
              <option key={kind} value={kind}>
                {labelFor(kind)}
              </option>
            ))}
        </select>
        <select
          aria-label="Status filter"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="all">All Statuses</option>
          {[
            "active",
            "available",
            "under maintenance",
            "inactive",
            "archived",
          ].map((value) => (
            <option key={value} value={value}>
              {value[0].toUpperCase() + value.slice(1)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="machine-add"
          onClick={() => setEditor("new")}
        >
          <Plus size={18} aria-hidden="true" /> Add Equipment
        </button>
      </div>
      {loading && <p role="status">Loading equipment…</p>}
      {error && (
        <p role="alert">
          Equipment could not be loaded.{" "}
          <button
            type="button"
            onClick={() => setRevision((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {!loading && !error && (
        <div className="machinery-body">
          <div className="machinery-list">
            <h2>
              {visible.length} Equipment{" "}
              {chosen && <small>({chosen.name} selected)</small>}
            </h2>
            {visible.length ? (
              <div className="machine-cards">
                {visible.map((item) => {
                  const row = analytics?.byId[item.id] ?? emptyWork(item.id);
                  return (
                    <article
                      key={item.id}
                      data-equipment-id={item.id}
                      className={
                        "machine-card" +
                        (chosen?.id === item.id ? " selected" : "")
                      }
                      tabIndex={0}
                      aria-label={`Open analytics for ${item.name}`}
                      onClick={() => selectEquipment(item.id)}
                      onKeyDown={(event) => {
                        if (
                          event.target === event.currentTarget &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          selectEquipment(item.id);
                        }
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`Select ${item.name}`}
                        className="machine-image-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          selectEquipment(item.id);
                        }}
                      >
                        <img
                          src={item.photoDataUrl || imageFor(item.kind)}
                          width={180}
                          height={111}
                          loading="lazy"
                          alt={
                            item.photoDataUrl
                              ? item.name
                              : "Representative " + labelFor(item.kind)
                          }
                        />
                      </button>
                      {chosen?.id === item.id && (
                        <CircleCheck
                          className="machine-selected-icon"
                          size={24}
                          aria-hidden="true"
                        />
                      )}
                      <div className="machine-card-body">
                        <h3>{item.name}</h3>
                        {[item.brand, item.model].some(
                          (part) =>
                            part &&
                            !item.name
                              .toLowerCase()
                              .includes(part.toLowerCase()),
                        ) && (
                          <p>
                            {[item.brand, item.model]
                              .filter(
                                (part) =>
                                  part &&
                                  !item.name
                                    .toLowerCase()
                                    .includes(part.toLowerCase()),
                              )
                              .join(" · ")}
                          </p>
                        )}
                        <small>
                          {labelFor(item.kind)}
                          {!item.photoDataUrl && " · Representative image"}
                        </small>
                        <span className="machine-pill">
                          {statusLabel(item)}
                        </span>
                        <div className="machine-card-metrics">
                          <div>
                            <small>Completed Jobs</small>
                            <strong>{row.completedJobs}</strong>
                          </div>
                          <div>
                            <small title="Work value associated with this equipment. Tractor and implement values overlap and must not be summed.">
                              Associated Work Value ⓘ
                            </small>
                            <strong>{money(row.associatedWorkPaise)}</strong>
                          </div>
                        </div>
                        <div className="machine-card-actions">
                          <details
                            className="machine-card-menu"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <summary
                              aria-label={"More actions for " + item.name}
                            >
                              <Ellipsis size={18} aria-hidden="true" />
                            </summary>
                            <div>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setEditor(item);
                                }}
                              >
                                Edit Equipment
                              </button>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setConfirmArchiveItem(item);
                                }}
                              >
                                {item.active ? "Archive" : "Restore"}
                              </button>
                            </div>
                          </details>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="machine-empty">
                No equipment in this view.{" "}
                {items.length === 0 && (
                  <button type="button" onClick={() => setEditor("new")}>
                    Register your first machine
                  </button>
                )}
              </div>
            )}
          </div>
          {chosen && work && !periodLoading && (
            <EquipmentDetails
              key={chosen.id}
              item={chosen}
              work={work}
              all={items}
              period={period}
              setPeriod={setPeriod}
              from={from}
              setFrom={setFrom}
              to={to}
              setTo={setTo}
              select={selectEquipment}
              mobileOpen={mobileOpen}
              closeMobile={() => {
                setMobileOpen(false);
                requestAnimationFrame(() => {
                  const card = [
                    ...document.querySelectorAll<HTMLElement>(
                      "[data-equipment-id]",
                    ),
                  ].find(
                    (element) => element.dataset.equipmentId === chosen.id,
                  );
                  card?.focus();
                });
              }}
              periodFrom={start}
              periodTo={end}
              saveAvailability={async (hours) => {
                if (!start || !end) return;
                const { id, ...input } = chosen;
                const records = (chosen.availabilityRecords ?? []).filter(
                  (entry) => entry.from !== start || entry.to !== end,
                );
                await catalogClient.saveEquipment(
                  {
                    ...input,
                    availabilityRecords: [
                      ...records,
                      { from: start, to: end, hours },
                    ],
                  },
                  id,
                );
                setRevision((value) => value + 1);
              }}
            />
          )}
          {chosen && periodLoading && (
            <aside
              className="machine-detail machine-detail-loading"
              role="status"
              aria-label="Loading equipment analytics"
            >
              <div />
              <div />
              <div />
            </aside>
          )}
        </div>
      )}
      {editor && (
        <EquipmentWizard
          item={editor === "new" ? undefined : editor}
          onClose={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            setRevision((value) => value + 1);
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirmArchiveItem)}
        title={
          confirmArchiveItem?.active ? "Archive Equipment" : "Restore Equipment"
        }
        description={
          confirmArchiveItem
            ? `${confirmArchiveItem.active ? "Archive" : "Restore"} ${confirmArchiveItem.name}?`
            : ""
        }
        confirmLabel={confirmArchiveItem?.active ? "Archive" : "Restore"}
        cancelLabel="Cancel"
        busy={archiveBusy}
        onConfirm={() =>
          confirmArchiveItem && void executeArchive(confirmArchiveItem)
        }
        onCancel={() => !archiveBusy && setConfirmArchiveItem(null)}
      />
    </section>
  );
}
