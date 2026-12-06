import type { RouterBackend } from "../backend.js";
import { createRng } from "../rng.js";
import {
  severityRank,
  type Device,
  type LogEvent,
  type LogQuery,
  type RouterStatus,
  type TrafficSummary,
} from "../types.js";

export interface MockRouterOptions {
  seed?: number;
  /** Fixed "current time" so output is reproducible. */
  now?: Date;
}

const DEVICE_TEMPLATES: { hostname: string; connection: "wifi" | "ethernet"; known: boolean }[] = [
  { hostname: "laptop-alpha", connection: "wifi", known: true },
  { hostname: "phone-bravo", connection: "wifi", known: true },
  { hostname: "tv-livingroom", connection: "wifi", known: true },
  { hostname: "nas-main", connection: "ethernet", known: true },
  { hostname: "printer-office", connection: "ethernet", known: true },
  { hostname: "thermostat-hall", connection: "wifi", known: true },
  { hostname: "game-console", connection: "wifi", known: true },
  { hostname: "unknown-esp32", connection: "wifi", known: false },
];

/** Deterministic, entirely synthetic router. Uses RFC 5737 / RFC 1918 addresses and locally administered MACs. */
export class MockRouter implements RouterBackend {
  private readonly seed: number;
  readonly now: Date;

  constructor(opts: MockRouterOptions = {}) {
    this.seed = opts.seed ?? 42;
    this.now = opts.now ?? new Date("2026-01-15T12:00:00Z");
  }

  getStatus(): Promise<RouterStatus> {
    const r = createRng(this.seed ^ 0x1);
    return Promise.resolve({
      model: "MockRouter AX-1000",
      firmware: "1.4.2-synthetic",
      uptimeSeconds: 86_400 * 12 + Math.floor(r() * 80_000),
      wan: { up: true, ip: "192.0.2.10", latencyMs: round(8 + r() * 12), packetLossPct: round(r() * 1.5) },
      cpuPct: round(10 + r() * 30),
      memPct: round(35 + r() * 25),
      clientCount: DEVICE_TEMPLATES.length,
    });
  }

  listDevices(): Promise<Device[]> {
    const r = createRng(this.seed ^ 0x2);
    return Promise.resolve(
      DEVICE_TEMPLATES.map((t, i) => {
        const device: Device = {
          mac: `02:00:5e:00:00:${(i + 1).toString(16).padStart(2, "0")}`,
          hostname: t.hostname,
          ip: `192.168.50.${100 + i}`,
          connection: t.connection,
          firstSeen: new Date(
            this.now.getTime() - (t.known ? (30 + Math.floor(r() * 300)) * 86_400_000 : 20 * 60_000),
          ).toISOString(),
          known: t.known,
        };
        if (t.connection === "wifi") device.rssiDbm = -45 - Math.floor(r() * 35);
        return device;
      }),
    );
  }

  getLog(query: LogQuery): Promise<LogEvent[]> {
    let events = this.buildLog();
    if (query.sinceMinutes !== undefined) {
      const cutoff = this.now.getTime() - query.sinceMinutes * 60_000;
      events = events.filter((e) => Date.parse(e.timestamp) >= cutoff);
    }
    if (query.minSeverity !== undefined) {
      const min = severityRank(query.minSeverity);
      events = events.filter((e) => severityRank(e.severity) >= min);
    }
    return Promise.resolve(events.slice(0, query.limit)); // newest first
  }

  getTraffic(windowHours: number, topN: number): Promise<TrafficSummary> {
    const r = createRng(this.seed ^ 0x3);
    const rows = DEVICE_TEMPLATES.map((t, i) => ({
      mac: `02:00:5e:00:00:${(i + 1).toString(16).padStart(2, "0")}`,
      hostname: t.hostname,
      rxBytes: Math.floor(r() * 2e8 * windowHours),
      txBytes: Math.floor(r() * 4e7 * windowHours),
    }));
    // The unknown device is an upload-heavy outlier, a classic exfiltration-shaped signal.
    const odd = rows.find((x) => x.hostname === "unknown-esp32");
    if (odd) odd.txBytes = 3e8 * windowHours;
    rows.sort((a, b) => b.rxBytes + b.txBytes - (a.rxBytes + a.txBytes));
    return Promise.resolve({
      windowHours,
      totalRxBytes: rows.reduce((s, x) => s + x.rxBytes, 0),
      totalTxBytes: rows.reduce((s, x) => s + x.txBytes, 0),
      topTalkers: rows.slice(0, topN),
    });
  }

  private buildLog(): LogEvent[] {
    const r = createRng(this.seed ^ 0x4);
    const at = (minAgo: number) => new Date(this.now.getTime() - minAgo * 60_000).toISOString();
    const raw: Omit<LogEvent, "id">[] = [
      { timestamp: at(2), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'admin'", sourceIp: "203.0.113.45" },
      { timestamp: at(3), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'admin'", sourceIp: "203.0.113.45" },
      { timestamp: at(4), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'root'", sourceIp: "203.0.113.45" },
      { timestamp: at(5), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'admin'", sourceIp: "203.0.113.45" },
      { timestamp: at(6), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'admin'", sourceIp: "203.0.113.45" },
      { timestamp: at(7), severity: "warning", category: "auth-failure", message: "Admin login failed for user 'test'", sourceIp: "203.0.113.45" },
      { timestamp: at(20), severity: "notice", category: "new-device", message: "New client joined: unknown-esp32 (02:00:5e:00:00:08)", sourceIp: "192.168.50.107" },
      { timestamp: at(55), severity: "error", category: "wan", message: "WAN link down, retrying DHCP" },
      { timestamp: at(54), severity: "notice", category: "wan", message: "WAN link restored" },
      { timestamp: at(180), severity: "error", category: "wan", message: "WAN link down, retrying DHCP" },
      { timestamp: at(178), severity: "notice", category: "wan", message: "WAN link restored" },
      { timestamp: at(30), severity: "info", category: "firewall-block", message: "Blocked inbound TCP 23 (telnet)", sourceIp: "198.51.100.77" },
      { timestamp: at(31), severity: "info", category: "firewall-block", message: "Blocked inbound TCP 23 (telnet)", sourceIp: "198.51.100.77" },
      { timestamp: at(90), severity: "warning", category: "dhcp", message: "DHCP pool 92% utilised" },
      { timestamp: at(240), severity: "critical", category: "system", message: "Thermal threshold exceeded on SoC (83 C)" },
      { timestamp: at(300), severity: "info", category: "dns", message: "Upstream resolver switched to secondary" },
      { timestamp: at(15), severity: "debug", category: "wifi", message: "Client roamed between 5 GHz radios" },
      { timestamp: at(45), severity: "info", category: "system", message: "NTP sync complete" },
    ];
    // Light seeded jitter (seconds) so timestamps are not suspiciously round but remain reproducible.
    const jittered = raw.map((e) => ({
      ...e,
      timestamp: new Date(Date.parse(e.timestamp) - Math.floor(r() * 50) * 1000).toISOString(),
    }));
    jittered.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    return jittered.map((e, i) => ({ id: `evt-${(i + 1).toString().padStart(4, "0")}`, ...e }));
  }
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
