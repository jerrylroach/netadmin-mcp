import { severityRank, type LogEvent, type Severity } from "./types.js";

export type Priority = "high" | "medium" | "low";

export interface TriageContext {
  now: Date;
  /** Source IPs of devices the admin does not recognise; events mentioning them score higher. */
  allEvents: LogEvent[];
}

export interface TriageRule {
  id: string;
  description: string;
  /** Points added when the rule matches. Returns the points and a human-readable reason, or null. */
  evaluate(event: LogEvent, ctx: TriageContext): { points: number; reason: string } | null;
}

export interface TriagedEvent {
  event: LogEvent;
  score: number;
  priority: Priority;
  matchedRules: string[];
  explanation: string[];
}

const SEVERITY_POINTS: Record<Severity, number> = {
  debug: 0,
  info: 5,
  notice: 15,
  warning: 40,
  error: 70,
  critical: 100,
};

/** Every rule is a pure function of (event, context). Order does not affect scores. */
export const TRIAGE_RULES: readonly TriageRule[] = [
  {
    id: "base-severity",
    description: "Starting score from log severity (debug 0 ... critical 100).",
    evaluate: (e) => ({ points: SEVERITY_POINTS[e.severity], reason: `severity '${e.severity}' = ${SEVERITY_POINTS[e.severity]} base points` }),
  },
  {
    id: "repeated-auth-failure",
    description: "+30 when the same source IP has 5 or more auth failures in the log (brute-force pattern).",
    evaluate: (e, ctx) => {
      if (e.category !== "auth-failure" || !e.sourceIp) return null;
      const n = ctx.allEvents.filter((x) => x.category === "auth-failure" && x.sourceIp === e.sourceIp).length;
      return n >= 5 ? { points: 30, reason: `${n} auth failures from ${e.sourceIp} (brute-force pattern)` } : null;
    },
  },
  {
    id: "unknown-device-joined",
    description: "+25 when a device not on the allow-list joined the network.",
    evaluate: (e) =>
      e.category === "new-device" && /unknown/i.test(e.message)
        ? { points: 25, reason: "an unrecognised device joined the network" }
        : null,
  },
  {
    id: "wan-flapping",
    description: "+20 for WAN events when 2 or more WAN outages appear in the log (unstable uplink).",
    evaluate: (e, ctx) => {
      if (e.category !== "wan") return null;
      const outages = ctx.allEvents.filter((x) => x.category === "wan" && severityRank(x.severity) >= severityRank("error")).length;
      return outages >= 2 ? { points: 20, reason: `${outages} WAN outages in the log (flapping uplink)` } : null;
    },
  },
  {
    id: "capacity-pressure",
    description: "+10 for DHCP warnings (address pool running out).",
    evaluate: (e) => (e.category === "dhcp" && severityRank(e.severity) >= severityRank("warning") ? { points: 10, reason: "DHCP pool pressure can lock new devices out" } : null),
  },
  {
    id: "recent",
    description: "+10 if the event happened within the last 15 minutes.",
    evaluate: (e, ctx) => (ctx.now.getTime() - Date.parse(e.timestamp) <= 15 * 60_000 ? { points: 10, reason: "happened in the last 15 minutes" } : null),
  },
  {
    id: "benign-noise",
    description: "-10 for blocked inbound probes: the firewall already handled them.",
    evaluate: (e) => (e.category === "firewall-block" ? { points: -10, reason: "firewall already blocked it (informational)" } : null),
  },
];

export function priorityFor(score: number): Priority {
  if (score >= 80) return "high";
  if (score >= 40) return "medium";
  return "low";
}

/** Score every event, then rank: highest score first, ties broken by newest. */
export function triage(events: LogEvent[], now: Date): TriagedEvent[] {
  const ctx: TriageContext = { now, allEvents: events };
  const out = events.map((event): TriagedEvent => {
    let score = 0;
    const matchedRules: string[] = [];
    const explanation: string[] = [];
    for (const rule of TRIAGE_RULES) {
      const hit = rule.evaluate(event, ctx);
      if (!hit) continue;
      score += hit.points;
      matchedRules.push(rule.id);
      explanation.push(`${hit.points >= 0 ? "+" : ""}${hit.points} ${rule.id}: ${hit.reason}`);
    }
    score = Math.max(0, score);
    return { event, score, priority: priorityFor(score), matchedRules, explanation };
  });
  return out.sort((a, b) => b.score - a.score || Date.parse(b.event.timestamp) - Date.parse(a.event.timestamp));
}
