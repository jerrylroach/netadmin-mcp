import { describe, expect, it } from "vitest";
import { MockRouter } from "../src/backend/mock.js";
import type { Device, LogEvent, TrafficSummary } from "../src/types.js";
import { callJson, connect } from "./helpers.js";

describe("MockRouter determinism", () => {
  it("same seed gives identical output; different seed differs", async () => {
    const a = await new MockRouter({ seed: 7 }).getStatus();
    const b = await new MockRouter({ seed: 7 }).getStatus();
    const c = await new MockRouter({ seed: 8 }).getStatus();
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("only uses documentation/private address ranges", async () => {
    const devices = await new MockRouter().listDevices();
    for (const d of devices) expect(d.ip).toMatch(/^192\.168\.50\./);
    expect((await new MockRouter().getStatus()).wan.ip).toBe("192.0.2.10");
  });
});

describe("tools", () => {
  it("router_status returns WAN health", async () => {
    const s = (await callJson(await connect(), "router_status")) as { wan: { up: boolean } };
    expect(s.wan.up).toBe(true);
  });

  it("attached_devices filters unknown devices", async () => {
    const client = await connect();
    const all = (await callJson(client, "attached_devices")) as Device[];
    const unknown = (await callJson(client, "attached_devices", { onlyUnknown: true })) as Device[];
    expect(all.length).toBeGreaterThan(unknown.length);
    expect(unknown.map((d) => d.hostname)).toEqual(["unknown-esp32"]);
  });

  it("router_log honours limit, minSeverity and sinceMinutes", async () => {
    const client = await connect();
    const logs = (await callJson(client, "router_log", { limit: 3 })) as LogEvent[];
    expect(logs).toHaveLength(3);
    const errs = (await callJson(client, "router_log", { minSeverity: "error" })) as LogEvent[];
    expect(errs.length).toBeGreaterThan(0);
    for (const e of errs) expect(["error", "critical"]).toContain(e.severity);
    const recent = (await callJson(client, "router_log", { sinceMinutes: 10 })) as LogEvent[];
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.length).toBeLessThan(10);
  });

  it("traffic_summary ranks top talkers", async () => {
    const t = (await callJson(await connect(), "traffic_summary", { topN: 3 })) as TrafficSummary;
    expect(t.topTalkers).toHaveLength(3);
    expect(t.topTalkers[0]?.hostname).toBe("unknown-esp32");
  });
});

describe("input validation (zod)", () => {
  it.each([
    ["router_log", { limit: 0 }],
    ["router_log", { limit: 501 }],
    ["router_log", { minSeverity: "fatal" }],
    ["router_log", { limit: "ten" }],
    ["traffic_summary", { windowHours: 1000 }],
    ["alert_triage", { minPriority: "urgent" }],
    ["attached_devices", { onlyUnknown: "yes" }],
  ])("rejects bad input to %s %j", async (name, args) => {
    const client = await connect();
    let rejected: boolean;
    try {
      const res = await client.callTool({ name, arguments: args });
      rejected = res.isError === true;
    } catch {
      rejected = true;
    }
    expect(rejected).toBe(true);
  });
});
