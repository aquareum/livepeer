import { SESSION_MODELS, type Generation, type GenerationRequest } from "@livepeer/api-client";
import { generationRequestFrom } from "@livepeer/api-client/generation-request";
import { capabilityOf, clipRulesFor, takenBy, type SessionApp } from "@livepeer/config/session-apps";

/**
 * fal's queue format, put into this instance's own operations and back (`docs/switching-from-fal.md`). Only the
 * words change here: who may do it, what it costs and what is kept are the operations' own.
 */

/** Where fal's own libraries say a request was going, when they are given another address to send it to. */
export const FAL_TARGET_HEADER = "x-fal-target-url";
/** Where an app with a shared key says which of its customers a request is for. fal has no field for it. */
export const CUSTOMER_HEADER = "x-customer-id";
/** The host of fal's queue, the only one of its hosts whose requests are answered here. */
const QUEUE_HOST = "queue.fal.run";

type Fields = Record<string, unknown>;

/** A refusal in fal's shape. `field` names the input at fault, which its libraries read from a 422. */
export class FalRefusal extends Error {
  readonly status: number;
  readonly field: string | null;

  constructor(status: number, message: string, field: string | null = null) {
    super(message);
    this.name = "FalRefusal";
    this.status = status;
    this.field = field;
  }
}

export type FalCall = { do: "submit"; model: string } | { do: "status" | "result" | "cancel"; id: string; model: string };

/** The path of a request to fal's queue: this address's own, or the one its library names in a header, which is read and never called. */
export function falPath(path: string[], target: string | null): string[] {
  if (target === null) return path;
  const url = URL.canParse(target) ? new URL(target) : null;
  if (url?.hostname === "rest.fal.ai") throw new FalRefusal(501, "Files can't be uploaded this way. Pass an https link to the picture instead.");
  if (url?.hostname !== QUEUE_HOST) throw new FalRefusal(501, "Only fal's queue is answered here. Use subscribe or queue.submit instead of run or stream.");
  return url.pathname.split("/").filter(Boolean);
}

/** What a request asks for, by its method and path. Null for something fal's queue doesn't have, or that isn't answered here. */
export function falCall(method: string, path: string[]): FalCall | null {
  const at = path.indexOf("requests");
  if (at === -1) return method === "POST" && path.length > 1 ? { do: "submit", model: path.join("/") } : null;
  const [id, action, ...rest] = path.slice(at + 1);
  if (at < 2 || !id || rest.length > 0) return null;
  const asked = { id, model: path.slice(0, at).join("/") };
  if (method === "GET" && action === undefined) return { do: "result", ...asked };
  if (method === "GET" && action === "status") return { do: "status", ...asked };
  if (method === "PUT" && action === "cancel") return { do: "cancel", ...asked };
  return null;
}

/** One that changes a video isn't here: fal's format names the video by a link, and only one in the library can be measured before it is paid for. */
const MODELS = (Object.entries(SESSION_MODELS) as Array<[SessionApp, (typeof SESSION_MODELS)[SessionApp]]>).filter(([app]) => !clipRulesFor(app));

/** The app behind a fal model's name, among those this instance offers. */
export function appForModel(model: string, offered: ReadonlySet<string>): SessionApp {
  const here = MODELS.filter(([app]) => offered.has(app));
  const found = here.find(([, entry]) => entry.model === model);
  if (found) return found[0];
  const names = here.map(([, entry]) => entry.model);
  throw new FalRefusal(404, `This instance doesn't have ${model}, or this key may not use it. ${names.length > 0 ? `There is: ${names.join(", ")}.` : "There is none of fal's models right now."}`);
}

/** The inputs that decide what comes back, and what it costs. One that can't be kept to is refused, never quietly changed. */
const SHAPING = ["duration", "resolution", "aspect_ratio", "image_size", "num_images", "num_frames", "frames_per_second"] as const;
/** A length is "5", 5 or "5s", by model. */
const plain = (value: unknown): string => (typeof value === "object" ? JSON.stringify(value) : String(value).replace(/^(\d+)s$/, "$1"));
const given = (value: unknown): boolean => value !== undefined && value !== null && value !== "auto";

/** The nearest shape to each of fal's named sizes. Only one that is the same is started; the rest are named in the refusal. */
const ASPECT_OF_SIZE: Readonly<Record<string, GenerationRequest["aspect"]>> = { landscape_16_9: "16:9", landscape_4_3: "16:9", portrait_16_9: "9:16", portrait_4_3: "9:16", square_hd: "1:1", square: "1:1" };

/** What a model's pictures are called in fal's format, by what each is for. */
const picturesOf = (app: SessionApp): Array<{ role: string; field: string }> => {
  const takes = takenBy(app) ?? [];
  return takes.map((role) => ({ role, field: takes.length === 1 ? "image_url" : role === "last_frame" ? "end_image_url" : "first_image_url" }));
};

/** A fal model's input as the input of `create_generation`. */
export function generationInput(app: SessionApp, input: Fields): Fields {
  if (typeof input.prompt !== "string" || !input.prompt.trim()) throw new FalRefusal(422, "Send a prompt.", "prompt");
  const kind = capabilityOf(app).endsWith("-video") ? "video" : "image";
  const seconds = given(input.duration) ? Number(plain(input.duration)) : Number.NaN;
  const pictures: Fields = {};
  for (const { role, field } of picturesOf(app)) {
    const address = input[field];
    if (typeof address !== "string" || !/^https:\/\//.test(address)) throw new FalRefusal(422, `Send ${field} as an https link that anyone can open. A file or a data URI isn't taken here yet.`, field);
    pictures[role] = address;
  }
  const asked: Fields = {
    kind,
    app,
    prompt: input.prompt,
    aspect: typeof input.image_size === "string" ? ASPECT_OF_SIZE[input.image_size] : input.aspect_ratio,
    ...(Number.isFinite(seconds) ? { duration_seconds: seconds } : {}),
    resolution: input.resolution,
    ...pictures,
  };
  const request = generationRequestFrom(kind, app, asked);
  const sent = SESSION_MODELS[app].input(request, () => []);
  for (const field of SHAPING) {
    if (!given(input[field]) || (field in sent && plain(sent[field]) === plain(input[field]))) continue;
    throw new FalRefusal(422, `This model can't be asked for ${field} ${plain(input[field])} here. ${field in sent ? `The nearest is ${plain(sent[field])}.` : "Leave it out."} Nothing was started.`, field);
  }
  return { kind, app, prompt: request.prompt, aspect: request.aspect, duration_seconds: request.duration_seconds, resolution: request.resolution, ...pictures };
}

/** fal asks after a request under the first two parts of its model's name. */
const addresses = (base: string, model: string, id: string) => {
  const at = `${base}/${model.split("/").slice(0, 2).join("/")}/requests/${id}`;
  return { response_url: at, status_url: `${at}/status`, cancel_url: `${at}/cancel` };
};

const ended = ({ state }: Generation): boolean => state === "succeeded" || state === "failed";

/** Where a request has got to. Its place in the queue isn't known, and fal's libraries need a number, so it is always 0. */
export function falStatus(generation: Generation, base: string, model: string): Fields {
  const asked = { request_id: generation.id, ...addresses(base, model, generation.id) };
  if (generation.state === "queued") return { status: "IN_QUEUE", queue_position: 0, ...asked };
  if (!ended(generation)) return { status: "IN_PROGRESS", logs: [], ...asked };
  return { status: "COMPLETED", logs: [], metrics: {}, ...asked, ...(generation.failure ? { error: generation.failure.message, error_type: generation.failure.code } : {}) };
}

/** What was made, as fal's models answer. `origin` is the instance's own address, which the file is on. */
export function falResult(generation: Generation, origin: string): Fields {
  if (generation.state === "failed") throw new FalRefusal(generation.failure?.code === "cancelled" ? 400 : 500, generation.failure?.message ?? "It didn't work.");
  const file = generation.request.kind === "video" ? generation.video : generation.image;
  if (generation.state !== "succeeded") throw new FalRefusal(400, "Request is still in progress");
  if (!file) throw new FalRefusal(404, "What this made isn't here any more.");
  const url = new URL(file, origin).toString();
  return generation.request.kind === "video" ? { video: { url } } : { images: [{ url }], prompt: generation.request.prompt };
}
