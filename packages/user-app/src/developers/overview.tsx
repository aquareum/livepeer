"use client";

import { sessionAppsServing } from "@livepeer/config/session-apps";
import { Button, Card, RollingNumber } from "@livepeer/ui";
import { KeyRound } from "lucide-react";

import { useAppAvailable } from "../shell/app-available";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { useApiViewBase } from "./api-view";
import { CodeBlock } from "./code-block";
import type { DeveloperSurfaces } from "./developers-layout";

/**
 * The model the sample asks for a video with: the first that stands in for text-to-video, which is the one the
 * chat agent uses too. The capability itself has no runner whose way of being asked for a video is known, so a
 * request naming it is refused (docs/generation.md, section 17).
 */
const SAMPLE_VIDEO_APP = sessionAppsServing("text-to-video")[0] ?? "text-to-video";

/** What a visitor to an instance with no app can do before they have an account. */
export function OverviewActions({ signInHref }: { signInHref: string }) {
  const Link = useLink();
  const base = useApiViewBase();
  return (
    <>
      <Button asChild variant="primary"><a href={signInHref}>Sign in</a></Button>
      <Button asChild><Link href={`${base}/models`}>Browse models and services</Link></Button>
    </>
  );
}

/**
 * How to start: a key, then the API calls and the MCP setup, each shown only while the instance serves it.
 * With no app this page is the front door, so a signed-in person also sees what they have to spend.
 */
export function DevelopersOverview({ origin, instanceName, surfaces, signedIn = false }: { origin: string; instanceName: string; surfaces: DeveloperSurfaces; signedIn?: boolean }) {
  const Link = useLink();
  const app = useAppAvailable();
  const { credits } = useCredits();
  const { ownerPays } = useMoney();
  const base = useApiViewBase();
  const slug = instanceName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <div className="flex flex-col gap-8">
      {!app && signedIn && base === "/developers" ? (
        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4">
          <p className="text-body font-semibold"><span className="font-mono"><RollingNumber value={credits} /></span> credits</p>
          <Link href="/settings/usage" className="text-body text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground">See what you’ve used</Link>
        </Card>
      ) : null}
      <Card className="p-5">
        <ol className="flex flex-col gap-6">
          <li>
            <h2 className="text-body font-semibold">1. Make a key</h2>
            <p className="mt-1 text-body text-muted-foreground">{`A key acts as you: it spends your ${ownerPays ? "budget" : "credits"}${app ? " and sees your library" : ""}.`}</p>
            <Button asChild className="mt-3"><Link href={`${base}/keys`}><KeyRound />Manage keys</Link></Button>
          </li>
          {surfaces.api ? (
            <>
              <li>
                <h2 className="text-body font-semibold">2. See what the network offers</h2>
                <p className="mt-1 text-body text-muted-foreground">Models and services are discovered, not fixed. List them before you run one. The API calls each one a capability.</p>
                <CodeBlock className="mt-3" label="List models and services" code={`curl ${origin}/api/v1/offerings \\\n  -H "Authorization: Bearer $API_KEY"`} />
              </li>
              <li>
                <h2 className="text-body font-semibold">3. Generate a video</h2>
                <CodeBlock
                  className="mt-3"
                  label="Create a generation"
                  code={`curl ${origin}/api/v1/generations \\\n  -H "Authorization: Bearer $API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"kind":"video","app":"${SAMPLE_VIDEO_APP}","prompt":"A slow push along a harbour at first light","aspect":"16:9","duration_seconds":5,"resolution":"720p"}'`}
                />
              </li>
            </>
          ) : (
            <li>
              <h2 className="text-body font-semibold">2. Connect your agent</h2>
              <p className="mt-1 text-body text-muted-foreground">This instance is reached through its MCP server. Add it to your agent with the key, below.</p>
            </li>
          )}
        </ol>
      </Card>

      {surfaces.mcp ? (
        <section>
          <h2 className="text-body font-semibold">Connect an agent over MCP</h2>
          <p className="mb-3 mt-1 max-w-[64ch] text-body text-muted-foreground">
            The MCP server exposes the same functions as tools: generate, check a job, search the library, ask about a video. Point any MCP client at it with your key.
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <CodeBlock label="Claude Code" code={`claude mcp add --transport http ${slug} ${origin}/api/mcp \\\n  --header "Authorization: Bearer $API_KEY"`} />
            <CodeBlock label="Any MCP client (JSON)" code={JSON.stringify({ mcpServers: { [slug]: { type: "http", url: `${origin}/api/mcp`, headers: { Authorization: "Bearer YOUR_API_KEY" } } } }, null, 2)} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
