import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readWebhook } from "./settings";
import { discordBody, signature, slackBody, teamsBody, webhookSender, type WebhookMessage } from "./send";

const SECRET = `whsec_${Buffer.alloc(32, 7).toString("base64")}`;
const read = (url?: string, secret?: string) => readWebhook((name) => ({ ALERT_WEBHOOK_URL: url, ALERT_WEBHOOK_SECRET: secret })[name]);
const message: WebhookMessage = { type: "alert", timestamp: "2026-12-25T00:00:00.000Z", data: { instance: "Acme <Video>", kind: "funds_low", over: false, title: "Funds are running low", about: "Jobs stop when the money runs out.", url: "https://video.acme.test/console/funding" } };

describe("the webhook's settings", () => {
  it("are optional, and say which part is wrong without repeating it", () => {
    expect(read()).toBeNull();
    expect(read("https://hooks.example.com/a?token=t", SECRET)).toMatchObject({ ok: true, value: { host: "hooks.example.com", service: "other" } });
    for (const [url, secret, problem] of [
      [undefined, SECRET, "ALERT_WEBHOOK_URL missing"],
      ["hooks.example.com/a", SECRET, "ALERT_WEBHOOK_URL isn't a web address"],
      ["ftp://hooks.example.com", SECRET, "ALERT_WEBHOOK_URL isn't a web address"],
      ["https://me:pw@hooks.example.com", SECRET, "ALERT_WEBHOOK_URL isn't a web address"],
      ["http://hooks.example.com/a", SECRET, "ALERT_WEBHOOK_URL has to start with https"],
      ["https://hooks.example.com/a", undefined, "ALERT_WEBHOOK_SECRET missing"],
      ["https://hooks.example.com/a", "a-password", "ALERT_WEBHOOK_SECRET isn't whsec_ followed by 24 to 64 bytes in base64"],
      ["https://hooks.example.com/a", "whsec_c2hvcnQ=", "ALERT_WEBHOOK_SECRET isn't whsec_ followed by 24 to 64 bytes in base64"],
    ] as const) expect(read(url, secret)).toEqual({ ok: false, problem });
  });

  it("allow an address that isn't encrypted only on the server or its own network", () => {
    for (const url of ["http://localhost:5678/a", "http://n8n:5678/a", "http://192.168.1.20/a", "http://[::1]:9000/a"]) expect([url, read(url, SECRET)?.ok]).toEqual([url, true]);
    // The last two only look like the start of a private address.
    for (const url of ["http://8.8.8.8/a", "http://[2606:4700::1]/a", "http://fcm.example.com/a", "http://10.example.com/a"]) expect([url, read(url, SECRET)?.ok]).toEqual([url, false]);
  });

  it("know Slack and Discord, whose addresses are their secrets", () => {
    expect(read("https://hooks.slack.com/services/T0/B0/x")).toMatchObject({ ok: true, value: { service: "slack", key: null } });
    expect(read("https://hooks.slack.com.example.com/services")).toMatchObject({ ok: false });
    for (const host of ["discord.com", "discordapp.com", "ptb.discord.com"]) expect(read(`https://${host}/api/webhooks/1/x`)).toMatchObject({ ok: true, value: { service: "discord", key: null } });
    for (const url of ["https://discord.com/channels/1", "https://notdiscord.com/api/webhooks/1/x"]) expect(read(url)).toMatchObject({ ok: false });
  });
});

describe("a call to the webhook", () => {
  const got: Array<{ url: string; headers: IncomingHttpHeaders; body: string }> = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk)).on("end", () => {
      got.push({ url: request.url!, headers: request.headers, body });
      const status = Number(request.url!.slice(1)) || 200;
      response.writeHead(status, status === 302 ? { location: "/200" } : {}).end("a secret of the receiver's");
    });
  });
  let at = "";
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());
  const to = (path: string) => {
    const settings = read(`${at}${path}`, SECRET);
    if (!settings?.ok) throw new Error("not settings");
    return webhookSender(settings.value, () => 1_700_000_000_000);
  };

  it("is signed as Standard Webhooks describes", async () => {
    // The specification's own example.
    expect(signature(Buffer.from("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "base64"), "msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330, '{"test": 2432232314}')).toBe("v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
    expect(await to("/200").send("msg_1", message)).toEqual({ sent: true });
    const { headers, body } = got.at(-1)!;
    expect(JSON.parse(body)).toEqual(message);
    expect(headers).toMatchObject({ "content-type": "application/json", "webhook-id": "msg_1", "webhook-timestamp": "1700000000", "webhook-signature": signature(Buffer.alloc(32, 7), "msg_1", 1_700_000_000, body) });
  });

  it("says why it didn't arrive, less what the receiver said, and follows it nowhere", async () => {
    expect(await to("/503").send("msg_2", message)).toEqual({ sent: false, problem: "the receiver answered 503" });
    const before = got.length;
    expect(await to("/302").send("msg_3", message)).toEqual({ sent: false, problem: "the receiver sent it on to another address, which isn't followed" });
    expect(got).toHaveLength(before + 1);
    const nobody = read("http://127.0.0.1:1/", SECRET);
    expect(nobody?.ok && (await webhookSender(nobody.value).send("msg_4", message))).toEqual({ sent: false, problem: "the receiver couldn't be reached" });
  });

  it("is a message in Slack's own shape for Slack, with nothing in it read as markup", () => {
    expect(JSON.parse(slackBody(message))).toEqual({ text: "*Acme &lt;Video&gt;: Funds are running low*\nJobs stop when the money runs out.\n<https://video.acme.test/console/funding|Open the console>" });
  });

  it("is a message in Discord's own shape for Discord, which mentions nobody and has nothing in it read as markup", () => {
    const sent = JSON.parse(discordBody({ ...message, data: { ...message.data, title: "*Funds* are `low`", about: "@everyone [see](https://x.test) <@1>" } })) as { content: string; allowed_mentions: unknown };
    expect(sent.content).toBe("**Acme \\<Video\\>: \\*Funds\\* are \\`low\\`**\n@everyone \\[see\\](https://x.test) \\<@1\\>\n[Open the console](https://video.acme.test/console/funding)");
    expect(sent.allowed_mentions).toEqual({ parse: [] });
    const long = JSON.parse(discordBody({ ...message, data: { ...message.data, about: "x".repeat(5000) } })) as { content: string };
    expect(long.content).toHaveLength(2000);
    expect(long.content.endsWith("/console/funding)")).toBe(true);
    // Wherever it is cut, an escape and a character stay whole.
    for (const about of ["*".repeat(3000), `x${"*".repeat(3000)}`, "🎬".repeat(1500), `x${"🎬".repeat(1500)}`]) {
      const { content } = JSON.parse(discordBody({ ...message, data: { ...message.data, about } })) as { content: string };
      expect(content.length).toBeLessThanOrEqual(2000);
      expect(content).toMatch(/(?:\\\*|🎬)\n\[Open/u);
    }
  });

  it("is a card for Teams, whose words are shown as they are", () => {
    const sent = JSON.parse(teamsBody(message)) as { type: string; attachments: Array<{ contentType: string; content: { body: Array<{ type: string; inlines: Array<{ text: string }> }>; actions?: unknown } }> };
    expect(sent).toMatchObject({ type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: { type: "AdaptiveCard", actions: [{ type: "Action.OpenUrl", url: "https://video.acme.test/console/funding" }] } }] });
    expect(sent.attachments[0]!.content.body.map(({ type, inlines }) => [type, inlines[0]!.text])).toEqual([["RichTextBlock", "Acme <Video>: Funds are running low"], ["RichTextBlock", "Jobs stop when the money runs out."]]);
    expect(JSON.parse(teamsBody({ ...message, data: { ...message.data, url: null } })).attachments[0].content).not.toHaveProperty("actions");
  });
});
