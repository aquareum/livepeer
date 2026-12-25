import { NextResponse, type NextRequest } from "next/server";

import { adminPageAt, mayOpenAdmin, movedTo } from "@/lib/admin-paths";
import { checkAccess } from "@/lib/auth/guard";
import { SESSION_COOKIE, SIGNED_OUT_COOKIE, SIGNED_OUT_COOKIE_OPTIONS, current, readSessionValue } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { firstOwnerOpen } from "@/lib/operators/first-owner";
import { SETUP_PATH } from "@/lib/operators/links";
import { publicOrigin } from "@/lib/public-api/instance";
import { isStudioPath, passToStudio, studioAddress } from "@/lib/studio-app";
import { developerConsole, guestsMayLook, homePath, surfacePathServed } from "@/lib/surfaces";

/**
 * Runs before every page: turns off surfaces the instance doesn't serve, and applies the role
 * guard. Layouts check again, so a route is never protected by this file alone.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const config = await instance();
  const { surfaces } = config;
  const guests = guestsMayLook(surfaces, config.auth?.signUp);
  const isApi = pathname.startsWith("/api/");
  const cookie = isApi ? undefined : request.cookies.get(SESSION_COOKIE)?.value;
  const session = await readSessionValue(cookie);
  // The front door opens on Studio. With no Studio it is the console for an operator and the developer pages for anyone else.
  if (pathname === "/") {
    const home = homePath(config, session?.role ?? null);
    if (home === "/") return new NextResponse("Not found", { status: 404 });
    // A guest who may not look around signs in first, and is then sent by who they turn out to be.
    return NextResponse.redirect(new URL(`${!session && (home === "/console" ? developerConsole(surfaces) : !guests) ? "/sign-in" : home}${request.nextUrl.search}`, request.url));
  }
  // A page that has moved is opened where it is now, with whatever was asked of it.
  const moved = movedTo(pathname, config);
  if (moved) return NextResponse.redirect(new URL(`${moved}${request.nextUrl.search}`, request.url));
  if (!surfacePathServed(pathname, surfaces)) return new NextResponse("Not found", { status: 404 });
  if (isApi) return NextResponse.next();
  const studio = isStudioPath(pathname) ? studioAddress() : null;
  // Studio has its own guard, and reads everything through the API, which checks who is asking.
  if (studio) return passToStudio(request, studio, await publicOrigin(request), session !== null);

  const inAdmin = pathname === "/console" || pathname.startsWith("/console/");
  // A page the mode doesn't serve answers like one that was never there, whoever asks.
  if (inAdmin && !mayOpenAdmin(pathname, config, true)) return new NextResponse("Not found", { status: 404 });
  const adminNeedsRole = !mayOpenAdmin(pathname, config, false);
  // Only the admin asks whether a place on the team still stands; every other page takes the session's word.
  const standing = inAdmin ? await current(session) : session;
  const access = checkAccess(pathname, standing, { guests, adminNeedsRole });
  if (access === "sign-in") {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + request.nextUrl.search);
    if (!cookie) return NextResponse.redirect(url);
    // They were signed in once: the session lapsed or was ended. Say so, and drop the cookie that opens nothing.
    url.searchParams.set("notice", "signed_out");
    const response = NextResponse.redirect(url);
    response.cookies.delete(SESSION_COOKIE);
    response.cookies.set(SIGNED_OUT_COOKIE, "1", SIGNED_OUT_COOKIE_OPTIONS);
    return response;
  }
  // Where nobody runs the instance yet, the admin's front door is where whoever is signed in may become its owner.
  const unowned = inAdmin && adminPageAt(pathname) === "home" && standing !== null && standing.role !== "operator";
  // Hidden from whoever doesn't run the instance: a page that needs a role looks like it doesn't exist.
  if (access === "forbidden" || unowned) {
    // Unless nobody runs the instance yet, and whoever is signed in may become its owner.
    if (await firstOwnerOpen()) return NextResponse.redirect(new URL(SETUP_PATH, request.url));
    if (access === "forbidden") return new NextResponse("Not found", { status: 404 });
  }
  // Tell layouts which page this is, so they can apply the same guard themselves.
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Static files in public/ (images, video, fonts) are served to everyone, signed in or not.
  // Nor does a file on its way to or from the instance's own disk pass through here: its address is its
  // permission, and this would hold a copy of the body in memory.
  // Studio's own scripts, styles and fonts are passed on to it, whatever they are called.
  matcher: ["/studio/_next/:path*", "/((?!_next/|api/storage/|favicon.ico|.*\\.(?:svg|png|jpe?g|gif|ico|webp|avif|mp4|webm|mov|woff2?)$).*)"],
};
