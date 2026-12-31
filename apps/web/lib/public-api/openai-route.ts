import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { READ_SECONDS, UPLOAD_RULES, isOperationRef, type Generation, type MediaItem, type Offering, type Quote, type StudioMedium, type UploadTicket } from "@livepeer/api-client";

import { instance } from "../instance";
import { media } from "../media";
import { readFrom, sendTo } from "../media/signed";
import { guest, keyCaller, requestContext } from "./auth";
import { runOperation } from "./dispatch";
import { SAFE_TO_REPEAT, failureOf, secondsToNextMinute } from "./failure";
import { publicOrigin } from "./instance";
import { OpenAiRefusal, customerOf, errorType, fieldsOfForm, formatModels, modelObject, pictureInput, pictureObject, quotedFor, sentPicture, videoInput, videoObject, type Fields, type FormatModel, type SentPicture } from "./openai";
import { OPERATIONS } from "./operations";

type Run = <T>(name: string, input?: Fields) => Promise<T>;

/** How long a request for a picture waits for it. A model here has about 70 seconds to answer, and may queue first. */
const PICTURE_MS = 170_000;
const ASK_EVERY_MS = 1_000;
/** How soon to ask after a video again, which OpenAI's libraries read. */
const VIDEO_EVERY_MS = 3_000;
/** The most a request may hold: the largest picture, written as text, and some room. */
const BODY_BYTES = Math.ceil(UPLOAD_RULES.image.maxBytes * 1.4) + 1024 * 1024;
const PAGE = 20;
const LONGEST_PAGE = 100;

/** What OpenAI's libraries, and those like them, send again by themselves. */
const repeated = (status: number): boolean => status === 408 || status === 409 || status === 429 || status >= 500;

/** Where a request had got to when it was refused, which decides whether sending it again could charge twice. */
interface Progress {
  /** Something may have started. */
  starting: boolean;
  /** The caller named the request, so the same one again starts nothing new. */
  named: boolean;
}

function refused(cause: unknown, { starting, named }: Progress): NextResponse {
  const own = cause instanceof OpenAiRefusal ? cause : null;
  const { status: found, message, code = null } = own ?? failureOf(cause);
  const unsafe = starting && !named && repeated(found) && !SAFE_TO_REPEAT.has(code ?? "");
  // No library sends a 424 again, and some don't read the header that says so.
  const status = unsafe ? 424 : code === "operation_ref_conflict" ? 422 : found;
  const headers = { "x-should-retry": String(!unsafe && repeated(status)), ...(code === "rate_limited" ? { "Retry-After": String(secondsToNextMinute()) } : {}) };
  return NextResponse.json({ error: { message, type: errorType(status), param: own?.param ?? null, code } }, { status, headers });
}

/** Reads a request's fields, sent as JSON or as a form, and gives up on one that is larger than anything taken here. */
async function fieldsOf(request: NextRequest): Promise<Fields> {
  if (!request.body) throw new OpenAiRefusal(400, "invalid_json", "Send the request as JSON or as a form.");
  let size = 0;
  const counted = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(part, out) {
        size += part.byteLength;
        if (size > BODY_BYTES) out.error(new Error("Too large"));
        else out.enqueue(part);
      },
    }),
  );
  const type = request.headers.get("content-type") ?? "";
  const body = new Response(counted, { headers: { "content-type": type } });
  try {
    if (/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type)) return fieldsOfForm(await body.formData());
    const value: unknown = await body.json();
    if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Fields;
  } catch {
    if (size > BODY_BYTES) throw new OpenAiRefusal(413, "too_large", UPLOAD_RULES.image.say);
  }
  throw new OpenAiRefusal(400, "invalid_json", "The request isn't a JSON object or a form.");
}

/** Puts a picture that came with a request in the library, as the page does, and answers with what to call it. */
async function placed(run: Run, picture: SentPicture | null, param: string): Promise<string | null> {
  if (!picture) return null;
  if ("reference" in picture) return picture.reference;
  let ticket: UploadTicket;
  try {
    ticket = await run<UploadTicket>("request_upload", { kind: "image", name: picture.name, content_type: picture.contentType, size_bytes: picture.bytes.byteLength });
  } catch (cause) {
    if (failureOf(cause).code === "account_required") throw new OpenAiRefusal(400, "account_required", "This key has no library to keep a picture in. Send an https link to it instead. Nothing was started.", param);
    throw cause;
  }
  if (!(await sendTo(ticket, picture.bytes))) throw new OpenAiRefusal(503, "uploads_unavailable", "The picture couldn't be kept. Nothing was started. Try again in a moment.", param);
  return (await run<MediaItem>("complete_upload", { id: ticket.id })).id;
}

/** A name from an address. One that isn't written as an address can hold is left as it came, and matches nothing. */
function named(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const ended = ({ state }: Generation): boolean => state === "succeeded" || state === "failed";

/** Waits for a picture. An ask that fails is asked again: the picture is still being made. */
async function finished(run: Run, started: Generation, signal: AbortSignal): Promise<Generation> {
  const until = Date.now() + PICTURE_MS;
  let latest = started;
  while (!ended(latest) && Date.now() < until && !signal.aborted) {
    await pause(ASK_EVERY_MS);
    latest = await run<Generation>("get_generation", { id: started.id }).catch(() => latest);
  }
  if (latest.state === "failed") throw new OpenAiRefusal(424, latest.failure?.code ?? "failed", latest.failure?.message ?? "It didn't work.");
  if (latest.state !== "succeeded") throw new OpenAiRefusal(504, "still_running", `The picture is still being made. Find it at /generations/${started.id}. Sending this again without the same Idempotency-Key makes, and charges for, another.`);
  return latest;
}

async function offered(run: Run): Promise<FormatModel[]> {
  const [offerings, studio] = await Promise.all([run<Offering[]>("list_capabilities"), run<StudioMedium[]>("list_studio_mediums")]);
  const video = studio.find(({ kind }) => kind === "video");
  return formatModels(offerings, { seconds: video?.modes.find(({ durations }) => durations)?.durations ?? [5], resolutions: video?.resolutions ?? ["720p"], aspects: video?.aspects ?? ["16:9"] });
}

/** The models with what each costs. One nobody gives a price for can't be made, so it isn't listed. */
async function priced(run: Run, models: FormatModel[], owner: string): Promise<Fields[]> {
  const listed = await Promise.all(
    models.map(async (model) => {
      const usual = quotedFor(model);
      const quote = await run<Quote>("quote_generation", { kind: model.kind, app: model.id, ...(usual ? { duration_seconds: usual.seconds, resolution: usual.resolution } : {}) }).catch((cause: unknown) => {
        if (failureOf(cause).code === "not_available") return null;
        throw cause;
      });
      return quote ? modelObject(model, quote, owner) : null;
    }),
  );
  return listed.filter((entry): entry is Fields => entry !== null);
}

/** One page of the account's video, newest first, or oldest first when asked. */
function page(all: Generation[], query: URLSearchParams, origin: string): Fields {
  const videos = all.filter(({ request }) => request.kind === "video");
  if (query.get("order") === "asc") videos.reverse();
  const after = query.get("after");
  const from = after ? videos.findIndex(({ id }) => id === after) + 1 : 0;
  if (after && from === 0) throw new OpenAiRefusal(400, "invalid_value", "There is no video with that id to list from.", "after");
  const limit = Math.min(LONGEST_PAGE, Math.max(1, Math.floor(Number(query.get("limit") ?? PAGE)) || PAGE));
  const data = videos.slice(from, from + limit).map((generation) => videoObject(generation, origin));
  return { object: "list", data, first_id: data[0]?.id ?? null, last_id: data.at(-1)?.id ?? null, has_more: videos.length > from + limit };
}

/** The instance's API in OpenAI's format. `path` is what comes after the API's own address. */
export async function openAi(request: NextRequest, path: string[]): Promise<NextResponse> {
  const progress: Progress = { starting: false, named: false };
  try {
    if (!(await instance()).surfaces.api) throw new OpenAiRefusal(404, "not_found", "Not found");
    const [what, ...rest] = path;
    const method = request.method;
    const reading = what === "models" && method === "GET";
    const key = /^bearer\s+(\S+)$/i.exec(request.headers.get("authorization")?.trim() ?? "")?.[1];
    const caller = key ? await keyCaller(request, key) : reading ? await guest() : null;
    if (!caller) throw new OpenAiRefusal(401, "invalid_api_key", key ? "That isn't an API key from this instance, or it has been revoked." : "Send an API key from this instance: Authorization: Bearer <key>");

    const context = await requestContext(request, caller);
    const run: Run = async <T>(name: string, input: Fields = {}) => (await runOperation(OPERATIONS.find((operation) => operation.name === name)!, context, input, null)) as T;
    const origin = await publicOrigin(request);
    const answer = (value: Fields, headers: Record<string, string> = {}) => NextResponse.json(value, { headers: { "Cache-Control": "private, no-store", ...headers } });
    const reference = method === "POST" ? request.headers.get("idempotency-key") : null;
    // Before anything is read or kept.
    if (reference !== null && !isOperationRef(reference)) throw new OpenAiRefusal(400, "invalid_value", "An Idempotency-Key is 1 to 200 printable characters without spaces. Nothing was started.");
    /** Starts what was asked for, once for each name the caller gives a request. */
    const start = (input: Fields, customer: string | null): Promise<Generation> => {
      progress.starting = true;
      progress.named = reference !== null;
      return run<Generation>("create_generation", { ...input, ...(customer ? { customer } : {}), ...(reference ? { operation_ref: reference } : {}) });
    };

    /** Starts something from a picture. One kept for it goes again when it is certain that nothing started. */
    const startFrom = async (picture: SentPicture | null, param: string, customer: string | null, inputFor: (placedAs: string | null) => Fields): Promise<Generation> => {
      const placedAs = await placed(run, picture, param);
      try {
        return await start(inputFor(placedAs), customer);
      } catch (cause) {
        const { status, code } = failureOf(cause);
        if (placedAs && picture && "bytes" in picture && (status < 500 || SAFE_TO_REPEAT.has(code ?? ""))) await run("delete_media", { id: placedAs }).catch(() => undefined);
        throw cause;
      }
    };

    if (reading) {
      const id = rest.map(named).join("/");
      const models = await offered(run);
      const listed = await priced(run, id ? models.filter((model) => model.id === id) : models, context.instance.name);
      if (!id) return answer({ object: "list", data: listed });
      if (listed[0]) return answer(listed[0]);
      throw new OpenAiRefusal(404, "model_not_found", `This instance has no model called ${id}, or this key may not use it. GET /models lists those it may.`, "model");
    }

    if (what === "images" && method === "POST" && rest.length === 1 && (rest[0] === "generations" || rest[0] === "edits")) {
      const fields = await fieldsOf(request);
      const editing = rest[0] === "edits";
      const picture = editing ? await sentPicture(fields.image ?? fields.images, "image") : null;
      if (editing && !picture) throw new OpenAiRefusal(400, "missing_required_parameter", "Send the picture to change as image.", "image");
      if (!editing && (fields.image ?? fields.images)) throw new OpenAiRefusal(400, "invalid_value", "To change a picture, send this to /images/edits.", "image");
      const models = await offered(run);
      // Read once before the file is kept, so a request that is refused leaves nothing in the library.
      pictureInput(fields, picture ? "sent" : null, models);
      const made = await finished(run, await startFrom(picture, "image", customerOf(fields, context.sender?.id), (placedAs) => pictureInput(fields, placedAs, models)), request.signal);
      const address = made.media_id && fields.response_format !== "url" ? await media().urlFor(made.media_id) : null;
      const file = address ? await readFrom(address).catch(() => null) : null;
      if (!made.image && !file) throw new OpenAiRefusal(424, "result_missing", "The picture was made, and there is no file to give. An instance on sample data has none.");
      return answer(pictureObject(made, origin, file, fields.response_format));
    }

    if (what === "videos") {
      const [id, action, ...more] = rest;
      if (method === "POST" && !id) {
        const fields = await fieldsOf(request);
        const picture = await sentPicture(fields.input_reference, "input_reference");
        const models = await offered(run);
        videoInput(fields, picture ? "sent" : null, models);
        return answer(videoObject(await startFrom(picture, "input_reference", customerOf(fields, context.sender?.id), (placedAs) => videoInput(fields, placedAs, models)), origin), { "openai-poll-after-ms": String(VIDEO_EVERY_MS) });
      }
      if (method === "GET" && !id) return answer(page(await run<Generation[]>("list_generations"), request.nextUrl.searchParams, origin));
      if (id && more.length === 0) {
        const video = await run<Generation>("get_generation", { id });
        if (video.request.kind !== "video") throw new OpenAiRefusal(404, "not_found", "There is no video with that id.");
        if (method === "GET" && !action) return answer(videoObject(video, origin), { "openai-poll-after-ms": String(VIDEO_EVERY_MS) });
        if (method === "GET" && action === "content") {
          if ((request.nextUrl.searchParams.get("variant") ?? "video") !== "video") throw new OpenAiRefusal(400, "invalid_value", "Only the video itself can be downloaded here.", "variant");
          if (video.state === "failed") throw new OpenAiRefusal(400, video.failure?.code ?? "failed", video.failure?.message ?? "It didn't work.");
          if (video.state !== "succeeded") throw new OpenAiRefusal(400, "video_not_ready", "The video is still being made. Ask for it when its status is completed.");
          const address = video.media_id ? await media().urlFor(video.media_id) : null;
          if (!address) throw new OpenAiRefusal(404, "result_missing", "The video has no file here. It may have been deleted, and an instance on sample data has none.");
          return new NextResponse(null, { status: 302, headers: { Location: address, "Cache-Control": `private, max-age=${READ_SECONDS - 60}` } });
        }
        if (method === "DELETE" && !action) {
          if (video.state === "queued") await run("cancel_generation", { id });
          else if (video.state === "running") throw new OpenAiRefusal(400, "already_started", "It is being made and can't be stopped. Delete it when it is done.");
          else if (video.media_id) await run("delete_media", { id: video.media_id });
          else throw new OpenAiRefusal(404, "result_missing", "It has no file here, so there is nothing to delete.");
          return answer({ id, object: "video.deleted", deleted: true });
        }
      }
    }
    throw new OpenAiRefusal(404, "not_found", `${method} /${path.join("/")} isn't answered here. In OpenAI's format there is GET /models, POST /images/generations, POST /images/edits and /videos.`);
  } catch (cause) {
    return refused(cause, progress);
  }
}
