export const CARVERA_TCP_PORT = 2222;
export const CARVERA_UDP_DISCOVERY_PORT = 3333;
export const CARVERA_WIFI_IDLE_TIMEOUT_MS = 10_000;
export const CARVERA_WIFI_KEEPALIVE_MS = 2_000;
export const CARVERA_BEACON_STALE_MS = 12_000;
export const DEFAULT_CARVERA_WS_BRIDGE_URL = 'ws://127.0.0.1:8765';

export type CarveraDiscoveredMachine = {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly tcpPort: number;
  readonly busy: boolean;
  readonly lastSeenAt: number;
  readonly source: 'udp-3333' | 'manual';
};

export type CarveraBridgeControlEvent =
  | { readonly type: 'health'; readonly ok: boolean; readonly message: string }
  | { readonly type: 'beacon'; readonly machine: CarveraDiscoveredMachine }
  | { readonly type: 'tcp_open'; readonly host: string; readonly tcpPort: number }
  | { readonly type: 'tcp_closed'; readonly reason: string }
  | {
      readonly type: 'busy';
      readonly host: string;
      readonly tcpPort: number;
      readonly reason: string;
    }
  | { readonly type: 'error'; readonly message: string };

function validPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65_535;
}

function normalizeHost(raw: string): string {
  return raw.trim().replace(/^\[|\]$/g, '');
}

/** Parses one UDP 3333 CSV beacon: `<machine_name>,<host>,<tcp_port>,<busy>`. */
export function parseCarveraUdpBeacon(
  csvLine: string,
  nowMs = Date.now(),
): CarveraDiscoveredMachine | null {
  const parts = csvLine
    .trim()
    .split(',')
    .map((p) => p.trim());
  if (parts.length < 4) return null;
  const [nameRaw, hostRaw, portRaw, busyRaw] = parts;
  const name = nameRaw ?? '';
  const host = normalizeHost(hostRaw ?? '');
  if (!name || !host) return null;
  const tcpPort = Number(portRaw);
  if (!validPort(tcpPort)) return null;
  if (busyRaw !== '0' && busyRaw !== '1' && busyRaw !== 'true' && busyRaw !== 'false') {
    return null;
  }
  const busy = busyRaw === '1' || busyRaw === 'true';
  return {
    id: `${host}:${String(tcpPort)}`,
    name,
    host,
    tcpPort,
    busy,
    lastSeenAt: nowMs,
    source: 'udp-3333',
  };
}

/** Inserts or refreshes a machine entry in the discovery picker list, Idle first. */
export function upsertDiscoveredMachine(
  list: readonly CarveraDiscoveredMachine[],
  entry: CarveraDiscoveredMachine,
): CarveraDiscoveredMachine[] {
  const next = list.filter((item) => item.id !== entry.id);
  next.push(entry);
  return next.sort((a, b) => {
    if (a.busy !== b.busy) return a.busy ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

/** Removes UDP 3333 entries older than `maxAgeMs` while keeping manual targets. */
export function pruneStaleMachines(
  list: readonly CarveraDiscoveredMachine[],
  nowMs = Date.now(),
  maxAgeMs = CARVERA_BEACON_STALE_MS,
): CarveraDiscoveredMachine[] {
  return list.filter((entry) => entry.source === 'manual' || nowMs - entry.lastSeenAt <= maxAgeMs);
}

/** Validates user-supplied `ws://` or `wss://` bridge endpoint URLs. */
export function validateBridgeWsUrl(rawUrl: string): {
  readonly ok: boolean;
  readonly url: string;
  readonly error?: string | undefined;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, url: trimmed, error: 'Enter a ws:// or wss:// bridge URL.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return {
        ok: false,
        url: trimmed,
        error: 'Bridge URL must start with ws:// or wss://.',
      };
    }
    return { ok: true, url: parsed.toString().replace(/\/$/, '') };
  } catch {
    return { ok: false, url: trimmed, error: 'Invalid WebSocket bridge URL.' };
  }
}

/** Parses `<host>` or `<host>:<port>` manual Carvera TCP target entries. */
export function parseManualWifiEndpoint(raw: string): CarveraDiscoveredMachine | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.lastIndexOf(':');
  let host = trimmed;
  let tcpPort = CARVERA_TCP_PORT;
  if (colonIdx > 0 && !trimmed.endsWith(']')) {
    const portPart = Number(trimmed.slice(colonIdx + 1));
    if (!validPort(portPart)) return null;
    host = trimmed.slice(0, colonIdx);
    tcpPort = portPart;
  }
  const cleanHost = normalizeHost(host);
  if (!cleanHost) return null;
  return {
    id: `${cleanHost}:${String(tcpPort)}`,
    name: cleanHost,
    host: cleanHost,
    tcpPort,
    busy: false,
    lastSeenAt: Date.now(),
    source: 'manual',
  };
}

function parseObjectBeacon(
  obj: Record<string, unknown>,
  nowMs: number,
): CarveraDiscoveredMachine | null {
  if (typeof obj.csv === 'string') return parseCarveraUdpBeacon(obj.csv, nowMs);
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const host = typeof obj.host === 'string' ? normalizeHost(obj.host) : '';
  const tcpPort = typeof obj.tcpPort === 'number' ? obj.tcpPort : CARVERA_TCP_PORT;
  if (!name || !host || !validPort(tcpPort)) return null;
  return {
    id: `${host}:${String(tcpPort)}`,
    name,
    host,
    tcpPort,
    busy: Boolean(obj.busy),
    lastSeenAt: nowMs,
    source: 'udp-3333',
  };
}

/** Parses JSON control events forwarded over the WS->TCP/UDP bridge. */
export function parseBridgeControlFrame(
  rawJson: string,
  nowMs = Date.now(),
): CarveraBridgeControlEvent | null {
  let obj: unknown;
  try {
    obj = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  switch (rec.type) {
    case 'health':
      return {
        type: 'health',
        ok: rec.ok !== false,
        message: typeof rec.message === 'string' ? rec.message : 'Bridge ready.',
      };
    case 'beacon': {
      const machine = parseObjectBeacon(rec, nowMs);
      return machine ? { type: 'beacon', machine } : null;
    }
    case 'tcp_open': {
      const host = typeof rec.host === 'string' ? rec.host : '';
      const tcpPort = typeof rec.tcpPort === 'number' ? rec.tcpPort : CARVERA_TCP_PORT;
      return { type: 'tcp_open', host, tcpPort };
    }
    case 'tcp_closed':
      return {
        type: 'tcp_closed',
        reason: typeof rec.reason === 'string' ? rec.reason : 'Wi-Fi TCP 2222 connection closed.',
      };
    case 'busy': {
      const host = typeof rec.host === 'string' ? rec.host : '';
      const tcpPort = typeof rec.tcpPort === 'number' ? rec.tcpPort : CARVERA_TCP_PORT;
      return {
        type: 'busy',
        host,
        tcpPort,
        reason:
          typeof rec.reason === 'string'
            ? rec.reason
            : `${host}:${String(tcpPort)} is busy (another controller connected).`,
      };
    }
    case 'error':
      return {
        type: 'error',
        message: typeof rec.message === 'string' ? rec.message : 'Bridge error.',
      };
    default:
      return null;
  }
}
