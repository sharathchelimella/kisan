import { connectDatabase, disconnectDatabase } from "./config/database";
import { readEnv } from "./config/env";
import { Business } from "./models/Business.model";
import {
  executeUnbilledMigration,
  previewUnbilledMigration,
} from "./services/migration.service";

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = !args.has("--apply");
  const backupIdx = process.argv.indexOf("--backup-dir");
  const backupDir =
    backupIdx >= 0 && process.argv[backupIdx + 1]
      ? process.argv[backupIdx + 1]
      : "./backups";

  const env = readEnv(process.env);
  if (!env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required for unbilled work migration");
  }
  await connectDatabase(env.MONGODB_URI);

  for await (const business of Business.find().lean().cursor()) {
    const businessId = business._id.toString();
    const preview = await previewUnbilledMigration(businessId);
    const result = await executeUnbilledMigration(
      businessId,
      business.ownerUserId.toString(),
      { dryRun, backupDir },
    );
    process.stdout.write(
      JSON.stringify({ businessId, preview, result }, null, 2) + "\n",
    );
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    `Migration failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
