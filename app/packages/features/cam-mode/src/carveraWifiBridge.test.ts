import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_FEATURE_FLAGS } from '@3da/core';
import { CarveraLink } from './carveraLink';
import { createMockWifiBridge } from './carveraMockWifiBridge';
import { selectCarveraChunkBytes } from './carveraTransfer';
import {
  CARVERA_WIFI_IDLE_TIMEOUT_MS,
  parseBridgeControlFrame,
  parseCarveraUdpBeacon,
  parseManualWifiEndpoint,
  pruneStaleMachines,
  upsertDiscoveredMachine,
  validateBridgeWsUrl,
} from './carveraWifiDiscovery';
import {
  createCarveraWsBridgeTransport,
  probeCarveraWsBridge,
  type BridgeWebSocketLike,
} from './carveraWsBridgeTransport';

class FakeBridgeSocket implements BridgeWebSocketLike {
  binaryType = 'arraybuffer';
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  readonly sent: (string | Uint8Array | ArrayBuffer)[] = [];
  closed = false;

  constructor(private readonly onSend?: (msg: string, sock: FakeBridgeSocket) => void) {
    queueMicrotask(() => {
      if (this.closed) return;
      this.readyState = 1;
      this.onopen?.({});
    });
  }

  send(data: string | Uint8Array | ArrayBuffer): void {
    this.sent.push(data);
    if (typeof data === 'string') this.onSend?.(data, this);
  }

  emitJson(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }

  emitBinary(bytes: Uint8Array): void {
    this.onmessage?.({
      data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.readyState = 3;
    this.onclose?.({});
  }
}

describe('Carvera Air Phase 4 Wi-Fi LAN bridge and discovery', () => {
  const activeLinks: CarveraLink[] = [];

  afterEach(async () => {
    for (const l of activeLinks.splice(0)) {
      await l.disconnect();
    }
  });

  it('keeps carveraWifiBridge and camDirectSend OFF by default and validates WS/manual endpoints', () => {
    expect(DEFAULT_FEATURE_FLAGS.carveraWifiBridge).toBe(false);
    expect(DEFAULT_FEATURE_FLAGS.carveraLink).toBe(false);
    expect(DEFAULT_FEATURE_FLAGS.camDirectSend).toBe(false);

    expect(validateBridgeWsUrl('ws://127.0.0.1:8765').ok).toBe(true);
    expect(validateBridgeWsUrl('wss://bridge.local:8443').ok).toBe(true);
    expect(validateBridgeWsUrl('https://127.0.0.1:8765').ok).toBe(false);

    expect(parseManualWifiEndpoint('carvera-lab.local:2222')).toMatchObject({
      host: 'carvera-lab.local',
      tcpPort: 2222,
      source: 'manual',
    });
    expect(parseManualWifiEndpoint('carvera-lab.local')).toMatchObject({
      host: 'carvera-lab.local',
      tcpPort: 2222,
    });
    expect(parseManualWifiEndpoint('')).toBeNull();
  });

  it('parses UDP 3333 CSV beacons, sorts Idle before Busy, and prunes stale beacons', () => {
    const busy = parseCarveraUdpBeacon('carvera-air-02,carvera-air-02.local,2222,1', 1000);
    const idle = parseCarveraUdpBeacon('carvera-air-01,carvera-air-01.local,2222,0', 1100);
    expect(busy).toMatchObject({
      name: 'carvera-air-02',
      host: 'carvera-air-02.local',
      busy: true,
    });
    expect(idle).toMatchObject({
      name: 'carvera-air-01',
      host: 'carvera-air-01.local',
      busy: false,
    });
    expect(parseCarveraUdpBeacon('bad,line,99999,0')).toBeNull();
    expect(parseCarveraUdpBeacon('missing-fields')).toBeNull();
    if (!busy || !idle) throw new Error('Expected parsed beacons');

    let list = upsertDiscoveredMachine([], busy);
    list = upsertDiscoveredMachine(list, idle);
    expect(list.map((m) => m.name)).toEqual(['carvera-air-01', 'carvera-air-02']);

    const manual = parseManualWifiEndpoint('custom-host.local:2222');
    if (!manual) throw new Error('Expected manual endpoint');
    list = upsertDiscoveredMachine(list, manual);
    const pruned = pruneStaleMachines(list, 20_000, 12_000);
    expect(pruned.map((m) => m.id)).toEqual(['custom-host.local:2222']);

    expect(
      parseBridgeControlFrame('{"type":"busy","host":"a.local","tcpPort":2222}'),
    ).toMatchObject({
      type: 'busy',
      host: 'a.local',
      tcpPort: 2222,
    });
  });

  it('relays binary TCP 2222 frames over WebSocket bridge and handles busy=1 and probe', async () => {
    const received: Uint8Array[] = [];
    let closedCount = 0;
    let liveSocket: FakeBridgeSocket | null = null;

    const transport = createCarveraWsBridgeTransport({
      bridgeUrl: 'ws://127.0.0.1:8765',
      host: 'carvera-air-01.local',
      tcpPort: 2222,
      createSocket: () => {
        liveSocket = new FakeBridgeSocket((msg, sock) => {
          const parsed = JSON.parse(msg) as { type: string };
          if (parsed.type === 'connect') {
            queueMicrotask(() => {
              sock.emitJson({ type: 'tcp_open', host: 'carvera-air-01.local', tcpPort: 2222 });
            });
          }
        });
        return liveSocket;
      },
    });
    transport.onBytes((b) => {
      received.push(b);
    });
    transport.onClosed?.(() => {
      closedCount += 1;
    });

    await transport.open();
    await transport.write(new Uint8Array([0x3f]));
    const sockRef = liveSocket as FakeBridgeSocket | null;
    if (!sockRef) throw new Error('Expected live socket');
    expect(sockRef.sent[1]).toEqual(new Uint8Array([0x3f]));
    sockRef.emitBinary(new Uint8Array([0x3c, 0x49, 0x64, 0x6c, 0x65, 0x3e]));
    await new Promise((r) => setTimeout(r, 10));
    expect(received.length).toBe(1);
    sockRef.emitJson({ type: 'tcp_closed', reason: 'Idle timeout' });
    expect(closedCount).toBe(1);
    await transport.close();

    const busyTransport = createCarveraWsBridgeTransport({
      bridgeUrl: 'ws://127.0.0.1:8765',
      host: 'carvera-air-02.local',
      createSocket: () =>
        new FakeBridgeSocket((msg, sock) => {
          const parsed = JSON.parse(msg) as { type: string };
          if (parsed.type === 'connect') {
            queueMicrotask(() => {
              sock.emitJson({
                type: 'busy',
                host: 'carvera-air-02.local',
                tcpPort: 2222,
                reason: 'Busy: another client holds TCP 2222',
              });
            });
          }
        }),
    });
    await expect(busyTransport.open()).rejects.toThrow(/Busy/i);

    const probe = await probeCarveraWsBridge({
      bridgeUrl: 'ws://127.0.0.1:8765',
      listenMs: 40,
      createSocket: () =>
        new FakeBridgeSocket((msg, sock) => {
          const parsed = JSON.parse(msg) as { type: string };
          if (parsed.type === 'health')
            sock.emitJson({ type: 'health', ok: true, message: 'Relay OK' });
          if (parsed.type === 'discover') {
            sock.emitJson({ type: 'beacon', csv: 'carvera-air-01,carvera-air-01.local,2222,0' });
          }
        }),
    });
    expect(probe.ok).toBe(true);
    expect(probe.machines).toHaveLength(1);
  });

  it('enforces single-client busy rejection and 8192 B chunk profile in mock Wi-Fi bridge', async () => {
    const bridge = createMockWifiBridge();
    const machines = await bridge.discoverMachines();
    expect(machines.map((m) => [m.name, m.busy])).toEqual([
      ['carvera-air-01', false],
      ['carvera-air-02', true],
    ]);
    const [idleMachine, busyMachine] = machines;
    if (!idleMachine || !busyMachine) throw new Error('Expected two mock machines');

    const busySession = bridge.createSession(busyMachine);
    await expect(busySession.transport.open()).rejects.toThrow(/busy=1/);

    const idleSession = bridge.createSession(idleMachine);
    expect(selectCarveraChunkBytes(idleSession.transport.kind)).toBe(8192);
    const link = new CarveraLink({
      transport: idleSession.transport,
      targetLabel: 'carvera-air-01 (carvera-air-01.local:2222)',
      wireMode: 'makera',
      pollHz: 10,
      replyWindowMs: 40,
    });
    activeLinks.push(link);
    await link.connect();
    expect(link.getSnapshot().state).toBe('connected');
    expect(link.getSnapshot().transportKind).toBe('ws-bridge');
    expect(link.getSnapshot().keepaliveLimitMs).toBe(CARVERA_WIFI_IDLE_TIMEOUT_MS);

    idleSession.triggerIdleTimeoutDrop();
    expect(link.getSnapshot().state).toBe('lost');
    expect(link.getSnapshot().error).toMatch(/Wi-Fi TCP 2222/);
    expect(link.autoStartOnReconnect).toBe(false);
  });

  it('marks ws-bridge link lost if silence exceeds the 10 s idle timeout window', async () => {
    let clock = 10_000;
    const bridge = createMockWifiBridge();
    const [idleMachine] = await bridge.discoverMachines(clock);
    if (!idleMachine) throw new Error('Expected mock machine');
    const session = bridge.createSession(idleMachine);
    const link = new CarveraLink({
      transport: session.transport,
      wireMode: 'makera',
      pollHz: 25,
      replyWindowMs: 30,
      now: () => clock,
    });
    activeLinks.push(link);
    await link.connect();
    expect(link.getSnapshot().state).toBe('connected');

    clock += CARVERA_WIFI_IDLE_TIMEOUT_MS + 100;
    await new Promise((r) => setTimeout(r, 70));
    expect(link.getSnapshot().state).toBe('lost');
    expect(link.getSnapshot().error).toMatch(/10 s idle limit/);
    expect(link.autoStartOnReconnect).toBe(false);
  });
});
