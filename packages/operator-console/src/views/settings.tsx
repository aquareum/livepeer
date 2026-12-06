"use client";

import { Badge, Button, Chip, Field, Input, Sheet, Switch } from "@livepeer/ui";
import { Check, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { BrandPreview, ColourInput, MarkRow } from "../components/appearance";
import { ConsolePage } from "../components/parts";
import { OwnersOnly, useOperatorCan } from "../shell/role";

/** The editable part of the instance config. Mirrors packages/config's schema. */
export interface InstanceSettings {
  name: string;
  domain: string;
  signUp: "open" | "invite" | "closed";
  /** The surfaces an operator can switch here. The console isn’t one: switching it off from inside would lock everyone out. */
  surfaces: { app: boolean; api: boolean; mcp: boolean; mobile: boolean; mobileConsole: boolean };
  characters: boolean;
  adultContent: boolean;
  retainChats: boolean;
  primaryDark: string;
  primaryLight: string;
  /** The instance's marks: an uploaded image as a data URL, a path on the site or an https URL. Blank for none. */
  logoSymbol: string;
  logoWordmark: string;
  /** Draw the marks in the text colour, for a one-colour logo. */
  logoTint: boolean;
}

export interface SettingsViewProps {
  initial: InstanceSettings;
  /** Whether the config names an iOS or Android app built for this instance; the phone switch means nothing without one. */
  phoneAppsNamed: boolean;
  /** What the instance was deployed with: a file's path, or words for an environment variable or the preset. A save never changes it. */
  source: string;
  /** Whether something has been saved here over the deployed config. */
  overridden: boolean;
  /** What was saved no longer makes a valid config, so the instance is running without it. */
  ignored: boolean;
  /** `confirmed`: the owner typed their confirmation that switching off keeping conversations deletes them. */
  save: (settings: InstanceSettings, confirmed?: boolean) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Forgets what was saved here, and answers with the deployed config's own settings. */
  reset: (confirmed?: boolean) => Promise<InstanceSettings>;
  /** How many conversations this server keeps, everyone's: what switching keeping off would delete. */
  keptConversations: number;
  /** Whether the deployed config keeps conversations, so a reset that would stop it is confirmed the same way. */
  deployedKeepsChats: boolean;
}

/** What an owner types to switch off keeping conversations. Typed, not clicked: it deletes everyone's history. */
const CONFIRM_PHRASE = "delete conversations";

/** One line of what a change does: what it is on the left, what happens to it on the right. */
function Consequence({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-6 px-3.5 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/**
 * The confirmation before this server stops keeping conversations. What is lost comes first, as a number: every
 * person's conversations. Under it, what happens to them, a line each. Deleting is confirmed by typing it, and the
 * button only turns red once the words match; with nothing kept there is nothing to delete, so nothing to type.
 */
function ForgetConversations({ open, count, then, onCancel, onConfirm }: { open: boolean; count: number; then: "save" | "reset"; onCancel: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState("");
  const deletes = count > 0;
  const armed = !deletes || typed.trim().toLowerCase() === CONFIRM_PHRASE;
  const close = () => {
    setTyped("");
    onCancel();
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={deletes ? "Delete everyone's conversations?" : "Stop keeping conversations?"}
      description={deletes ? "Switching this off deletes what this server keeps. It can't be undone." : "This server keeps none yet, so nothing is deleted."}
    >
      {deletes ? (
        <div className="mb-3 flex items-center gap-3.5 rounded-card border border-[color-mix(in_oklch,var(--destructive)_28%,transparent)] bg-[color-mix(in_oklch,var(--destructive)_9%,transparent)] px-4 py-3.5">
          <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklch,var(--destructive)_16%,transparent)] text-destructive">
            <Trash2 className="size-[18px]" strokeWidth={1.75} />
          </span>
          <p className="min-w-0">
            <span className="block font-mono text-[26px] font-medium leading-8 tabular-nums tracking-tight">{count.toLocaleString()}</span>
            <span className="block text-[13px] text-muted-foreground">{count === 1 ? "conversation" : "conversations"} from everyone here</span>
          </p>
        </div>
      ) : null}

      <dl className="mb-5 divide-y divide-hairline rounded-card border border-hairline text-[13px]">
        {deletes ? <Consequence label="Idle for an hour">Deleted when you save</Consequence> : null}
        {deletes ? <Consequence label="Still in use">Deleted an hour after the last message</Consequence> : null}
        {deletes ? <Consequence label="People keep">Only what their own browser holds</Consequence> : null}
        <Consequence label="From now on">Kept on people&apos;s devices, not here</Consequence>
        {deletes ? <Consequence label="Switching back on">Brings nothing back</Consequence> : null}
      </dl>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!armed) return;
          setTyped("");
          onConfirm();
        }}
        className="flex flex-col gap-4"
      >
        {deletes ? (
          <label className="block">
            <span className="mb-1.5 block text-caption text-muted-foreground">
              To confirm, type <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-foreground">{CONFIRM_PHRASE}</span>
            </span>
            <span className="relative block">
              <Input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} className="pr-10 font-mono" />
              {/* The tick is the cause of the button turning red. */}
              <Check aria-hidden className={`pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-destructive transition-[opacity,transform] duration-200 ease-out-expo ${armed ? "scale-100 opacity-100" : "scale-75 opacity-0"}`} strokeWidth={2.25} />
            </span>
          </label>
        ) : null}
        {/* Stacked on a narrow screen, so neither label is cut, with the safe choice nearest the thumb. */}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" className="sm:flex-1" onClick={close}>{deletes ? "Keep conversations" : "Keep it on"}</Button>
          {/* Quiet until the words match: the colour arrives with the permission to press it. */}
          <Button type="submit" variant={armed ? "destructive" : "outline"} className="sm:flex-1" disabled={!armed}>
            {deletes ? (then === "reset" ? "Delete and reset" : "Delete and save") : then === "reset" ? "Stop keeping and reset" : "Stop keeping and save"}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

const SIGN_UP: Array<{ value: InstanceSettings["signUp"]; label: string }> = [
  { value: "open", label: "Anyone" },
  { value: "invite", label: "By invitation" },
  { value: "closed", label: "Closed" },
];
const SURFACES: Array<{ key: keyof InstanceSettings["surfaces"]; label: string; name: string; hint: string; stops: string }> = [
  { key: "app", label: "User app", name: "the user app", hint: "Chat, studio, characters and library.", stops: "Every user loses chat, studio, characters and library, including anything they have open." },
  { key: "api", label: "API", name: "the API", hint: "The instance's REST API.", stops: "Apps and scripts built on the API stop working. Their keys stay valid, but every request is refused." },
  { key: "mcp", label: "MCP server", name: "the MCP server", hint: "Tools for agents.", stops: "Agents connected over MCP lose their tools." },
  { key: "mobile", label: "User app on phones", name: "the user app on phones", hint: "Chat, studio, characters and library in this instance's iOS and Android apps. Turn off to pause it, say while a bad release is fixed. Phones stay signed in.", stops: "The user app stops working on phones and says the service isn't offered there. Signed-in phones carry on when you turn it back on." },
  { key: "mobileConsole", label: "Console on phones", name: "the console on phones", hint: "Lets operators open this console in the phone app, behind Face ID or a fingerprint. They can check status, jobs, reports and users, decide a report and suspend a user. Keys, pricing, billing and settings stay here.", stops: "Operators' phones lose the console at once and say it isn't offered. Their phones stay enrolled and carry on when you turn it back on." },
];

/** "the API", "the API and the MCP server", "the user app, the API and the MCP server". */
function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The surfaces a save would switch off: the ones worth a second look before saving. */
function turnedOff(saved: InstanceSettings, next: InstanceSettings) {
  return SURFACES.filter((surface) => saved.surfaces[surface.key] && !next.surfaces[surface.key]);
}

/**
 * What switching a surface off does to the developer console, which is served while the API or the MCP
 * server is on and is the only place a key is made or revoked. Said once, on the row it follows from.
 */
export function developerConsoleNote(key: keyof InstanceSettings["surfaces"], next: InstanceSettings["surfaces"], stopping: ReadonlyArray<keyof InstanceSettings["surfaces"]>): string | null {
  if (key === "app") return next.api || next.mcp ? "The developer console stays while the API or the MCP server is on." : null;
  if (key !== "api" && key !== "mcp") return null;
  if (next.api || next.mcp) return null;
  // Both going at once: say it on the second, so it is read after both.
  const last = stopping.includes("mcp") ? "mcp" : "api";
  return key === last ? "The developer console goes with it, so nobody can make or revoke a key." : null;
}

function Line({ label, hint, children }: { label: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-4 px-4 py-2">
      <div>
        <p className="text-[13px] font-medium">{label}</p>
        {hint ? <p className="text-[12px] text-muted-foreground">{hint}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">{children}</div> : null}
    </div>
  );
}

/** One group of settings: its name and what it covers on the left, the controls on the right; stacked on narrow screens. */
function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 py-8 first:pt-2 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 className="text-[13px] font-semibold">{title}</h2>
        <p className="mt-1 text-[12px] text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function SettingsView({ initial, phoneAppsNamed, source, overridden, ignored, save, reset, keptConversations, deployedKeepsChats }: SettingsViewProps) {
  const can = useOperatorCan();
  const [value, setValue] = useState(initial);
  const [state, setState] = useState<{ kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "reset" } | { kind: "error"; message: string }>({ kind: "idle" });
  // Whether there is anything saved here to forget, and whether what was saved is being left out.
  const [kept, setKept] = useState({ saved: overridden, ignored });
  const [resetting, setResetting] = useState(false);
  const deployed = source.includes("/") ? <span className="font-mono">{source.split("/").pop()}</span> : source;
  const set = (patch: Partial<InstanceSettings>) => {
    setValue((current) => ({ ...current, ...patch }));
    setState({ kind: "idle" });
  };
  // What the instance runs with now, so a second save compares against the first rather than the page load.
  const [saved, setSaved] = useState(initial);
  const [reviewing, setReviewing] = useState(false);
  // Switching keeping conversations off deletes them: confirmed on its own, typed, before anything else.
  const [forgetting, setForgetting] = useState<"save" | "reset" | null>(null);
  const stopsKeeping = saved.retainChats && !value.retainChats;
  const resetStopsKeeping = saved.retainChats && !deployedKeepsChats;
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const stopping = turnedOff(saved, value);
  const brand = { name: value.name || saved.name, symbol: value.logoSymbol || undefined, wordmark: value.logoWordmark || undefined, tint: value.logoTint };

  const commit = async (confirmed = false) => {
    setReviewing(false);
    setForgetting(null);
    setState({ kind: "saving" });
    const result = await save(value, confirmed).catch(() => ({ ok: false as const, error: "The settings didn't save." }));
    if (result.ok) {
      setSaved(value);
      setKept({ saved: true, ignored: false });
    }
    setState(result.ok ? { kind: "saved" } : { kind: "error", message: result.error });
  };

  const forget = async (confirmed = false) => {
    setResetting(false);
    setForgetting(null);
    setState({ kind: "saving" });
    try {
      const settings = await reset(confirmed);
      setValue(settings);
      setSaved(settings);
      setKept({ saved: false, ignored: false });
      setState({ kind: "reset" });
    } catch {
      setState({ kind: "error", message: "The settings weren't reset." });
    }
  };

  // Switching a surface off takes it away from people straight away, so that save is reviewed first.
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (stopsKeeping) setForgetting("save");
    else if (stopping.length > 0) setReviewing(true);
    else void commit();
  };

  return (
    <ConsolePage title="Instance settings" description="What this instance is called, who can join, what it serves and what it allows.">
      <OwnersOnly allowed={can("change_settings")} what="these settings">
      <form onSubmit={submit}>
        {kept.ignored ? (
          <div role="status" className="mb-2 flex max-w-[920px] items-start gap-3 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
            <Badge tone="warn" className="shrink-0 whitespace-nowrap">Not applied</Badge>
            <p className="text-muted-foreground">What was saved here no longer makes a valid config in this version, so the instance is running on {deployed} as deployed. Save again to replace it, or reset.</p>
          </div>
        ) : null}
        <div className="max-w-[920px] divide-y divide-hairline">
          <Section title="Identity" description="What the instance is called, and where it lives.">
            <div className="flex flex-col gap-4 rounded-card border border-hairline bg-card p-4">
              <Field label="Name"><Input value={value.name} onChange={(event) => set({ name: event.target.value })} maxLength={40} required /></Field>
              <Field label="Domain" hint="The public hostname, used in code samples and links."><Input value={value.domain} onChange={(event) => set({ domain: event.target.value })} placeholder="video.example.com" className="font-mono" /></Field>
            </div>
          </Section>

          <Section title="Appearance" description="How the app and the console look, in both themes.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              <div className="p-3">
                <BrandPreview brand={brand} primary={{ dark: value.primaryDark, light: value.primaryLight }} />
              </div>
              <MarkRow kind="wordmark" label="Logo" fallback="shows the name" value={value.logoWordmark} brand={brand} onChange={(logoWordmark) => set({ logoWordmark })} />
              <MarkRow kind="symbol" label="Symbol" fallback="shows the first letter" value={value.logoSymbol} brand={brand} onChange={(logoSymbol) => set({ logoSymbol })} />
              <Line label="Match text colour" hint="White in the dark theme, black in the light. Off for a logo in colour.">
                <Switch checked={value.logoTint} onCheckedChange={(logoTint) => set({ logoTint })} aria-label="Match text colour" />
              </Line>
              <div className="flex flex-col gap-3 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Primary, dark theme"><ColourInput label="Primary, dark theme" value={value.primaryDark} placeholder="oklch(0.922 0 0)" onChange={(primaryDark) => set({ primaryDark })} /></Field>
                  <Field label="Primary, light theme"><ColourInput label="Primary, light theme" value={value.primaryLight} placeholder="oklch(0.205 0.006 286)" onChange={(primaryLight) => set({ primaryLight })} /></Field>
                </div>
                <p className="text-caption text-subtle-foreground">Any CSS colour. Blank keeps the default.</p>
              </div>
            </div>
          </Section>

          <Section title="Sign-up and privacy" description="Who can join, and what the instance keeps.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              <Line label="Who can sign up">
                {SIGN_UP.map((option) => (
                  <Chip key={option.value} selected={value.signUp === option.value} aria-pressed={value.signUp === option.value} onClick={() => set({ signUp: option.value })}>{option.label}</Chip>
                ))}
              </Line>
              <Line label="Keep prompts and outputs on this server" hint="Off, conversations are kept on people's devices and this server forgets each one an hour after its last message. On, they're kept here until deleted, and people see them on every device. The users' Privacy page says which.">
                <Switch checked={value.retainChats} onCheckedChange={(retainChats) => set({ retainChats })} aria-label="Keep prompts and outputs" />
              </Line>
            </div>
          </Section>

          <Section title="Surfaces" description="Which parts of the product this instance serves.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              {SURFACES.map((surface) => ((surface.key === "mobile" || surface.key === "mobileConsole") && !phoneAppsNamed ? (
                // With no app named, phones can't sign in whatever the switch says, so there is nothing to switch.
                <Line key={surface.key} label={surface.label} hint={surface.key === "mobileConsole" ? "Needs an iOS or Android app named in the config file, as above." : "No iOS or Android app is set up for this instance. Name one under mobile in the config file (mobile.ios.bundleId, mobile.android.applicationId) to offer it."} />
              ) : (
                <Line key={surface.key} label={surface.label} hint={surface.hint}>
                  <Switch checked={value.surfaces[surface.key]} onCheckedChange={(checked) => set({ surfaces: { ...value.surfaces, [surface.key]: checked } })} aria-label={surface.label} />
                </Line>
              )))}
              <Line label="Operator console" hint="This console. To run an instance without it, set surfaces.console to false in the config file.">
                <Switch checked disabled aria-label="Operator console, always on here" />
              </Line>
            </div>
          </Section>

          <Section title="Content policy" description="What people can make and see here.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              <Line label="Characters and companions" hint="Shows Characters in the app, including live calls.">
                <Switch checked={value.characters} onCheckedChange={(characters) => set({ characters })} aria-label="Characters and companions" />
              </Line>
              <Line label="Adult content" hint="Lets users switch it on for themselves, after confirming their age. Off by default for every user.">
                <Switch checked={value.adultContent} onCheckedChange={(adultContent) => set({ adultContent })} aria-label="Adult content" />
              </Line>
            </div>
          </Section>
        </div>

        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-hairline bg-panel px-4 py-3 md:-mx-6 md:px-6">
          <Button type="submit" variant="primary" disabled={!dirty || state.kind === "saving"}>{state.kind === "saving" ? "Saving…" : "Save changes"}</Button>
          {/* On a narrow screen the two buttons share a row and what they did reads underneath. */}
          <p role="status" className={`order-last basis-full text-[13px] sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0 ${state.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}>
            {state.kind === "saved" ? "Saved. It applies everywhere within 10 seconds." : state.kind === "reset" ? <>Reset. The instance runs on {deployed} as deployed.</> : state.kind === "error" ? state.message : dirty ? "Unsaved changes." : kept.ignored ? "What was saved here isn't being applied." : kept.saved ? <>Saved here over {deployed}, which is left as it is.</> : <>Running on {deployed} as deployed. A save is kept by this instance and leaves that config as it is.</>}
          </p>
          {kept.saved ? <Button type="button" variant="ghost" className="ml-auto" disabled={state.kind === "saving"} onClick={() => setResetting(true)}>Reset to deployed config</Button> : null}
        </div>
      </form>
      </OwnersOnly>

      <Sheet open={resetting} onOpenChange={setResetting} title="Reset settings to the deployed config?" description={`Everything saved on this page is forgotten, and the instance goes back to the config it was deployed with within 10 seconds. That can switch a surface on or off.${resetStopsKeeping ? " It also stops this server keeping conversations, which deletes them; you'll confirm that next." : ""} Capabilities keep their own settings.`}>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setResetting(false)}>Keep what's saved</Button>
          <Button variant="destructive" className="flex-1" onClick={() => (resetStopsKeeping ? (setResetting(false), setForgetting("reset")) : void forget())}>Reset</Button>
        </div>
      </Sheet>

      <Sheet
        open={reviewing}
        onOpenChange={setReviewing}
        title={`Turn off ${list(stopping.map((surface) => surface.name))}?`}
        description={`This applies as soon as you save. You can turn ${stopping.length > 1 ? "them" : "it"} back on here.`}
      >
        <ul className="mb-4 flex flex-col gap-2">
          {stopping.map((surface) => (
            <li key={surface.key} className="text-[13px]">
              <span className="font-medium">{surface.label}.</span>{" "}
              <span className="text-muted-foreground">{[surface.stops, developerConsoleNote(surface.key, value.surfaces, stopping.map((entry) => entry.key))].filter(Boolean).join(" ")}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setReviewing(false)}>{stopping.length > 1 ? "Keep them on" : "Keep it on"}</Button>
          <Button variant="destructive" className="flex-1" onClick={() => void commit()}>Turn off and save</Button>
        </div>
      </Sheet>

      <ForgetConversations
        open={forgetting !== null}
        count={keptConversations}
        then={forgetting ?? "save"}
        onCancel={() => setForgetting(null)}
        onConfirm={() => void (forgetting === "reset" ? forget(true) : commit(true))}
      />
    </ConsolePage>
  );
}
