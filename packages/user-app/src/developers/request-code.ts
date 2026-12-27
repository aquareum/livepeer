/** How a call is written out for someone to copy. */
export type CodeLanguage = "curl" | "typescript" | "python" | "openai";

export interface ApiCall {
  /** The address under the instance's own, such as "/api/v1/run". */
  path: string;
  body: Record<string, unknown>;
  /** Where the answer is asked for again until it is ready, for a call that only starts the work. */
  follow?: string;
}

export interface CodeOptions {
  origin: string;
  /** The key to write in, right after it is made. Otherwise the code reads it from the environment. */
  secret?: string | null;
}

/** A value as Python writes it: JSON but for True, False and None. */
export function pythonLiteral(value: unknown, indent = 0): string {
  const pad = " ".repeat(indent + 4);
  const end = " ".repeat(indent);
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (Array.isArray(value)) return value.length === 0 ? "[]" : `[\n${value.map((entry) => `${pad}${pythonLiteral(entry, indent + 4)},\n`).join("")}${end}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length === 0 ? "{}" : `{\n${entries.map(([key, entry]) => `${pad}${JSON.stringify(key)}: ${pythonLiteral(entry, indent + 4)},\n`).join("")}${end}}`;
  }
  return JSON.stringify(value);
}

/** Text inside single quotes in a shell, where a quote of its own has to close and reopen them. */
const shellQuoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

function curl({ path, body, follow }: ApiCall, { origin, secret }: CodeOptions): string {
  const auth = `-H "Authorization: Bearer ${secret ?? "$API_KEY"}"`;
  const call = `curl ${origin}${path} \\\n  ${auth} \\\n  -H "Content-Type: application/json" \\\n  -d ${shellQuoted(JSON.stringify(body, null, 2))}`;
  return follow ? `${call}\n\n# That answers with an id. Ask for it until its state is "succeeded":\n# curl ${origin}${follow}/ID ${auth}` : call;
}

function typescript({ path, body, follow }: ApiCall, { origin, secret }: CodeOptions): string {
  const key = secret ? `"Bearer ${secret}"` : "`Bearer ${process.env.API_KEY}`";
  const json = JSON.stringify(body, null, 2).replaceAll("\n", "\n  ");
  return [
    `const headers = { Authorization: ${key}, "Content-Type": "application/json" };`,
    `const response = await fetch("${origin}${path}", {\n  method: "POST",\n  headers,\n  body: JSON.stringify(${json}),\n});`,
    follow ? "let result = await response.json();" : "const result = await response.json();",
    ...(follow ? [`while (result.state === "queued" || result.state === "running") {\n  await new Promise((resolve) => setTimeout(resolve, 2000));\n  result = await (await fetch(\`${origin}${follow}/\${result.id}\`, { headers })).json();\n}`] : []),
  ].join("\n");
}

function python({ path, body, follow }: ApiCall, { origin, secret }: CodeOptions): string {
  const key = secret ? `"Bearer ${secret}"` : `f"Bearer {os.environ['API_KEY']}"`;
  const imports = [...(secret ? [] : ["os"]), ...(follow ? ["time"] : []), "requests"].map((name) => `import ${name}`).join("\n");
  return [
    `${imports}\n`,
    `headers = {"Authorization": ${key}}`,
    `result = requests.post(\n    "${origin}${path}",\n    headers=headers,\n    json=${pythonLiteral(body, 4)},\n).json()`,
    ...(follow ? [`while result["state"] in ("queued", "running"):\n    time.sleep(2)\n    result = requests.get(f"${origin}${follow}/{result['id']}", headers=headers).json()`] : []),
  ].join("\n");
}

/** For an app that already works with OpenAI: the two settings its libraries read by themselves, and a model to name. */
const openai = ({ body }: ApiCall, { origin, secret }: CodeOptions): string => `OPENAI_BASE_URL=${origin}/api/v1\nOPENAI_API_KEY=${secret ?? "your-key"}\n\n# Then use a model from here, such as:\n# ${String(body.app)}`;

/** Whether an app that works with OpenAI can make this call: one for a picture or a video, which this instance asks in its own words. */
export const speaksOpenAi = ({ follow }: ApiCall): boolean => follow !== undefined;

const WRITERS: Record<CodeLanguage, (call: ApiCall, options: CodeOptions) => string> = { curl, typescript, python, openai };

export const codeFor = (language: CodeLanguage, call: ApiCall, options: CodeOptions): string => WRITERS[language](call, options);
