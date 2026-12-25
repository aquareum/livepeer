import assert from "node:assert/strict";
import { test } from "node:test";

import { clean, commentable, needsPerson, parse, place, recognise, report, sort } from "./claude-review.mjs";

const file = (filename, more) => ({ filename, changes: 10, status: "modified", ...more });
const finding = (more) => ({ severity: "important", path: "a.ts", line: 1, title: "T.", detail: "D.", earlier: "", ...more });

test("docs, tests and small interface changes are routine", () => {
  for (const name of [
    "docs/product.md",
    "apps/web/lib/origin.test.ts",
    "packages/ui/src/components/button.tsx",
    "packages/console/src/views/usage.tsx",
  ]) {
    assert.deepEqual(needsPerson([file(name)]), [], name);
  }
});

test("anything else needs a person", () => {
  for (const name of [
    "docs/threat-model.md",
    "CLAUDE.md",
    ".claude/skills/verify/SKILL.md",
    ".github/workflows/ci.yml",
    "pnpm-lock.yaml",
    "apps/web/lib/auth/guard.ts",
    "apps/web/lib/auth/guard.test.ts",
    "packages/db/migrations/0027_new.sql",
    "packages/console/src/views/billing.tsx",
    "packages/user-app/src/settings/privacy-tiers.ts",
  ]) {
    assert.equal(needsPerson([file("docs/product.md"), file(name)]).length, 1, name);
  }
});

test("so does a large change, a removed test, and a file moved out of a guarded place", () => {
  assert.match(needsPerson([file("docs/a.md", { changes: 401 })])[0], /401 lines/);
  assert.match(needsPerson([file("apps/web/lib/origin.test.ts", { status: "removed" })])[0], /removes/);
  assert.equal(needsPerson([file("docs/a.md", { previous_filename: "apps/web/lib/auth/guard.ts" })]).length, 1);
});

test("comments sit only on lines the diff shows", () => {
  const patch = "@@ -1,3 +1,4 @@\n one\n-two\n+TWO\n+more\n three\n@@ -20,1 +21,1 @@\n-x\n+y\n\\ No newline at end of file";
  assert.deepEqual([...commentable(patch)], [1, 2, 3, 4, 21]);
  assert.equal(commentable(undefined).size, 0);
});

test("a review that didn't finish never passes", () => {
  assert.throws(() => parse(""), /no answer/);
  assert.throws(() => parse('{"summary":"x"}'), /shape/);
  assert.throws(() => parse(JSON.stringify({ summary: "x", findings: [finding({ severity: "huge" })] })), /shape/);
  assert.equal(parse(JSON.stringify({ summary: "x", findings: [finding()] })).findings.length, 1);
});

test("a finding is said once, and stops blocking when its thread is resolved", () => {
  const threads = [{ id: "open", resolved: false }, { id: "done", resolved: true }];
  const all = [finding({ earlier: "open" }), finding({ earlier: "done" }), finding({ earlier: "made-up" }), finding({ severity: "minor" })];
  const { open, settled, fresh, minor } = sort(all, threads);
  assert.deepEqual(open.map((f) => f.earlier), ["open", "made-up"]);
  assert.deepEqual(fresh.map((f) => f.earlier), ["made-up"]);
  assert.deepEqual(settled.map((f) => f.earlier), ["done"]);
  assert.equal(minor.length, 1);
});

test("the same answer posted again finds the threads it started", () => {
  const all = [finding({ title: "Tell @someone." }), finding({ title: "New." }), finding({ earlier: "b" })];
  const { onLines } = place(all.slice(0, 1), [file("a.ts", { patch: "@@ -1 +1 @@\n-x\n+y" })]);
  const said = onLines[0].body.replace("<!-- claude-review -->", "").trim();
  const threads = [{ id: "a", resolved: true, said }, { id: "b", resolved: false, said: "Worded another way" }];
  assert.deepEqual(recognise(all, threads).map((f) => f.earlier), ["a", "", "b"]);
});

test("every finding gets a thread, on its line, its file or the first file", () => {
  const files = [file("a.ts", { patch: "@@ -1 +1 @@\n-x\n+y" }), file("b.png")];
  const { onLines, onFiles } = place(
    [finding(), finding({ line: 9 }), finding({ path: "b.png" }), finding({ path: "c.ts" })],
    files,
  );
  assert.deepEqual(onLines.map((c) => [c.path, c.line]), [["a.ts", 1]]);
  assert.deepEqual(onFiles.map((c) => [c.path, c.subject_type]), [["a.ts", "file"], ["b.png", "file"], ["a.ts", "file"]]);
  assert.match(onFiles[2].body, /`c\.ts:1`/);
});

test("credentials, mentions and hidden comments are taken out", () => {
  const said = clean("sk-ant-oat01-abcdefghij @someone <!-- claude-review --> ghs_abcdefghijkl");
  assert.doesNotMatch(said, /oat01|@someone|<!--|ghs_/);
});

test("the report says who merges", () => {
  const base = { summary: "S.", open: [], settled: [], minor: [], head: "0123456789" };
  assert.match(report({ ...base, reasons: [] }), /nothing important found[\s\S]*can merge without a person/);
  assert.match(report({ ...base, open: [finding()], reasons: ["it is large"] }), /1 thing to fix[\s\S]*a person, because it is large/);
});
