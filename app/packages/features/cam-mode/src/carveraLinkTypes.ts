import type { CarveraDiagnoseReport } from './carveraDiagnose';
import type { CarveraStatusReport } from './carveraProtocol';
import type { CarveraSdFileEntry, CarveraTransferProgress } from './carveraTransfer';
import type { CarveraWireMode, MachineTransport } from './carveraTransport';

export type CarveraLinkTransport = MachineTransport & {
  readonly reopenAtBaud?: ((baud: number) => Promise<void>) | undefined;
  readonly onClosed?: ((cb: () => void) => () => void) | undefined;
};

export type CarveraLinkState = 'disconnected' | 'connecting' | 'connected' | 'lost' | 'error';
export type CarveraHandshakeStepId = 'port' | 'dtr' | 'protocol' | 'identity';
export type CarveraStepState = 'pending' | 'active' | 'done';

export type CarveraLinkSnapshot = {
  readonly state: CarveraLinkState;
  readonly steps: Readonly<Record<CarveraHandshakeStepId, CarveraStepState>>;
  readonly wireMode: CarveraWireMode | null;
  readonly status: CarveraStatusReport | null;
  readonly lastReplyAt: number | null;
  readonly model: string | null;
  readonly version: string | null;
  readonly diagnose: CarveraDiagnoseReport | null;
  readonly consoleLines: readonly string[];
  readonly continuousJogActive: boolean;
  readonly pollingPaused: boolean;
  readonly sdFiles: readonly CarveraSdFileEntry[];
  readonly transfer: CarveraTransferProgress | null;
  readonly activeJobPath: string | null;
  readonly error: string | null;
};

export type CarveraLinkOptions = {
  readonly transport: CarveraLinkTransport;
  /** `auto` runs the `echo echo` probe; a fixed mode skips it. */
  readonly wireMode?: 'auto' | CarveraWireMode | undefined;
  readonly pollHz?: number | undefined;
  readonly probeAttempts?: number | undefined;
  readonly probeWaitMs?: number | undefined;
  readonly replyWindowMs?: number | undefined;
  readonly staleAfterMs?: number | undefined;
  /** Opt-in baud boost (Community firmware 2.1.0c or newer); needs `reopenAtBaud` on the transport. */
  readonly boostBaud?: number | undefined;
  readonly now?: (() => number) | undefined;
};

export const IDLE_CARVERA_STEPS: Readonly<Record<CarveraHandshakeStepId, CarveraStepState>> = {
  port: 'pending',
  dtr: 'pending',
  protocol: 'pending',
  identity: 'pending',
};

export const INITIAL_CARVERA_SNAPSHOT: CarveraLinkSnapshot = {
  state: 'disconnected',
  steps: IDLE_CARVERA_STEPS,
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

export function linkDelay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function linkErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unknown connection error.';
}

export function createLinkTransferTransport(
  transport: MachineTransport,
  setListener: (cb: ((bytes: Uint8Array) => void) | null) => void,
): MachineTransport {
  return {
    kind: transport.kind,
    open: () => Promise.resolve(),
    close: () => Promise.resolve(),
    write: (bytes) => transport.write(bytes),
    onBytes: (cb) => {
      setListener(cb);
      return () => {
        setListener(null);
      };
    },
  };
}
