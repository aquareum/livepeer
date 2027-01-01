/** Kept in a cookie, so that the server leaves the notice out instead of the page taking it away. Plain module, so the server can read it too. */
export const RUNS_HERE_COOKIE = "runs-here";

export const closedRunsHere = (cookie: string | undefined): boolean => cookie === "closed";

const EXAMPLE = "video.example.com";

/** The domain in what someone typed or pasted, or an example while it isn't one. It goes into commands, so nothing else gets through. */
export function domainIn(typed: string): string {
  const host = typed.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) ? host : EXAMPLE;
}

/** What to run to move the instance to a server, in order (docs/getting-started.md, "Move it to a server"). */
export function moveCommands(domain: string, repository: string): { pack: string; send: string; open: string } {
  const folder = repository.split("/").at(-1);
  return {
    pack: "./livepeer move --out move.livepeer",
    send: `scp move.livepeer root@${domain}:/root/`,
    open: `git clone ${repository} && cd ${folder} &&\nDOMAIN=${domain} RESTORE=/root/move.livepeer sh deploy/templates/vps/install.sh`,
  };
}
