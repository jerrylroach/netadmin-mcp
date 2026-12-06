export const SEVERITIES = ["debug", "info", "notice", "warning", "error", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const LOG_CATEGORIES = [
  "system",
  "dhcp",
  "wifi",
  "auth-failure",
  "firewall-block",
  "wan",
  "new-device",
  "dns",
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

export interface RouterStatus {
  model: string;
  firmware: string;
  uptimeSeconds: number;
  wan: { up: boolean; ip: string; latencyMs: number; packetLossPct: number };
  cpuPct: number;
  memPct: number;
  clientCount: number;
}

export interface Device {
  mac: string;
  hostname: string;
  ip: string;
  connection: "wifi" | "ethernet";
  rssiDbm?: number;
  firstSeen: string;
  /** True if the device is on the administrator's allow-list of known hardware. */
  known: boolean;
}

export interface LogEvent {
  id: string;
  timestamp: string;
  severity: Severity;
  category: LogCategory;
  message: string;
  sourceIp?: string;
}

export interface LogQuery {
  limit: number;
  sinceMinutes?: number;
  minSeverity?: Severity;
}

export interface DeviceTraffic {
  mac: string;
  hostname: string;
  rxBytes: number;
  txBytes: number;
}

export interface TrafficSummary {
  windowHours: number;
  totalRxBytes: number;
  totalTxBytes: number;
  topTalkers: DeviceTraffic[];
}

export function severityRank(s: Severity): number {
  return SEVERITIES.indexOf(s);
}
