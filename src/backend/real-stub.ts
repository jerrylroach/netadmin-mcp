import type { RouterBackend } from "../backend.js";
import type { Device, LogEvent, LogQuery, RouterStatus, TrafficSummary } from "../types.js";

/**
 * STUB: where a real SNMP / HTTP backend plugs in. Nothing here talks to a network.
 *
 * Implementation guide
 * --------------------
 * - getStatus():   SNMP GET sysUpTime (1.3.6.1.2.1.1.3.0), sysDescr (1.3.6.1.2.1.1.1.0);
 *                  CPU/memory via vendor MIB or the router's JSON status endpoint.
 * - listDevices(): SNMP WALK ipNetToMediaTable (1.3.6.1.2.1.4.22) or the vendor's
 *                  "attached devices" HTTP page; join against an allow-list file for `known`.
 * - getLog():      read the vendor log endpoint, or receive syslog over UDP 514 into a ring
 *                  buffer; normalise into LogEvent (map vendor levels onto Severity).
 * - getTraffic():  SNMP WALK ifInOctets / ifOutOctets (1.3.6.1.2.1.2.2.1.10 / .16) sampled
 *                  over time, or per-client counters if the firmware exposes them.
 *
 * Constraints any implementation MUST keep:
 * - Use read-only credentials (SNMP v3 with a read-only user, never a write community).
 * - Issue only GET / GETNEXT / GETBULK / HTTP GET. Never SET, never POST that changes state.
 * - Read secrets from environment variables (see .env.example), never from source.
 */
export class RealRouterStub implements RouterBackend {
  getStatus(): Promise<RouterStatus> {
    return notImplemented("getStatus");
  }
  listDevices(): Promise<Device[]> {
    return notImplemented("listDevices");
  }
  getLog(_query: LogQuery): Promise<LogEvent[]> {
    return notImplemented("getLog");
  }
  getTraffic(_windowHours: number, _topN: number): Promise<TrafficSummary> {
    return notImplemented("getTraffic");
  }
}

function notImplemented(method: string): Promise<never> {
  return Promise.reject(new Error(`RealRouterStub.${method} is a documented stub; implement it in src/backend/real-stub.ts`));
}
