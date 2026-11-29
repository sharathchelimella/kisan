import React, { useState, useEffect, useId, useMemo, useRef } from "react";
import {
  IndianRupee,
  User,
  ChevronDown,
  Tractor,
  Banknote,
  Smartphone,
  Building2,
  MoreHorizontal,
  Check,
  AlertCircle,
  Search,
  Calendar,
  FileText,
} from "lucide-react";
import { allocateFarmerPaymentOldestFirst, istDateString } from "@kisan/domain";
import {
  buildWorkOptionsFromDues,
  type DueItem,
  type SelectedWorkOption,
} from "../../services/payments";

export type CollectPaymentSubmission =
  | {
      mode: "INVOICE";
      invoiceId: string;
      lineId?: string;
      jobId?: string;
      serviceName?: string;
      farmerId: string;
      amountPaise: number;
      paymentDate: string;
      method: "CASH" | "UPI" | "BANK" | "OTHER";
      reference?: string;
      notes: string;
      paymentType: "Full" | "Partial";
    }
  | {
      mode: "FARMER";
      farmerId: string;
      amountPaise: number;
      paymentDate: string;
      allocationMode: "OLDEST_FIRST" | "MANUAL";
      allocations?: {
        invoiceId: string;
        invoiceNumber?: string;
        jobId?: string;
        lineId?: string;
        serviceName?: string;
        amountPaise: number;
      }[];
      method: "CASH" | "UPI" | "BANK" | "OTHER";
      reference?: string;
      notes: string;
    };

export interface CollectPaymentFormProps {
  dues: DueItem[];
  selectedWork: SelectedWorkOption | null;
  onSelectWork: (work: SelectedWorkOption) => void;
  onRecordPayment: (data: CollectPaymentSubmission) => Promise<void>;
  busy?: boolean;
}

export function CollectPaymentForm({
  dues,
  selectedWork,
  onSelectWork,
  onRecordPayment,
  busy = false,
}: CollectPaymentFormProps) {
  const uniqueFarmers = useMemo(() => {
    const map = new Map<
      string,
      { farmerId: string; farmerName: string; village: string; totalDuePaise: number }
    >();
    for (const d of dues) {
      if (d.duePaise <= 0) continue;
      const prev = map.get(d.farmerId) ?? {
        farmerId: d.farmerId,
        farmerName: d.farmerName,
        village: d.village,
        totalDuePaise: 0,
      };
      prev.totalDuePaise += d.duePaise;
      map.set(d.farmerId, prev);
    }
    if (!map.size) {
      for (const d of dues) {
        if (!map.has(d.farmerId)) {
          map.set(d.farmerId, {
            farmerId: d.farmerId,
            farmerName: d.farmerName,
            village: d.village,
            totalDuePaise: 0,
          });
        }
      }
    }
    return Array.from(map.values());
  }, [dues]);

  const [selectedFarmerId, setSelectedFarmerId] = useState<string>(() => {
    return (
      selectedWork?.farmerId ||
      (uniqueFarmers.length > 0 ? uniqueFarmers[0].farmerId : "")
    );
  });

  useEffect(() => {
    if (selectedWork) {
      setSelectedFarmerId((prev) =>
        prev !== selectedWork.farmerId ? selectedWork.farmerId : prev,
      );
    } else if (
      uniqueFarmers.length > 0 &&
      !uniqueFarmers.some((f) => f.farmerId === selectedFarmerId)
    ) {
      setSelectedFarmerId(uniqueFarmers[0].farmerId);
    }
  }, [selectedWork, uniqueFarmers, selectedFarmerId]);

  const farmerSelectId = useId();
  const workSelectId = useId();
  const workSearchId = useId();
  const amountInputId = useId();
  const dateInputId = useId();
  const referenceInputId = useId();
  const notesInputId = useId();

  const allFarmerWorks = useMemo(() => {
    const farmerDues = dues.filter((d) => d.farmerId === selectedFarmerId);
    return buildWorkOptionsFromDues(farmerDues).sort(
      (a, b) =>
        a.workDate.localeCompare(b.workDate) ||
        a.invoiceNumber.localeCompare(b.invoiceNumber) ||
        (a.lineId ?? "").localeCompare(b.lineId ?? ""),
    );
  }, [dues, selectedFarmerId]);

  const eligibleWorks = useMemo(
    () => allFarmerWorks.filter((w) => w.duePaise > 0),
    [allFarmerWorks],
  );

  const eligibleInvoices = useMemo(() => {
    return dues
      .filter((d) => d.farmerId === selectedFarmerId && d.duePaise > 0)
      .sort(
        (a, b) =>
          a.workDate.localeCompare(b.workDate) ||
          a.invoiceNumber.localeCompare(b.invoiceNumber),
      );
  }, [dues, selectedFarmerId]);

  const farmerPendingPaise = useMemo(
    () => eligibleInvoices.reduce((s, inv) => s + inv.duePaise, 0),
    [eligibleInvoices],
  );

  const [collectionScope, setCollectionScope] = useState<"INVOICE" | "FARMER">(
    "INVOICE",
  );
  const [workDropdownOpen, setWorkDropdownOpen] = useState(false);
  const [workSearchQuery, setWorkSearchQuery] = useState("");
  const workDropdownRef = useRef<HTMLDivElement>(null);

  const [allocationMode, setAllocationMode] = useState<"OLDEST_FIRST" | "MANUAL">(
    "OLDEST_FIRST",
  );
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});
  const [paymentType, setPaymentType] = useState<"Full" | "Partial">("Full");
  const [amountStr, setAmountStr] = useState<string>("0");
  const [paymentDate, setPaymentDate] = useState<string>(() =>
    istDateString(new Date()),
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "CASH" | "UPI" | "BANK" | "OTHER"
  >("CASH");
  const [reference, setReference] = useState<string>("");
  const [notes, setNotes] = useState<string>("Paid at farm, received by owner");
  const [formError, setFormError] = useState<string>("");

  useEffect(() => {
    if (!workDropdownOpen) return;
    function onDocClick(e: MouseEvent) {
      if (!workDropdownRef.current?.contains(e.target as Node)) {
        setWorkDropdownOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setWorkDropdownOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [workDropdownOpen]);

  const filteredEligibleWorks = useMemo(() => {
    const q = workSearchQuery.trim().toLowerCase();
    if (!q) return eligibleWorks;
    return eligibleWorks.filter((w) =>
      [
        w.serviceName,
        w.machineryLabel,
        w.tractorName ?? "",
        w.implementName ?? "",
        w.invoiceNumber,
        w.jobId ?? "",
        w.workDate,
        w.formattedDate,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [eligibleWorks, workSearchQuery]);

  useEffect(() => {
    if (collectionScope === "INVOICE") {
      if (paymentType === "Full") {
        setAmountStr(String(Math.round((selectedWork?.duePaise ?? 0) / 100)));
      }
    } else if (collectionScope === "FARMER") {
      if (allocationMode === "OLDEST_FIRST" && paymentType === "Full") {
        setAmountStr(String(Math.round(farmerPendingPaise / 100)));
      }
    }
  }, [
    collectionScope,
    allocationMode,
    selectedWork,
    paymentType,
    farmerPendingPaise,
  ]);

  useEffect(() => {
    const defaults: Record<string, string> = {};
    for (const w of eligibleWorks) {
      defaults[w.key] = "";
    }
    setManualAmounts(defaults);
  }, [eligibleWorks]);

  const oldestFirstPreview = useMemo(() => {
    if (collectionScope !== "FARMER" || allocationMode !== "OLDEST_FIRST")
      return [];
    const parsed = parseFloat(amountStr.replace(/,/g, ""));
    if (isNaN(parsed) || parsed <= 0) return [];
    const workByInv = new Map<string, string>();
    for (const inv of eligibleInvoices) {
      workByInv.set(
        inv.invoiceId,
        inv.workDescription ||
          inv.lines?.map((l) => l.serviceName).join(" + ") ||
          inv.invoiceNumber,
      );
    }
    return allocateFarmerPaymentOldestFirst(
      Math.round(parsed * 100),
      eligibleInvoices.map((inv) => ({
        invoiceId: inv.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        workDate: inv.workDate,
        duePaise: inv.duePaise,
      })),
    ).map((item) => ({
      ...item,
      workName: workByInv.get(item.invoiceId) ?? item.invoiceNumber,
      pendingBeforePaise: item.allocatedPaise + item.remainingDuePaise,
    }));
  }, [collectionScope, allocationMode, amountStr, eligibleInvoices]);

  const manualSumPaise = useMemo(() => {
    if (collectionScope !== "FARMER" || allocationMode !== "MANUAL") return 0;
    return eligibleWorks.reduce((sum, w) => {
      const val = parseFloat((manualAmounts[w.key] || "0").replace(/,/g, ""));
      return sum + (isNaN(val) || val <= 0 ? 0 : Math.round(val * 100));
    }, 0);
  }, [collectionScope, allocationMode, eligibleWorks, manualAmounts]);

  function handleFarmerChange(newFarmerId: string) {
    setSelectedFarmerId(newFarmerId);
    setWorkSearchQuery("");
    setWorkDropdownOpen(false);
    setFormError("");
    const farmerOptions = buildWorkOptionsFromDues(
      dues.filter((d) => d.farmerId === newFarmerId),
    );
    const firstEligible =
      farmerOptions.find((w) => w.duePaise > 0) ?? farmerOptions[0];
    if (firstEligible) {
      onSelectWork(firstEligible);
    }
  }

  function handleSelectWorkOption(option: SelectedWorkOption) {
    onSelectWork(option);
    setWorkDropdownOpen(false);
    setWorkSearchQuery("");
    setFormError("");
    if (paymentType === "Full") {
      setAmountStr(String(Math.round(option.duePaise / 100)));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!paymentDate || !/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
      setFormError("Please select a valid payment date.");
      return;
    }

    if (collectionScope === "INVOICE") {
      if (!selectedWork || selectedWork.duePaise <= 0) {
        setFormError(
          "Please select an unpaid work or service to record payment.",
        );
        return;
      }

      const cleanAmount = parseFloat(amountStr.replace(/,/g, ""));
      if (isNaN(cleanAmount) || cleanAmount <= 0) {
        setFormError("Please enter a valid payment amount greater than ₹ 0.");
        return;
      }

      const maxDueRupees = selectedWork.duePaise / 100;
      if (cleanAmount > maxDueRupees) {
        setFormError(
          `Payment amount cannot exceed selected work balance of ₹ ${maxDueRupees.toLocaleString("en-IN")}.`,
        );
        return;
      }

      try {
        await onRecordPayment({
          mode: "INVOICE",
          invoiceId: selectedWork.invoiceId,
          ...(selectedWork.lineId && { lineId: selectedWork.lineId }),
          ...(selectedWork.jobId && { jobId: selectedWork.jobId }),
          serviceName: selectedWork.serviceName,
          farmerId: selectedWork.farmerId,
          amountPaise: Math.round(cleanAmount * 100),
          paymentDate,
          method: paymentMethod,
          ...(reference.trim() && { reference: reference.trim() }),
          notes,
          paymentType,
        });
        setPaymentType("Full");
        setReference("");
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to record payment.",
        );
      }
      return;
    }

    if (!selectedFarmerId || farmerPendingPaise <= 0) {
      setFormError("Select a farmer with pending balance.");
      return;
    }

    if (allocationMode === "MANUAL") {
      const allocs: {
        invoiceId: string;
        invoiceNumber: string;
        jobId?: string;
        lineId?: string;
        serviceName?: string;
        amountPaise: number;
      }[] = [];
      const sumByInvoice = new Map<string, number>();
      for (const w of eligibleWorks) {
        const val = parseFloat((manualAmounts[w.key] || "0").replace(/,/g, ""));
        if (isNaN(val) || val <= 0) continue;
        const paise = Math.round(val * 100);
        if (paise > w.duePaise) {
          setFormError(
            `Allocated amount for ${w.serviceName} (${w.invoiceNumber}) exceeds due ₹ ${Math.round(w.duePaise / 100).toLocaleString("en-IN")}.`,
          );
          return;
        }
        const invSum = (sumByInvoice.get(w.invoiceId) ?? 0) + paise;
        if (invSum > w.invoice.duePaise) {
          setFormError(
            `Allocated amounts on ${w.invoiceNumber} exceed bill due ₹ ${Math.round(w.invoice.duePaise / 100).toLocaleString("en-IN")}.`,
          );
          return;
        }
        sumByInvoice.set(w.invoiceId, invSum);
        allocs.push({
          invoiceId: w.invoiceId,
          invoiceNumber: w.invoiceNumber,
          ...(w.jobId && { jobId: w.jobId }),
          ...(w.lineId && { lineId: w.lineId }),
          serviceName: w.serviceName,
          amountPaise: paise,
        });
      }
      const sumPaise = allocs.reduce((s, a) => s + a.amountPaise, 0);
      if (sumPaise <= 0) {
        setFormError("Enter an amount for at least one work or service.");
        return;
      }
      try {
        await onRecordPayment({
          mode: "FARMER",
          farmerId: selectedFarmerId,
          amountPaise: sumPaise,
          paymentDate,
          allocationMode: "MANUAL",
          allocations: allocs,
          method: paymentMethod,
          ...(reference.trim() && { reference: reference.trim() }),
          notes,
        });
        setReference("");
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to record farmer payment.",
        );
      }
      return;
    }

    const cleanAmount = parseFloat(amountStr.replace(/,/g, ""));
    if (isNaN(cleanAmount) || cleanAmount <= 0) {
      setFormError("Please enter a valid payment amount greater than ₹ 0.");
      return;
    }
    const maxFarmerRupees = farmerPendingPaise / 100;
    if (cleanAmount > maxFarmerRupees) {
      setFormError(
        `Amount cannot exceed farmer total pending balance of ₹ ${maxFarmerRupees.toLocaleString("en-IN")}.`,
      );
      return;
    }
    try {
      await onRecordPayment({
        mode: "FARMER",
        farmerId: selectedFarmerId,
        amountPaise: Math.round(cleanAmount * 100),
        paymentDate,
        allocationMode: "OLDEST_FIRST",
        method: paymentMethod,
        ...(reference.trim() && { reference: reference.trim() }),
        notes,
      });
      setPaymentType("Full");
      setReference("");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to record farmer payment.",
      );
    }
  }

  const workTotalRupees = selectedWork
    ? Math.round(selectedWork.totalPaise / 100)
    : 0;
  const workPaidRupees = selectedWork
    ? Math.round(selectedWork.paidPaise / 100)
    : 0;
  const workDueRupees = selectedWork
    ? Math.round(selectedWork.duePaise / 100)
    : 0;
  const activeFarmerInfo = uniqueFarmers.find(
    (f) => f.farmerId === selectedFarmerId,
  );

  return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4 sm:p-5">
      {/* Card Header + Scope Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-[#16812F] text-white flex items-center justify-center shrink-0 shadow-2xs">
            <IndianRupee className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-gray-900 tracking-tight">
            Collect Payment
          </h2>
        </div>

        <div className="inline-flex rounded-lg bg-gray-100 p-0.5 text-xs">
          <button
            type="button"
            aria-pressed={collectionScope === "INVOICE"}
            onClick={() => {
              setCollectionScope("INVOICE");
              setFormError("");
            }}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              collectionScope === "INVOICE"
                ? "bg-white text-[#075C2D] shadow-2xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Specific Work / Bill
          </button>
          <button
            type="button"
            aria-pressed={collectionScope === "FARMER"}
            onClick={() => {
              setCollectionScope("FARMER");
              setWorkDropdownOpen(false);
              setFormError("");
            }}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              collectionScope === "FARMER"
                ? "bg-white text-[#075C2D] shadow-2xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Farmer Account
          </button>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Row 1: Select Farmer & Searchable Work/Service OR Allocation Method */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={farmerSelectId}
              className="block text-xs font-semibold text-gray-800 mb-1"
            >
              Select Farmer <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <User
                className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id={farmerSelectId}
                value={selectedFarmerId}
                onChange={(e) => handleFarmerChange(e.target.value)}
                className="w-full pl-8 pr-7 py-2 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm font-medium text-gray-900 focus-visible:outline-none focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100 appearance-none cursor-pointer"
              >
                {uniqueFarmers.map((f) => (
                  <option key={f.farmerId} value={f.farmerId}>
                    {f.farmerName} ({f.village}) — Total Due: ₹
                    {Math.round(f.totalDuePaise / 100).toLocaleString("en-IN")}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
            </div>
            {activeFarmerInfo && (
              <p className="mt-1 text-[11px] text-gray-500 tabular-nums">
                {activeFarmerInfo.village} · Total Due:{" "}
                <strong className="text-[#B91C1C]">
                  ₹{" "}
                  {Math.round(activeFarmerInfo.totalDuePaise / 100).toLocaleString(
                    "en-IN",
                  )}
                </strong>
              </p>
            )}
          </div>

          {collectionScope === "INVOICE" ? (
            <div ref={workDropdownRef} className="relative">
              <label
                htmlFor={workSelectId}
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Select Work / Service <span className="text-red-500">*</span>
              </label>
              <button
                id={workSelectId}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={workDropdownOpen}
                onClick={() => setWorkDropdownOpen((o) => !o)}
                className="w-full pl-8 pr-8 py-2 bg-white border border-gray-300 rounded-lg text-left text-xs sm:text-sm font-medium text-gray-900 hover:border-gray-400 focus-visible:outline-none focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100 relative cursor-pointer"
              >
                <FileText
                  className="w-3.5 h-3.5 text-[#16812F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <span className="block truncate tabular-nums">
                  {selectedWork && selectedWork.duePaise > 0
                    ? `${selectedWork.serviceName} — ${selectedWork.quantityLabel} · Bill #${selectedWork.invoiceNumber} · Pending ₹${Math.round(selectedWork.duePaise / 100).toLocaleString("en-IN")}`
                    : eligibleWorks.length === 0
                      ? "No unpaid works for this farmer"
                      : "Select a pending work or service…"}
                </span>
                <ChevronDown
                  className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </button>

              {workDropdownOpen && (
                <div
                  role="listbox"
                  aria-label="Eligible unpaid works"
                  className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden"
                >
                  <div className="p-2 border-b border-gray-100 bg-[#F8FAF9]">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id={workSearchId}
                        type="search"
                        aria-label="Search work, machinery, bill number or date"
                        autoFocus
                        value={workSearchQuery}
                        onChange={(e) => setWorkSearchQuery(e.target.value)}
                        placeholder="Search work, tractor, bill # or date…"
                        className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-900 placeholder:text-gray-400 focus-visible:outline-none focus-visible:border-[#16812F]"
                      />
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-gray-100">
                    {filteredEligibleWorks.length === 0 ? (
                      <div className="p-3 text-center text-xs text-gray-500">
                        {eligibleWorks.length === 0
                          ? "All works for this farmer are fully paid."
                          : "No matching unpaid work found."}
                      </div>
                    ) : (
                      filteredEligibleWorks.map((w) => {
                        const isSelected = selectedWork?.key === w.key;
                        return (
                          <button
                            key={w.key}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelectWorkOption(w)}
                            className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#EAF6EB]"
                                : "hover:bg-gray-50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-gray-900">
                                {w.serviceName} — {w.quantityLabel}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#FDE8E7] text-[#B91C1C] font-bold text-[10px] shrink-0 tabular-nums">
                                Pending: ₹
                                {Math.round(w.duePaise / 100).toLocaleString(
                                  "en-IN",
                                )}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-600 mt-0.5 tabular-nums">
                              {w.formattedDate} | Bill #{w.invoiceNumber}
                              {w.machineryLabel &&
                              w.machineryLabel !== w.serviceName
                                ? ` · ${w.machineryLabel}`
                                : ""}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
                              Total: ₹
                              {Math.round(w.totalPaise / 100).toLocaleString(
                                "en-IN",
                              )}{" "}
                              | Paid: ₹
                              {Math.round(w.paidPaise / 100).toLocaleString(
                                "en-IN",
                              )}{" "}
                              | Pending: ₹
                              {Math.round(w.duePaise / 100).toLocaleString(
                                "en-IN",
                              )}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <span className="block text-xs font-semibold text-gray-800 mb-1">
                Allocation Method
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={allocationMode === "OLDEST_FIRST"}
                  onClick={() => setAllocationMode("OLDEST_FIRST")}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    allocationMode === "OLDEST_FIRST"
                      ? "bg-[#16803D] text-white"
                      : "bg-white border border-gray-300 text-gray-700"
                  }`}
                >
                  Oldest Works First
                </button>
                <button
                  type="button"
                  aria-pressed={allocationMode === "MANUAL"}
                  onClick={() => setAllocationMode("MANUAL")}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    allocationMode === "MANUAL"
                      ? "bg-[#16803D] text-white"
                      : "bg-white border border-gray-300 text-gray-700"
                  }`}
                >
                  Manual Per Work
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Row 2: Dynamic Selected Work Details Banner OR Farmer Account Allocation Panel */}
        {collectionScope === "INVOICE" ? (
          <div className="bg-[#EAF6EB] border border-[#CDE9D2] rounded-lg p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-md bg-white text-[#16812F] flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                <Tractor className="w-3 h-3 stroke-[2.2]" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <div>
                  <span className="font-bold text-gray-900">Work: </span>
                  <span className="font-semibold text-[#075C2D]">
                    {selectedWork
                      ? selectedWork.machineryLabel !== selectedWork.serviceName
                        ? `${selectedWork.machineryLabel} (${selectedWork.serviceName})`
                        : selectedWork.serviceName
                      : "Select a work"}
                  </span>
                </div>
                {selectedWork && (
                  <p className="text-[11px] text-gray-700 tabular-nums">
                    {selectedWork.formattedDate} · {selectedWork.quantityLabel}
                    {selectedWork.rateLabel ? ` · Rate: ${selectedWork.rateLabel}` : ""}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs tabular-nums">
              <div>
                <span className="text-gray-500 mr-1">Total:</span>
                <span className="font-bold text-gray-900">
                  ₹ {workTotalRupees.toLocaleString("en-IN")}
                </span>
              </div>
              <div>
                <span className="text-gray-500 mr-1">Paid:</span>
                <span className="font-bold text-[#15803D]">
                  ₹ {workPaidRupees.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="bg-[#FEF3C7] text-[#B45309] font-bold px-2 py-0.5 rounded-md border border-[#FDE68A]">
                Balance: ₹ {workDueRupees.toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#EAF6EB] border border-[#CDE9D2] rounded-lg p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-900">
                Open Works: {eligibleWorks.length} ({eligibleInvoices.length}{" "}
                {eligibleInvoices.length === 1 ? "Bill" : "Bills"})
              </span>
              <span className="bg-[#FEF3C7] text-[#B45309] font-bold px-2 py-0.5 rounded-md border border-[#FDE68A] tabular-nums">
                Total Pending: ₹{" "}
                {Math.round(farmerPendingPaise / 100).toLocaleString("en-IN")}
              </span>
            </div>

            {allocationMode === "OLDEST_FIRST" &&
              oldestFirstPreview.length > 0 && (
                <div className="bg-white/90 rounded-md p-2 border border-emerald-200/70 space-y-1 overflow-x-auto">
                  <p className="font-semibold text-[#075C2D] text-[11px]">
                    Allocation Preview (Oldest Works First):
                  </p>
                  <table className="w-full text-left text-[11px] border-collapse tabular-nums">
                    <thead>
                      <tr className="text-gray-500 border-b border-gray-100">
                        <th className="py-1 pr-2 font-semibold">Work / Bill</th>
                        <th className="py-1 px-2 text-right font-semibold">
                          Pending Before
                        </th>
                        <th className="py-1 px-2 text-right font-semibold">
                          Allocated
                        </th>
                        <th className="py-1 pl-2 text-right font-semibold">
                          Pending After
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {oldestFirstPreview.map((item) => (
                        <tr key={item.invoiceId}>
                          <td className="py-1 pr-2 font-semibold text-gray-800">
                            {item.workName}{" "}
                            <span className="font-mono text-[10px] text-gray-500">
                              ({item.invoiceNumber})
                            </span>
                          </td>
                          <td className="py-1 px-2 text-right text-gray-700">
                            ₹
                            {Math.round(
                              item.pendingBeforePaise / 100,
                            ).toLocaleString("en-IN")}
                          </td>
                          <td className="py-1 px-2 text-right font-bold text-[#15803D]">
                            ₹
                            {Math.round(item.allocatedPaise / 100).toLocaleString(
                              "en-IN",
                            )}
                          </td>
                          <td className="py-1 pl-2 text-right font-semibold text-gray-900">
                            ₹
                            {Math.round(
                              item.remainingDuePaise / 100,
                            ).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

            {allocationMode === "MANUAL" && (
              <div className="bg-white/90 rounded-md p-2 border border-emerald-200/70 space-y-1.5">
                {eligibleWorks.map((w) => (
                  <div
                    key={w.key}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-gray-800">
                        {w.serviceName}
                      </span>
                      <span className="text-gray-500 ml-1.5 font-mono">
                        ({w.invoiceNumber}, {w.formattedDate}, Due ₹
                        {Math.round(w.duePaise / 100).toLocaleString("en-IN")})
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Allocate for ${w.serviceName} (${w.invoiceNumber})`}
                      placeholder="0"
                      value={manualAmounts[w.key] ?? ""}
                      onChange={(e) =>
                        setManualAmounts((prev) => ({
                          ...prev,
                          [w.key]: e.target.value,
                        }))
                      }
                      className="w-24 px-2 py-1 border border-gray-300 rounded text-right font-mono font-semibold tabular-nums"
                    />
                  </div>
                ))}
                <div className="flex justify-between pt-1 border-t border-gray-200 font-bold text-[#075C2D]">
                  <span>Total Payment Amount</span>
                  <span>
                    ₹{" "}
                    {Math.round(manualSumPaise / 100).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Row 3: Payment Amount & Type */}
        {(collectionScope === "INVOICE" || allocationMode === "OLDEST_FIRST") && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor={amountInputId}
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Payment Amount <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold text-xs"
                  aria-hidden="true"
                >
                  ₹
                </span>
                <input
                  id={amountInputId}
                  type="text"
                  inputMode="decimal"
                  value={amountStr}
                  disabled={paymentType === "Full"}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className={`w-full pl-7 pr-3 py-1.5 border rounded-lg text-xs sm:text-sm font-bold text-gray-900 tabular-nums focus-visible:outline-none ${
                    paymentType === "Full"
                      ? "bg-gray-50/70 border-gray-300 text-gray-700 cursor-not-allowed"
                      : "bg-white border-gray-300 focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100"
                  }`}
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-gray-800 mb-1">
                Payment Type
              </span>
              <div className="flex items-center gap-4 py-1.5">
                <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-gray-800">
                  <input
                    type="radio"
                    name="paymentType"
                    value="Partial"
                    checked={paymentType === "Partial"}
                    onChange={() => {
                      setPaymentType("Partial");
                      const baseDue =
                        collectionScope === "INVOICE"
                          ? (selectedWork?.duePaise ?? 0)
                          : farmerPendingPaise;
                      setAmountStr(
                        String(Math.max(1, Math.round(baseDue / 200))),
                      );
                    }}
                    className="w-3.5 h-3.5 text-[#16812F] focus:ring-[#16812F] accent-[#16812F]"
                  />
                  <span>Partial Payment</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-[#16812F]">
                  <input
                    type="radio"
                    name="paymentType"
                    value="Full"
                    checked={paymentType === "Full"}
                    onChange={() => {
                      setPaymentType("Full");
                      const baseDue =
                        collectionScope === "INVOICE"
                          ? (selectedWork?.duePaise ?? 0)
                          : farmerPendingPaise;
                      setAmountStr(String(Math.round(baseDue / 100)));
                    }}
                    className="w-3.5 h-3.5 text-[#16812F] focus:ring-[#16812F] accent-[#16812F]"
                  />
                  <span>Full Payment</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Row 4: Payment Date, Payment Method & Optional Reference */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={dateInputId}
              className="block text-xs font-semibold text-gray-800 mb-1"
            >
              Payment Date <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Calendar
                className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id={dateInputId}
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm font-medium text-gray-900 focus-visible:outline-none focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100 tabular-nums"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-gray-800 mb-1">
              Payment Method
            </span>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                aria-pressed={paymentMethod === "CASH"}
                onClick={() => setPaymentMethod("CASH")}
                className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === "CASH"
                    ? "bg-[#16803D] text-white shadow-2xs"
                    : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                }`}
              >
                <Banknote className="w-3 h-3" aria-hidden="true" />
                <span>Cash</span>
              </button>

              <button
                type="button"
                aria-pressed={paymentMethod === "UPI"}
                onClick={() => setPaymentMethod("UPI")}
                className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === "UPI"
                    ? "bg-[#16803D] text-white shadow-2xs"
                    : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                }`}
              >
                <Smartphone className="w-3 h-3" aria-hidden="true" />
                <span>UPI</span>
              </button>

              <button
                type="button"
                aria-pressed={paymentMethod === "BANK"}
                onClick={() => setPaymentMethod("BANK")}
                className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === "BANK"
                    ? "bg-[#16803D] text-white shadow-2xs"
                    : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                }`}
              >
                <Building2 className="w-3 h-3" aria-hidden="true" />
                <span>Bank</span>
              </button>

              <button
                type="button"
                aria-pressed={paymentMethod === "OTHER"}
                onClick={() => setPaymentMethod("OTHER")}
                className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === "OTHER"
                    ? "bg-[#16803D] text-white shadow-2xs"
                    : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                }`}
              >
                <MoreHorizontal className="w-3 h-3" aria-hidden="true" />
                <span>Other</span>
              </button>
            </div>
          </div>
        </div>

        {/* Row 5: Reference & Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={referenceInputId}
              className="block text-xs font-semibold text-gray-800 mb-1"
            >
              Transaction Reference (Optional)
            </label>
            <input
              id={referenceInputId}
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., UPI Ref / Receipt No."
              className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus-visible:outline-none focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100"
            />
          </div>

          <div>
            <label
              htmlFor={notesInputId}
              className="block text-xs font-semibold text-gray-800 mb-1"
            >
              Notes (Optional)
            </label>
            <input
              id={notesInputId}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Paid at farm, received by owner…"
              className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus-visible:outline-none focus-visible:border-[#16812F] focus-visible:ring-2 focus-visible:ring-green-100"
            />
          </div>
        </div>

        {/* Action Button */}
        <div className="pt-1">
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-xl bg-[#075C2D] hover:bg-[#064B25] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
            <span>
              {busy
                ? "Recording Payment…"
                : collectionScope === "FARMER"
                  ? "Record Farmer Payment"
                  : "Record Payment"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
