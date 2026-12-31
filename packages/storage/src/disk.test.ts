import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { diskStorage, type DiskStorage } from "./disk";

const body = (bytes: number[]): ReadableStream<Uint8Array> => new Blob([new Uint8Array(bytes)]).stream() as ReadableStream<Uint8Array>;
const parts = (address: string): { key: string; query: URLSearchParams } => {
  const url = new URL(address, "http://instance.test");
  return { key: url.pathname.replace("/api/storage/", ""), query: url.searchParams };
};
const read = async (stream: ReadableStream<Uint8Array>): Promise<number[]> => [...new Uint8Array(await new Response(stream).arrayBuffer())];

describe("storage on the instance's own disk", () => {
  let dir: string;
  let clock = Date.UTC(2026, 10, 27, 12);
  let storage: DiskStorage;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "livepeer-storage-"));
    storage = diskStorage({ dir: path.join(dir, "media"), secret: "a-secret-for-this-test-only", basePath: "/api/storage", now: () => clock });
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  const send = async (key: string, bytes: number[], type = "image/png", declared = bytes.length) => {
    const leave = await storage.signPut(key, { contentType: type, contentLength: declared, expiresInSeconds: 900 });
    return { leave, status: await storage.receive({ ...parts(leave.url), contentType: leave.headers["Content-Type"] ?? null, body: body(bytes) }) };
  };

  it("takes a file at the address it signed and gives it back at another", async () => {
    const { leave, status } = await send("uploads/upl_one", [1, 2, 3, 4]);
    expect(leave).toMatchObject({ method: "PUT", headers: { "Content-Type": "image/png" } });
    expect(leave.url.startsWith("/api/storage/uploads/upl_one?")).toBe(true);
    expect(status).toBe(200);
    expect(await storage.head("uploads/upl_one")).toEqual({ size: 4, contentType: "image/png" });

    const file = await storage.open(...(Object.values(parts(await storage.signGet("uploads/upl_one", { expiresInSeconds: 300 }))) as [string, URLSearchParams]));
    expect(file).toMatchObject({ size: 4, contentType: "image/png" });
    expect(await read(file!.body)).toEqual([1, 2, 3, 4]);
  });

  it("reads part of a file for the server itself, and nothing of one that isn't there", async () => {
    await send("uploads/upl_part", [1, 2, 3, 4]);
    expect([...((await storage.read("uploads/upl_part", 1, 2)) ?? [])]).toEqual([2, 3]);
    expect([...((await storage.read("uploads/upl_part", 2, 9)) ?? [])]).toEqual([3, 4]);
    expect(await storage.read("uploads/upl_missing", 0, 1)).toBeNull();
    await storage.remove("uploads/upl_part");
  });

  it("gives back the part of a file that was asked for, as a video player reads one", async () => {
    await send("uploads/upl_parts", [1, 2, 3, 4]);
    const open = async (range: string | null) => storage.open(...(Object.values(parts(await storage.signGet("uploads/upl_parts", { expiresInSeconds: 300 }))) as [string, URLSearchParams]), range);
    const middle = await open("bytes=1-2");
    expect(middle).toMatchObject({ size: 4, range: { start: 1, end: 2 } });
    expect(await read(middle!.body)).toEqual([2, 3]);
    expect(await read((await open("bytes=2-"))!.body)).toEqual([3, 4]);
    expect(await read((await open("bytes=-1"))!.body)).toEqual([4]);
    // Past the end is cut to the end; nothing the file has, or several parts, is answered with the whole file.
    expect((await open("bytes=0-99"))!.range).toEqual({ start: 0, end: 3 });
    for (const whole of ["bytes=9-", "bytes=0-1,2-3", "items=0-1", null]) {
      const file = await open(whole);
      expect(file!.range).toBeUndefined();
      expect(await read(file!.body)).toEqual([1, 2, 3, 4]);
    }
    await storage.remove("uploads/upl_parts");
  });

  it("keeps nothing of a file that isn't the length or type that was signed", async () => {
    expect((await send("uploads/upl_long", [1, 2, 3, 4, 5], "image/png", 4)).status).toBe(413);
    expect((await send("uploads/upl_short", [1, 2], "image/png", 4)).status).toBe(400);
    const leave = await storage.signPut("uploads/upl_type", { contentType: "image/png", contentLength: 2, expiresInSeconds: 900 });
    expect(await storage.receive({ ...parts(leave.url), contentType: "text/html", body: body([1, 2]) })).toBe(400);
    for (const key of ["uploads/upl_long", "uploads/upl_short", "uploads/upl_type"]) expect(await storage.head(key)).toBeNull();
    expect((await readdir(path.join(dir, "media", "uploads"))).filter((name) => name.endsWith(".part"))).toEqual([]);
  });

  it("refuses an address that was changed, is for something else, or is out of date", async () => {
    const leave = await storage.signPut("uploads/upl_two", { contentType: "image/png", contentLength: 2, expiresInSeconds: 900 });
    const { query } = parts(leave.url);
    const png = { contentType: "image/png" };

    const longer = new URLSearchParams(query);
    longer.set("length", "200");
    expect(await storage.receive({ key: "uploads/upl_two", query: longer, ...png, body: body([1, 2]) })).toBe(403);
    expect(await storage.receive({ key: "uploads/upl_other", query, ...png, body: body([1, 2]) })).toBe(403);
    expect(await storage.receive({ key: "../outside", query, ...png, body: body([1, 2]) })).toBe(403);
    // A PUT address doesn't read, and a GET address doesn't write.
    expect(await storage.open("uploads/upl_two", query)).toBeNull();
    const reading = parts(await storage.signGet("uploads/upl_one", { expiresInSeconds: 300 }));
    expect(await storage.receive({ ...reading, ...png, body: body([9]) })).toBe(403);

    clock += 901_000;
    expect(await storage.receive({ key: "uploads/upl_two", query, ...png, body: body([1, 2]) })).toBe(403);
    expect(await storage.open(reading.key, reading.query)).toBeNull();
  });

  it("removes a file, and removing nothing is fine", async () => {
    await storage.remove("uploads/upl_one");
    await storage.remove("uploads/upl_one");
    expect(await storage.head("uploads/upl_one")).toBeNull();
    expect(await readdir(path.join(dir, "media", "uploads"))).toEqual([]);
  });

  it("says whether it can keep files at all", async () => {
    expect(await storage.check()).toBe("ok");
    const nowhere = diskStorage({ dir: "/dev/null/media", secret: "s", basePath: "/api/storage" });
    expect(await nowhere.check()).toMatch(/can't be written to/);
    await expect(nowhere.signPut("uploads/upl_x", { contentType: "image/png", contentLength: 1, expiresInSeconds: 60 })).rejects.toMatchObject({ name: "StorageUnavailable" });
  });
});

describe("a file the server writes itself", () => {
  it("is kept whole with its type, and replaces what was there", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "write-"));
    const storage = diskStorage({ dir, secret: "test-secret", basePath: "/api/storage" });
    await storage.write("generated/med_1", new Uint8Array([1, 2, 3]), "image/png");
    expect(await storage.head("generated/med_1")).toEqual({ size: 3, contentType: "image/png" });
    await storage.write("generated/med_1", new Uint8Array([9]), "image/webp");
    expect(await storage.head("generated/med_1")).toEqual({ size: 1, contentType: "image/webp" });
    await expect(storage.write("../outside", new Uint8Array([1]), "image/png")).rejects.toThrow();
    await rm(dir, { recursive: true });
  });
});
