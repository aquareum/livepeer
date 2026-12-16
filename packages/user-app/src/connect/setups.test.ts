import { describe, expect, it } from "vitest";

import { agentSetups, onTheInternet, serverName } from "./setups";

const server = "https://video.example.com/api/mcp";
const setups = agentSetups({ server, instanceName: "Harbour Films!" });
const href = (id: string) => setups.find((setup) => setup.id === id)!.steps[0]!.link!.href;

describe("connecting an agent", () => {
  it("names the instance in letters every agent takes", () => {
    expect(serverName("Harbour Films!")).toBe("harbour-films");
    expect(serverName("映像")).toBe("video");
  });

  it("puts the address and the name in the links that install it", () => {
    const cursor = new URL(href("cursor")).searchParams;
    expect(cursor.get("name")).toBe("harbour-films");
    expect(JSON.parse(atob(cursor.get("config")!))).toEqual({ url: server });
    expect(JSON.parse(decodeURIComponent(href("vs-code").split("?")[1]!))).toEqual({ name: "harbour-films", type: "http", url: server });
  });

  it("asks for a key only where there is no browser to sign in with", () => {
    expect(setups.filter(({ steps }) => steps.some(({ code }) => code?.includes("API_KEY"))).map(({ id }) => id)).toEqual(["other"]);
  });

  it("knows an address that agents on the internet can't reach", () => {
    expect(onTheInternet("https://video.example.com")).toBe(true);
    for (const origin of ["http://localhost:3100", "http://video.example.com", "https://localhost", "https://192.168.1.4", "https://172.20.0.2", "https://studio.local"]) expect(onTheInternet(origin)).toBe(false);
  });
});
