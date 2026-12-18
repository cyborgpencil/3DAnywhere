import type { CarveraLinkTransport } from './carveraLinkTypes';
import {
  CARVERA_TCP_PORT,
  CARVERA_UDP_DISCOVERY_PORT,
  DEFAULT_CARVERA_WS_BRIDGE_URL,
  parseBridgeControlFrame,
  upsertDiscoveredMachine,
  validateBridgeWsUrl,
  type CarveraDiscoveredMachine,
} from './carveraWifiDiscovery';

export type BridgeWebSocketLike = {
  binaryType: string;
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  send: (data: string | Uint8Array | ArrayBuffer) => void;
  close: () => void;
};

export type CarveraWsBridgeOptions = {
  readonly bridgeUrl?: string | undefined;
  readonly host: string;
  readonly tcpPort?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly createSocket?: ((url: string) => BridgeWebSocketLike) | undefined;
  readonly onBeacon?: ((machine: CarveraDiscoveredMachine) => void) | undefined;
  readonly onBusy?: ((reason: string) => void) | undefined;
};

export type CarveraBridgeProbeResult = {
  readonly ok: boolean;
  readonly message: string;
  readonly machines: readonly CarveraDiscoveredMachine[];
};

const WS_OPEN = 1;

function defaultSocketFactory(url: string): BridgeWebSocketLike {
  if (typeof WebSocket === 'undefined') {
    throw new Error('WebSocket is unavailable in this environment.');
  }
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  return ws as unknown as BridgeWebSocketLike;
}

async function decodeBinaryPayload(data: unknown): Promise<Uint8Array | null> {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer());
  }
  return null;
}

type BridgeOpenParams = {
  readonly ws: BridgeWebSocketLike;
  readonly bridgeUrl: string;
  readonly host: string;
  readonly tcpPort: number;
  readonly timeoutMs: number;
  readonly onBeacon?: ((machine: CarveraDiscoveredMachine) => void) | undefined;
  readonly onBusy?: ((reason: string) => void) | undefined;
  readonly onBytes: (bytes: Uint8Array) => void;
  readonly onUnexpectedClose: () => void;
  readonly onSocketCleared: () => void;
};

function openBridgeSocket(params: BridgeOpenParams): Promise<void> {
  const { ws, bridgeUrl, host, tcpPort, timeoutMs } = params;
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ws.close();
      reject(new Error(`Timed out connecting via ${bridgeUrl} to ${host}:${String(tcpPort)}.`));
    }, timeoutMs);

    const finishOk = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const finishErr = (msg: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.close();
      reject(new Error(msg));
    };

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'connect', host, tcpPort, tcpNoDelay: true }));
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') {
        void decodeBinaryPayload(ev.data).then((bytes) => {
          if (bytes) params.onBytes(bytes);
        });
        return;
      }
      const event = parseBridgeControlFrame(ev.data);
      if (!event) return;
      if (event.type === 'tcp_open') finishOk();
      else if (event.type === 'busy') {
        params.onBusy?.(event.reason);
        finishErr(event.reason);
      } else if (event.type === 'error') finishErr(event.message);
      else if (event.type === 'beacon') params.onBeacon?.(event.machine);
      else if (event.type === 'tcp_closed' && settled) params.onUnexpectedClose();
    };
    ws.onerror = () => {
      finishErr(`Could not reach WebSocket bridge at ${bridgeUrl}. Start the local relay first.`);
    };
    ws.onclose = () => {
      params.onSocketCleared();
      if (!settled) {
        finishErr(`WebSocket bridge ${bridgeUrl} closed before TCP ${String(tcpPort)} opened.`);
      } else {
        params.onUnexpectedClose();
      }
    };
  });
}

/**
 * Clean-room WebSocket bridge transport relaying raw Carvera Air TCP `2222` byte
 * frames and JSON control/UDP `3333` beacon events.
 */
export function createCarveraWsBridgeTransport(opts: CarveraWsBridgeOptions): CarveraLinkTransport {
  const checked = validateBridgeWsUrl(opts.bridgeUrl ?? DEFAULT_CARVERA_WS_BRIDGE_URL);
  const bridgeUrl = checked.url;
  const tcpPort = opts.tcpPort ?? CARVERA_TCP_PORT;
  const timeoutMs = opts.timeoutMs ?? 5000;
  const factory = opts.createSocket ?? defaultSocketFactory;

  const byteListeners = new Set<(bytes: Uint8Array) => void>();
  const closeListeners = new Set<() => void>();
  let socket: BridgeWebSocketLike | null = null;
  let intentionalClose = false;

  return {
    kind: 'ws-bridge',
    async open(): Promise<void> {
      if (!checked.ok) throw new Error(checked.error ?? 'Invalid WebSocket bridge URL.');
      intentionalClose = false;
      const ws = factory(bridgeUrl);
      ws.binaryType = 'arraybuffer';
      socket = ws;
      await openBridgeSocket({
        ws,
        bridgeUrl,
        host: opts.host,
        tcpPort,
        timeoutMs,
        onBeacon: opts.onBeacon,
        onBusy: opts.onBusy,
        onBytes: (bytes) => {
          for (const cb of [...byteListeners]) cb(bytes);
        },
        onUnexpectedClose: () => {
          if (!intentionalClose) {
            for (const cb of [...closeListeners]) cb();
          }
        },
        onSocketCleared: () => {
          socket = null;
        },
      });
    },
    close(): Promise<void> {
      intentionalClose = true;
      const ws = socket;
      socket = null;
      if (!ws) return Promise.resolve();
      try {
        if (ws.readyState === WS_OPEN) ws.send(JSON.stringify({ type: 'disconnect' }));
      } catch {
        // Ignore teardown send errors.
      }
      ws.close();
      return Promise.resolve();
    },
    write(bytes: Uint8Array): Promise<void> {
      if (!socket || socket.readyState !== WS_OPEN) {
        return Promise.reject(new Error('Wi-Fi bridge WebSocket is not open.'));
      }
      socket.send(bytes);
      return Promise.resolve();
    },
    onBytes: (cb) => {
      byteListeners.add(cb);
      return () => {
        byteListeners.delete(cb);
      };
    },
    onClosed: (cb) => {
      closeListeners.add(cb);
      return () => {
        closeListeners.delete(cb);
      };
    },
  };
}

/** Probes bridge health and collects forwarded UDP 3333 beacons for a short window. */
export async function probeCarveraWsBridge(opts: {
  readonly bridgeUrl?: string | undefined;
  readonly listenMs?: number | undefined;
  readonly createSocket?: ((url: string) => BridgeWebSocketLike) | undefined;
}): Promise<CarveraBridgeProbeResult> {
  const checked = validateBridgeWsUrl(opts.bridgeUrl ?? DEFAULT_CARVERA_WS_BRIDGE_URL);
  if (!checked.ok) {
    return { ok: false, message: checked.error ?? 'Invalid WebSocket URL.', machines: [] };
  }
  const factory = opts.createSocket ?? defaultSocketFactory;
  const listenMs = opts.listenMs ?? 900;

  return new Promise<CarveraBridgeProbeResult>((resolve) => {
    let machines: CarveraDiscoveredMachine[] = [];
    let healthOk = false;
    let healthMsg = 'Bridge connected.';
    let settled = false;
    let ws: BridgeWebSocketLike;
    try {
      ws = factory(checked.url);
    } catch (err) {
      resolve({
        ok: false,
        message: err instanceof Error ? err.message : 'WebSocket creation failed.',
        machines: [],
      });
      return;
    }

    const done = (ok: boolean, message: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // Ignore close errors.
      }
      resolve({ ok, message, machines });
    };

    const timer = setTimeout(() => {
      done(healthOk || machines.length > 0, healthMsg);
    }, listenMs);

    ws.onopen = () => {
      healthOk = true;
      ws.send(JSON.stringify({ type: 'health' }));
      ws.send(JSON.stringify({ type: 'discover', udpPort: CARVERA_UDP_DISCOVERY_PORT }));
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      const evt = parseBridgeControlFrame(ev.data);
      if (!evt) return;
      if (evt.type === 'health') {
        healthOk = evt.ok;
        healthMsg = evt.message;
      } else if (evt.type === 'beacon') {
        machines = upsertDiscoveredMachine(machines, evt.machine);
      } else if (evt.type === 'error') {
        done(false, evt.message);
      }
    };

    ws.onerror = () => {
      done(false, `Could not connect to WebSocket bridge ${checked.url}.`);
    };

    ws.onclose = () => {
      if (!settled && !healthOk) done(false, `WebSocket bridge ${checked.url} unreachable.`);
    };
  });
}
