"use client";

import { Segmented } from "@livepeer/ui";
import { useState } from "react";

import { CodeBlock } from "./code-block";
import type { DeveloperSurfaces } from "./describe";
import { codeFor, type ApiCall, type CodeLanguage } from "./request-code";

const LANGUAGES: ReadonlyArray<{ value: CodeLanguage; label: string }> = [
  { value: "curl", label: "cURL" },
  { value: "typescript", label: "TypeScript" },
  { value: "python", label: "Python" },
];

/** A call in the language of the reader's choice. */
export function CallCode({ call, origin }: { call: ApiCall; origin: string }) {
  const [language, setLanguage] = useState<CodeLanguage>("curl");
  return (
    <div>
      <Segmented label="Code language" size="sm" options={LANGUAGES} value={language} onValueChange={setLanguage} className="mb-3" />
      <CodeBlock code={codeFor(language, call, { origin })} />
    </div>
  );
}

export interface UseAKeyProps {
  origin: string;
  instanceName: string;
  surfaces: DeveloperSurfaces;
  /** A call that works here. Null when nothing that answers a single request is offered, and then the list of what is. */
  call: ApiCall | null;
  /** The key to write in, right after it is made. */
  secret?: string | null;
}

/** How to call the instance with a key: from code, or by connecting an agent. Each is there while the instance serves it. */
export function UseAKey({ origin, instanceName, surfaces, call, secret = null }: UseAKeyProps) {
  const ways: ReadonlyArray<{ value: CodeLanguage | "agent"; label: string }> = [...(surfaces.api && call ? LANGUAGES : []), ...(surfaces.api && !call ? [{ value: "curl" as const, label: "cURL" }] : []), ...(surfaces.mcp ? [{ value: "agent" as const, label: "Agent (MCP)" }] : [])];
  const [way, setWay] = useState(ways[0]?.value ?? "curl");
  const slug = instanceName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const server = `${origin}/api/mcp`;
  return (
    <>
      {ways.length > 1 ? <Segmented label="How to use the key" size="sm" options={ways} value={way} onValueChange={setWay} className="mb-3 max-w-full overflow-x-auto" /> : null}
      {way === "agent" ? (
        <div className="flex flex-col gap-3">
          <CodeBlock label="Claude Code" code={`claude mcp add --transport http ${slug} ${server} \\\n  --header "Authorization: Bearer ${secret ?? "$API_KEY"}"`} />
          <CodeBlock label="Any MCP client (JSON)" code={JSON.stringify({ mcpServers: { [slug]: { type: "http", url: server, headers: { Authorization: `Bearer ${secret ?? "YOUR_API_KEY"}` } } } }, null, 2)} />
        </div>
      ) : (
        <CodeBlock code={call ? codeFor(way, call, { origin, secret }) : `curl ${origin}/api/v1/offerings \\\n  -H "Authorization: Bearer ${secret ?? "$API_KEY"}"`} />
      )}
    </>
  );
}
