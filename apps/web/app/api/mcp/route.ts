import { modeOf } from "@livepeer/config";
import { agentInstructions } from "@livepeer/user-app/connect-skill";
import { hasLimit } from "@livepeer/api-client";
import { NextResponse, type NextRequest } from "next/server";

import { charactersEnabled } from "@/lib/content";
import { instance } from "@/lib/instance";
import { authenticate, requestContext, type Caller } from "@/lib/public-api/auth";
import { inDollars, ownerPays } from "@/lib/public-api/dollars";
import { NO_PLANS, runOperation } from "@/lib/public-api/dispatch";
import { failureOf, missingFrom } from "@/lib/public-api/failure";
import { publicOrigin } from "@/lib/public-api/instance";
import { withOpenableMedia } from "@/lib/agents/media";
import { ApiError, OPERATIONS } from "@/lib/public-api/operations";
import { teamAgentInstructions } from "@/lib/team-agents/instructions";
import { openToTeamAgents } from "@/lib/team-agents/reads";

export const dynamic = "force-dynamic";

const PROTOCOL = "2025-06-18";

/** The operations offered as tools: all of them except the native apps' sign-in plumbing. */
const TOOLS = OPERATIONS.filter((operation) => operation.mcp !== false);

interface RpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const result = (id: RpcRequest["id"], value: unknown) => ({ jsonrpc: "2.0" as const, id: id ?? null, result: value });
const failure = (id: RpcRequest["id"], code: number, message: string, reason?: string) => ({ jsonrpc: "2.0" as const, id: id ?? null, error: { code, message, ...(reason ? { data: { code: reason } } : {}) } });

/** A tool that refused or failed. The code is in the words too, because many agents are shown only those. */
const refusal = (id: RpcRequest["id"], cause: unknown) => {
  const { message, code } = failureOf(cause);
  return result(id, { isError: true, content: [{ type: "text", text: code ? `${message} (code: ${code})` : message }], structuredContent: { error: { message, code: code ?? null } } });
};

/**
 * The MCP server (streamable HTTP, stateless). Its tools are the same operations as the REST
 * API, so an agent can do what the interface can.
 */
export async function POST(request: NextRequest) {
  let caller: Caller | null;
  try {
    caller = await authenticate(request, { audience: "mcp" });
  } catch (cause) {
    if (!(cause instanceof ApiError)) throw cause;
    // A key that is known and refused (its person is suspended, it is paused or has expired, or it is used too fast) is told why.
    if (cause.code === "account_suspended" || cause.code === "workspace_left" || cause.code === "agent_paused" || cause.code === "agent_key_expired" || cause.code === "key_expired" || cause.code === "rate_limited") return NextResponse.json(failure(null, -32001, cause.message, cause.code), { status: cause.status });
    caller = null;
  }
  // The console on a phone speaks the REST API only: its session is never an agent's.
  if (!caller || caller.via === "operator_device") {
    // The header is how an agent learns that its person can sign in, and where to start (`docs/agents.md`).
    const known = request.headers.has("authorization") ? 'error="invalid_token", ' : "";
    const metadata = `${await publicOrigin(request)}/.well-known/oauth-protected-resource/api/mcp`;
    return NextResponse.json(failure(null, -32001, "Sign in, or send an API key as a bearer token."), { status: 401, headers: { "WWW-Authenticate": `Bearer ${known}resource_metadata="${metadata}"` } });
  }

  let rpc: RpcRequest;
  try {
    rpc = (await request.json()) as RpcRequest;
  } catch {
    return NextResponse.json(failure(null, -32700, "Parse error"), { status: 400 });
  }

  // Notifications carry no id and get no body.
  if (rpc.id === undefined) return new NextResponse(null, { status: 202 });

  switch (rpc.method) {
    case "initialize":
      return NextResponse.json(
        result(rpc.id, {
          protocolVersion: typeof rpc.params?.protocolVersion === "string" ? rpc.params.protocolVersion : PROTOCOL,
          capabilities: { tools: {} },
          serverInfo: { name: (await instance()).name, version: "0.1.0" },
          instructions: caller.teamAgent ? teamAgentInstructions((await instance()).name, caller.teamAgent.permissions) : agentInstructions({ origin: await publicOrigin(request), instanceName: (await instance()).name }),
        }),
      );
    case "ping":
      return NextResponse.json(result(rpc.id, {}));
    case "tools/list": {
      const spender = caller.agent ?? caller.key;
      const limited = Boolean(spender && hasLimit(spender));
      const [characters, buysPlans] = [await charactersEnabled(), modeOf(await instance()) === "merchant"];
      return NextResponse.json(
        result(rpc.id, {
          tools: TOOLS.filter((operation) => (!caller.teamAgent || openToTeamAgents(operation.name, caller.teamAgent)) && (!operation.operator || caller.operator) && (!operation.characters || characters) && (!operation.plans || buysPlans) && !(operation.unpriced && limited)).map(({ name, description, input }) => ({ name, description, inputSchema: input })),
        }),
      );
    }
    case "tools/call": {
      const operation = TOOLS.find((entry) => entry.name === rpc.params?.name);
      if (!operation) return NextResponse.json(failure(rpc.id, -32602, `Unknown tool: ${String(rpc.params?.name)}`));
      try {
        const context = await requestContext(request, caller);
        if (operation.plans && ownerPays(context.instance)) throw new ApiError(403, NO_PLANS, "selling_off");
        const input = (rpc.params?.arguments as Record<string, unknown> | undefined) ?? {};
        const missing = missingFrom(operation.input, input);
        if (missing) throw missing;
        const answer = await runOperation(operation, context, input, null);
        // A person hears this from their agent, so where the owner pays it is in dollars alone.
        const said = ownerPays(context.instance) ? inDollars(answer, context.instance.credits_per_usd ?? 100, { only: true }) : answer;
        const value = withOpenableMedia(said, await publicOrigin(request));
        return NextResponse.json(result(rpc.id, { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], structuredContent: Array.isArray(value) ? { items: value } : value }));
      } catch (cause) {
        return NextResponse.json(refusal(rpc.id, cause));
      }
    }
    default:
      return NextResponse.json(failure(rpc.id, -32601, `Method not found: ${rpc.method}`));
  }
}

/** This server doesn't open a stream for server-initiated messages. */
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
