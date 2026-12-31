import assert from "node:assert/strict";
import { test } from "node:test";

import { standing } from "./release.mjs";

const run = (id, name, status, conclusion = null) => ({ id, name, status, conclusion });

test("a version waits for the checks on its commit, and only the last run of each counts", () => {
  assert.equal(standing([]), "waiting");
  assert.equal(standing([run(1, "check", "in_progress")]), "waiting");
  assert.equal(standing([run(1, "Build", "completed", "failure"), run(2, "check", "completed", "failure")]), "failed");
  assert.equal(standing([run(2, "check", "completed", "failure"), run(3, "check", "completed", "success")]), "passed");
});
