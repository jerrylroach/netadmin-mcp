import { describe, expect, it } from "vitest";
import { MockRouter } from "../src/backend/mock.js";
import { priorityFor, triage } from "../src/triage.js";
import type { LogEvent } from "../src/types.js";
import { callJson, connect } from "./helpers.js";

const NOW = new Date("2026-01-15T12:00:00Z");
const ev = (over: Partial<LogEvent>): LogEvent => ({ id: "x", timestamp: "2026-01-15T08:00:00Z", severity: "info", category: "system", message: "m", ...over });

const MOCK_LOG = await new MockRouter().getLog({ limit: 500 });

describe("triage rules", () => {
  it("maps score to priority at thresholds", () => {
    expect(priorityFor(39)).toBe("low");
    expect(priorityFor(40)).toBe("medium");
    expect(priorityFor(79)).toBe("medium");
    expect(priorityFor(80)).toBe("high");
  });

  it("scores by severity alone when no other rule matches", () => {
    const [r] = triage([ev({ severity: "error", category: "system" })], NOW);
    expect(r?.score).toBe(70);
    expect(r?.matchedRules).toEqual(["base-severity"]);
  });

  it("escalates repeated auth failures from one source", () => {
    const burst = Array.from({ length: 5 }, (_, i) => ev({ id: `a${i}`, severity: "warning", category: "auth-failure", sourceIp: "203.0.113.9" }));
    const [r] = triage(burst, NOW);
    expect(r?.matchedRules).toContain("repeated-auth-failure");
    expect(r?.score).toBe(70);
    const single = triage([burst[0] as LogEvent], NOW)[0];
    expect(single?.matchedRules).not.toContain("repeated-auth-failure");
  });

  it("every result explains every rule that fired, with signed points summing to the score", () => {
    for (const r of triage(MOCK_LOG, NOW)) {
      expect(r.explanation).toHaveLength(r.matchedRules.length);
      const sum = r.explanation.reduce((s, line) => s + Number(/^([+-]?\d+)/.exec(line)?.[1]), 0);
      expect(Math.max(0, sum)).toBe(r.score);
    }
  });

  it("is deterministic and sorted by score descending", () => {
    const events = MOCK_LOG;
    const a = triage(events, NOW);
    expect(triage(events, NOW)).toEqual(a);
    for (let i = 1; i < a.length; i++) expect((a[i - 1]?.score ?? 0) >= (a[i]?.score ?? 0)).toBe(true);
  });

  it("never lets the firewall-block discount push a score below zero", () => {
    const [r] = triage([ev({ severity: "debug", category: "firewall-block" })], NOW);
    expect(r?.score).toBe(0);
  });
});

describe("alert_triage on the mock router", () => {
  it("ranks the thermal critical and the brute-force burst among the top results", async () => {
    const res = (await callJson(await connect(), "alert_triage", { minPriority: "low", limit: 50 })) as { results: { priority: string; event: LogEvent }[] };
    const top = res.results.slice(0, 6).map((r) => r.event.category);
    expect(top).toContain("system");
    expect(top).toContain("auth-failure");
    const low = res.results.filter((r) => r.event.category === "firewall-block");
    expect(low.every((r) => r.priority === "low")).toBe(true);
  });

  it("minPriority=high returns only high", async () => {
    const res = (await callJson(await connect(), "alert_triage", { minPriority: "high" })) as { results: { priority: string }[] };
    expect(res.results.length).toBeGreaterThan(0);
    expect(res.results.every((r) => r.priority === "high")).toBe(true);
  });
});

