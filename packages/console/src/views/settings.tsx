"use client";

import { answered, Badge, Button, Chip, Field, Input, Sheet, Switch, cn } from "@livepeer/ui";
import { useState, type FormEvent, type ReactNode } from "react";

import { BrandPreview, ColourInput, MarkRow } from "../components/appearance";
import { ConsolePage } from "../components/parts";
import { creditRateProblem, LEAST_CREDIT_RATE, MOST_CREDIT_RATE } from "../credit-rate";
import { OwnersOnly, useOperatorCan } from "../shell/role";

const whole = new Intl.NumberFormat("en-US");

/** The editable part of the instance config. Mirrors packages/config's schema. */
export interface InstanceSettings {
  name: string;
  domain: string;
  signUp: "open" | "invite" | "closed";
  /** Who pays for what runs here. Null where the config doesn't say, and `SettingsViewProps.payer` is what that comes to. */
  mode: "owner" | "merchant" | null;
  /** Show customers credits in place of dollars. It changes nothing where the owner pays. */
  showCredits: boolean;
  /** How many credits a dollar is. */
  creditsPerUsd: number;
  /** The surfaces an operator can switch here. The console isn’t one: switching it off from inside would lock everyone out. */
  surfaces: { app: boolean; api: boolean; mcp: boolean; mobile: boolean; mobileConsole: boolean };
  characters: boolean;
  adultContent: boolean;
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
  /** What a config that names no mode comes to, as the instance runs now. */
  payer: "owner" | "merchant";
  /** Whether selling can be turned on: customers can pay by card, the payment provider can charge them, or the instance was deployed to sell. Otherwise it would raise prices and collect nothing. */
  canStartSelling: boolean;
  /** Whether the config names an iOS or Android app built for this instance; the phone switches are shown only with one. */
  phoneAppsNamed: boolean;
  /** What the instance was deployed with: a file's path, or words for an environment variable or the preset. A save never changes it. */
  source: string;
  /** Whether something has been saved here over the deployed config. */
  overridden: boolean;
  /** What was saved no longer makes a valid config, so the instance is running without it. */
  ignored: boolean;
  save: (settings: InstanceSettings) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Forgets what was saved here, and answers with the deployed config's own settings. */
  reset: () => Promise<InstanceSettings>;
}

const SIGN_UP: Array<{ value: InstanceSettings["signUp"]; label: string }> = [
  { value: "open", label: "Anyone" },
  { value: "invite", label: "By invitation" },
  { value: "closed", label: "Closed" },
];
const SURFACES: Array<{ key: keyof InstanceSettings["surfaces"]; label: string; name: string; hint: string; stops: string }> = [
  { key: "app", label: "Studio", name: "Studio", hint: "Where people chat, create and keep their videos.", stops: "Every user loses Chat, Create, Characters and Library, including anything they have open." },
  { key: "api", label: "API", name: "the API", hint: "For code that makes videos.", stops: "Apps and scripts built on the API stop working. Their keys stay valid, but every request is refused." },
  { key: "mcp", label: "MCP server", name: "the MCP server", hint: "For agents, such as Claude and Grok Build.", stops: "Agents connected over MCP lose their tools." },
  { key: "mobile", label: "Studio on phones", name: "Studio on phones", hint: "Turn it off to pause it, say while a bad release is fixed. Phones stay signed in.", stops: "Studio stops working on phones and says the service isn't offered there. Signed-in phones carry on when you turn it back on." },
  { key: "mobileConsole", label: "Console on phones", name: "the console on phones", hint: "For people with a role, behind Face ID or a fingerprint. Keys, pricing, billing and settings stay here.", stops: "The team's phones lose the console at once and say it isn't offered. Their phones stay enrolled and carry on when you turn it back on." },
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
  if (key === "app") return next.api || next.mcp ? "The API page stays while the API or the MCP server is on." : null;
  if (key !== "api" && key !== "mcp") return null;
  if (next.api || next.mcp) return null;
  // Both going at once: say it on the second, so it is read after both.
  const last = stopping.includes("mcp") ? "mcp" : "api";
  return key === last ? "The API page goes with it, so nobody can make or revoke a key." : null;
}

/** What starting to sell changes, worth reading before it does. */
const starting = (app: boolean): ReadonlyArray<{ what: string; then: string }> => [
  { what: "Prices", then: "Customers pay the network's price plus your markup, which you set for each model." },
  // Where customers sign in, whoever has no role is one of them.
  ...(app ? [{ what: "People already here", then: "Anyone without a role becomes a customer, and what is left of their budget becomes their balance. To keep someone on your team, invite them on Team first." }] : []),
  { what: "New pages", then: "Customers, Pricing and plans, and Billing are added to the sidebar." },
];

/** And what stopping does. */
const STOPPING: ReadonlyArray<{ what: string; then: string }> = [
  { what: "Your money", then: "Everyone here spends it from now on, customers included, up to what they have left." },
  { what: "Sign-up", then: "Nobody new can join without an invitation." },
  { what: "Customers, plans and Billing", then: "They leave the sidebar and nothing is deleted. Money already paid is not refunded." },
];

/** One setting. `stack` puts wide controls under the words on a narrow screen. */
function Line({ label, hint, stack = false, children }: { label: string; hint?: string; stack?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("flex min-h-[48px] justify-between px-4", stack ? "flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4 sm:py-2" : "items-center gap-4 py-2")}>
      <div>
        <p className="text-[13px] font-medium">{label}</p>
        {hint ? <p className="text-[12px] text-muted-foreground">{hint}</p> : null}
      </div>
      {children ? <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5", stack ? "sm:justify-end" : "justify-end")}>{children}</div> : null}
    </div>
  );
}

/** One group of settings: its name and what it covers on the left, the controls on the right; stacked on narrow screens. */
function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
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

export function SettingsView({ initial, payer, canStartSelling, phoneAppsNamed, source, overridden, ignored, save, reset }: SettingsViewProps) {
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
  // Starting or stopping selling is a save of its own, confirmed in a sheet.
  const [switching, setSwitching] = useState(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const stopping = turnedOff(saved, value);
  const selling = (value.mode ?? payer) === "merchant";
  const switched: InstanceSettings = selling ? { ...value, mode: "owner", signUp: value.signUp === "open" ? "invite" : value.signUp } : { ...value, mode: "merchant" };
  // Anyone may join only where they would pay for themselves and have somewhere to sign in to.
  const openAllowed = selling && value.surfaces.app;
  const rateProblem = value.creditsPerUsd === saved.creditsPerUsd ? null : creditRateProblem(value.creditsPerUsd);
  const brand = { name: value.name || saved.name, symbol: value.logoSymbol || undefined, wordmark: value.logoWordmark || undefined, tint: value.logoTint };

  const commit = async (next: InstanceSettings) => {
    setReviewing(false);
    setSwitching(false);
    setState({ kind: "saving" });
    const result = await answered(save(next)).catch(() => ({ ok: false as const, error: "The settings didn't save." }));
    if (result.ok) {
      setValue(next);
      setSaved(next);
      setKept({ saved: true, ignored: false });
    }
    setState(result.ok ? { kind: "saved" } : { kind: "error", message: result.error });
  };

  const forget = async () => {
    setResetting(false);
    setState({ kind: "saving" });
    try {
      const settings = await answered(reset());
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
    if (stopping.length > 0) setReviewing(true);
    else void commit(value);
  };

  return (
    <ConsolePage title="Settings" description="What this instance is called, who can join, what it serves and what it allows.">
      <OwnersOnly allowed={can("change_settings")} what="these settings">
      <form onSubmit={submit}>
        {kept.ignored ? (
          <div role="status" className="mb-2 flex max-w-[1040px] items-start gap-3 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
            <Badge tone="warn" className="shrink-0 whitespace-nowrap">Not applied</Badge>
            <p className="text-muted-foreground">What was saved here no longer makes a valid config in this version, so the instance is running on {deployed} as deployed. Save again to replace it, or reset.</p>
          </div>
        ) : null}
        <div className="max-w-[1040px] divide-y divide-hairline">
          <Section title="Identity" description="What the instance is called, and where it lives.">
            <div className="flex flex-col gap-4 rounded-card border border-hairline bg-card p-4">
              <Field label="Name"><Input value={value.name} onChange={(event) => set({ name: event.target.value })} maxLength={40} required /></Field>
              <Field label="Domain" hint="The public hostname, used in code samples and links."><Input value={value.domain} onChange={(event) => set({ domain: event.target.value })} placeholder="video.example.com" className="font-mono" /></Field>
            </div>
          </Section>

          <Section title="Selling" description="Who pays for what runs here.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              {/* One that already sells can always stop. The sheet asks first, so the switch moves once it is confirmed. */}
              {selling || canStartSelling ? (
                <Line label="Charge people through this instance" hint="When this is on, customers pay the prices you set, and you get pages for pricing and billing. When it's off, you pay for everything and people need an invitation to join. Leave it off if you bill people in your own product.">
                  <Switch checked={selling} disabled={state.kind === "saving"} onCheckedChange={() => setSwitching(true)} aria-label="Charge people through this instance" />
                </Line>
              ) : (
                <Line label="Charge people through this instance" hint="Not available yet. Connect your Stripe account first: docs/card-payments.md says how." />
              )}
              {selling ? (
                <Line stack label="What customers see" hint={value.showCredits ? "Your own costs stay in dollars." : "Prices, plans and balances are in dollars."}>
                  {([[false, "Dollars"], [true, "Credits"]] as const).map(([showCredits, label]) => (
                    <Chip key={label} selected={value.showCredits === showCredits} aria-pressed={value.showCredits === showCredits} onClick={() => set({ showCredits })}>{label}</Chip>
                  ))}
                </Line>
              ) : null}
              {selling && value.showCredits ? (
                <Line stack label="Credits in a dollar" hint={rateProblem ?? `Adding $10 gives ${whole.format(10 * value.creditsPerUsd)} credits. What things cost stays the same.`}>
                  <Input type="number" inputMode="numeric" min={value.creditsPerUsd === saved.creditsPerUsd ? undefined : LEAST_CREDIT_RATE} max={value.creditsPerUsd === saved.creditsPerUsd ? undefined : MOST_CREDIT_RATE} step="any" required aria-label="Credits in a dollar" aria-invalid={rateProblem !== null} value={Number.isNaN(value.creditsPerUsd) ? "" : value.creditsPerUsd} onChange={(event) => set({ creditsPerUsd: event.target.valueAsNumber })} className="w-28 text-right font-mono" />
                </Line>
              ) : null}
            </div>
          </Section>

          <Section title="Sign-up" description="Who can join.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              <Line stack label="Who can sign up" {...(openAllowed ? {} : { hint: !selling ? "By invitation or closed, since whoever joins spends your money." : "By invitation or closed, since with Studio off customers have nowhere to sign in." })}>
                {SIGN_UP.map((option) => (
                  <Chip key={option.value} selected={value.signUp === option.value} aria-pressed={value.signUp === option.value} disabled={option.value === "open" && !openAllowed && saved.signUp !== "open"} onClick={() => set({ signUp: option.value })}>{option.label}</Chip>
                ))}
              </Line>
            </div>
          </Section>

          <Section title="What's on" description="Turn off anything you don't use.">
            <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
              {/* Phones can't sign in until the config names an app built for them, so until then there is nothing to switch. */}
              {SURFACES.filter(({ key }) => phoneAppsNamed || (key !== "mobile" && key !== "mobileConsole")).map((surface) => (
                <Line key={surface.key} label={surface.label} hint={surface.hint}>
                  <Switch checked={value.surfaces[surface.key]} onCheckedChange={(checked) => set({ surfaces: { ...value.surfaces, [surface.key]: checked } })} aria-label={surface.label} />
                </Line>
              ))}
            </div>
          </Section>

          {/* Both settings are about Studio, on the web or on phones, so with neither there is nothing to set. */}
          {value.surfaces.app || value.surfaces.mobile ? (
            <Section title="Content policy" description="What people can make and see here.">
              <div className="divide-y divide-hairline rounded-card border border-hairline bg-card">
                <Line label="Characters and companions" hint="Shows Characters in Studio, including live calls.">
                  <Switch checked={value.characters} onCheckedChange={(characters) => set({ characters })} aria-label="Characters and companions" />
                </Line>
                <Line label="Adult content" hint="Lets users switch it on for themselves, after confirming their age. Off by default for every user.">
                  <Switch checked={value.adultContent} onCheckedChange={(adultContent) => set({ adultContent })} aria-label="Adult content" />
                </Line>
              </div>
            </Section>
          ) : null}

          <Section title="Appearance" description="How Studio and the console look, in both themes.">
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
        </div>

        {/* Over the page's bottom padding, so the bar ends where the page does. On a phone it reaches under the menu. */}
        <div className="sticky bottom-[calc(-1*var(--menu-room,0px))] -mx-4 mb-[calc(-48px-var(--menu-room,0px))] flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-hairline bg-panel px-4 pb-[calc(12px+var(--menu-room,0px))] pt-3 md:-mx-6 md:px-6">
          <Button type="submit" variant="primary" disabled={!dirty || state.kind === "saving"}>{state.kind === "saving" ? "Saving…" : "Save changes"}</Button>
          {/* On a narrow screen the two buttons share a row and what they did reads underneath. */}
          <p role="status" className={`order-last basis-full text-[13px] sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0 ${state.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}>
            {state.kind === "saved" ? "Saved. It applies everywhere within 10 seconds." : state.kind === "reset" ? <>Reset. The instance runs on {deployed} as deployed.</> : state.kind === "error" ? state.message : dirty ? "Unsaved changes." : kept.ignored ? "What was saved here isn't being applied." : kept.saved ? <>Saved here over {deployed}, which is left as it is.</> : <>Running on {deployed} as deployed. A save is kept by this instance and leaves that config as it is.</>}
          </p>
          {kept.saved ? <Button type="button" variant="ghost" className="ml-auto" disabled={state.kind === "saving"} onClick={() => setResetting(true)}>Reset to deployed config</Button> : null}
        </div>
      </form>
      </OwnersOnly>

      <Sheet open={resetting} onOpenChange={setResetting} title="Reset settings to the deployed config?" description={`Everything saved on this page is forgotten, and the instance goes back to the config it was deployed with within 10 seconds. That can switch a surface on or off. Models keep their own settings.`}>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setResetting(false)}>Keep what's saved</Button>
          <Button variant="destructive" className="flex-1" onClick={() => void forget()}>Reset</Button>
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
          <Button variant="destructive" className="flex-1" onClick={() => void commit(value)}>Turn off and save</Button>
        </div>
      </Sheet>

      <Sheet open={switching} onOpenChange={setSwitching} title={selling ? "Stop selling?" : "Start selling?"} description={`It applies within 10 seconds${canStartSelling ? ", and you can change it back here." : ". You can't turn it back on here until your Stripe account is connected."}${dirty ? " Your other changes on this page are saved too." : ""}`}>
        <ul className="mb-4 flex flex-col gap-2">
          {(selling ? STOPPING : starting(value.surfaces.app)).map(({ what, then }) => (
            <li key={what} className="text-[13px]">
              <span className="font-medium">{what}.</span> <span className="text-muted-foreground">{then}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setSwitching(false)}>{selling ? "Keep selling" : "Not now"}</Button>
          <Button variant="primary" className="flex-1" onClick={() => void commit(switched)}>{selling ? "Stop selling" : "Start selling"}</Button>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
