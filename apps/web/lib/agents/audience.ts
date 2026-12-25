/**
 * What a token is for: the MCP server, for an agent, or the REST API, for an app of someone else's. A token opens the
 * one its person approved and not the other.
 */
export type Audience = "mcp" | "api";

const PATHS: Readonly<Record<Audience, string>> = { mcp: "/api/mcp", api: "/api/v1" };

export const audienceAddress = (audience: Audience, origin: string): string => `${origin}${PATHS[audience]}`;

/** Which of this instance's two addresses a token was asked for. One that names neither gets none. */
export function audienceOf(resource: string, origin: string): Audience | null {
  try {
    const asked = new URL(resource);
    if (asked.origin !== new URL(origin).origin || asked.search || asked.hash) return null;
    const path = asked.pathname.replace(/\/$/, "");
    return path === PATHS.mcp ? "mcp" : path === PATHS.api ? "api" : null;
  } catch {
    return null;
  }
}
