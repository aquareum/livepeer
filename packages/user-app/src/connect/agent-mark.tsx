import { ClaudeCodeMark, ClaudeMark, CodexMark, GrokMark, OpenAiMark, VsCodeMark } from "@livepeer/ui";
import { Plug, type LucideIcon } from "lucide-react";
import type { ComponentType, SVGProps } from "react";

/** By the name an agent goes by, which is also what most of them call themselves when they connect. */
const MARKS: Readonly<Record<string, ComponentType<SVGProps<SVGSVGElement>> | LucideIcon>> = {
  "claude code": ClaudeCodeMark,
  claude: ClaudeMark,
  "grok build": GrokMark,
  codex: CodexMark,
  chatgpt: OpenAiMark,
  "vs code": VsCodeMark,
  "visual studio code": VsCodeMark,
};

/** An agent's own mark, or a plug for one that isn't known here. */
export function AgentMark({ name, className }: { name: string; className?: string }) {
  // Claude Code adds the name it lists an instance under: "Claude Code (acme)".
  const Mark = MARKS[name.toLowerCase().replace(/\s*\([^()]*\)$/, "")] ?? Plug;
  return <Mark aria-hidden className={className} />;
}
