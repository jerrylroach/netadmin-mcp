#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { RouterBackend } from "./backend.js";
import { MockRouter } from "./backend/mock.js";
import { RealRouterStub } from "./backend/real-stub.js";
import { createServer } from "./server.js";

function pickBackend(env: NodeJS.ProcessEnv): { backend: RouterBackend; now: () => Date } {
  const kind = env["NETADMIN_BACKEND"] ?? "mock";
  if (kind === "mock") {
    const seed = Number(env["NETADMIN_MOCK_SEED"] ?? 42);
    const mock = new MockRouter({ seed: Number.isFinite(seed) ? seed : 42 });
    return { backend: mock, now: () => mock.now }; // frozen clock keeps synthetic data coherent
  }
  if (kind === "snmp") return { backend: new RealRouterStub(), now: () => new Date() };
  throw new Error(`Unknown NETADMIN_BACKEND '${kind}' (expected 'mock' or 'snmp')`);
}

const { backend, now } = pickBackend(process.env);
const server = createServer(backend, { now });
await server.connect(new StdioServerTransport());
// stdout carries the protocol; log only to stderr.
console.error("netadmin-mcp ready (read-only)");
