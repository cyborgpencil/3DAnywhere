import { useCallback, useEffect, useRef, useState } from 'react';
import { isFeatureEnabled } from '@3da/core';
import { CarveraLink, type CarveraLinkSnapshot, type CarveraLinkTransport } from './carveraLink';
import { INITIAL_CARVERA_SNAPSHOT } from './carveraLinkTypes';
import { createMockCarvera } from './carveraMockTransport';
import { createMockWifiBridge } from './carveraMockWifiBridge';
import {
  createWebSerialCarveraTransport,
  type CarveraSerialTransport,
} from './carveraWebSerialTransport';
import type { CarveraWireMode, MachineTransportKind } from './carveraTransport';
import type { CarveraDiscoveredMachine } from './carveraWifiDiscovery';
import { createCarveraWsBridgeTransport } from './carveraWsBridgeTransport';

export type CarveraConnectRequest = {
  readonly transport: MachineTransportKind;
  readonly useMock: boolean;
  readonly boost: boolean;
  readonly wireMode: 'auto' | CarveraWireMode;
  readonly bridgeUrl?: string | undefined;
  readonly wifiTarget?: CarveraDiscoveredMachine | null | undefined;
  readonly onBeacon?: ((machine: CarveraDiscoveredMachine) => void) | undefined;
};

export type UseCarveraLink = {
  readonly snapshot: CarveraLinkSnapshot;
  /** Wall clock (ms) refreshed twice a second so "last reply" ages can be shown. */
  readonly nowMs: number;
  readonly portLabel: string | null;
  readonly notice: string | null;
  readonly connect: (req: CarveraConnectRequest) => Promise<void>;
  readonly disconnect: () => Promise<void>;
  readonly choosePort: () => Promise<void>;
  readonly link: () => CarveraLink | null;
};

const BOOST_BAUD = 1_500_000;

function resolveLinkTransport(
  req: CarveraConnectRequest,
  serial: () => CarveraSerialTransport,
):
  | {
      readonly ok: true;
      readonly transport: CarveraLinkTransport;
      readonly targetLabel?: string | undefined;
    }
  | { readonly ok: false; readonly reason: string } {
  const wire: CarveraWireMode = req.wireMode === 'smoothie' ? 'smoothie' : 'makera';
  if (req.transport === 'ws-bridge') {
    if (!isFeatureEnabled('carveraWifiBridge')) {
      return {
        ok: false,
        reason:
          'Wi-Fi Bridge is gated OFF (carveraWifiBridge=false). Use USB Web Serial or enable ?flag-carveraWifiBridge=1.',
      };
    }
    const target = req.wifiTarget;
    if (!target) {
      return { ok: false, reason: 'Select a discovered Idle machine or enter a host:port first.' };
    }
    const targetLabel = `${target.name} (${target.host}:${String(target.tcpPort)})`;
    const transport = req.useMock
      ? createMockWifiBridge().createSession(target, wire).transport
      : createCarveraWsBridgeTransport({
          bridgeUrl: req.bridgeUrl,
          host: target.host,
          tcpPort: target.tcpPort,
          onBeacon: req.onBeacon,
        });
    return { ok: true, transport, targetLabel };
  }
  if (!req.useMock && req.transport !== 'web-serial') {
    return {
      ok: false,
      reason:
        'WebUSB-FTDI fallback arrives in hardware bring-up. Use USB Web Serial, Wi-Fi Bridge, or Mock Carvera.',
    };
  }
  const transport = req.useMock ? createMockCarvera({ wireMode: wire }).transport : serial();
  return { ok: true, transport };
}

function describeError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'NotFoundError') {
    return 'No USB port was chosen.';
  }
  if (err instanceof DOMException && err.name === 'NetworkError') {
    return 'The USB port is busy or was unplugged. Close other apps using it and try again.';
  }
  return err instanceof Error ? err.message : 'Could not open the USB port.';
}

/** Wall clock refreshed on an interval so "last reply" ages can be shown. */
function useNowMs(intervalMs: number): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);
  return nowMs;
}

/** Owns one `CarveraLink` for the controller panel and mirrors its snapshot into React state. */
export function useCarveraLink(): UseCarveraLink {
  const linkRef = useRef<CarveraLink | null>(null);
  const serialRef = useRef<CarveraSerialTransport | null>(null);
  const offRef = useRef<(() => void) | null>(null);
  const [snapshot, setSnapshot] = useState<CarveraLinkSnapshot>(INITIAL_CARVERA_SNAPSHOT);
  const [portLabel, setPortLabel] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const nowMs = useNowMs(500);

  const detach = useCallback(async () => {
    offRef.current?.();
    offRef.current = null;
    const current = linkRef.current;
    linkRef.current = null;
    if (current) await current.disconnect();
  }, []);

  useEffect(
    () => () => {
      void detach();
    },
    [detach],
  );

  const serial = useCallback((): CarveraSerialTransport => {
    serialRef.current ??= createWebSerialCarveraTransport();
    return serialRef.current;
  }, []);

  const choosePort = useCallback(async () => {
    setNotice(null);
    try {
      setPortLabel(await serial().choosePort());
    } catch (err) {
      setNotice(describeError(err));
    }
  }, [serial]);

  const connect = useCallback(
    async (req: CarveraConnectRequest) => {
      setNotice(null);
      const resolved = resolveLinkTransport(req, serial);
      if (!resolved.ok) {
        setNotice(resolved.reason);
        return;
      }
      await detach();
      const link = new CarveraLink({
        transport: resolved.transport,
        targetLabel: resolved.targetLabel,
        wireMode: req.wireMode,
        boostBaud: req.boost && req.transport === 'web-serial' ? BOOST_BAUD : undefined,
      });
      linkRef.current = link;
      offRef.current = link.subscribe(() => {
        setSnapshot(link.getSnapshot());
      });
      setSnapshot(link.getSnapshot());
      await link.connect();
      setSnapshot(link.getSnapshot());
    },
    [detach, serial],
  );

  const disconnect = useCallback(async () => {
    await detach();
    setSnapshot(INITIAL_CARVERA_SNAPSHOT);
  }, [detach]);

  return {
    snapshot,
    nowMs,
    portLabel,
    notice,
    connect,
    disconnect,
    choosePort,
    link: () => linkRef.current,
  };
}
