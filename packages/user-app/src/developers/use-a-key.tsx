"use client";

import { Segmented } from "@livepeer/ui";
import { useState } from "react";

import { CodeBlock } from "./code-block";
import { codeFor, speaksOpenAi, type ApiCall, type CodeLanguage } from "./request-code";

export const LANGUAGES: ReadonlyArray<{ value: CodeLanguage; label: string }> = [
  { value: "curl", label: "cURL" },
  { value: "typescript", label: "TypeScript" },
  { value: "python", label: "Python" },
];

const WITH_OPENAI: typeof LANGUAGES = [...LANGUAGES, { value: "openai", label: "OpenAI apps" }];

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
  /** A call that works here. Null when nothing that answers a single request is offered, and then the list of what is. */
  call: ApiCall | null;
  /** The model it runs, by the name a key is held to. */
  model?: string | null;
  /** The key to write in, right after it is made. */
  secret?: string | null;
  onCopied?: () => void;
}

/** How to call the instance with a key from code. Agents don't need one, and have a page of their own. */
export function UseAKey({ origin, call, secret = null, onCopied }: UseAKeyProps) {
  const [way, setWay] = useState<CodeLanguage>("curl");
  return (
    <>
      {call ? <Segmented label="How to use the key" size="sm" options={speaksOpenAi(call) ? WITH_OPENAI : LANGUAGES} value={way} onValueChange={setWay} className="mb-3 max-w-full overflow-x-auto" /> : null}
      <CodeBlock onCopied={onCopied} {...(way === "openai" ? { fold: "code" as const } : {})} code={call ? codeFor(way, call, { origin, secret }) : `curl ${origin}/api/v1/offerings \\\n  -H "Authorization: Bearer ${secret ?? "$API_KEY"}"`} />
      {way === "openai" ? <p className="mt-3 text-caption text-muted-foreground">An app or library that already works with OpenAI makes pictures and video here with these two settings and a model’s name.</p> : null}
    </>
  );
}
