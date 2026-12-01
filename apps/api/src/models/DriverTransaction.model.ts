import { Schema, model } from "mongoose";

const schema = new Schema({
  businessId: { type: Schema.Types.ObjectId, required: true }, driverId: { type: Schema.Types.ObjectId, required: true },
  type: { type: String, required: true }, date: { type: String, required: true }, period: String,
  amountPaise: { type: Number, required: true }, method: String, reference: String, notes: String,
  advanceId: Schema.Types.ObjectId, expenseId: Schema.Types.ObjectId,
  direction: String,
  idempotencyKey: { type: String, required: true }, reversedAt: Date, reversalReason: String,
  createdBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true });
schema.index({ businessId: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ businessId: 1, driverId: 1, date: -1 });
export const DriverTransactionModel = model("DriverTransaction", schema);
