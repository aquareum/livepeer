#!/usr/bin/env node
// Sets aside, for jobs, the ETH that arrives in the wallet, in a process of its own because it opens the wallet. What it
// does and when is packages/cli/lib/set-aside.mjs, which the Docker bundle runs. Usage: set-aside.mjs <secrets folder> <livepeer-chain> [the instance's address]
import { readFileSync } from "node:fs";
import path from "node:path";

import { SETTING_ASIDE, addressOf, balanceOf } from "@livepeer/cli/lib/clearinghouse.mjs";
import { looker, wanted } from "@livepeer/cli/lib/set-aside.mjs";

import { chainTool } from "../lib/chain.mjs";

const [secrets, program, instance] = process.argv.slice(2);
const read = (name) => readFileSync(path.join(secrets, name), "utf8").trim();
const say = (text) => process.stdout.write(`${new Date().toISOString()} ${text}\n`);

const address = addressOf(read("keystore.json"));
const look = looker({
  chain: chainTool({ program, secrets, env: process.env }),
  address,
  balance: () => balanceOf(read("rpc-url"), address),
  folder: secrets,
  on: () => read("set-aside") === SETTING_ASIDE,
  wants: () => wanted(instance),
});

say(`watching ${address}`);
let said = null;
for (;;) {
  // As often as the bundle's: soon after a look, longer once something was sent, and longer still after an error.
  let rest = 4000;
  try {
    const done = await look();
    if (done !== null) {
      say(done);
      rest = 10_000;
    }
    said = null;
  } catch (error) {
    if (error.message !== said) say(`error: ${error.message}`);
    said = error.message;
    rest = 60_000;
  }
  await new Promise((resolve) => setTimeout(resolve, rest));
}
