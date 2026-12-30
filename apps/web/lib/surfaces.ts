import { adminOpenToAll, type InstanceConfig } from "@livepeer/config";
import { INVITE_PATH } from "@livepeer/api-client/person-invitations";

import { SKILL_PATH } from "@livepeer/user-app/connect-skill";

import { developerPathServed, developerTabs } from "./developers";
import { JOIN_PATH, SETUP_PATH } from "./operators/links";

/** Where the repository's own set-up skill is served (`lib/setup-guide.ts`). */
export const SETUP_GUIDE_PATH = "/setup.md";
/** Where the same setup is written out for a person. */
export const SETUP_BY_HAND_PATH = "/setup-by-hand";

/** Where ETH is bought by card (`lib/buy-eth`). */
export const BUY_ETH_PATH = "/buy-eth";

/** The surfaces an instance can serve, as the instance config sets them. */
export interface Surfaces {
  app: boolean;
  console: boolean;
  api: boolean;
  mcp: boolean;
  /** The native apps. They use the API and the sign-in flow, so either is served while this is on. */
  mobile?: boolean;
  /** The operator console inside the native apps. It uses the API and the sign-in flow too, with its own sessions. */
  mobileConsole?: boolean;
}

/** Sign-in and the auth flow. The apps use the flow itself. */
export function isAuthPath(pathname: string): boolean {
  return pathname === "/sign-in" || pathname === "/auth" || pathname.startsWith("/auth/");
}

/** Where an agent, or an app the owner runs, finds out how to sign someone in, and does. `docs/agents.md` has the order. */
function isConnectPath(pathname: string): boolean {
  return pathname.startsWith("/.well-known/oauth-") || pathname.startsWith("/api/oauth/") || pathname === "/connect/approve" || pathname === "/connect/studio";
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * Whether the instance has a developer console: the pages where a person makes a key and reads how to use
 * it. It is where a key comes from, so it is served whenever the API or the MCP server is, with or without
 * the user app (`docs/developer-only-instance.md`, S1).
 */
export function developerConsole(surfaces: Pick<Surfaces, "api" | "mcp">): boolean {
  return developerTabs(surfaces).length > 0;
}

/**
 * Whether the instance serves a path, by the surfaces it has on. Pages fall into three groups. Studio's,
 * under /studio, need the user app, but for Connect, which needs the MCP server. The developer console's need the
 * API or the MCP server. The account's (its pages at the top, a workspace's invitation, sign-in) are served while
 * either group is. The console and the API keep their own prefixes.
 */
export function surfacePathServed(pathname: string, surfaces: Surfaces): boolean {
  const phones = surfaces.mobile === true || surfaces.mobileConsole === true;
  const developers = developerConsole(surfaces);
  const people = surfaces.app || developers;
  if (under(pathname, "/console")) return surfaces.console;
  // The API again, in fal's format, for apps outside.
  if (under(pathname, "/api/fal")) return surfaces.api;
  // The native apps, and Studio where it runs by itself, are clients of the API. With it off they still reach it, and nobody else.
  if (pathname.startsWith("/api/v1")) return surfaces.api || surfaces.app || phones;
  // An agent reads its guide before it connects to the MCP server. Signing in is for its tokens or an app's, which open the API.
  if (pathname.startsWith("/api/mcp") || pathname === SKILL_PATH) return surfaces.mcp;
  // How an agent sets up an instance of someone's own, which is about none of this one's surfaces.
  if (pathname === SETUP_GUIDE_PATH || pathname === SETUP_BY_HAND_PATH) return true;
  // For owners of other instances. The page itself says there is none where nothing is sold.
  if (under(pathname, BUY_ETH_PATH)) return true;
  if (isConnectPath(pathname)) return surfaces.mcp || surfaces.api || surfaces.app;
  if (pathname.startsWith("/api/")) return true;
  if (pathname === "/auth/start" || pathname === "/auth/callback") return people || surfaces.console || phones;
  if (isAuthPath(pathname)) return people || surfaces.console;
  // A link for new people opens wherever they could then sign in.
  if (pathname.startsWith(INVITE_PATH)) return people || surfaces.console;
  // An invitation to the team that runs the instance opens wherever there is a console to join.
  if (pathname.startsWith(JOIN_PATH)) return surfaces.console;
  // Where the first owner claims an instance nobody runs yet.
  if (pathname === SETUP_PATH) return surfaces.console;
  if (under(pathname, "/developers")) return developerPathServed(pathname, surfaces);
  // Connect is for the MCP server, so it is here even for an API-only instance from before there were modes.
  if (pathname === "/studio/connect") return surfaces.mcp;
  // A developer portal's account pages, which Studio and the console have under their own addresses, and a workspace's invitation, which is answered from them.
  if (under(pathname, "/settings") || under(pathname, "/join")) return people;
  return surfaces.app;
}

/**
 * Where someone with nothing in particular to open is sent. The app if there is one. With no app it is the
 * admin, for everyone it is open to; elsewhere, and where the admin is switched off, whoever doesn't run
 * the instance goes to the developer pages.
 */
export function homePath(config: Pick<InstanceConfig, "surfaces" | "auth" | "payments">, role: "operator" | "user" | null = null): string {
  const { surfaces } = config;
  if (surfaces.app) return "/studio";
  if (surfaces.console && (role === "operator" || adminOpenToAll(config) || !developerConsole(surfaces))) return "/console";
  return developerConsole(surfaces) ? "/developers" : "/";
}

/**
 * Whether someone with no session may look around. With the user app they may, by design. With only a
 * developer console they may while anyone can make an account, so a developer can judge the service first;
 * an instance that is closed or invitation only shows a stranger nothing (S7).
 */
export function guestsMayLook(surfaces: Pick<Surfaces, "app">, signUp: "open" | "invite" | "closed" | undefined): boolean {
  return surfaces.app || (signUp ?? "open") === "open";
}

/**
 * What someone who has just left the team can still open: the app, the admin where it is everyone's, or the
 * developer pages. Null when there is nothing left for them, which is when leaving also signs them out.
 */
export function afterLeavingTeam(config: Pick<InstanceConfig, "surfaces" | "auth" | "payments">): string | null {
  if (config.surfaces.app) return "/studio";
  if (adminOpenToAll(config)) return "/console";
  return developerConsole(config.surfaces) ? "/developers" : null;
}
