import { CUSTOMER_ID, isSharedAccount, sessionSettings, type Generation, type GenerationRequest, type ModelSettings, type Offering, type Quote } from "@livepeer/api-client";
import { inputsOf } from "@livepeer/api-client/generation-inputs";
import { modelName } from "@livepeer/api-client/makes";
import { capabilityOf, isSessionApp, studioRank } from "@livepeer/config/session-apps";

/**
 * OpenAI's format for models, pictures and video, put into this instance's own operations and back
 * (`docs/openai-format.md`). Only the words change here: who may do it, what it costs and what is kept are the
 * operations' own.
 */

export type Fields = Record<string, unknown>;

/** A refusal in OpenAI's shape. `param` names the input at fault. */
export class OpenAiRefusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly param: string | null;

  constructor(status: number, code: string, message: string, param: string | null = null) {
    super(message);
    this.name = "OpenAiRefusal";
    this.status = status;
    this.code = code;
    this.param = param;
  }
}

const invalid = (param: string, message: string): OpenAiRefusal => new OpenAiRefusal(400, "invalid_value", `${message} Nothing was started.`, param);

/** What a caller sees go wrong, by the kinds OpenAI has. */
export function errorType(status: number): string {
  if (status === 401) return "authentication_error";
  if (status === 403) return "permission_error";
  if (status === 429) return "rate_limit_error";
  return status >= 500 || status === 424 ? "server_error" : "invalid_request_error";
}

/** The models that can be asked for this way, by the capability each serves. */
const SERVES: Readonly<Record<string, "image" | "video">> = { "text-to-image": "image", "image-edit": "image", "text-to-video": "video", "image-to-video": "video" };

export interface FormatModel {
  /** Its name here is its name everywhere else on the instance. */
  id: string;
  name: string;
  kind: "image" | "video";
  /** What its picture is for, when it works from one. */
  picture: "source" | "first_frame" | null;
  settings: ModelSettings;
}

/** The models on offer that this format can ask for. `usual` is what the studio offers, for one that doesn't say. */
export function formatModels(offerings: ReadonlyArray<Pick<Offering, "app">>, usual: ModelSettings): FormatModel[] {
  return [...new Set(offerings.map(({ app }) => app))]
    .flatMap((app): FormatModel[] => {
      const kind = SERVES[capabilityOf(app)];
      if (!kind) return [];
      const takes = inputsOf(app);
      // This format sends one picture, so a model that needs two can't be asked for in it.
      if (takes.last_frame === "needed") return [];
      const picture = takes.source === "image" ? ("source" as const) : takes.first_frame ? ("first_frame" as const) : null;
      const settings = isSessionApp(app) ? sessionSettings(app) : { seconds: kind === "video" ? usual.seconds : [], resolutions: kind === "video" ? usual.resolutions : [], aspects: usual.aspects };
      return [{ id: app, name: modelName(app), kind, picture, settings }];
    })
    .sort((a, b) => studioRank(a.id) - studioRank(b.id) || 0);
}

const PATH = { image: "images/generations", source: "images/edits", video: "videos" } as const;
const endpointOf = ({ kind, picture }: FormatModel): string => (kind === "video" ? PATH.video : picture ? PATH.source : PATH.image);
const names = (models: ReadonlyArray<FormatModel>): string => models.map(({ id }) => id).join(", ");

/** The same model in its other form: one from words and one from a picture are two names on the network. */
const family = ({ id, name }: FormatModel): string => (isSessionApp(id) ? name : "");

/**
 * What makes a video when a request names no model. The studio starts on the best model, which costs several times as
 * much and doesn't make every size, so an app that was written without naming one keeps the price and sizes it had.
 */
const UNNAMED_VIDEO: ReadonlySet<string> = new Set(["storyboard/fal-grok-imagine-lite-t2v", "storyboard/fal-grok-imagine-lite-i2v"]);

/** The model a request is for. With none named, the usual one for the work, or else the first this instance has. */
export function modelFor(id: unknown, kind: FormatModel["kind"], hasPicture: boolean, models: ReadonlyArray<FormatModel>): FormatModel {
  const able = models.filter((model) => model.kind === kind);
  const fits = able.filter((model) => (model.picture !== null) === hasPicture);
  const made = kind === "video" ? "video" : "pictures";
  if (id === undefined || id === null || id === "") {
    const usual = fits.find((model) => UNNAMED_VIDEO.has(model.id)) ?? fits[0];
    if (usual) return usual;
    throw new OpenAiRefusal(503, "not_available", `Nothing here makes ${made}${hasPicture ? " from a picture" : ""} right now.`, "model");
  }
  const found = models.find((model) => model.id === id);
  if (!found) throw new OpenAiRefusal(404, "model_not_found", `This instance has no model called ${String(id)}, or this key may not use it. ${fits.length > 0 ? `For ${made}${hasPicture ? " from a picture" : ""} there is: ${names(fits)}.` : `There is none for this right now.`} GET /models lists them all.`, "model");
  if (found.kind !== kind) throw invalid("model", `${found.id} ${found.kind === "video" ? "makes video" : "makes pictures"}. Send it to /${endpointOf(found)}.`);
  if (fits.includes(found)) return found;
  const other = fits.find((model) => family(model) === family(found));
  if (other) return other;
  const instead = fits.length > 0 ? ` These do: ${names(fits)}.` : "";
  if (hasPicture) throw invalid("model", `${found.id} doesn't work from a picture.${instead}`);
  throw kind === "video" ? invalid("input_reference", `${found.id} needs the picture to start from. Send it as input_reference.`) : invalid("model", `${found.id} changes a picture. Send it to /${PATH.source}.`);
}

/**
 * Who a request is for: `user`, OpenAI's own field for the app's customer. Only a shared key has customers, so it is
 * passed over with any other, and so is one that isn't an id, since apps written for OpenAI may send anything in it.
 */
export const customerOf = ({ user }: Fields, accountId: string | undefined): string | null => (isSharedAccount(accountId ?? "") && typeof user === "string" && CUSTOMER_ID.test(user) ? user : null);

/** Settings of OpenAI's that change nothing about what is made here or its cost, so they are taken and not used. */
const UNUSED = ["user", "metadata", "quality", "style", "moderation", "output_format", "output_compression", "partial_images", "input_fidelity", "safety_identifier"];
const TAKEN = {
  image: new Set(["model", "prompt", "size", "aspect_ratio", "n", "response_format", "background", "stream", "image", "images", "mask", ...UNUSED]),
  video: new Set(["model", "prompt", "size", "aspect_ratio", "resolution", "seconds", "duration", "input_reference", ...UNUSED]),
};
const SAY_TAKEN = { image: "model, prompt, size, aspect_ratio, response_format and, for an edit, image", video: "model, prompt, seconds, size, resolution, aspect_ratio and input_reference" };

const given = (value: unknown): boolean => value !== undefined && value !== null && value !== "" && value !== "auto";

/** A setting nobody here knows is refused rather than dropped, since it may be why the request was made. */
function check(fields: Fields, kind: "image" | "video"): string {
  const unknown = Object.keys(fields).find((field) => !TAKEN[kind].has(field) && given(fields[field]));
  if (unknown) throw new OpenAiRefusal(400, "unknown_parameter", `${unknown} isn't taken here. Send ${SAY_TAKEN[kind]}. Nothing was started.`, unknown);
  if (typeof fields.prompt !== "string" || !fields.prompt.trim()) throw new OpenAiRefusal(400, "missing_required_parameter", "Send a prompt.", "prompt");
  return fields.prompt;
}

const ASPECTS: ReadonlyArray<GenerationRequest["aspect"]> = ["16:9", "9:16", "1:1"];
const aspectGiven = (value: unknown): GenerationRequest["aspect"] => {
  const found = ASPECTS.find((aspect) => aspect === value);
  if (!found) throw invalid("aspect_ratio", `aspect_ratio is one of ${ASPECTS.join(", ")}.`);
  return found;
};

function pixels(size: unknown): [number, number] {
  const [, width, height] = /^(\d{2,5})x(\d{2,5})$/i.exec(String(size)) ?? [];
  if (!width || !height) throw invalid("size", "Write size as width x height, such as 1280x720.");
  return [Number(width), Number(height)];
}

/** What a picture asked for in OpenAI's format is, as `create_generation`'s input. `picture` is the one it changes. */
export function pictureInput(fields: Fields, picture: string | null, models: ReadonlyArray<FormatModel>): Fields {
  const prompt = check(fields, "image");
  if (given(fields.n) && Number(fields.n) !== 1) throw invalid("n", "One picture is made at a time. Leave out n and send a request for each.");
  if (fields.stream === true || fields.stream === "true") throw invalid("stream", "A picture can't be streamed here. Leave out stream.");
  if (fields.background === "transparent") throw invalid("background", "A clear background can't be promised here. Leave out background.");
  if (given(fields.mask)) throw invalid("mask", "A mask isn't taken here. Say in the prompt what to change and what to leave.");
  if (given(fields.response_format) && fields.response_format !== "url" && fields.response_format !== "b64_json") throw invalid("response_format", "response_format is url or b64_json.");
  const model = modelFor(fields.model, "image", picture !== null, models);
  return { kind: "image", app: model.id, prompt, aspect: given(fields.aspect_ratio) ? aspectGiven(fields.aspect_ratio) : pictureShape(fields.size), ...(picture ? { source: picture } : {}) };
}

/** OpenAI's sizes for a picture are square, wide and tall. Each is the shape of that kind there is here. */
function pictureShape(size: unknown): GenerationRequest["aspect"] {
  if (!given(size)) return "1:1";
  const [width, height] = pixels(size);
  return width === height ? "1:1" : width > height ? "16:9" : "9:16";
}

const SIZES = [
  { size: "854x480", aspect: "16:9", resolution: "480p" },
  { size: "480x854", aspect: "9:16", resolution: "480p" },
  { size: "480x480", aspect: "1:1", resolution: "480p" },
  { size: "1280x720", aspect: "16:9", resolution: "720p" },
  { size: "720x1280", aspect: "9:16", resolution: "720p" },
  { size: "720x720", aspect: "1:1", resolution: "720p" },
  { size: "1920x1080", aspect: "16:9", resolution: "1080p" },
  { size: "1080x1920", aspect: "9:16", resolution: "1080p" },
  { size: "1080x1080", aspect: "1:1", resolution: "1080p" },
] as const;

const sizesOf = ({ settings, kind }: FormatModel) => (kind === "video" ? SIZES.filter(({ aspect, resolution }) => settings.resolutions.includes(resolution) && (settings.aspects.length === 0 || settings.aspects.includes(aspect))) : []);

/** Lengths in words: "1 to 15", or "5 or 10". */
const lengths = (seconds: number[]): string => (seconds.length > 2 && seconds.every((length, index) => index === 0 || length === (seconds[index - 1] ?? 0) + 1) ? `${seconds[0]} to ${seconds.at(-1)}` : seconds.join(" or "));

/**
 * What a video asked for in OpenAI's format is, as `create_generation`'s input. Length and resolution decide what is
 * paid for, so one the model can't keep to is refused with what it can, and never changed.
 */
export function videoInput(fields: Fields, picture: string | null, models: ReadonlyArray<FormatModel>): Fields {
  const prompt = check(fields, "video");
  const model = modelFor(fields.model, "video", picture !== null, models);
  const { settings } = model;

  const lengthField = given(fields.seconds) ? "seconds" : "duration";
  const asked = fields[lengthField];
  const seconds = given(asked) ? Number(String(asked).replace(/s$/, "")) : settings.seconds.includes(5) ? 5 : settings.seconds[0];
  if (seconds === undefined || !settings.seconds.includes(seconds)) throw invalid(lengthField, `${model.id} makes video of ${lengths(settings.seconds)} seconds, not ${String(asked)}.`);

  const sizes = sizesOf(model);
  let aspect: GenerationRequest["aspect"] = "16:9";
  let resolution: GenerationRequest["resolution"] = settings.resolutions[0] ?? "720p";
  if (given(fields.size)) {
    const [width, height] = pixels(fields.size);
    const found = sizes.find(({ size }) => size === `${width}x${height}`);
    if (!found) throw invalid("size", `${model.id} makes video at ${sizes.map(({ size }) => size).join(", ")}, not ${width}x${height}.`);
    ({ aspect, resolution } = found);
  }
  if (given(fields.resolution)) {
    const found = settings.resolutions.find((entry) => entry === fields.resolution);
    if (!found) throw invalid("resolution", `${model.id} makes video at ${settings.resolutions.join(", ")}, not ${String(fields.resolution)}.`);
    resolution = found;
  }
  if (given(fields.aspect_ratio)) aspect = aspectGiven(fields.aspect_ratio);
  if (model.settings.aspects.length > 0 && !model.settings.aspects.includes(aspect)) throw invalid("aspect_ratio", `${model.id} makes ${model.settings.aspects.join(" and ")}.`);
  return { kind: "video", app: model.id, prompt, aspect, resolution, duration_seconds: seconds, ...(picture ? { [model.picture ?? "first_frame"]: picture } : {}) };
}

/** A picture sent with a request: an address or library id to pass on, or a file to put in the library first. */
export type SentPicture = { reference: string } | { bytes: Uint8Array; contentType: string; name: string };

const DATA_URI = /^data:([\w.+-]+\/[\w.+-]+)?;base64,([\s\S]+)$/;

/** Reads a picture in any of the ways OpenAI's format writes one. Null when there is none. */
export async function sentPicture(value: unknown, param: string): Promise<SentPicture | null> {
  if (Array.isArray(value)) {
    if (value.length > 1) throw invalid(param, "One picture is taken. Remove the others.");
    return sentPicture(value[0], param);
  }
  if (!given(value)) return null;
  if (value instanceof File) return { bytes: new Uint8Array(await value.arrayBuffer()), contentType: value.type || "image/png", name: value.name };
  if (typeof value === "object") {
    const { image_url: address, file_id: id } = value as Fields;
    return sentPicture(typeof address === "object" && address !== null ? (address as Fields).url : (address ?? id ?? "?"), param);
  }
  const text = String(value);
  const data = DATA_URI.exec(text);
  if (data?.[2]) return { bytes: new Uint8Array(Buffer.from(data[2], "base64")), contentType: data[1] ?? "image/png", name: "Picture" };
  if (/^https:\/\//.test(text) || /^[\w-]+$/.test(text)) return { reference: text };
  throw invalid(param, "Send the picture as a file, a data: address, an https link anyone can open, or an id from the library.");
}

/** A form's fields as JSON would have them: `image[]` is a list and `input_reference[image_url]` an object. */
export function fieldsOfForm(form: FormData): Fields {
  const fields: Fields = {};
  for (const [name, value] of form.entries()) {
    const [, base = name, inner] = /^([\w-]+)\[([\w-]*)\]$/.exec(name) ?? [];
    const held = fields[base];
    if (inner === undefined && held === undefined) fields[base] = value;
    else if (inner) fields[base] = { ...(typeof held === "object" && held !== null && !Array.isArray(held) ? held : {}), [inner]: value };
    else fields[base] = [...(Array.isArray(held) ? held : held === undefined ? [] : [held]), value];
  }
  return fields;
}

/** An amount as this format gives it: credits, and dollars where the instance speaks in them. */
const costOf = ({ credits_charged: credits, credits_final: final, charged_usd: usd }: Generation & { charged_usd?: string | null }): Fields => ({ credits, ...(usd === undefined ? {} : { usd }), final });

/** When it was made, in whole seconds. */
const at = (time: string): number => Math.floor(Date.parse(time) / 1000);

const STATUS: Readonly<Record<Generation["state"], string>> = { queued: "queued", running: "in_progress", succeeded: "completed", failed: "failed" };

/** A video job as OpenAI has one. `cost` and `url` are this instance's own additions. */
export function videoObject(generation: Generation, origin: string): Fields {
  const { request, state, failure } = generation;
  // A shot that starts from a picture has the picture's shape, which isn't known here.
  const size = request.first_frame ? null : SIZES.find(({ aspect, resolution }) => aspect === request.aspect && resolution === request.resolution)?.size;
  return {
    id: generation.id,
    object: "video",
    model: request.app,
    status: STATUS[state],
    progress: state === "succeeded" ? 100 : Math.round((generation.progress ?? 0) * 100),
    created_at: at(generation.created_at),
    completed_at: null,
    expires_at: null,
    prompt: request.prompt,
    seconds: String(request.duration_seconds ?? ""),
    size: size ?? null,
    remixed_from_video_id: null,
    error: failure ? { code: failure.code, message: failure.message } : null,
    url: generation.video ? new URL(generation.video, origin).toString() : null,
    cost: costOf(generation),
  };
}

/** What a finished picture is answered with. Both ways of reading it are given unless one is asked for. */
export function pictureObject(generation: Generation, origin: string, file: { bytes: Uint8Array; contentType: string } | null, wanted: unknown): Fields {
  const { request } = generation;
  const url = generation.image ? new URL(generation.image, origin).toString() : null;
  const encoded = file && wanted !== "url" ? { b64_json: Buffer.from(file.bytes).toString("base64") } : {};
  return {
    id: generation.id,
    created: at(generation.created_at),
    model: request.app,
    data: [{ ...encoded, ...(url && (wanted !== "b64_json" || !file) ? { url } : {}) }],
    ...(file ? { output_format: file.contentType.replace(/^image\//, "") } : {}),
    ...(request.source ? {} : { aspect_ratio: request.aspect }),
    cost: costOf(generation),
  };
}

/** What a model is quoted for in the list: the length, shape and resolution a request gets when it names none. */
export const quotedFor = ({ kind, settings }: FormatModel): { seconds: number; resolution: string } | null => (kind === "video" ? { seconds: settings.seconds.includes(5) ? 5 : (settings.seconds[0] ?? 5), resolution: settings.resolutions[0] ?? "720p" } : null);

/** A model as OpenAI lists one, with what someone needs to choose it and ask for it right the first time. */
export function modelObject(model: FormatModel, quote: Quote & { usd?: string | null }, owner: string): Fields {
  const { settings } = model;
  return {
    id: model.id,
    object: "model",
    created: 0,
    owned_by: owner,
    name: model.name,
    endpoint: `/${endpointOf(model)}`,
    architecture: { input_modalities: model.picture ? ["text", "image"] : ["text"], output_modalities: [model.kind] },
    supported_aspect_ratios: settings.aspects,
    ...(model.kind === "video" ? { supported_seconds: settings.seconds.map(String), supported_resolutions: settings.resolutions, supported_sizes: sizesOf(model).map(({ size }) => size) } : {}),
    price: { credits: quote.credits, ...(quote.usd === undefined ? {} : { usd: quote.usd }), approximate: quote.approximate, ...(quotedFor(model) ? { for: quotedFor(model) } : {}) },
  };
}
