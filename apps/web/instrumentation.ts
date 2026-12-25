/**
 * Runs once when the server starts. It starts the watcher behind operators' alerts (docs/mobile/plan.md,
 * section 18.9) and the one behind notices to apps (docs/api-keys.md, section 13). Both need a server that stays
 * running between requests.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { openEmbeddedDatabase } = await import("./lib/data/database");
  await openEmbeddedDatabase();
  const { startAlertWatcher } = await import("./lib/alerts/watcher");
  startAlertWatcher();
  const { startKeyNoticeWatcher } = await import("./lib/key-notices/watcher");
  startKeyNoticeWatcher();
}
