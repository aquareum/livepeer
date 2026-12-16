/** The instance surfaces this section documents. */
export interface DeveloperSurfaces {
  api: boolean;
  mcp: boolean;
}

/** What the service is, in a line. */
export function describeService({ api }: Pick<DeveloperSurfaces, "api">): string {
  return api ? "Generate, edit and understand video from your own code." : "Connect an agent to generate, edit and understand video.";
}
