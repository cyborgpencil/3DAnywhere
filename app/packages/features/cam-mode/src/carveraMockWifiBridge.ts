import type { CarveraLinkTransport } from './carveraLinkTypes';
import { createMockCarvera } from './carveraMockTransport';
import type { CarveraWireMode } from './carveraTransport';
import { parseCarveraUdpBeacon, type CarveraDiscoveredMachine } from './carveraWifiDiscovery';

const MOCK_UDP_3333_BEACONS = [
  'carvera-air-01,carvera-air-01.local,2222,0',
  'carvera-air-02,carvera-air-02.local,2222,1',
] as const;

export type MockWifiBridgeSession = {
  readonly transport: CarveraLinkTransport;
  readonly triggerIdleTimeoutDrop: () => void;
};

export type MockWifiBridge = {
  readonly probeHealth: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly discoverMachines: (nowMs?: number) => Promise<CarveraDiscoveredMachine[]>;
  readonly createSession: (
    target: CarveraDiscoveredMachine,
    wireMode?: CarveraWireMode,
  ) => MockWifiBridgeSession;
};

/**
 * Deterministic mock Wi-Fi LAN bridge for CI & offline demos:
 * emits UDP 3333 beacons (`Idle` + `Busy`), enforces single-client busy rejection,
 * and exposes `ws-bridge` transport (`8192 B` chunks) + timeout drop simulation.
 */
export function createMockWifiBridge(): MockWifiBridge {
  return {
    probeHealth: () =>
      Promise.resolve({
        ok: true,
        message: 'Mock Wi-Fi bridge healthy (TCP 2222 + UDP 3333 ready).',
      }),

    discoverMachines: (nowMs = Date.now()) => {
      const list = MOCK_UDP_3333_BEACONS.map((csv) => parseCarveraUdpBeacon(csv, nowMs)).filter(
        (m): m is CarveraDiscoveredMachine => m !== null,
      );
      return Promise.resolve(list);
    },

    createSession(
      target: CarveraDiscoveredMachine,
      wireMode: CarveraWireMode = 'makera',
    ): MockWifiBridgeSession {
      const mock = createMockCarvera({ wireMode });
      const closeListeners = new Set<() => void>();
      const transport: CarveraLinkTransport = {
        kind: 'ws-bridge',
        open: async () => {
          if (target.busy) {
            throw new Error(
              `${target.name} (${target.host}:${String(target.tcpPort)}) is busy: another controller holds TCP 2222 (busy=1).`,
            );
          }
          await mock.transport.open();
        },
        close: () => mock.transport.close(),
        write: (bytes) => mock.transport.write(bytes),
        onBytes: (cb) => mock.transport.onBytes(cb),
        onClosed: (cb) => {
          closeListeners.add(cb);
          return () => {
            closeListeners.delete(cb);
          };
        },
      };
      return {
        transport,
        triggerIdleTimeoutDrop: () => {
          void mock.transport.close();
          for (const cb of [...closeListeners]) cb();
        },
      };
    },
  };
}
