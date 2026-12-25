// What the "Claude review" workflow does with GitHub, on either side of Claude reading the change.
//
//   earlier   prints what earlier reviews of this pull request said, for Claude to recognise
//   verdict   posts what Claude found, says whether a person has to merge it, and fails if something important is open
//
// See .github/workflows/claude-review.yml. Tests: node --test .github/scripts
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MARK = "<!-- claude-review -->";
const BOT = "github-actions";

/** Changes that may merge without a person, once the checks and the review pass. Anything not listed needs one. */
const ROUTINE = [
  /^docs\/(?!threat-model\.md$)/,
  /\.test\.tsx?$/,
  /^packages\/ui\/src\//,
  /^packages\/(user-app|console)\/src\/.*\.(tsx|css)$/,
];
/** Inside those, what still needs a person: sign-in, who may do what, what people are told about privacy, and money. */
const SENSITIVE = /(auth|sign-in|session|guard|secret|seal|privacy|role|billing|budget|payment|price|token|key|connect\/)/i;
const ROUTINE_LINES = 400;

/** Why a person has to merge this, or an empty list if it is routine. */
export function needsPerson(files) {
  const names = files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean));
  const outside = names.filter(
    (name) => !ROUTINE.some((rule) => rule.test(name)) || (!name.startsWith("docs/") && SENSITIVE.test(name)),
  );
  const removed = files.filter((file) => file.status === "removed" && !file.filename.startsWith("docs/"));
  const lines = files.reduce((sum, file) => sum + file.changes, 0);
  const reasons = [];
  if (outside.length > 0) {
    const shown = outside.slice(0, 3).map((name) => `\`${name}\``).join(", ");
    reasons.push(`it touches ${shown}${outside.length > 3 ? ` and ${outside.length - 3} more` : ""}`);
  }
  if (outside.length === 0 && removed.length > 0) reasons.push(`it removes \`${removed[0].filename}\``);
  if (lines > ROUTINE_LINES) reasons.push(`it changes ${lines} lines`);
  return reasons;
}

/** The lines of the new file that GitHub lets a comment sit on. */
export function commentable(patch = "") {
  const lines = new Set();
  let line = 0;
  for (const row of patch.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
    if (hunk) line = Number(hunk[1]);
    else if (row.startsWith("+") || row.startsWith(" ")) lines.add(line++);
  }
  return lines;
}

/** Claude's answer, checked. Throws if it isn't one, so a review that didn't finish never passes. */
export function parse(text) {
  if (!text) throw new Error("Claude gave no answer. See the log of \"Read the change\", then run this again.");
  const result = JSON.parse(text);
  const sound =
    typeof result?.summary === "string" &&
    Array.isArray(result.findings) &&
    result.findings.every(
      (f) =>
        ["important", "minor"].includes(f?.severity) &&
        [f.path, f.title, f.detail, f.earlier].every((value) => typeof value === "string") &&
        Number.isInteger(f.line),
    );
  if (!sound) throw new Error("Claude's answer isn't in the shape the workflow asks for.");
  return result;
}

/** What a finding's own comment says. */
const said = (f) => `**${clean(f.title)}**\n\n${clean(f.detail)}`.trim();

/**
 * Ties each finding to the thread that already says it. Running only the failed job again brings back the same answer,
 * from before its threads were there, so Claude couldn't name them.
 */
export function recognise(findings, threads) {
  const known = new Set(threads.map((thread) => thread.id));
  return findings.map((f) => {
    if (known.has(f.earlier)) return f;
    const thread = threads.find((t) => t.said.startsWith(said(f)));
    return thread ? { ...f, earlier: thread.id } : f;
  });
}

/**
 * Where each finding's comment goes: on its line if the diff shows it, otherwise on the file as a whole, or on the first
 * file changed if its own wasn't. Every one gets a thread, because resolving that is how someone disagrees.
 */
export function place(findings, files) {
  const lines = new Map(files.map((file) => [file.filename, commentable(file.patch)]));
  const onLines = [];
  const onFiles = [];
  for (const f of findings) {
    const body = `${MARK}\n${said(f)}`;
    if (lines.get(f.path)?.has(f.line)) onLines.push({ path: f.path, line: f.line, side: "RIGHT", body });
    else if (files.length > 0) {
      onFiles.push({
        path: lines.has(f.path) ? f.path : files[0].filename,
        subject_type: "file",
        body: `${body}\n\nThis is about \`${clean(f.path)}:${f.line}\`, which the diff doesn't show.`,
      });
    }
  }
  return { onLines, onFiles };
}

/** Sorts findings into what blocks, what is new, and what someone already settled by resolving its thread. */
export function sort(findings, threads) {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const important = findings.filter((f) => f.severity === "important");
  const settled = important.filter((f) => byId.get(f.earlier)?.resolved);
  const open = important.filter((f) => !settled.includes(f));
  return {
    open,
    settled,
    fresh: open.filter((f) => !byId.has(f.earlier)),
    minor: findings.filter((f) => f.severity === "minor"),
  };
}

/** Text for GitHub: no credential, no one notified, and no hidden comment that could pass for ours. */
export function clean(text) {
  return text
    .replace(/(sk-ant|gh[a-z]|github_pat|lpk|lpi|aqd|aqo)[-_][A-Za-z0-9_-]{8,}/g, "[removed]")
    .replace(/@(?=[A-Za-z0-9])/g, "@\u200b")
    .replace(/<!--/g, "&lt;!--");
}

export function report({ summary, open, settled, minor, reasons, head }) {
  const at = (f) => `\`${clean(f.path)}:${f.line}\``;
  const list = (title, items, more) =>
    items.length === 0 ? [] : ["", `**${title}**`, ...items.map((f) => `- ${at(f)} ${clean(f.title)}${more(f)}`)];
  const count = open.length === 1 ? "1 thing to fix" : `${open.length} things to fix`;
  return [
    MARK,
    `### Claude review: ${open.length === 0 ? "nothing important found" : count}`,
    "",
    clean(summary),
    ...list("Fix before merging", open, () => ""),
    ...list("Minor", minor, (f) => ` ${clean(f.detail)}`),
    ...list("Still there, but someone resolved it", settled, () => ""),
    "",
    reasons.length === 0
      ? "**Who merges:** routine. It can merge without a person once every check passes."
      : `**Who merges:** a person, because ${reasons.join(" and ")}.`,
    "",
    `<sub>Reviewed ${head.slice(0, 7)}.</sub>`,
  ].join("\n");
}

async function github(path, { method = "GET", body } = {}) {
  const answer = await fetch(`https://api.github.com/${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      "x-github-api-version": "2022-11-28",
    },
    body: body && JSON.stringify(body),
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${method} ${path}: ${await answer.text()}`);
  return answer.json();
}

async function every(path) {
  const all = [];
  for (let page = 1; ; page++) {
    const some = await github(`${path}?per_page=100&page=${page}`);
    all.push(...some);
    if (some.length < 100) return all;
  }
}

/** The threads our own reviews started. Nobody else's words are passed on. */
async function threads(repo, pr) {
  const [owner, name] = repo.split("/");
  const query = `query($owner: String!, $name: String!, $pr: Int!, $after: String) {
    repository(owner: $owner, name: $name) { pullRequest(number: $pr) {
      reviewThreads(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { id isResolved path line comments(first: 1) { nodes { body author { login } } } }
      } } } }`;
  const found = [];
  for (let after = null; ; ) {
    const answer = await github("graphql", {
      method: "POST",
      body: { query, variables: { owner, name, pr: Number(pr), after } },
    });
    if (answer.errors) throw new Error(`GitHub couldn't list the threads: ${JSON.stringify(answer.errors)}`);
    const page = answer.data.repository.pullRequest.reviewThreads;
    for (const { id, isResolved, path, line, comments } of page.nodes) {
      const first = comments.nodes[0];
      if (first?.author?.login !== BOT || !first.body.startsWith(MARK)) continue;
      found.push({ id, resolved: isResolved, path, line, said: first.body.slice(MARK.length).trim() });
    }
    if (!page.pageInfo.hasNextPage) return found;
    after = page.pageInfo.endCursor;
  }
}

async function verdict({ REPO, PR, HEAD, RESULT }) {
  const { summary, findings } = parse(RESULT);
  const files = await every(`repos/${REPO}/pulls/${PR}/files`);
  const earlier = await threads(REPO, PR);
  const { open, settled, fresh, minor } = sort(recognise(findings, earlier), earlier);

  const { onLines, onFiles } = place(fresh, files);
  if (onLines.length > 0) {
    await github(`repos/${REPO}/pulls/${PR}/reviews`, {
      method: "POST",
      body: { commit_id: HEAD, event: "COMMENT", comments: onLines },
    });
  }
  // A review can't hold a comment on a whole file, so each of these goes by itself.
  for (const comment of onFiles) {
    await github(`repos/${REPO}/pulls/${PR}/comments`, { method: "POST", body: { commit_id: HEAD, ...comment } });
  }

  const body = report({ summary, open, settled, minor, reasons: needsPerson(files), head: HEAD });
  const before = (await every(`repos/${REPO}/issues/${PR}/comments`)).find(
    (comment) => comment.user?.login === `${BOT}[bot]` && comment.body.startsWith(MARK),
  );
  if (before) await github(`repos/${REPO}/issues/comments/${before.id}`, { method: "PATCH", body: { body } });
  else await github(`repos/${REPO}/issues/${PR}/comments`, { method: "POST", body: { body } });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);

  // Explained here as well, where whoever opens the failed check will look.
  for (const f of open) console.log(`::error::${clean(`${f.path}:${f.line} ${f.title} ${f.detail}`).replace(/\s+/g, " ")}`);
  return open.length === 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (process.argv[2] === "earlier") console.log(JSON.stringify(await threads(process.env.REPO, process.env.PR), null, 2));
    else if (process.argv[2] === "verdict") process.exitCode = (await verdict(process.env)) ? 0 : 1;
    else throw new Error("Say `earlier` or `verdict`.");
  } catch (error) {
    console.log(`::error::${String(error.message).replace(/\s+/g, " ")}`);
    process.exitCode = 1;
  }
}
