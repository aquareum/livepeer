import { NextResponse, type NextRequest } from "next/server";

import { forwardToStorage } from "@/lib/media/forward";
import { diskInUse, storageBehindApp } from "@/lib/media/storage";

export const dynamic = "force-dynamic";
/** A large video on a slow connection. */
export const maxDuration = 300;

type Params = { params: Promise<{ key: string[] }> };

/**
 * The instance standing in for a storage service, when it was given none and keeps files on its own disk
 * (development, tests, a first look, one machine with a volume). It keeps a storage service's contract: the
 * address is the permission, signed for one key, one method, one length and type, and a few minutes, so no
 * sign-in is read here. The file is streamed to disk, never held in memory.
 *
 * It is also the way in to a storage service clients can't reach themselves (the Compose bundle's, on its
 * private network): the request is passed on as it came and storage checks the signature. With object
 * storage that clients reach directly there is no such page: files go straight there.
 */
const onward = (request: NextRequest): URL | null => storageBehindApp(`${request.nextUrl.pathname}${request.nextUrl.search}`);
/** A Studio at an address of its own sends and reads files from its pages. The signed address is the whole permission and no cookie is read, so any site may. */
const ANY_SITE = { "Access-Control-Allow-Origin": "*" };
const open = (response: Response): Response => {
  response.headers.set("Access-Control-Allow-Origin", "*");
  return response;
};
const unreachable = () => new NextResponse(null, { status: 502 });

/** What a browser asks before it sends a file to another site. */
export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...ANY_SITE, "Access-Control-Allow-Methods": "GET, PUT", "Access-Control-Allow-Headers": "content-type, range", "Access-Control-Max-Age": "86400" } });
}

export async function PUT(request: NextRequest, context: Params) {
  const target = onward(request);
  if (target) return forwardToStorage(target, { method: "PUT", headers: request.headers, body: request.body, signal: request.signal }).catch(unreachable).then(open);
  const disk = diskInUse();
  if (!disk) return new NextResponse(null, { status: 404 });
  const status = await disk.receive({ key: (await context.params).key.join("/"), query: request.nextUrl.searchParams, contentType: request.headers.get("content-type"), body: request.body });
  return new NextResponse(null, { status, headers: ANY_SITE });
}

export async function GET(request: NextRequest, context: Params) {
  const target = onward(request);
  if (target) return forwardToStorage(target, { method: "GET", headers: request.headers, body: null, signal: request.signal }).catch(unreachable).then(open);
  const disk = diskInUse();
  const file = disk ? await disk.open((await context.params).key.join("/"), request.nextUrl.searchParams, request.headers.get("range")) : null;
  if (!file) return new NextResponse(null, { status: 404 });
  // A part is sent when one is asked for, as a storage service does: a phone's video player reads a file in parts.
  const headers = { ...ANY_SITE, "Content-Type": file.contentType, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" };
  if (!file.range) return new NextResponse(file.body, { headers: { ...headers, "Content-Length": String(file.size) } });
  return new NextResponse(file.body, { status: 206, headers: { ...headers, "Content-Length": String(file.range.end - file.range.start + 1), "Content-Range": `bytes ${file.range.start}-${file.range.end}/${file.size}` } });
}
