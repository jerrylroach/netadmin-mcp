# netadmin-mcp

A **read-only** [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI assistant inspect a home or small-office network: router health, connected devices, logs, traffic, and a ranked, explainable alert triage.

All bundled data is synthetic. No router, credentials, or real network is needed to try it.

## Problem

Home and small-office networks have no dedicated admin. Router UIs are clunky, logs are noisy, and "is this weird?" questions get answered by guessing. An LLM can help, but giving a model write access to a router is a bad trade: one hallucinated command can lock you out of your own network.

`netadmin-mcp` gives the assistant eyes and no hands. It can look at everything useful and change nothing, and that property is enforced by tests rather than promised in docs.

## Tools

| Tool | What it returns |
| --- | --- |
| `router_status` | Model, firmware, uptime, WAN health (latency, loss), CPU, memory |
| `attached_devices` | Devices with IP, Wi-Fi/Ethernet, signal, known/unknown flag (`onlyUnknown` filter) |
| `router_log` | Recent events, newest first (`limit`, `sinceMinutes`, `minSeverity`) |
| `traffic_summary` | Total and per-device traffic, top talkers (`windowHours`, `topN`) |
| `alert_triage` | Log events ranked by priority, each with the rules that fired and points added |

## Architecture

```mermaid
flowchart LR
    C[MCP client<br/>Claude Desktop] -- stdio JSON-RPC --> S[server.ts<br/>zod-validated tools]
    S --> T[triage.ts<br/>explainable rules]
    S --> B{{RouterBackend<br/>query-only interface}}
    B --> M[MockRouter<br/>seeded, synthetic]
    B -.-> R[RealRouterStub<br/>SNMP / HTTP, documented]
    T --> S
```

- `src/backend.ts`: the `RouterBackend` interface. Four query methods, nothing else.
- `src/backend/mock.ts`: deterministic synthetic router (seeded PRNG, fixed clock, RFC 5737/1918 addresses).
- `src/backend/real-stub.ts`: documented stub listing the SNMP OIDs and HTTP endpoints a real backend would use, and the constraints it must keep.
- `src/triage.ts`: pure scoring rules.
- `src/server.ts`: tool registration, input schemas, read-only annotations.

## Quickstart (under 2 minutes)

Requires Node 20+.

```bash
git clone <this repo> netadmin-mcp && cd netadmin-mcp
npm install
npm run build
npm test          # 25 tests
npm start         # speaks MCP over stdio; Ctrl-C to quit
```

Try it without any client, using the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector node dist/index.js
```

Then call `alert_triage` with defaults. You should see the thermal-critical event and the WAN flapping ranked above a brute-force login burst, each with an explanation like `+30 repeated-auth-failure: 6 auth failures from 203.0.113.45`.

## Claude Desktop config

Add to `claude_desktop_config.json` (use the absolute path to your clone):

```json
{
  "mcpServers": {
    "netadmin": {
      "command": "node",
      "args": ["/absolute/path/to/netadmin-mcp/dist/index.js"],
      "env": { "NETADMIN_BACKEND": "mock", "NETADMIN_MOCK_SEED": "42" }
    }
  }
}
```

Configuration lives in environment variables; see `.env.example`.

## Alert triage rules

Each event starts from a severity base score (debug 0, info 5, notice 15, warning 40, error 70, critical 100). Rules then add or subtract points. Priority: `high` >= 80, `medium` >= 40, otherwise `low`. Ties go to the newest event.

| Rule | Effect |
| --- | --- |
| `repeated-auth-failure` | +30 if one source IP has 5+ auth failures |
| `unknown-device-joined` | +25 when an unrecognised device joins |
| `wan-flapping` | +20 on WAN events when 2+ outages are logged |
| `capacity-pressure` | +10 for DHCP pool warnings |
| `recent` | +10 if within the last 15 minutes |
| `benign-noise` | -10 for traffic the firewall already blocked |

Every result returns `explanation` lines whose signed points sum to the score. Nothing is a black box, and a test checks that.

## Design decisions

- **Read-only by construction, not by convention.** The backend interface has no mutating method, so no tool can call one. Tool names are checked against a mutating-verb pattern, every tool must declare `readOnlyHint: true` and `destructiveHint: false`, and a test wraps the backend in a recording proxy, calls every tool, then asserts only allow-listed query methods ran and backend state is unchanged. Adding a write tool means breaking a test on purpose.
- **Rules, not an LLM, for triage.** Ranking must be reproducible and auditable. The assistant can narrate the result; it does not get to decide the score.
- **Backend interface with a mock first.** Develop and demo with no hardware, run CI deterministically, and keep real-router quirks isolated behind one seam. The stub documents exactly where SNMP v3 read-only users and HTTP GETs go.
- **Determinism.** A seeded mulberry32 PRNG and a frozen clock make output identical across machines and runs, so tests assert real values instead of shapes.
- **Strict input validation.** zod schemas bound every parameter (`limit` 1-500, `windowHours` 1-168, enums for severity and priority). Bad input is rejected before the backend sees it.
- **Synthetic data only.** Documentation address ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24), private LAN addresses, and locally administered MACs. Nothing here maps to a real network.
- **stdio transport only.** No listening socket means no network attack surface for the server itself. Logs go to stderr so stdout stays clean for the protocol.
- **Strict tooling.** `tsc` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; ESLint `strictTypeChecked`; CI runs lint, typecheck, tests, and build on Node 20/22/24.

## Limitations

The real backend is a stub, so nothing here has been run against actual hardware. The triage rules are heuristics tuned on the synthetic log, not on real traffic.

## License

MIT
