import "server-only";

import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { agentConnections as connectionsOver, type AgentConnections } from "./connections";
import { postgresAgentStore } from "./postgres";

const store = storeOver(postgresAgentStore);

/** The agents people have connected to this instance by signing in (`docs/agents.md`). */
export function agentConnections(): AgentConnections {
  return connectionsOver(store(sessionSecret()), sessionSecret());
}
