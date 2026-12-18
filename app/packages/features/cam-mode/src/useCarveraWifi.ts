import { useCallback, useState } from 'react';
import { createMockWifiBridge } from './carveraMockWifiBridge';
import {
  DEFAULT_CARVERA_WS_BRIDGE_URL,
  parseManualWifiEndpoint,
  pruneStaleMachines,
  upsertDiscoveredMachine,
  type CarveraDiscoveredMachine,
} from './carveraWifiDiscovery';
import { probeCarveraWsBridge } from './carveraWsBridgeTransport';

export type UseCarveraWifi = {
  readonly bridgeUrl: string;
  readonly manualEndpoint: string;
  readonly machines: readonly CarveraDiscoveredMachine[];
  readonly selectedMachineId: string | null;
  readonly bridgeStatus: string | null;
  readonly scanning: boolean;
  readonly setBridgeUrl: (url: string) => void;
  readonly setManualEndpoint: (endpoint: string) => void;
  readonly selectMachine: (id: string) => void;
  readonly upsertBeacon: (machine: CarveraDiscoveredMachine) => void;
  readonly testBridge: (useMock: boolean) => Promise<void>;
  readonly discover: (useMock: boolean) => Promise<void>;
  readonly resolvedTarget: () => CarveraDiscoveredMachine | null;
};

function mergeDiscoveryLists(
  prev: readonly CarveraDiscoveredMachine[],
  incoming: readonly CarveraDiscoveredMachine[],
): CarveraDiscoveredMachine[] {
  let next = pruneStaleMachines(prev);
  for (const item of incoming) next = upsertDiscoveredMachine(next, item);
  return next;
}

function pickInitialMachineId(
  cur: string | null,
  incoming: readonly CarveraDiscoveredMachine[],
): string | null {
  if (cur && incoming.some((m) => m.id === cur)) return cur;
  const firstIdle = incoming.find((m) => !m.busy);
  return firstIdle?.id ?? incoming[0]?.id ?? cur;
}

/** Owns Phase 4 Wi-Fi bridge URL, UDP 3333 discovered machine list, and picker selection. */
export function useCarveraWifi(): UseCarveraWifi {
  const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_CARVERA_WS_BRIDGE_URL);
  const [manualEndpoint, setManualEndpoint] = useState('carvera-air-01.local:2222');
  const [machines, setMachines] = useState<readonly CarveraDiscoveredMachine[]>([]);
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const upsertBeacon = useCallback((m: CarveraDiscoveredMachine) => {
    setMachines((prev) => pruneStaleMachines(upsertDiscoveredMachine(prev, m)));
  }, []);

  const applyList = useCallback((incoming: readonly CarveraDiscoveredMachine[]) => {
    setMachines((prev) => mergeDiscoveryLists(prev, incoming));
    setSelectedMachineId((cur) => pickInitialMachineId(cur, incoming));
  }, []);

  const testBridge = useCallback(
    async (useMock: boolean) => {
      setScanning(true);
      try {
        const res = useMock
          ? { ...(await createMockWifiBridge().probeHealth()), machines: [] }
          : await probeCarveraWsBridge({ bridgeUrl, listenMs: 500 });
        setBridgeStatus(res.message);
        if (res.machines.length > 0) applyList(res.machines);
      } finally {
        setScanning(false);
      }
    },
    [bridgeUrl, applyList],
  );

  const discover = useCallback(
    async (useMock: boolean) => {
      setScanning(true);
      try {
        if (useMock) {
          const found = await createMockWifiBridge().discoverMachines();
          applyList(found);
          setBridgeStatus(`Discovered ${String(found.length)} machine(s) via UDP 3333.`);
        } else {
          const res = await probeCarveraWsBridge({ bridgeUrl, listenMs: 1100 });
          if (res.machines.length > 0) applyList(res.machines);
          setBridgeStatus(
            res.ok
              ? `Discovered ${String(res.machines.length)} machine(s) on UDP 3333.`
              : res.message,
          );
        }
      } finally {
        setScanning(false);
      }
    },
    [bridgeUrl, applyList],
  );

  const resolvedTarget = useCallback(
    () =>
      machines.find((m) => m.id === selectedMachineId) ?? parseManualWifiEndpoint(manualEndpoint),
    [machines, manualEndpoint, selectedMachineId],
  );

  return {
    bridgeUrl,
    manualEndpoint,
    machines,
    selectedMachineId,
    bridgeStatus,
    scanning,
    setBridgeUrl,
    setManualEndpoint,
    selectMachine: setSelectedMachineId,
    upsertBeacon,
    testBridge,
    discover,
    resolvedTarget,
  };
}
