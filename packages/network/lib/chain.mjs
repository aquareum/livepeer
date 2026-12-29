import { execFile } from "node:child_process";

/**
 * livepeer/node's `livepeer-chain`, run on this machine. It answers with its last record, as the Docker one does
 * (packages/cli/lib/clearinghouse-setup.mjs). `folder` is where it finds the wallet.
 */
export function chainTool({ program, secrets, env }) {
  const chain = (args, { online = false } = {}) =>
    new Promise((resolve, reject) => {
      execFile(program, [...args, "--output", "json", ...(online ? ["--rpc-url-file", `${secrets}/rpc-url`] : [])], { timeout: 180_000, env }, (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim().split("\n").at(-1) || error.message));
        else resolve(JSON.parse(stdout.trim().split("\n").at(-1)));
      });
    });
  return Object.assign(chain, { folder: secrets });
}
