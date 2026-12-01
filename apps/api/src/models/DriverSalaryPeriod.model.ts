import { Schema, model } from "mongoose";

const schema = new Schema({
  businessId: { type: Schema.Types.ObjectId, required: true },
  driverId: { type: Schema.Types.ObjectId, required: true },
  period: { type: String, required: true },
  basePaise: { type: Number, required: true },
  adjustmentsPaise: { type: Number, required: true },
  overtimePaise: { type: Number, required: true },
  earnedPaise: { type: Number, required: true },
  finalizedAt: { type: Date, required: true },
  finalizedBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true });
schema.index({ businessId: 1, driverId: 1, period: 1 }, { unique: true });
export const DriverSalaryPeriodModel = model("DriverSalaryPeriod", schema);
