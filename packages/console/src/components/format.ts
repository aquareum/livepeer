import type { Offering } from "@livepeer/api-client";
import { modelWords, sizeWords } from "@livepeer/api-client/makes";

export const usd = (value: number | string | null | undefined, digits = 2): string => {
  const amount = Number(value ?? 0);
  if (amount !== 0 && Math.abs(amount) < 0.01) return `${amount < 0 ? "-" : ""}$${Math.abs(amount).toPrecision(2)}`;
  return new Intl.NumberFormat("en", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
};

/** The figure in `networkPrice`, to sort by: dollars a run, or an hour. Null when no price is known. */
export const networkAmount = ({ rate_low: low }: Pick<Offering, "rate_low">): number | null => (low?.price_usd ? Number(low.price_usd) * (low.unit === "seconds" ? 3600 : 1) : null);

/** What the network asks for a model: "$0.04" a run, or "$1.20/hr" for one billed by the time it takes. */
export function networkPrice({ rate_low: low }: Pick<Offering, "rate_low">): string {
  if (!low?.price_usd) return "—";
  const perSecond = low.unit === "seconds";
  const amount = networkAmount({ rate_low: low }) ?? 0;
  return `$${amount < 0.01 ? amount.toPrecision(1) : amount.toFixed(3).replace(/0$/, "")}${perSecond ? "/hr" : ""}`;
}

/** A change's name in words, for one that was refused and so has no sentence of its own: "operator_cancel_job" is "Cancel job". */
export function changeName(operation: string): string {
  const words = operation.replace(/^operator_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const count = (value: number): string => new Intl.NumberFormat("en").format(value);

/** A time as a number, to sort by. Null when there is none. */
export const moment = (value: string | null | undefined): number | null => (value ? Date.parse(value) : null);

/** In the zone given, or where this runs. On a page use `When`, which knows where the reader is. */
export const dateTime = (value: string | null | undefined, timeZone?: string): string =>
  value ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone } : {}) }).format(new Date(value)) : "—";

export function ago(value: string | null | undefined, now = Date.now()): string {
  if (!value) return "never";
  const seconds = Math.max(0, Math.round((now - Date.parse(value)) / 1000));
  // Seconds would differ between the server's page and the browser's.
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
}

/** How long something took or has lasted: "900 ms", "9.2 s", "4 min", "1 h 5 min". */
export function span(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return minutes % 60 === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** "Key expires in 3 days", in its last week. Null before that, and once it is over. */
export function keyEnding(at: string | null, now = Date.now()): string | null {
  const left = at ? Date.parse(at) - now : 0;
  if (left <= 0 || left > 7 * 86_400_000) return null;
  const days = Math.ceil(left / 86_400_000);
  return `Key expires in ${days === 1 ? "less than a day" : `${days} days`}`;
}

/** "Expires in 2 days", or in hours on its last day. */
export function expiring(at: string, now = Date.now()): string {
  const hours = Math.ceil((Date.parse(at) - now) / 3_600_000);
  if (hours <= 0) return "Expired";
  const [amount, unit] = hours > 24 ? [Math.round(hours / 24), "day"] : [hours, "hour"];
  return `Expires in ${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** How long something has waited, to the second until it has been a minute: it is read while it counts. */
export const wait = (ms: number): string => (ms < 60_000 ? `${Math.floor(ms / 1000)} s` : span(ms));

/** A size as people say it: "5.6 GB". */
export function size(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const step = bytes < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3));
  const value = bytes / 1000 ** step;
  return `${step === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[step]}`;
}

/** A day without its time, "Dec 21": for something that ends on a date. */
export const day = (value: string | null | undefined): string => (value ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(value)) : "—");

export const host = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** An app's name in words, with its size when it is one size of a model. */
export const label = (app: string): string => [modelWords(app), sizeWords(app)].filter(Boolean).join(", ");
