import type { CarveraDiagnoseReport } from './carveraDiagnose';
import { canExecuteMachineMotion, type CarveraStatusReport } from './carveraProtocol';
import {
  isPlayPresenceChecklistComplete,
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  type CarveraTransferProgress,
} from './carveraTransfer';
import {
  isCarveraControlAllowed,
  type CarveraWireMode,
  type MachineTransport,
  type MachineTransportKind,
} from './carveraTransport';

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
  readonly transportKind: MachineTransportKind | null;
  readonly wifiTarget: string | null;
  readonly keepaliveLimitMs: number | null;
  readonly error: string | null;
};

export type CarveraLinkOptions = {
  readonly transport: CarveraLinkTransport;
  readonly targetLabel?: string | undefined;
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
  transportKind: null,
  wifiTarget: null,
  keepaliveLimitMs: null,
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

export function assertLinkMotionAllowed(
  snap: CarveraLinkSnapshot,
  uploading: boolean,
  opts?: {
    readonly directSendAllowed?: boolean | undefined;
    readonly allowWhileHold?: boolean | undefined;
  },
): void {
  if (snap.state !== 'connected') throw new Error('Connect to the Carvera Air first.');
  const allowed = opts?.directSendAllowed ?? isCarveraControlAllowed();
  if (!allowed) throw new Error('Machine control & direct send gated OFF (camDirectSend=false).');
  if (snap.pollingPaused || uploading)
    throw new Error('Wait for the active file transfer to finish.');
  const status = snap.status;
  if (!status) throw new Error('Waiting for machine status before sending motion commands.');
  const safeHold =
    opts?.allowWhileHold === true &&
    !status.halted &&
    !status.state.toLowerCase().includes('alarm');
  if (safeHold) return;
  const guard = canExecuteMachineMotion({
    directSendAllowed: allowed,
    presenceConfirmed: false,
    status,
  });
  if (!guard.ok) throw new Error(guard.reason ?? 'Machine control blocked.');
}

export function assertLinkPlaySdAllowed(
  snap: CarveraLinkSnapshot,
  uploading: boolean,
  checklist: CarveraPlayPresenceChecklist,
  directSendAllowed?: boolean,
): void {
  if (snap.state !== 'connected') throw new Error('Connect to the Carvera Air first.');
  if (snap.pollingPaused || uploading)
    throw new Error('Cannot start a job while a file transfer is active.');
  const status = snap.status;
  if (!status) throw new Error('Waiting for machine status before Play.');
  if (status.state.toLowerCase().includes('hold') || status.state.toLowerCase().includes('run')) {
    throw new Error(`Cannot start SD job while machine state is ${status.state}.`);
  }
  const guard = canExecuteMachineMotion({
    directSendAllowed: directSendAllowed ?? isCarveraControlAllowed(),
    presenceConfirmed: isPlayPresenceChecklistComplete(checklist),
    status,
    requirePresence: true,
  });
  if (!guard.ok) throw new Error(guard.reason ?? 'Play SD blocked.');
}
