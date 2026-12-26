import { describe, expect, it } from "vitest";

import type { Alert } from "./decide";
import { alertEmail, testEmail } from "./email-compose";

const alert = (kind: Alert["kind"], rest: Partial<Alert> = {}): Alert => ({ kind, over: false, out: false, count: null, except: null, ...rest });
const BASE = "https://video.example.test";

describe("an alert as an email", () => {
  it("opens with the sentence a phone shows, then what it means and where to look", () => {
    const email = alertEmail("Livepeer", BASE, alert("funds_low", { out: true }))!;
    expect(email.subject).toBe("Livepeer: Funds have run out and jobs have stopped");
    expect(email.text.split("\n")).toEqual([
      "Funds have run out and jobs have stopped",
      "",
      "Nothing runs until money is added. Funding shows how to add it.",
      "",
      "Open Funding: https://video.example.test/console/funding",
      "",
      "--",
      "You're on the team that runs Livepeer. Choose what you're emailed in the console's alert settings: https://video.example.test/console/alerts/settings",
      "",
    ]);
  });

  it("has one for every alert but a phone being added", () => {
    const subjects = (["engine_not_ready", "jobs_failing", "jobs_waiting", "funds_low", "reports_waiting"] as const).map((kind) => alertEmail("Livepeer", BASE, alert(kind, { count: 12 }))!.subject);
    expect(new Set(subjects).size).toBe(5);
    expect(alertEmail("Livepeer", BASE, alert("phone_added"))).toBeNull();
  });

  it("leaves the links out while the instance doesn't know its address", () => {
    const email = testEmail("Livepeer", null);
    expect(email.text + email.html).not.toContain("href");
    expect(email.text).not.toContain("null");
    expect(email.html).not.toContain("null");
  });

  it("shows an instance's name as text, whatever is in it", () => {
    const { html } = testEmail(`Ann's <img src=x onerror="go()"> & co`, BASE);
    expect(html).not.toContain("<img");
    expect(html).toContain("Ann&#39;s &#60;img");
  });
});
