import { Schema, model } from "mongoose";

const schema = new Schema({
  businessId: { type: Schema.Types.ObjectId, required: true }, driverId: { type: Schema.Types.ObjectId, required: true },
  date: { type: String, required: true }, status: { type: String, required: true }, notes: String,
  recordedBy: { type: Schema.Types.ObjectId, required: true },
  audit: [{ _id: false, at: Date, by: Schema.Types.ObjectId, before: Schema.Types.Mixed }],
}, { timestamps: true });
schema.index({ businessId: 1, driverId: 1, date: 1 }, { unique: true });
export const DriverAttendanceModel = model("DriverAttendance", schema);
