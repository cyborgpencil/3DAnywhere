import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import {
  frameLedgerToCsv,
  frameLedgerToJson,
  LEDGER_SUSTAIN_MS,
  type FrameLedger,
} from './frameLedger';
import {
  enqueueFrameHarness,
  FULL_GESTURE_RUN,
  readLedgerMode,
  SMOKE_GESTURE_RUN,
  sustainRun,
  type FrameHarnessRun,
} from './frameHarness';

export type LedgerRunState = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

type LedgerControls = {
  readonly abortRef: RefObject<AbortController | null>;
  readonly setRunState: Dispatch<SetStateAction<LedgerRunState>>;
  readonly setStatus: Dispatch<SetStateAction<string>>;
  readonly setLedger: Dispatch<SetStateAction<FrameLedger | null>>;
  readonly setCopyNote: Dispatch<SetStateAction<string | null>>;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function startLedger(
  canvas: HTMLCanvasElement,
  run: FrameHarnessRun,
  controls: LedgerControls,
): Promise<void> {
  controls.abortRef.current?.abort();
  const controller = new AbortController();
  controls.abortRef.current = controller;
  controls.setRunState('running');
  controls.setCopyNote(null);
  controls.setStatus('Starting…');
  try {
    const result = await enqueueFrameHarness(canvas, run, controller.signal, (progress) => {
      if (controls.abortRef.current === controller) controls.setStatus(progress.label);
    });
    if (controls.abortRef.current !== controller) return;
    controls.setLedger(result.ledger);
    if (result.cancelled) {
      controls.setRunState('cancelled');
      controls.setStatus('Stopped. The rows collected so far are in the ledger.');
      return;
    }
    controls.setRunState('done');
    controls.setStatus(
      result.ledger.softwareRenderer
        ? 'Done. This tab is using software WebGL, so these times are not a phone or desktop GPU.'
        : 'Done. Copy the JSON or CSV ledger below.',
    );
  } catch (error) {
    if (controls.abortRef.current !== controller) return;
    controls.setRunState('error');
    controls.setStatus(error instanceof Error ? error.message : 'Frame ledger failed.');
  }
}

function useQueryLedger(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  controlsRef: RefObject<LedgerControls | null>,
): void {
  useEffect(() => {
    const controls = controlsRef.current;
    const mode = readLedgerMode(globalThis.location.search);
    const canvas = canvasRef.current;
    if (controls === null || mode === null || canvas === null) return;
    const controller = new AbortController();
    controls.abortRef.current = controller;
    controls.setRunState('running');
    const run = mode === 'smoke' ? SMOKE_GESTURE_RUN : FULL_GESTURE_RUN;
    void enqueueFrameHarness(canvas, run, controller.signal, (progress) => {
      const current = controlsRef.current;
      if (current?.abortRef.current === controller) current.setStatus(progress.label);
    })
      .then((result) => {
        const current = controlsRef.current;
        if (current === null || current.abortRef.current !== controller) return;
        current.setLedger(result.ledger);
        current.setRunState(result.cancelled ? 'cancelled' : 'done');
        current.setStatus(result.cancelled ? 'Stopped.' : 'Done.');
      })
      .catch((error: unknown) => {
        const current = controlsRef.current;
        if (current === null || current.abortRef.current !== controller) return;
        current.setRunState('error');
        current.setStatus(error instanceof Error ? error.message : 'Frame ledger failed.');
      });
    return () => {
      controller.abort();
    };
  }, [canvasRef, controlsRef]);
}

function useStopKey(running: boolean, abortRef: RefObject<AbortController | null>): void {
  useEffect(() => {
    if (!running) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      abortRef.current?.abort();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [running, abortRef]);
}

export function useFrameLedger(canvasRef: RefObject<HTMLCanvasElement | null>) {
  const [runState, setRunState] = useState<LedgerRunState>('idle');
  const [status, setStatus] = useState(
    'Idle. Gesture ledger, then the 5-minute orbit if you want it.',
  );
  const [ledger, setLedger] = useState<FrameLedger | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const controlsRef = useRef<LedgerControls | null>(null);
  const controls: LedgerControls = { abortRef, setRunState, setStatus, setLedger, setCopyNote };
  controlsRef.current = controls;
  const running = runState === 'running';
  useQueryLedger(canvasRef, controlsRef);
  useStopKey(running, abortRef);
  const jsonText = ledger ? frameLedgerToJson(ledger) : '';
  const csvText = ledger ? frameLedgerToCsv(ledger) : '';
  return {
    running,
    runState,
    status,
    copyNote,
    jsonText,
    canCopy: ledger !== null,
    runGestures() {
      const canvas = canvasRef.current;
      if (!canvas || running) return;
      void startLedger(canvas, FULL_GESTURE_RUN, controls);
    },
    runSustain() {
      const canvas = canvasRef.current;
      if (!canvas || running) return;
      void startLedger(canvas, sustainRun(LEDGER_SUSTAIN_MS), controls);
    },
    stop() {
      abortRef.current?.abort();
    },
    copyJson() {
      void copyText(jsonText).then((ok) => {
        setCopyNote(ok ? 'JSON copied.' : 'Copy failed. Select the ledger text instead.');
      });
    },
    copyCsv() {
      void copyText(csvText).then((ok) => {
        setCopyNote(ok ? 'CSV copied.' : 'Copy failed. Select the ledger text instead.');
      });
    },
  };
}
