# Product principles

The short version, for deciding things. `docs/brief.md` is the full brief as first written, and
`docs/design-proposals.md` is the log of what was decided since. Where they differ, the later decision wins.

## What it is

Livepeer is an open platform where people and agents generate, edit, understand and interact with video. It runs on
the Livepeer Network, an open market of compute that anyone can join. Anyone can run their own copy, called an
**instance**, with their own name, prices, rules and users. There is also one official hosted instance.

The **console** is the platform's UI: keys, models, compute, funding and the team are managed there. **Studio** is an app
that runs on the platform. Code and agents reach it through the API and MCP.

It works like WordPress: the software is open, and each instance can be a business. Every instance pays the same
network for compute.

## Who it is for

1. **People who make things** and want a capable video tool.
2. **Developers and agents** who use the same capabilities through the API and MCP.
3. **Whoever runs an instance**, for their own team or to sell to customers.

## Principles

1. **Video first.** Copy, examples and defaults lead with video. Images and audio serve it.
2. **Agents are users.** Everything a person can do in the UI is an operation in the API and MCP. If it can't be, it
   isn't ready to ship.
3. **The network decides what is possible.** Capabilities come from discovery. We never invent a list of them.
4. **Any instance can be someone else's brand.** Name, logo and colours are config. Studio, the console, the API and
   MCP can each be switched off without breaking the rest.
5. **Self-hosting is the product, not a side path.** One command gives a working instance. A feature that needs
   something new to run is set up by the bundle, and `doctor` says when it is wrong.
6. **Say who can see what, plainly.** Never claim more privacy than is true today. Label what is planned as planned.
7. **Money is explicit.** Show what something costs before it runs, and what it did cost after.
8. **Don't rebuild the provider.** Budgets, plans and usage are the payment provider's. We don't keep a second ledger,
   and the interface isn't tied to one provider.
9. **The default is the version we ship.** Pick a good default before adding a setting.
10. **Polish is part of done.** Every screen has real data, and loading, empty and error states. Venice is the bar
    for polish and breadth.

## Names

| Say | For | Not |
|---|---|---|
| Studio | The app people make things in, at `/studio` | the app, the user app |
| Chat | Asking the agent. Studio's home | |
| Create | Making something by hand: medium, model and settings | Studio, for this section |
| the console | The platform's UI, where an instance is run and managed, at `/console` | the admin, the operator console |
| API | The pages with keys and how to use them | the developer console |
| instance | One running copy of the software | server, deployment |
| GPU operator | Whoever's machine runs a job | |

The console's package is `packages/console`. Other code and older documents still say `operator`, `user-app` and
`admin`. Leave those names in code alone.

## Copy

- Specific and direct. Say what it does. No hype.
- Never "AI" or "SI" as a label. Say generate, edit, understand, interact.
- Real sentences, never placeholder text.

## Not doing

Token features (staking, wallets beyond sign-in), a marketplace of agents, a multi-track timeline editor, and
purchasing in the phone apps. `docs/route-map.md` has the reasons. Ask before starting any of these.
