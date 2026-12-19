// Runs in front of db:migrate, db:seed:* and test:e2e: they reset, fill or reshape the database in
// DATABASE_URL, so they must never reach the live one. .env points at the live database by default;
// for these commands give a local one:  DATABASE_URL="$LOCAL_DATABASE_URL" npm run db:seed:dev
import "dotenv/config";

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

if (!["localhost", "127.0.0.1"].includes(host) && process.env.ALLOW_LIVE_DB !== "yes") {
  console.error(`Stopped: DATABASE_URL points at ${host || "no valid address"}, not at this computer's database.
This command changes or refills data, so it only runs on a local database:
  DATABASE_URL="<local address, see LOCAL_DATABASE_URL in .env>" npm run ${process.env.npm_lifecycle_event ?? "<command>"}
To apply new migrations to the live database use: npm run db:deploy`);
  process.exit(1);
}
