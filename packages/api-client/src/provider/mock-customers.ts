import { sampleCost } from "../mock/offerings";
import type { Customer, CustomerKey, Money, PaymentProvider, UsageEntry } from "./types";

const HOUR = 3600_000;
const usd = (amount: number): Money => ({ amount: amount.toFixed(2), currency: "USD" });

type Kept = Omit<Customer, "spent" | "jobs" | "last_used_at">;

/** Fictional customers of a video product, each with how many jobs they ran. The first two have limits. */
const SEED: ReadonlyArray<[external: string, name: string | null, email: string | null, status: Customer["status"], limit: number | null, jobs: number]> = [
  ["acct_2041", "Fernhill Media", "video@fernhill.example.test", "active", 40, 31],
  ["acct_2057", "Osprey Lane", "studio@ospreylane.example.test", "active", 15, 24],
  ["acct_2063", "Marguerite Oduya", null, "active", null, 12],
  ["acct_2088", null, null, "active", null, 5],
  ["acct_1990", "Tidewater Press", "ops@tidewater.example.test", "inactive", null, 9],
];
const APPS = ["text-to-video", "text-to-image", "image-to-video", "video-understanding"];

const idOf = (index: number) => `cus_${(7001 + index * 37).toString(36)}`;

/** Every job the sample customers ran. The engine's sample list has the same jobs, so what a customer ran is the same wherever it is read. */
export function mockCustomerRuns(): UsageEntry[] {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  return SEED.flatMap(([, , , status, , jobs], customer) =>
    Array.from({ length: jobs }, (_, index): UsageEntry => {
      const app = APPS[(index * 3 + customer) % APPS.length] as string;
      const wholesale = sampleCost(app);
      return {
        id: `0194${(customer * 256 + index).toString(16).padStart(4, "0")}-7c2e-7a10-9f3b-${(0xb1b2c3d4e5 + index * 977).toString(16).padStart(12, "0")}`,
        user_id: idOf(customer),
        member_id: null,
        key_id: null,
        app,
        wholesale: { amount: wholesale.toFixed(6), currency: "USD" },
        credits: Math.ceil(wholesale * 100),
        status: index % 11 === 8 ? "failed_after_payment" : "delivered",
        created_at: new Date(now - ((status === "inactive" ? 240 : 1 + customer) + index * 7.5) * HOUR).toISOString(),
      };
    }),
  );
}

/** The customers area of the mock provider: kept in memory, like the rest of it. */
export function mockCustomers(): PaymentProvider["customers"] {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR).toISOString();
  const kept: Kept[] = SEED.map(([external_id, name, email, status, limit], index) => ({ id: idOf(index), external_id, name, email, status, limit: limit === null ? null : usd(limit), created_at: at(24 * (41 - index * 8)) }));
  const keys = new Map<string, CustomerKey[]>(kept.slice(0, 2).map((customer, index) => [customer.id, [{ id: `ckey_${index + 1}`, label: "Production", prefix: `cust_${index ? "9d1c" : "4fa8"}`, created_at: at(24 * (30 - index * 8)), revoked_at: null }]]));
  const usage = mockCustomerRuns();
  let made = 0;

  const usageOf = (id: string) => usage.filter((entry) => entry.user_id === id);
  const describe = (customer: Kept): Customer => {
    const entries = usageOf(customer.id);
    return { ...customer, spent: usd(entries.reduce((total, entry) => total + Number(entry.wholesale.amount), 0)), jobs: entries.length, last_used_at: entries[0]?.created_at ?? null };
  };
  const find = (id: string): Kept => {
    const customer = kept.find((entry) => entry.id === id);
    if (!customer) throw new Error("That customer isn't here.");
    return customer;
  };

  return {
    async list() {
      return kept.map(describe).sort((a, b) => (b.last_used_at ?? b.created_at).localeCompare(a.last_used_at ?? a.created_at));
    },
    async get(id) {
      const customer = kept.find((entry) => entry.id === id);
      return customer ? describe(customer) : null;
    },
    async upsert({ external_id, name, email }) {
      const external = external_id.trim();
      if (!/^[\x21-\x7e]{1,120}$/.test(external)) throw new Error("A customer's id has 1 to 120 characters and no spaces.");
      let customer = kept.find((entry) => entry.external_id === external);
      if (!customer) {
        made += 1;
        customer = { id: `cus_new${made}`, external_id: external, name: null, email: null, status: "active", limit: null, created_at: new Date().toISOString() };
        kept.push(customer);
      }
      if (name !== undefined) customer.name = name?.trim() || null;
      if (email !== undefined) customer.email = email?.trim() || null;
      return describe(customer);
    },
    async setStatus(id, status) {
      const customer = find(id);
      customer.status = status;
      return describe(customer);
    },
    async setLimit(id, limit) {
      const customer = find(id);
      if (limit && !(Number(limit.amount) > 0)) throw new Error("A limit has to be more than zero.");
      if (limit && Number(limit.amount) < Number(describe(customer).spent.amount)) throw new Error(`They have already spent $${describe(customer).spent.amount}. A limit can't be less than that.`);
      customer.limit = limit;
      return describe(customer);
    },
    async listUsage(id, limit = 50) {
      return usageOf(id).slice(0, limit);
    },
    async listKeys(id) {
      return (keys.get(id) ?? []).map((key) => ({ ...key }));
    },
    async createKey(id, label) {
      if (find(id).status !== "active") throw new Error("An inactive customer can't be given a key.");
      made += 1;
      const secret = `cust_${crypto.randomUUID().replaceAll("-", "")}`;
      const key: CustomerKey = { id: `ckey_new${made}`, label: label.trim() || "Key", prefix: secret.slice(0, 9), created_at: new Date().toISOString(), revoked_at: null };
      keys.set(id, [key, ...(keys.get(id) ?? [])]);
      return { key: { ...key }, secret };
    },
    async revokeKey(id, keyId) {
      const key = (keys.get(id) ?? []).find((entry) => entry.id === keyId);
      if (!key) throw new Error("That key isn't here.");
      key.revoked_at ??= new Date().toISOString();
      return { ...key };
    },
  };
}
