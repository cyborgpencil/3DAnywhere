import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  createJobManager,
  isComputeJobCancelledError,
  type ComputeWorkerLike,
  type JobManager,
} from '@3da/compute';
import { CNC_DEPTH_WARNING_SLACK_MM, type CncToolSpec } from '@3da/core';
import {
  createSimPlaybackEngine,
  type CncSimState,
  type CncSimulationAnalysis,
  type SimPlaybackEngine,
} from './cncSimulation';
import { CNC_SIM_JOB_KIND, type CncSimComputeInput } from './cncSimulationJob';
import type { CncStockBounds } from './types';

export const CNC_SIM_START_ERROR = 'Simulation could not start';

export type SimSpeed = 1 | 10 | 60 | 300;
export type SimShowMode = 'stock' | 'paths' | 'both';

export type UseCncSimulationResult = {
  readonly loading: boolean;
  readonly progress: number;
  readonly error: string | null;
  readonly analysis: CncSimulationAnalysis | null;
  readonly simState: CncSimState | null;
  readonly isPlaying: boolean;
  readonly speed: SimSpeed;
  readonly showMode: SimShowMode;
  readonly scrubValue: number;
  readonly togglePlay: () => void;
  readonly scrubTo: (rawValue: number) => void;
  readonly stepMove: (delta: -1 | 1) => void;
  readonly jumpToMove: (moveIndex: number) => void;
  readonly setSpeed: (next: SimSpeed) => void;
  readonly setShowMode: (next: SimShowMode) => void;
};

function isEditableInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function computeScrubValue(timeSec: number, totalCutTimeSec: number): number {
  if (totalCutTimeSec <= 1e-9) return 0;
  return Math.round(Math.max(0, Math.min(1000, (timeSec / totalCutTimeSec) * 1000)));
}

function computeProgressPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round(Math.max(0, Math.min(100, (done / total) * 100)));
}

function hashCncSimInput(gcode: string, stock: CncStockBounds): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < gcode.length; i += 1) {
    const c = gcode.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return [
    gcode.length,
    h1.toString(16),
    h2.toString(16),
    stock.minX,
    stock.minY,
    stock.maxX,
    stock.maxY,
    stock.widthMm,
    stock.heightMm,
    stock.thicknessMm,
  ].join(':');
}

function getOrCreateSimJobManager(managerRef: RefObject<JobManager | null>): JobManager {
  if (managerRef.current) return managerRef.current;
  const manager = createJobManager({ cancelTerminateMs: 0 });
  manager.registerWorker(
    CNC_SIM_JOB_KIND,
    () =>
      new Worker(new URL('./cncSimulation.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as ComputeWorkerLike,
    { cancelTerminateMs: 0 },
  );
  managerRef.current = manager;
  return manager;
}

function resetSimStateBeforeSubmit(
  refs: {
    readonly engineRef: RefObject<SimPlaybackEngine | null>;
    readonly currentTimeRef: RefObject<number>;
  },
  setters: {
    readonly setAnalysis: (next: CncSimulationAnalysis | null) => void;
    readonly setSimState: (next: CncSimState | null) => void;
    readonly setIsPlaying: (playing: boolean) => void;
    readonly setProgress: (next: number) => void;
    readonly setError: (next: string | null) => void;
  },
): void {
  setters.setAnalysis(null);
  setters.setSimState(null);
  setters.setIsPlaying(false);
  setters.setProgress(0);
  setters.setError(null);
  refs.engineRef.current = null;
  refs.currentTimeRef.current = 0;
}

function formatToolSpecsHash(toolSpecs: readonly CncToolSpec[] | undefined): string {
  return (toolSpecs ?? [])
    .map((t) => `${String(t.number)}-${t.kind}-${String(t.diameterMm)}`)
    .join(',');
}

function useSimWorkerAnalysis(
  gcode: string,
  stock: CncStockBounds,
  toolSpecs: readonly CncToolSpec[] | undefined,
  managerRef: RefObject<JobManager | null>,
  engineRef: RefObject<SimPlaybackEngine | null>,
  currentTimeRef: RefObject<number>,
  setAnalysis: (next: CncSimulationAnalysis | null) => void,
  setSimState: (next: CncSimState | null) => void,
  setIsPlaying: (playing: boolean) => void,
  setProgress: (next: number) => void,
  setError: (next: string | null) => void,
): void {
  useEffect(() => {
    let active = true;
    const manager = getOrCreateSimJobManager(managerRef);
    resetSimStateBeforeSubmit(
      { engineRef, currentTimeRef },
      { setAnalysis, setSimState, setIsPlaying, setProgress, setError },
    );
    const handle = manager.submit<CncSimComputeInput, CncSimulationAnalysis>({
      kind: CNC_SIM_JOB_KIND,
      key: 'cnc-sim',
      lane: 'job',
      input: { gcode, stock, depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM, toolSpecs },
      inputHash: `${hashCncSimInput(gcode, stock)}:${formatToolSpecsHash(toolSpecs)}`,
      onProgress: (p) => {
        if (active) setProgress(computeProgressPercent(p.done, p.total));
      },
    });
    if (handle.getStatus() === 'failed') {
      setError(CNC_SIM_START_ERROR);
      void handle.promise.catch(() => {});
      return undefined;
    }
    handle.promise.then(
      (result) => {
        if (!active) return;
        const engine = createSimPlaybackEngine(result, undefined, toolSpecs);
        engineRef.current = engine;
        currentTimeRef.current = 0;
        setProgress(100);
        setAnalysis(result);
        setSimState(engine.stateAt(0));
      },
      (err: unknown) => {
        if (active && !isComputeJobCancelledError(err)) setError(CNC_SIM_START_ERROR);
      },
    );
    return () => {
      active = false;
      handle.cancel();
    };
  }, [
    gcode,
    stock,
    toolSpecs,
    managerRef,
    engineRef,
    currentTimeRef,
    setAnalysis,
    setSimState,
    setIsPlaying,
    setProgress,
    setError,
  ]);

  useEffect(
    () => () => {
      managerRef.current?.dispose();
      managerRef.current = null;
    },
    [managerRef],
  );
}

function useSimPlaybackLoop(
  isPlaying: boolean,
  analysis: CncSimulationAnalysis | null,
  engineRef: RefObject<SimPlaybackEngine | null>,
  currentTimeRef: RefObject<number>,
  speedRef: RefObject<SimSpeed>,
  setSimState: (next: CncSimState | null) => void,
  setIsPlaying: (playing: boolean) => void,
): void {
  useEffect(() => {
    if (!isPlaying || !analysis || analysis.tooLong || !engineRef.current) return undefined;
    const engine = engineRef.current;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number): void => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const nextTime = currentTimeRef.current + dtSec * speedRef.current;
      if (nextTime >= analysis.totalCutTimeSec) {
        currentTimeRef.current = analysis.totalCutTimeSec;
        setSimState(engine.stateAt(analysis.totalCutTimeSec));
        setIsPlaying(false);
        return;
      }
      currentTimeRef.current = nextTime;
      setSimState(engine.stateAt(nextTime));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [analysis, isPlaying, engineRef, currentTimeRef, speedRef, setSimState, setIsPlaying]);
}

function useSimShortcuts(onBackRef: RefObject<() => void>, togglePlay: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onBackRef.current();
        return;
      }
      if (
        (event.key === ' ' || event.code === 'Space') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        if (isEditableInputTarget(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onBackRef, togglePlay]);
}

function computeSteppedSimState(
  analysis: CncSimulationAnalysis,
  engine: SimPlaybackEngine,
  currentMoveIndex: number,
  currentTimeSec: number,
  delta: -1 | 1,
): CncSimState {
  const lastIdx = analysis.timeline.length - 1;
  const atEnd = currentTimeSec >= analysis.totalCutTimeSec - 1e-9;
  if (delta === 1 && currentMoveIndex >= lastIdx && !atEnd) {
    return engine.stateAt(analysis.totalCutTimeSec);
  }
  const nextIdx =
    atEnd && delta === -1 ? lastIdx : Math.max(0, Math.min(lastIdx, currentMoveIndex + delta));
  return engine.stateAt(0, nextIdx);
}

function useSimControls(
  analysis: CncSimulationAnalysis | null,
  simState: CncSimState | null,
  isPlaying: boolean,
  engineRef: RefObject<SimPlaybackEngine | null>,
  currentTimeRef: RefObject<number>,
  setSimState: (next: CncSimState | null) => void,
  setIsPlaying: (playing: boolean) => void,
) {
  const togglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!analysis || analysis.tooLong || analysis.timeline.length === 0 || !engine) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (currentTimeRef.current >= analysis.totalCutTimeSec - 1e-9) {
      currentTimeRef.current = 0;
      setSimState(engine.stateAt(0));
    }
    setIsPlaying(true);
  }, [analysis, isPlaying, engineRef, currentTimeRef, setSimState, setIsPlaying]);

  const scrubTo = useCallback(
    (rawValue: number) => {
      const engine = engineRef.current;
      if (!analysis || analysis.tooLong || !engine) return;
      setIsPlaying(false);
      const targetTime = (Math.max(0, Math.min(1000, rawValue)) / 1000) * analysis.totalCutTimeSec;
      currentTimeRef.current = targetTime;
      setSimState(engine.stateAt(targetTime));
    },
    [analysis, engineRef, currentTimeRef, setSimState, setIsPlaying],
  );

  const stepMove = useCallback(
    (delta: -1 | 1) => {
      const engine = engineRef.current;
      if (!analysis || analysis.tooLong || analysis.timeline.length === 0 || !engine || !simState) {
        return;
      }
      setIsPlaying(false);
      const nextState = computeSteppedSimState(
        analysis,
        engine,
        simState.moveIndex,
        currentTimeRef.current,
        delta,
      );
      currentTimeRef.current = nextState.timeSec;
      setSimState(nextState);
    },
    [analysis, simState, engineRef, currentTimeRef, setSimState, setIsPlaying],
  );

  const jumpToMove = useCallback(
    (moveIndex: number) => {
      const engine = engineRef.current;
      if (!analysis || analysis.tooLong || analysis.timeline.length === 0 || !engine) return;
      setIsPlaying(false);
      const clamped = Math.max(0, Math.min(analysis.timeline.length - 1, moveIndex));
      const nextState = engine.stateAt(0, clamped);
      currentTimeRef.current = nextState.timeSec;
      setSimState(nextState);
    },
    [analysis, engineRef, currentTimeRef, setSimState, setIsPlaying],
  );

  return { togglePlay, scrubTo, stepMove, jumpToMove };
}

/** Manages worker G-code analysis, incremental playback state, and Space/Esc shortcuts. */
export function useCncSimulation(options: {
  readonly gcode: string;
  readonly stock: CncStockBounds;
  readonly toolSpecs?: readonly CncToolSpec[] | undefined;
  readonly onBack: () => void;
}): UseCncSimulationResult {
  const { gcode, stock, toolSpecs, onBack } = options;
  const [analysis, setAnalysis] = useState<CncSimulationAnalysis | null>(null);
  const [simState, setSimState] = useState<CncSimState | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<SimSpeed>(60);
  const [showMode, setShowMode] = useState<SimShowMode>('both');

  const managerRef = useRef<JobManager | null>(null);
  const engineRef = useRef<SimPlaybackEngine | null>(null);
  const currentTimeRef = useRef(0);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useSimWorkerAnalysis(
    gcode,
    stock,
    toolSpecs,
    managerRef,
    engineRef,
    currentTimeRef,
    setAnalysis,
    setSimState,
    setIsPlaying,
    setProgress,
    setError,
  );
  useSimPlaybackLoop(
    isPlaying,
    analysis,
    engineRef,
    currentTimeRef,
    speedRef,
    setSimState,
    setIsPlaying,
  );
  const controls = useSimControls(
    analysis,
    simState,
    isPlaying,
    engineRef,
    currentTimeRef,
    setSimState,
    setIsPlaying,
  );
  useSimShortcuts(onBackRef, controls.togglePlay);

  const scrubValue =
    analysis && simState ? computeScrubValue(simState.timeSec, analysis.totalCutTimeSec) : 0;

  return {
    loading: analysis === null && error === null,
    progress,
    error,
    analysis,
    simState,
    isPlaying,
    speed,
    showMode,
    scrubValue,
    ...controls,
    setSpeed,
    setShowMode,
  };
}
