import { createOperatorClient, mockProvider } from "@livepeer/api-client";
import type { InstanceConfig } from "@livepeer/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const given = vi.hoisted(() => ({ config: {} as Partial<InstanceConfig> }));
vi.mock("../instance", () => ({ instance: async () => given.config }));
vi.mock("../auth/secret", async (actual) => ({ ...(await actual<object>()), mockMode: () => true }));
const endOwn = vi.hoisted(() => vi.fn(async () => 0));
vi.mock("../agents", () => ({ agentConnections: () => ({ endOwn }) }));
vi.mock("../operator/client", () => ({ buildOperatorClient: async () => client }));

import { openTestDatabase } from "../data/testing";
import { leaveCompany, teamManagement } from "./manage";

const client = createOperatorClient({ provider: mockProvider(), env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1.3 } });
await openTestDatabase();

const sam = { userId: "usr_demo_sam", name: "Sam Whitfield" };
const priya = { userId: "usr_demo_priya", name: "Priya Raman", email: "priya@example.test" };
const surfaces = { app: true, console: true, api: true, mcp: true };
const selling: Partial<InstanceConfig> = { surfaces, payments: { provider: "mock", mode: "merchant" } as NonNullable<InstanceConfig["payments"]> };
const owned: Partial<InstanceConfig> = { surfaces, payments: { provider: "mock", mode: "owner" } as NonNullable<InstanceConfig["payments"]> };

const part = async (id: string) => (await mockProvider().workspaces.listMembers("wsp_company")).find((member) => member.user_id === id)?.role ?? null;
const working = async (id: string) => (await client.listPeopleApiKeys()).data.filter((key) => key.user_id === id && key.status === "active").map((key) => key.id).sort();

describe("the team, where the company has a workspace", () => {
  const team = teamManagement();
  beforeEach(async () => {
    given.config = selling;
    endOwn.mockClear();
    await team.add(sam, { ...sam, email: "sam@example.test" }, "owner");
  });

  it("gives someone the part in it that goes with their role, and leaves them in it when only the console goes", async () => {
    for (const [role, expected] of [["viewer", "member"], ["member", "admin"], ["owner", "owner"]] as const) {
      await team.add(sam, priya, role);
      expect(await part(priya.userId)).toBe(expected);
    }
    expect(await team.takeRole(sam, priya.userId)).toBe("done");
    expect([await team.roleOf(priya.userId), await part(priya.userId)]).toEqual([null, "member"]);
    expect(await working(priya.userId)).toEqual(["key_newsroom", "key_trailer_script"]);
    expect(endOwn).not.toHaveBeenCalled();
  });

  it("keeps owners in every workspace of the company's, others only where they were added, and lets those leave one alone", async () => {
    const { workspaces } = mockProvider();
    const { id } = await workspaces.create({ name: "Marketing", ownerId: sam.userId, paidBy: "instance" });
    const there = async (who: string) => (await workspaces.listMembers(id)).find((member) => member.user_id === who)?.role ?? null;
    await team.add(sam, priya, "member");
    expect(await there(priya.userId)).toBeNull();
    await client.addToWorkspace(id, { id: priya.userId, name: priya.name }, "admin");
    await team.takeRole(sam, priya.userId);
    expect(await there(priya.userId)).toBe("member");

    await leaveCompany(priya, id);
    expect([await there(priya.userId), await part(priya.userId)]).toEqual([null, "member"]);
    expect(endOwn).toHaveBeenCalledWith(priya.userId, id);
    await expect(leaveCompany(sam, id)).rejects.toThrow("Owners");

    await team.add(sam, priya, "owner");
    expect(await there(priya.userId)).toBe("owner");
    await team.setRole(sam, priya.userId, "member");
    await team.remove(sam, priya.userId);
    expect([await there(priya.userId), await part(priya.userId)]).toEqual([null, null]);
    await team.add(sam, priya, "viewer");
    await team.takeRole(sam, priya.userId);
    endOwn.mockClear();
  });

  it("takes someone out once, role or none, and stops the keys that spend from it and no others", async () => {
    expect(await team.remove(sam, priya.userId)).toBe("done");
    expect(await part(priya.userId)).toBeNull();
    // The one that is left spends from their own workspace.
    expect(await working(priya.userId)).toEqual(["key_newsroom"]);
    expect((await client.listSharedApiKeys()).data?.find((key) => key.made_by === priya.userId)?.status).toBe("active");
    expect(endOwn).toHaveBeenCalledWith(priya.userId, "wsp_company");
    expect(await team.remove(sam, priya.userId)).toBe("missing");
  });

  it("keeps its last owner, with their keys", async () => {
    const before = await working(sam.userId);
    await expect(leaveCompany(sam, "wsp_company")).rejects.toThrow("needs an owner");
    expect([await part(sam.userId), await working(sam.userId)]).toEqual(["owner", before]);
  });

  it("stops every key of someone taken off a team that has no workspace, and leaves their account", async () => {
    given.config = owned;
    await team.add(sam, priya, "viewer");
    expect(await team.remove(sam, priya.userId)).toBe("done");
    expect(await working(priya.userId)).toEqual([]);
    expect(endOwn).toHaveBeenCalledWith(priya.userId, null);
    expect(await mockProvider().identity.getUser(priya.userId)).toMatchObject({ status: "active" });
    // Someone with no role there is on no list of the team's.
    expect(await team.remove(sam, priya.userId)).toBe("missing");
  });
});
