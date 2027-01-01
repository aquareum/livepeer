// A gateway of one person's own, for an app that runs the programs itself (apps/desktop): its wallet, the programs, and the
// instance's place on the engine, all made the first time. What `livepeer-network` and `livepeer connect-engine` do by hand.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { SETTING_ASIDE } from "@livepeer/cli/lib/clearinghouse.mjs";
import { FIRST_LIMIT_USD, createWallet, useNewWallet } from "@livepeer/cli/lib/clearinghouse-setup.mjs";
import { placeOnEngine } from "@livepeer/cli/lib/connect-engine.mjs";

import { chainTool } from "./chain.mjs";
import { programsIn } from "./programs.mjs";
import { adminKey, bareEnv, prepare, start, stopLeftovers, walletIn } from "./run.mjs";

export { cannotRun } from "./run.mjs";

const secretsIn = (dir) => path.join(dir, "secrets");

/** Put in place whole, so that stopping halfway loses nothing that was there. */
function keep(file, text) {
  writeFileSync(`${file}.new`, text, { mode: 0o600 });
  renameSync(`${file}.new`, file);
}

/** The instance's keys to the engine, made the first time. The engine gives its first one once, so that is kept before anything else is asked. */
async function keysFor({ dir, programs, base, name }) {
  const file = path.join(secretsIn(dir), "engine-keys.json");
  let keys = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const add = (more) => keep(file, JSON.stringify((keys = { ...keys, ...more })));
  if (!keys.admin) add({ admin: adminKey({ dir, programs }) });
  if (!keys.reader) {
    const { tenantAdmin, reader } = await placeOnEngine({ base, admin: keys.admin, name, amount: FIRST_LIMIT_USD });
    add({ tenantAdmin, reader });
  }
  return keys;
}

/**
 * Starts everything on `dir`, from the programs in `folder`. `env` is what an instance is started with to use it. The caller
 * makes sure that nothing else runs on `dir`. The rest is as `start` has it.
 */
export async function startOwn({ dir, folder, files, port, instance, name, signal, runScript }) {
  const programs = programsIn(folder);
  prepare(dir);
  await stopLeftovers(dir, folder);
  if (!walletIn(dir)) {
    const secrets = secretsIn(dir);
    await createWallet({ chain: chainTool({ program: programs.chain, secrets, env: bareEnv() }), secrets });
    writeFileSync(path.join(secrets, "set-aside"), SETTING_ASIDE, { mode: 0o600 });
    useNewWallet(secrets);
  }
  const network = await start({ dir, port, programs, files, instance, signal, runScript });
  try {
    const keys = await keysFor({ dir, programs, base: network.url, name });
    return {
      stop: network.stop,
      ended: network.ended,
      env: {
        ENGINE_URL: network.url,
        ENGINE_ADMIN_TOKEN: keys.tenantAdmin,
        ENGINE_READER_TOKEN: keys.reader,
        ENGINE_CLEARINGHOUSE_TOKEN: keys.admin,
        PAYER_ADDRESS: network.address,
        WALLET_SETS_ASIDE: "1",
      },
    };
  } catch (error) {
    await network.stop();
    throw error;
  }
}

/** The wallet as its owner keeps it: what opens it anywhere, in a file to put somewhere safe. Null before there is one. */
export function walletCopy(dir) {
  const address = walletIn(dir);
  if (!address) return null;
  const read = (name) => readFileSync(path.join(secretsIn(dir), name), "utf8").trim();
  return `Livepeer Studio wallet

This is the wallet that pays for your videos. Keep this file somewhere safe, such as a password manager.
Anyone who has it can take the ETH. Without it, the ETH is lost if this computer is.
To open the wallet in an app such as MetaMask, import the wallet file below and give the password.

Address
${address}

Password
${read("keystore-password")}

Wallet file
${read("keystore.json")}
`;
}
