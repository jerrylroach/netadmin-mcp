import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { RouterBackend } from "../src/backend.js";
import { MockRouter } from "../src/backend/mock.js";
import { createServer } from "../src/server.js";

export async function connect(backend: RouterBackend = new MockRouter(), now?: Date) {
  const server = createServer(backend, { now: () => now ?? new Date("2026-01-15T12:00:00Z") });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

export async function callJson(client: Client, name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const res = await client.callTool({ name, arguments: args });
  const content = res.content as { type: string; text: string }[];
  const first = content[0];
  if (res.isError || !first) throw new Error(`tool error: ${first?.text ?? "no content"}`);
  return JSON.parse(first.text);
}
