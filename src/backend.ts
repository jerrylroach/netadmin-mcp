import type { Device, LogEvent, LogQuery, RouterStatus, TrafficSummary } from "./types.js";

/**
 * The only surface the MCP layer can use to talk to a router.
 *
 * Every method is a query. There is deliberately no method that changes router
 * state (no reboot, block, rename, DHCP edit, ...). Adding one would require
 * changing this interface, which the read-only test suite is built to flag.
 */
export interface RouterBackend {
  getStatus(): Promise<RouterStatus>;
  listDevices(): Promise<Device[]>;
  getLog(query: LogQuery): Promise<LogEvent[]>;
  getTraffic(windowHours: number, topN: number): Promise<TrafficSummary>;
}

/** Names of every method the interface allows. Tests assert the backend is limited to these. */
export const READ_ONLY_BACKEND_METHODS = ["getStatus", "listDevices", "getLog", "getTraffic"] as const;
