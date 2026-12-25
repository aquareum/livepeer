import { createServer, type AddressInfo, type Server } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readSmtp } from "./settings";
import { reasonOf, smtpProblem, smtpSender } from "./smtp";

const read = (values: Record<string, string>) => readSmtp((name) => values[name]);
const SET = { SMTP_HOST: "smtp.example.test", SMTP_USERNAME: "resend", SMTP_PASSWORD: "a-secret-password", EMAIL_FROM: "alerts@example.test" };

describe("the mail server's settings", () => {
  it("are optional, and need only a server and an address to send from", () => {
    expect(read({})).toBeNull();
    expect(read({ SMTP_HOST: " ", EMAIL_FROM: "" })).toBeNull();
    expect(read(SET)).toEqual({ ok: true, value: { host: "smtp.example.test", port: 587, signIn: { user: "resend", password: "a-secret-password" }, from: "alerts@example.test" } });
    expect(read({ SMTP_HOST: "mail", SMTP_PORT: "25", EMAIL_FROM: "a@b.test" })).toEqual({ ok: true, value: { host: "mail", port: 25, signIn: null, from: "a@b.test" } });
  });

  it("say what is missing or wrong, and never a value", () => {
    const problem = (change: Record<string, string>) => {
      const result = read({ ...SET, ...change });
      return result && !result.ok ? result.problem : null;
    };
    expect(problem({ SMTP_HOST: "" })).toBe("SMTP_HOST missing");
    expect(problem({ EMAIL_FROM: "", SMTP_PASSWORD: "" })).toBe("EMAIL_FROM and SMTP_PASSWORD missing");
    expect(problem({ SMTP_USERNAME: "" })).toBe("SMTP_USERNAME missing");
    expect(problem({ SMTP_HOST: "https://smtp.example.test" })).toBe("SMTP_HOST isn't a host name");
    expect(problem({ SMTP_PORT: "smtp" })).toBe("SMTP_PORT isn't a port");
    for (const from of ["Livepeer <alerts@example.test>", "a@b.test, c@d.test", "alerts@example.test\r\nBcc: x@y.test", "alerts"]) expect(problem({ EMAIL_FROM: from })).toBe("EMAIL_FROM isn't an email address");
  });
});

/** A small mail server on this machine, which answers each command as told to or takes it. */
let server: Server | null = null;
async function mailServer(answers: Record<string, string[]> = {}) {
  const taken: string[] = [];
  const heard: string[] = [];
  const answer = (command: string, usual: string) => answers[command]?.shift() ?? usual;
  server = createServer((socket) => {
    let data: string[] | null = null;
    let rest = "";
    const say = (line: string) => socket.write(`${line}\r\n`);
    socket.on("error", () => undefined);
    say("220 test");
    socket.on("data", (chunk) => {
      const lines = (rest + chunk.toString()).split("\r\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        if (data) {
          if (line !== ".") data.push(line);
          else {
            taken.push(data.join("\n"));
            data = null;
            say(answer("END", "250 taken"));
          }
          continue;
        }
        heard.push(line);
        const command = line.split(/[ :]/)[0]!.toUpperCase();
        if (command === "DATA") {
          data = [];
          say("354 go on");
        } else if (command === "QUIT") socket.end("221 bye\r\n");
        // It has no encryption to offer.
        else say(answer(command, command === "STARTTLS" ? "502 not here" : "250 ok"));
      }
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return { taken, heard, settings: { host: "127.0.0.1", port: (server.address() as AddressInfo).port, signIn: null, from: "alerts@example.test" } };
}
afterEach(async () => {
  if (server) await new Promise((resolve) => server!.close(resolve));
  server = null;
});

const MESSAGE = { subject: "Livepeer: Funds are running low", text: "Funds are running low", html: "<p>Funds are running low</p>" };
const sender = (settings: Parameters<typeof smtpSender>[0], waits: number[] = []) => smtpSender(settings, async () => "Livepeer", async (ms) => void waits.push(ms));

describe("sending through a mail server", () => {
  it("hands over one message, from the instance to one person", async () => {
    const { taken, heard, settings } = await mailServer();
    expect(await sender(settings).send("sam@example.test", MESSAGE)).toEqual({ sent: true });
    expect(heard.filter((line) => /^(MAIL|RCPT)/.test(line))).toEqual(["MAIL FROM:<alerts@example.test>", "RCPT TO:<sam@example.test>"]);
    expect(taken).toHaveLength(1);
    expect(taken[0]).toMatch(/^From: Livepeer <alerts@example.test>$/m);
    expect(taken[0]).toMatch(/^Subject: Livepeer: Funds are running low$/m);
    expect(taken[0]).toMatch(/^Auto-Submitted: auto-generated$/m);
  });

  it("tries again when the server is busy, as the same message", async () => {
    const waits: number[] = [];
    const { taken, settings } = await mailServer({ END: ["451 later", "250 taken"] });
    expect(await sender(settings, waits).send("sam@example.test", MESSAGE)).toEqual({ sent: true });
    expect(waits).toHaveLength(1);
    const ids = taken.map((message) => /^Message-ID: (.+)$/m.exec(message)?.[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("says why it was refused in its own words, without trying again", async () => {
    const waits: number[] = [];
    const first = await mailServer({ RCPT: ["550 no such person sam@example.test"], MAIL: ["250 ok", "553 not yours"] });
    expect(await sender(first.settings, waits).send("sam@example.test", MESSAGE)).toEqual({ sent: false, problem: "the mail server refused the address" });
    expect(await sender(first.settings, waits).send("sam@example.test", MESSAGE)).toEqual({ sent: false, problem: "the mail server refused to send from EMAIL_FROM" });
    expect(waits).toEqual([]);
  });

  it("never sends a password to a server that won't encrypt", async () => {
    const { heard, settings } = await mailServer();
    const withPassword = { ...settings, signIn: { user: "resend", password: "a-secret-password" } };
    expect(await sender(withPassword).send("sam@example.test", MESSAGE)).toEqual({ sent: false, problem: "the mail server didn't offer an encrypted connection" });
    expect(await smtpProblem(withPassword)).toBe("the mail server didn't offer an encrypted connection");
    expect(heard.some((line) => line.startsWith("AUTH"))).toBe(false);
  });

  it("tells a wrong password and a bad certificate from a server that is away", () => {
    // As nodemailer reports them, from a real server.
    expect(reasonOf({ code: "EAUTH", responseCode: 535, command: "AUTH PLAIN", message: "Invalid login: 535 bad login" })).toEqual({ problem: "the mail server refused SMTP_USERNAME and SMTP_PASSWORD", again: false });
    expect(reasonOf({ code: "ESOCKET", command: "CONN", message: "self-signed certificate" })).toEqual({ problem: "the mail server's certificate isn't trusted, or is for another name", again: false });
    expect(reasonOf({ code: "ESOCKET", command: "CONN", message: "connect ECONNREFUSED 127.0.0.1:587" })).toEqual({ problem: "the mail server couldn't be reached", again: true });
  });

  it("says when the server can't be reached, after three tries", async () => {
    const waits: number[] = [];
    const { settings } = await mailServer();
    await new Promise((resolve) => server!.close(resolve));
    server = null;
    expect(await sender(settings, waits).send("sam@example.test", MESSAGE)).toEqual({ sent: false, problem: "the mail server couldn't be reached" });
    expect(waits).toHaveLength(2);
    expect(await smtpProblem(settings)).toBe("the mail server couldn't be reached");
  });
});
