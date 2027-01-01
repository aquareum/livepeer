# Contributing

## Pull request titles

Pull requests are squash-merged: the title becomes the commit on `main`, and release notes are built from those
commits. So every title follows [Conventional Commits](https://www.conventionalcommits.org):

```
type(scope): what changed
```

- Lower-case after the colon, in the imperative, with no full stop: `feat(web): hide modes the instance
  doesn't offer`.
- The scope is optional; use one when the change sits in one area.
- A `!` after the type or scope marks a breaking change, one an operator has to act on when upgrading:
  `refactor!: rename the project to Livepeer`. Say what to do in the description.
- Commits inside a branch have no rule; only the title reaches `main`.

A check on every pull request (`.github/workflows/pr-title.yml`) fails a title that doesn't follow this.

### Types

| Type | For |
|---|---|
| `feat` | Something new a person, operator or agent can do |
| `fix` | Something that was broken now works |
| `perf` | Faster, with no change in behaviour |
| `refactor` | Code changes with no change in behaviour |
| `test` | Tests only |
| `docs` | Documentation only |
| `ci` | Workflows and checks |
| `build` | Dependencies, packaging, images |
| `chore` | Anything else that doesn't change the product |
| `revert` | Undoes an earlier change |

### Scopes

| Scope | Area |
|---|---|
| `web` | The user app on the web (`apps/web`, `packages/user-app`) |
| `console` | The console (`packages/console`, `/console`) |
| `api` | The API client, the public `/api/v1` and MCP |
| `config` | The instance config, its schema and presets |
| `desktop` | Studio as an app on a computer (`apps/desktop`) |
| `ios` | The iOS app |
| `android` | The Android app |
| `mobile` | Both apps, or what they share (code generation, the mobile plan) |
| `cli` | The `./livepeer` command |
| `deploy` | Docker Compose, images and self-hosting |
| `engine` | The pinned engine, provider and signer, and requests upstream |
| `design` | Tokens and shared components |

## Releases

Changing `version` in `release.config.json` on `main` publishes a release that instances can install. See
[docs/updates.md](docs/updates.md#4-making-a-release).

## Claude review

Claude reads every pull request that isn't a draft or from a fork, each time it changes
(`.github/workflows/claude-review.yml`).

- **What would break** is a comment on the line, or on the file if the diff doesn't show the line, and **Claude review**
  fails until it is fixed. Resolve the thread once it is, because `main` takes no pull request with an open thread. If
  you disagree, reply on the thread to say why and resolve it, then run the check again.
- **Who merges** is on its summary comment. Documents, tests and small interface changes are routine; everything else
  needs a person. The rule is `needsPerson` in `.github/scripts/claude-review.mjs`. It is advice: nothing merges by
  itself.

It runs on a Claude subscription, through the repository secret `CLAUDE_CODE_OAUTH_TOKEN`. Make or renew the token with
`claude setup-token`.
