import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { RouterBackend } from "./backend.js";
import { triage, type Priority } from "./triage.js";
import { SEVERITIES } from "./types.js";

/** Shared annotations: every tool is a pure query. */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export const TOOL_NAMES = ["router_status", "attached_devices", "router_log", "traffic_summary", "alert_triage"] as const;

function json(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

export function createServer(backend: RouterBackend, opts: { now?: () => Date } = {}): McpServer {
  const now = opts.now ?? (() => new Date());
  const server = new McpServer({ name: "netadmin-mcp", version: "0.1.0" });

  server.registerTool(
    "router_status",
    { title: "Router status", description: "Read-only. Model, firmware, uptime, WAN health, CPU and memory.", inputSchema: {}, annotations: READ_ONLY },
    async () => json(await backend.getStatus()),
  );

  server.registerTool(
    "attached_devices",
    {
      title: "Attached devices",
      description: "Read-only. Devices currently on the network, with IP, connection type, and whether each is on the known-device allow-list.",
      inputSchema: { onlyUnknown: z.boolean().default(false).describe("Return only devices not on the allow-list") },
      annotations: READ_ONLY,
    },
    async ({ onlyUnknown }) => {
      const devices = await backend.listDevices();
      return json(onlyUnknown ? devices.filter((d) => !d.known) : devices);
    },
  );

  server.registerTool(
    "router_log",
    {
      title: "Router log",
      description: "Read-only. Recent router log events, newest first.",
      inputSchema: {
        limit: z.number().int().min(1).max(500).default(50),
        sinceMinutes: z.number().int().min(1).max(10_080).optional().describe("Only events from the last N minutes"),
        minSeverity: z.enum(SEVERITIES).optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ limit, sinceMinutes, minSeverity }) =>
      json(
        await backend.getLog({
          limit,
          ...(sinceMinutes !== undefined && { sinceMinutes }),
          ...(minSeverity !== undefined && { minSeverity }),
        }),
      ),
  );

  server.registerTool(
    "traffic_summary",
    {
      title: "Traffic summary",
      description: "Read-only. Total and per-device traffic over a time window, top talkers first.",
      inputSchema: {
        windowHours: z.number().int().min(1).max(168).default(24),
        topN: z.number().int().min(1).max(50).default(5),
      },
      annotations: READ_ONLY,
    },
    async ({ windowHours, topN }) => json(await backend.getTraffic(windowHours, topN)),
  );

  server.registerTool(
    "alert_triage",
    {
      title: "Alert triage",
      description:
        "Read-only. Ranks recent log events by priority using explicit, explainable rules. Each result lists the rules that fired and the points each added.",
      inputSchema: {
        sinceMinutes: z.number().int().min(1).max(10_080).default(360),
        minPriority: z.enum(["low", "medium", "high"]).default("medium"),
        limit: z.number().int().min(1).max(100).default(10),
      },
      annotations: READ_ONLY,
    },
    async ({ sinceMinutes, minPriority, limit }) => {
      const events = await backend.getLog({ limit: 500, sinceMinutes });
      const order: Priority[] = ["low", "medium", "high"];
      const ranked = triage(events, now())
        .filter((t) => order.indexOf(t.priority) >= order.indexOf(minPriority))
        .slice(0, limit)
        .map((t, i) => ({ rank: i + 1, score: t.score, priority: t.priority, event: t.event, explanation: t.explanation }));
      return json({ evaluated: events.length, returned: ranked.length, results: ranked });
    },
  );

  return server;
}
