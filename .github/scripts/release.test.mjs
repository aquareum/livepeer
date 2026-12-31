import assert from "node:assert/strict";
import { test } from "node:test";

import { names, standing } from "./release.mjs";

const run = (id, name, status, conclusion = null) => ({ id, name, status, conclusion });

test("a version waits for the checks on its commit, and only the last run of each counts", () => {
  assert.equal(standing([]), "waiting");
  assert.equal(standing([run(1, "check", "in_progress")]), "waiting");
  assert.equal(standing([run(1, "Build", "completed", "failure"), run(2, "check", "completed", "failure")]), "failed");
  assert.equal(standing([run(2, "check", "completed", "failure"), run(3, "check", "completed", "success")]), "passed");
});

test("only a new version is a release, not a new pin in the same file", () => {
  const config = (version, engine) => JSON.stringify({ version, engine });
  assert.equal(names(config("0.2.0", "a"), config("0.1.0", "a")), true);
  assert.equal(names(config("0.1.0", "b"), config("0.1.0", "a")), false);
});
