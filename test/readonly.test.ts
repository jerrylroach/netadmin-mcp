import { describe, expect, it } from "vitest";
import { READ_ONLY_BACKEND_METHODS, type RouterBackend } from "../src/backend.js";
import { MockRouter } from "../src/backend/mock.js";
import { TOOL_NAMES } from "../src/server.js";
import { callJson, connect } from "./helpers.js";

const MUTATING = /^(set|add|create|delete|remove|update|write|reboot|restart|block|unblock|kick|reset|enable|disable|apply|save|post|put|patch)/i;

describe("read-only guarantee", () => {
  it("exposes exactly the five documented tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
  });

  it("annotates every tool as read-only and non-destructive, with no mutating names", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      expect(t.annotations?.destructiveHint, t.name).toBe(false);
      expect(t.name, t.name).not.toMatch(MUTATING);
    }
  });

  it("backend implementations only have query methods", () => {
    const proto = Object.getOwnPropertyNames(MockRouter.prototype).filter((n) => n !== "constructor" && typeof (MockRouter.prototype as unknown as Record<string, unknown>)[n] === "function");
    const publicMethods = proto.filter((n) => n !== "buildLog");
    expect(publicMethods.sort()).toEqual([...READ_ONLY_BACKEND_METHODS].sort());
    for (const m of publicMethods) expect(m).toMatch(/^(get|list)/);
  });

  it("calling every tool touches only allow-listed backend methods and leaves state unchanged", async () => {
    const inner = new MockRouter();
    const calls: string[] = [];
    const spy = new Proxy(inner, {
      get(target, prop, receiver) {
        const v: unknown = Reflect.get(target, prop, receiver);
        if (typeof prop === "string" && typeof v === "function") {
          return (...args: unknown[]) => {
            calls.push(prop);
            return (v as (...a: unknown[]) => unknown).apply(target, args);
          };
        }
        return v;
      },
      set() {
        throw new Error("mutation attempted on backend");
      },
    }) as RouterBackend;

    const snapshot = async () => JSON.stringify([await inner.getStatus(), await inner.listDevices(), await inner.getLog({ limit: 500 }), await inner.getTraffic(24, 10)]);
    const before = await snapshot();
    const client = await connect(spy);
    for (const name of TOOL_NAMES) await callJson(client, name);
    expect(await snapshot()).toBe(before);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(READ_ONLY_BACKEND_METHODS as readonly string[]).toContain(c);
  });
});
