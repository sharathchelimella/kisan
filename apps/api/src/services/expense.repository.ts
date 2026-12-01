import { isValidObjectId, Types } from "mongoose";
import type { Expense, ExpenseInput, ExpenseQuery, ExpenseSummary, ExpenseAnalysis, ExpenseActivity } from "@kisan/contracts";
import { ExpenseModel } from "../models/Expense.model";
import { EquipmentModel } from "../models/Equipment.model";
import { DriverModel } from "../models/Driver.model";
import { DriverTransactionModel } from "../models/DriverTransaction.model";
import { istDateString } from "@kisan/domain";

export interface ExpenseRepository {
  list(businessId: string, query: ExpenseQuery): Promise<{ items: Expense[]; total: number }>;
  get(businessId: string, id: string): Promise<Expense | null>;
  summary(businessId: string, query: Pick<ExpenseQuery, "from" | "to" | "category" | "equipmentId">): Promise<ExpenseSummary>;
  analysis(businessId: string, query: Pick<ExpenseQuery, "from" | "to" | "category" | "equipmentId">, groupBy: "month" | "year"): Promise<ExpenseAnalysis>;
  activities(businessId: string, from?: string, to?: string): Promise<ExpenseActivity[]>;
  save(businessId: string, actorId: string, input: ExpenseInput, id?: string): Promise<Expense | null>;
  void(businessId: string, actorId: string, id: string): Promise<Expense | null>;
  receipt(businessId: string, id: string): Promise<{ data: Buffer; mimeType: string; fileName: string } | null>;
  attach(businessId: string, actorId: string, id: string, receipt: { data: Buffer; mimeType: string; fileName: string }): Promise<Expense | null>;
  removeReceipt(businessId: string, actorId: string, id: string): Promise<Expense | null>;
}

type ExpenseRecord = InstanceType<typeof ExpenseModel>;
const baseFilter = (businessId: string, query: Pick<ExpenseQuery, "from" | "to" | "category" | "equipmentId" | "driverId">) => ({
  businessId,
  ...(query.from || query.to ? { expenseDate: { ...(query.from && { $gte: query.from }), ...(query.to && { $lte: query.to }) } } : {}),
  ...(query.category && { category: query.category }),
  ...(query.equipmentId && { equipmentId: query.equipmentId }),
  ...(query.driverId && { driverId: query.driverId }),
});
const snapshot = (record: ExpenseRecord) => ({
  expenseDate: record.expenseDate, category: record.category, title: record.title,
  equipmentId: record.equipmentId, amountPaise: record.amountPaise,
  driverId: record.driverId,
  quantity: record.quantity, quantityUnit: record.quantityUnit,
  unitPricePaise: record.unitPricePaise, method: record.method,
  notes: record.notes, status: record.status,
});
async function dto(record: ExpenseRecord): Promise<Expense> {
  const equipment = record.equipmentId
    ? await EquipmentModel.findOne({ businessId: record.businessId, _id: record.equipmentId }).select("name").lean()
    : null;
  return {
    id: String(record._id), businessId: String(record.businessId),
    ...(record.expenseDate && { expenseDate: record.expenseDate }),
    ...(record.category && { category: record.category as Expense["category"] }),
    ...(record.title && { title: record.title }),
    equipmentId: record.equipmentId ? String(record.equipmentId) : null,
    driverId: record.driverId ? String(record.driverId) : null,
    ...(equipment?.name && { equipmentName: equipment.name }),
    ...(record.amountPaise != null && { amountPaise: record.amountPaise }),
    ...(record.quantity != null && { quantity: record.quantity }),
    ...(record.quantityUnit && { quantityUnit: record.quantityUnit as Expense["quantityUnit"] }),
    ...(record.unitPricePaise != null && { unitPricePaise: record.unitPricePaise }),
    ...(record.method && { method: record.method as Expense["method"] }),
    ...(record.notes && { notes: record.notes }),
    status: record.status as Expense["status"],
    ...(record.receipt?.fileName && { receipt: { fileName: record.receipt.fileName, mimeType: record.receipt.mimeType!, size: record.receipt.size! } }),
    createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString(),
  };
}
export const mongoExpenses: ExpenseRepository = {
  async list(businessId, query) {
    const filter = { ...baseFilter(businessId, query), status: query.status ?? "POSTED" };
    const search = query.q?.trim();
    const equipmentIds = search ? await EquipmentModel.find({ businessId, name: { $regex: escapeRegExp(search), $options: "i" } }).distinct("_id") : [];
    const match = search ? { $or: [
      { title: { $regex: escapeRegExp(search), $options: "i" } },
      { notes: { $regex: escapeRegExp(search), $options: "i" } },
      { category: { $regex: escapeRegExp(search), $options: "i" } },
      { equipmentId: { $in: equipmentIds } },
    ] } : {};
    const sort: Record<string, 1 | -1> = query.sort === "created_desc"
      ? { createdAt: -1, _id: -1 }
      : query.sort.startsWith("amount")
      ? { amountPaise: query.sort.endsWith("desc") ? -1 : 1, _id: -1 }
      : { expenseDate: query.sort.endsWith("desc") ? -1 : 1, _id: -1 };
    const [records, total] = await Promise.all([
      ExpenseModel.find({ ...filter, ...match }).select("-receipt.data -audit").sort(sort).skip((query.page - 1) * query.pageSize).limit(query.pageSize),
      ExpenseModel.countDocuments({ ...filter, ...match }),
    ]);
    return { items: await Promise.all(records.map(dto)), total };
  },
  async get(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await ExpenseModel.findOne({ businessId, _id: id }).select("-receipt.data -audit");
    return record ? dto(record) : null;
  },
  async summary(businessId, query) {
    const rows = await ExpenseModel.aggregate<{ _id: string; total: number; count: number }>([
      { $match: { ...baseFilter(businessId, query), businessId: new Types.ObjectId(businessId), status: "POSTED" } },
      { $group: { _id: "$category", total: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
    ]);
    const by = Object.fromEntries(rows.map((row) => [row._id, row.total]));
    const totalPaise = rows.reduce((sum, row) => sum + row.total, 0);
    const fuelPaise = by.FUEL ?? 0, repairPaise = by.REPAIR ?? 0, servicePaise = by.SERVICE ?? 0;
    return { totalPaise, fuelPaise, repairPaise, servicePaise,
      otherPaise: totalPaise - fuelPaise - repairPaise - servicePaise,
      count: rows.reduce((sum, row) => sum + row.count, 0) };
  },
  async analysis(businessId, query, groupBy) {
    const match = { ...baseFilter(businessId, query), businessId: new Types.ObjectId(businessId), status: "POSTED" };
    const [summary, trend, categories, equipmentRows] = await Promise.all([
      this.summary(businessId, query),
      ExpenseModel.aggregate<{ _id: string; amountPaise: number }>([
        { $match: match }, { $group: { _id: { $substrBytes: ["$expenseDate", 0, groupBy === "year" ? 4 : 7] }, amountPaise: { $sum: "$amountPaise" } } }, { $sort: { _id: 1 } },
      ]),
      ExpenseModel.aggregate<{ _id: Expense["category"]; amountPaise: number }>([
        { $match: match }, { $group: { _id: "$category", amountPaise: { $sum: "$amountPaise" } } }, { $sort: { amountPaise: -1 } },
      ]),
      ExpenseModel.aggregate<{ _id: Types.ObjectId | null; amountPaise: number }>([
        { $match: match }, { $group: { _id: "$equipmentId", amountPaise: { $sum: "$amountPaise" } } }, { $sort: { amountPaise: -1 } },
      ]),
    ]);
    const ids = equipmentRows.map((row) => row._id).filter((id): id is Types.ObjectId => id != null);
    const names = await EquipmentModel.find({ businessId, _id: { $in: ids } }).select("name").lean();
    const nameById = Object.fromEntries(names.map((item) => [String(item._id), item.name]));
    return { summary,
      trend: trend.map((row) => ({ period: row._id, amountPaise: row.amountPaise })),
      categories: categories.filter((row): row is typeof row & { _id: NonNullable<typeof row._id> } => Boolean(row._id)).map((row) => ({ category: row._id!, amountPaise: row.amountPaise })),
      equipment: equipmentRows.map((row) => ({ equipmentId: row._id ? String(row._id) : null, equipmentName: row._id ? nameById[String(row._id)] ?? String(row._id) : "General Business Expense", amountPaise: row.amountPaise })),
    };
  },
  async activities(businessId, from, to) {
    const records = await ExpenseModel.find({ businessId, ...(from || to ? { "audit.at": { ...(from && { $gte: new Date(`${from}T00:00:00+05:30`) }), ...(to && { $lte: new Date(`${to}T23:59:59.999+05:30`) }) } } : {}) }).sort({ updatedAt: -1 });
    return records.flatMap((record) => record.audit.flatMap((audit, index) => {
      if (audit.action === "RECEIPT_ADDED" || audit.action === "RECEIPT_REMOVED") return [];
      const state = (record.audit[index + 1]?.before ?? snapshot(record)) as { status?: string; title?: string; amountPaise?: number };
      if (state.status === "DRAFT") return [];
      const date = istDateString(audit.at);
      if ((from && date < from) || (to && date > to)) return [];
      const kind = audit.action === "VOIDED" ? "EXPENSE_VOIDED" : audit.action === "CREATED" || audit.before?.status === "DRAFT" ? "EXPENSE_CREATED" : "EXPENSE_UPDATED";
      return [{ id: `${record.id}-${index}`, expenseId: String(record._id), date, timestamp: audit.at.toISOString(), kind,
        title: state.title ?? "Expense", amountPaise: state.amountPaise ?? 0, status: state.status as Expense["status"] } satisfies ExpenseActivity];
    })).sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
  },
  async save(businessId, actorId, input, id) {
    if (id && await DriverTransactionModel.exists({ businessId, expenseId: id })) throw new Error("REVERSE_DRIVER_TRANSACTION_IN_DRIVERS");
    if (input.equipmentId && !(await EquipmentModel.exists({ _id: input.equipmentId, businessId }))) throw new Error("EQUIPMENT_NOT_FOUND");
    if (input.driverId && !(await DriverModel.exists({ _id: input.driverId, businessId, status: { $ne: "ARCHIVED" } }))) throw new Error("DRIVER_NOT_FOUND");
    if (input.category === "DRIVER_WAGES" && input.status === "POSTED") throw new Error("USE_DRIVER_SALARY_WORKFLOW");
    if (input.category?.startsWith("DRIVER_") && input.category !== "DRIVER_WAGES" && input.status === "POSTED" && !input.driverId) throw new Error("DRIVER_REQUIRED");
    const record = id
      ? isValidObjectId(id) && await ExpenseModel.findOne({ businessId, _id: id, status: { $ne: "VOID" } })
      : new ExpenseModel({ businessId, createdBy: actorId, status: input.status });
    if (!record) return null;
    const before = id ? snapshot(record) : undefined;
    for (const key of ["expenseDate", "category", "title", "equipmentId", "driverId", "amountPaise", "quantity", "quantityUnit", "unitPricePaise", "method", "notes", "status"] as const) {
      if (Object.prototype.hasOwnProperty.call(input, key)) (record as unknown as Record<string, unknown>)[key] = input[key] ?? undefined;
    }
    record.updatedBy = new Types.ObjectId(actorId);
    record.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: id ? "UPDATED" : "CREATED", before });
    await record.save();
    return dto(record);
  },
  async void(businessId, actorId, id) {
    if (!isValidObjectId(id)) return null;
    if (await DriverTransactionModel.exists({ businessId, expenseId: id })) throw new Error("REVERSE_DRIVER_TRANSACTION_IN_DRIVERS");
    const record = await ExpenseModel.findOne({ businessId, _id: id, status: { $ne: "VOID" } });
    if (!record) return null;
    record.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: "VOIDED", before: snapshot(record) });
    record.status = "VOID";
    record.updatedBy = new Types.ObjectId(actorId);
    await record.save();
    return dto(record);
  },
  async receipt(businessId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await ExpenseModel.findOne({ businessId, _id: id, status: { $ne: "VOID" } }).select("receipt");
    return record?.receipt?.data ? { data: record.receipt.data, mimeType: record.receipt.mimeType!, fileName: record.receipt.fileName! } : null;
  },
  async attach(businessId, actorId, id, receipt) {
    if (!isValidObjectId(id)) return null;
    const record = await ExpenseModel.findOne({ businessId, _id: id, status: { $ne: "VOID" } });
    if (!record) return null;
    record.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: "RECEIPT_ADDED" });
    record.receipt = { ...receipt, size: receipt.data.length };
    await record.save();
    return dto(record);
  },
  async removeReceipt(businessId, actorId, id) {
    if (!isValidObjectId(id)) return null;
    const record = await ExpenseModel.findOne({ businessId, _id: id, status: { $ne: "VOID" } });
    if (!record) return null;
    record.audit.push({ at: new Date(), by: new Types.ObjectId(actorId), action: "RECEIPT_REMOVED" });
    record.receipt = undefined;
    await record.save();
    return dto(record);
  },
};
function escapeRegExp(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
