import { connectDatabase, disconnectDatabase } from "./config/database";
import { readEnv } from "./config/env";
import { User } from "./models/User.model";
import { EquipmentModel } from "./models/Equipment.model";
import { ExpenseModel } from "./models/Expense.model";
import { mongoExpenses } from "./services/expense.repository";

const samples = [
  ["2026-11-30", "Diesel Purchase", "FUEL", 4590, "TRACTOR", "Field work (ploughing)"],
  ["2026-11-28", "Oil & Filter Change", "SERVICE", 12500, "TRACTOR", "Engine service"],
  ["2026-11-25", "Regular Service", "SERVICE", 7200, "TRACTOR", "General service"],
  ["2026-11-22", "Tractor Repair", "REPAIR", 8500, "TRACTOR", ""],
  ["2026-11-20", "Grease Purchase", "OTHER", 1200, "", ""],
  ["2026-11-15", "Diesel Purchase", "FUEL", 6660, "TRACTOR", ""],
] as const;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Development samples are disabled in production");
  const env = readEnv(process.env);
  if (!env.MONGODB_URI) throw new Error("MONGODB_URI is required for expense seeding");
  await connectDatabase(env.MONGODB_URI);
  try {
    const owner = await User.findOne({ email: "owner@kisan.local", role: "OWNER" });
    if (!owner) throw new Error("Create the existing demo owner before seeding expenses");
    const businessId = String(owner.businessId);
    if (await ExpenseModel.exists({ businessId, seedKey: /^expense-demo-2026-11-/ }))
      throw new Error("Earlier November demo expenses already exist. Refusing to add a second sample cohort or alter historical expense records.");
    const equipment = await EquipmentModel.find({ businessId }).select("kind name");
    for (const [index, [expenseDate, title, category, rupees, kind, notes]] of samples.entries()) {
      const asset = kind ? equipment.find((item) => item.kind === kind || item.name.toUpperCase().includes(kind)) : undefined;
      await ExpenseModel.updateOne({ businessId, seedKey: `expense-reference-2026-11-${index}` }, {
        $setOnInsert: { businessId, seedKey: `expense-reference-2026-11-${index}`, expenseDate, title, category,
          ...(asset && { equipmentId: asset._id }), amountPaise: rupees * 100, method: "CASH", notes,
          status: "POSTED", createdBy: owner._id, updatedBy: owner._id,
          audit: [{ at: new Date(`${expenseDate}T12:00:00Z`), by: owner._id, action: "CREATED" }] },
      }, { upsert: true });
    }
    const totals = await mongoExpenses.summary(businessId, { from: "2026-11-01", to: "2026-11-30" });
    console.log("November 2026 expense totals from MongoDB:", totals);
  } finally { await disconnectDatabase(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
