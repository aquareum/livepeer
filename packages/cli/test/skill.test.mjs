import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const at = path.join(root, "skills/set-up-livepeer/SKILL.md");
const skill = readFileSync(at, "utf8");

test("the set-up skill names only commands and options the CLI has", () => {
  const help = execFileSync(process.execPath, [path.join(root, "packages/cli/bin/livepeer.mjs"), "--help"], { encoding: "utf8" });
  const lines = [...skill.matchAll(/\.\/livepeer ([^`\n]+)/g)].map(([, line]) => line.trim().split(/\s+/));
  assert.ok(lines.length > 4);
  for (const [command, ...rest] of lines) {
    assert.match(help, new RegExp(`^ {2}${command} `, "m"));
    for (const option of rest.filter((word) => word.startsWith("--"))) assert.match(help, new RegExp(`^ {2}${option} `, "m"), option);
  }
});

test("everything the set-up skill points to is there", () => {
  const links = [...skill.matchAll(/\]\(([^)]+)\)/g)].map(([, link]) => path.resolve(path.dirname(at), link));
  const files = [...skill.matchAll(/\b((?:packages|deploy)\/[\w./-]+\.\w+)/g)].map(([, file]) => path.join(root, file));
  assert.ok(links.length > 0 && files.length > 0);
  for (const file of [...links, ...files]) assert.ok(existsSync(file), file);
});
