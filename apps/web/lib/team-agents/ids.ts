/** What an agent on the team's id starts with, which no person's does. */
export const TEAM_AGENT_ID_PREFIX = "tag_";

export const isTeamAgentId = (id: string): boolean => id.startsWith(TEAM_AGENT_ID_PREFIX);
