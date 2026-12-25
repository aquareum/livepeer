import { readAlbum } from "@/lib/album";
import { file } from "@/lib/livepeer";

/** A picture's file, from this app's own address and only for whoever it belongs to. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const image = (await readAlbum()).find((card) => card.id === id)?.made?.image;
  if (!image) return new Response(null, { status: 404 });
  const { ok, body, headers } = await file(image);
  const type = headers.get("content-type") ?? "";
  if (!ok || !type.startsWith("image/")) return new Response(null, { status: 502 });
  return new Response(body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
