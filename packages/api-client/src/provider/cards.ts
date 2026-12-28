import { CardPaymentsError, type CardLimits, type CardPayment, type PaymentProvider } from "./types";

/** Asking may add the payment to the funds as well, which the service gives the engine 35 seconds for. */
const READ_TIMEOUT_MS = 45_000;
const TIMEOUT_MS = 25_000;
/** The page waits for this one before it is shown. */
const LIMITS_TIMEOUT_MS = 4_000;

/**
 * The card payment service beside the clearinghouse (`apps/card-payments`). For paying into the instance's own funds it is
 * given the reader token, the least that says whose they are. Selling credit to a customer gives some of those funds away,
 * so that takes the tenant's admin token.
 */
export function createCards({ url, token }: { url: string; token: string }): PaymentProvider["cards"] {
  const call = async <T>(path: string, timeoutMs: number, body?: unknown): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(new URL(`/v1/card-payments${path}`, url), {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return (await response.json()) as T;
    } catch {
      throw new CardPaymentsError(null, null);
    }
    const { code } = ((await response.json().catch(() => null)) ?? {}) as { code?: unknown };
    throw new CardPaymentsError(response.status, typeof code === "string" ? code : null);
  };
  return {
    limits: () => call<CardLimits>("", LIMITS_TIMEOUT_MS),
    start: ({ amount, returnUrl, requestRef, customer }) => call<{ id: string; url: string }>("", TIMEOUT_MS, { amount, return_url: returnUrl, request_ref: requestRef, ...(customer ? { customer } : {}) }),
    async read(id) {
      // An id from an address bar goes into a path.
      if (!/^cs_\w{1,200}$/.test(id)) return null;
      try {
        return await call<CardPayment>(`/${id}`, READ_TIMEOUT_MS);
      } catch (error) {
        if (error instanceof CardPaymentsError && error.status === 404) return null;
        throw error;
      }
    },
  };
}
