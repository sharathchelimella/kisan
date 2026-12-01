import { Schema, model } from "mongoose";

const auditSchema = new Schema({
  at: { type: Date, required: true },
  by: { type: Schema.Types.ObjectId, required: true },
  action: { type: String, enum: ["CREATED", "UPDATED", "VOIDED", "RECEIPT_ADDED", "RECEIPT_REMOVED"], required: true },
  before: { type: Schema.Types.Mixed },
}, { _id: false });

const schema = new Schema({
  businessId: { type: Schema.Types.ObjectId, required: true },
  seedKey: String,
  expenseDate: String,
  category: { type: String, enum: ["FUEL", "REPAIR", "SERVICE", "SPARE_PARTS", "DRIVER_WAGES", "DRIVER_FOOD", "DRIVER_TRAVEL", "DRIVER_ACCOMMODATION", "DRIVER_MEDICAL", "DRIVER_OTHER", "TRANSPORTATION", "OTHER"] },
  driverId: Schema.Types.ObjectId,
  title: String,
  equipmentId: Schema.Types.ObjectId,
  amountPaise: Number,
  quantity: Number,
  quantityUnit: { type: String, enum: ["LITRE", "UNIT"] },
  unitPricePaise: Number,
  method: { type: String, enum: ["CASH", "UPI", "BANK", "OTHER"] },
  notes: String,
  status: { type: String, enum: ["DRAFT", "POSTED", "VOID"], required: true },
  receipt: { fileName: String, mimeType: String, size: Number, data: Buffer },
  createdBy: { type: Schema.Types.ObjectId, required: true },
  updatedBy: { type: Schema.Types.ObjectId, required: true },
  audit: { type: [auditSchema], default: [] },
}, { timestamps: true });
schema.index({ businessId: 1, status: 1, expenseDate: -1 });
schema.index({ businessId: 1, equipmentId: 1, expenseDate: -1 });
schema.index({ businessId: 1, seedKey: 1 }, { unique: true, partialFilterExpression: { seedKey: { $exists: true } } });
export const ExpenseModel = model("Expense", schema);
