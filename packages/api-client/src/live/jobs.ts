import { EngineError, type EngineConfig } from "./engine";

/** One turn in a chat completion payload, OpenAI shaped. */
export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

/** The body POSTed to `POST /v1/jobs` for an immediate chat completion. */
export interface ChatJobRequest {
  app: string;
  path: "/v1/chat/completions";
  method: "POST";
  mode: "immediate";
  payload: {
    messages: ChatTurn[];
    max_tokens?: number;
    temperature?: number;
    stream: false;
    /** Qwen-style runners default to thinking; turn it off so `content` is filled. */
    chat_template_kwargs?: { enable_thinking: boolean };
    /** Offered when a picture runner is ready, so the model can ask for one. */
    tools?: ReadonlyArray<{
      type: "function";
      function: { name: string; description: string; parameters: Record<string, unknown> };
    }>;
    tool_choice?: "auto";
  };
  timeout_s: number;
  operation_ref?: string;
}

/** What the runner sends back (OpenAI chat-completion shaped). */
export interface ChatCompletion {
  id?: string;
  choices: Array<{
    message: {
      role: "assistant";
      content: string | null;
      reasoning?: string | null;
      reasoning_content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/** Prefer the assistant's spoken content; fall back to reasoning when content is null. */
export function assistantText(completion: ChatCompletion): string {
  const message = completion.choices[0]?.message;
  if (!message) return "";
  return message.content ?? message.reasoning_content ?? message.reasoning ?? "";
}

/**
 * The picture tool, in the OpenAI tools shape. One prompt, no size: the runner that is live draws
 * 512×512 and rejects other sizes after taking payment.
 */
export const GENERATE_IMAGE_TOOL = {
  type: "function" as const,
  function: {
    name: "generate_image",
    description:
      "Generate an image from a text prompt. Call this whenever the user asks you to draw, paint, render, illustrate, sketch, or create a picture or photo. Write a vivid, specific prompt.",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "A detailed description of the image to generate" },
      },
      required: ["prompt"],
    },
  },
};

/** Prompts from `generate_image` tool calls, at most two, as ChatLPT caps a turn. */
export function imagePrompts(completion: ChatCompletion): string[] {
  const calls = completion.choices[0]?.message.tool_calls ?? [];
  const prompts: string[] = [];
  for (const call of calls) {
    if (call.function?.name !== GENERATE_IMAGE_TOOL.function.name) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(call.function.arguments ?? "");
    } catch {
      continue;
    }
    const prompt = typeof parsed === "object" && parsed !== null && "prompt" in parsed ? parsed.prompt : null;
    if (typeof prompt !== "string" || !prompt.trim()) continue;
    prompts.push(prompt.trim());
    if (prompts.length === 2) break;
  }
  return prompts;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The first PNG in an OpenAI images response, or null when the body is not one. */
export function pngFromImagesResponse(body: unknown): { bytes: Uint8Array; width: number; height: number } | null {
  if (typeof body !== "object" || body === null || !("data" in body) || !Array.isArray(body.data)) return null;
  const first = body.data[0];
  const encoded = typeof first === "object" && first !== null && "b64_json" in first ? first.b64_json : null;
  if (typeof encoded !== "string" || !encoded) return null;
  const bytes = Buffer.from(encoded, "base64");
  const png = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte) && bytes.subarray(12, 16).toString() === "IHDR";
  if (!png || bytes.length < 24) return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0) return null;
  return { bytes, width, height };
}

/** One immediate picture on an `openai.images.v1` runner. The size is fixed at 512×512. */
export async function runImageJob(
  config: EngineConfig,
  request: { app: string; model: string; prompt: string; operationRef: string },
): Promise<{ bytes: Uint8Array; width: number; height: number; jobId: string | null }> {
  const posted = await postJob(config, {
    app: request.app,
    path: "/v1/images/generations",
    method: "POST",
    mode: "immediate",
    timeout_s: 90,
    operation_ref: request.operationRef,
    payload: { model: request.model, prompt: request.prompt, n: 1, size: "512x512" },
  }, 90);
  const image = pngFromImagesResponse(posted.json);
  if (!image) {
    throw new EngineError(502, "the image app returned no PNG");
  }
  return { ...image, jobId: posted.jobId };
}

/** The result of a successful immediate chat job: the completion and the network's job id. */
export interface ChatJobResult {
  completion: ChatCompletion;
  jobId: string | null;
}

/**
 * Run an immediate chat-completion job on the Livepeer network.
 *
 * POSTs to `{engine.url}/v1/jobs` with the builder's bearer token, the app that serves the model, the
 * OpenAI-shaped messages and `mode: "immediate"`. Returns the runner's response and the `Livepeer-Job-Id`
 * header the engine sets.
 */
export async function runChatJob(
  config: EngineConfig,
  request: ChatJobRequest,
): Promise<ChatJobResult> {
  const posted = await postJob(config, request, request.timeout_s);
  return { completion: posted.json as ChatCompletion, jobId: posted.jobId };
}

async function postJob(
  config: EngineConfig,
  body: unknown,
  timeoutS: number,
): Promise<{ json: unknown; jobId: string | null }> {
  const response = await fetch(new URL("/v1/jobs", config.url), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutS * 1000 + 5_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new EngineError(response.status, `Engine answered ${response.status} for POST /v1/jobs: ${text}`);
  }
  return {
    json: await response.json(),
    jobId: response.headers.get("Livepeer-Job-Id") ?? response.headers.get("livepeer-job-id"),
  };
}
