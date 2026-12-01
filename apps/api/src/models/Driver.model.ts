import { Schema, model } from "mongoose";

const rateSchema = new Schema({ salaryType: { type: String, required: true }, amountPaise: { type: Number, required: true }, effectiveFrom: { type: String, required: true } }, { _id: false });
const driverSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, required: true, index: true },
  seedKey: String,
  name: { type: String, required: true }, mobile: { type: String, required: true },
  address: String, emergencyContact: String, joiningDate: { type: String, required: true },
  employmentType: { type: String, required: true }, status: { type: String, required: true },
  licenceNumber: String, licenceExpiry: String, tractorId: Schema.Types.ObjectId,
  photo: { data: Buffer, mimeType: String, fileName: String },
  licenceDocument: { data: Buffer, mimeType: String, fileName: String },
  notes: String, paidLeave: { type: Boolean, default: true }, monthlyAbsentDeduction: { type: Boolean, default: false }, halfDayFraction: { type: Number, default: 0.5 }, weeklyOffDay: { type: Number, default: 0 },
  rates: { type: [rateSchema], required: true }, archivedAt: Date, payrollVersion: { type: Number, default: 0 },
  createdBy: { type: Schema.Types.ObjectId, required: true }, updatedBy: { type: Schema.Types.ObjectId, required: true },
  audit: [{ _id: false, at: Date, by: Schema.Types.ObjectId, action: String, before: Schema.Types.Mixed }],
}, { timestamps: true });
driverSchema.index({ businessId: 1, status: 1, name: 1 });
driverSchema.index({ businessId: 1, seedKey: 1 }, { unique: true, partialFilterExpression: { seedKey: { $exists: true } } });
export const DriverModel = model("Driver", driverSchema);
