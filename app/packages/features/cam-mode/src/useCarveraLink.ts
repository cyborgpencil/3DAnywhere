import { useCallback, useEffect, useRef, useState } from 'react';
import { CarveraLink, type CarveraLinkSnapshot, type CarveraLinkTransport } from './carveraLink';
import { createMockCarvera } from './carveraMockTransport';
import {
  createWebSerialCarveraTransport,
  type CarveraSerialTransport,
} from './carveraWebSerialTransport';
import type { CarveraWireMode, MachineTransportKind } from './carveraTransport';

export type CarveraConnectRequest = {
  readonly transport: MachineTransportKind;
  readonly useMock: boolean;
  readonly boost: boolean;
  readonly wireMode: 'auto' | CarveraWireMode;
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

const DISCONNECTED: CarveraLinkSnapshot = {
  state: 'disconnected',
  steps: { port: 'pending', dtr: 'pending', protocol: 'pending', identity: 'pending' },
  wireMode: null,
  status: null,
  lastReplyAt: null,
  model: null,
  version: null,
  diagnose: null,
  consoleLines: [],
  continuousJogActive: false,
  pollingPaused: false,
  sdFiles: [],
  transfer: null,
  activeJobPath: null,
  error: null,
};

const BOOST_BAUD = 1_500_000;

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
  const [snapshot, setSnapshot] = useState<CarveraLinkSnapshot>(DISCONNECTED);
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
      if (!req.useMock && req.transport !== 'web-serial') {
        setNotice(
          'This transport arrives in a later phase. Use USB Web Serial or the mock Carvera.',
        );
        return;
      }
      await detach();
      const transport: CarveraLinkTransport = req.useMock
        ? createMockCarvera({ wireMode: req.wireMode === 'smoothie' ? 'smoothie' : 'makera' })
            .transport
        : serial();
      const link = new CarveraLink({
        transport,
        wireMode: req.wireMode,
        boostBaud: req.boost ? BOOST_BAUD : undefined,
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
    setSnapshot(DISCONNECTED);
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
