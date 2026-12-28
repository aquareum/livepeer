import { ensureDatabase, migrate } from "./migrate";

/**
 * `migrate <folder>`: brings the database to this release's schema and prints one line of JSON saying what it
 * did. It runs as the Compose bundle's `migrate` service, as `pnpm db:migrate`, and in a serverless host's
 * build. The address is never printed: it holds the password.
 *
 * With `IDENTITY_DATABASE` or `CARD_PAYMENTS_DATABASE` set it first makes a database of that name on the same
 * server if there is none, for the instance's own sign-in and its card payments on a host with nothing else to
 * make them (docs/railway.md).
 */
async function main(): Promise<number> {
  const folder = process.argv[2];
  if (!folder) {
    process.stderr.write("usage: migrate <migrations folder>\n");
    return 2;
  }
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    process.stderr.write("migrate: DATABASE_URL is not set, so there is no database server to migrate. Without one the app runs a Postgres inside itself and migrates it as it starts.\n");
    return 1;
  }
  try {
    const made: Record<string, string> = {};
    for (const [said, name] of [["identity_database", process.env.IDENTITY_DATABASE], ["card_payments_database", process.env.CARD_PAYMENTS_DATABASE]] as const) {
      if (name) made[said] = (await ensureDatabase({ url, name })) ? "made" : "there";
    }
    process.stdout.write(`${JSON.stringify({ ...(await migrate({ url, folder })), ...made })}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`migrate: failed, and nothing was changed: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

void main().then((code) => process.exit(code));
