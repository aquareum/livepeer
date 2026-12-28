import { setupGuide } from "@/lib/setup-guide";

/** Written into the build: the guide is a file of the repository's, and the running image doesn't carry it. */
export const dynamic = "force-static";

/** How an agent sets up an instance of someone's own. `/skill.md` is the other one: how it connects to this instance. */
export async function GET() {
  return new Response(await setupGuide(), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
}
