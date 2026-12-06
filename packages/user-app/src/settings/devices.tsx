"use client";

import type { BrowserSession, DeviceSession } from "@livepeer/api-client/types";
import { Button, Card, EmptyState, Sheet } from "@livepeer/ui";
import { Monitor, Smartphone } from "lucide-react";
import { useState } from "react";

import { usePhonesAvailable } from "../shell/app-available";

const when = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const PLATFORM: Record<DeviceSession["platform"], string> = { ios: "iPhone or iPad", android: "Android" };

export interface DevicesSettingsProps {
  /** The browsers signed in on the web, this one among them. */
  browsers: BrowserSession[];
  /** Signs another browser out; answers whether it was signed in. */
  revokeBrowser: (id: string) => Promise<boolean>;
  /** Signs every browser but this one out; answers whether it was done. */
  revokeOtherBrowsers: () => Promise<boolean>;
  devices: DeviceSession[];
  /** Signs a device out; answers whether it was signed in. */
  revoke: (id: string) => Promise<boolean>;
}

/** What is about to be signed out, once the person confirms. */
type Pending = { kind: "browser"; id: string; name: string } | { kind: "device"; id: string; name: string } | { kind: "others" };

/**
 * Where the account is signed in: its browsers, and its phones and tablets where the instance serves the
 * app on them. Each can be signed out from here, and every other browser at once.
 */
export function DevicesSettings({ browsers: initialBrowsers, revokeBrowser, revokeOtherBrowsers, devices: initialDevices, revoke }: DevicesSettingsProps) {
  const phones = usePhonesAvailable();
  const [browsers, setBrowsers] = useState(initialBrowsers);
  const [devices, setDevices] = useState(initialDevices);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = browsers.filter((browser) => !browser.current);

  async function signOut(target: Pending) {
    setError(null);
    if (target.kind === "others") {
      if (await revokeOtherBrowsers().catch(() => false)) setBrowsers((current) => current.filter((entry) => entry.current));
      else setError("Your other browsers weren’t signed out. Try again.");
      return;
    }
    const done = await (target.kind === "browser" ? revokeBrowser : revoke)(target.id).catch(() => false);
    if (!done) setError(`“${target.name}” wasn’t signed out. Try again.`);
    else if (target.kind === "browser") setBrowsers((current) => current.filter((entry) => entry.id !== target.id));
    else setDevices((current) => current.filter((entry) => entry.id !== target.id));
  }

  return (
    <>
      {error ? <p role="alert" className="mb-3 text-body text-destructive">{error}</p> : null}

      <section aria-labelledby="devices-browsers">
        <div className="mb-3 flex min-h-8 items-center justify-between gap-4">
          <h2 id="devices-browsers" className="text-body font-semibold">Browsers</h2>
          {others.length > 0 ? <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "others" })}>Sign out everywhere else</Button> : null}
        </div>
        <Card className="divide-y divide-hairline">
          {browsers.map((browser) => (
            <div key={browser.id} className="flex items-center gap-4 px-4 py-3">
              <Monitor className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-medium">{browser.name}</p>
                <p className="font-mono text-caption text-subtle-foreground">{browser.current ? "This browser" : `last used ${when(browser.last_used_at)}`} · signed in {when(browser.created_at)}</p>
              </div>
              {browser.current ? null : <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "browser", id: browser.id, name: browser.name })}>Sign out</Button>}
            </div>
          ))}
        </Card>
        <p className="mt-2 text-caption text-subtle-foreground">A browser stays signed in for 30 days after you last use it.</p>
      </section>

      {phones ? (
        <section aria-labelledby="devices-phones" className="mt-8">
          <h2 id="devices-phones" className="mb-3 flex min-h-8 items-center text-body font-semibold">Phones and tablets</h2>
          {devices.length === 0 ? (
            <EmptyState icon={Smartphone} title="No phones signed in" body="When you sign in on the iPhone or Android app, the device shows up here, and you can sign it out from anywhere." />
          ) : (
            <Card className="divide-y divide-hairline">
              {devices.map((device) => (
                <div key={device.id} className="flex items-center gap-4 px-4 py-3">
                  <Smartphone className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium">{device.name}</p>
                    <p className="font-mono text-caption text-subtle-foreground">{PLATFORM[device.platform]} · last used {when(device.last_used_at)}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "device", id: device.id, name: device.name })}>Sign out</Button>
                </div>
              ))}
            </Card>
          )}
        </section>
      ) : null}

      <Sheet
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending?.kind === "others" ? "Sign out everywhere else?" : `Sign out “${pending?.name ?? ""}”?`}
        description={pending?.kind === "others" ? "Every browser but this one is asked to sign in again the next time it’s used. Phones stay signed in." : "It’s signed out the next time it’s used. Signing in again on it brings it back."}
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setPending(null)}>Cancel</Button>
          <Button
            variant="destructive"
            className="flex-1"
            onClick={() => {
              const target = pending;
              setPending(null);
              if (target) void signOut(target);
            }}
          >
            Sign out
          </Button>
        </div>
      </Sheet>
    </>
  );
}
