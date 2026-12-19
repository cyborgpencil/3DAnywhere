import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { CamStockSetup, HostBodyMeshView } from '@3da/core';
import type { CamFeatureSessionBridge, CamPanelKind } from './camSessionBridge';
import {
  SIM_TICK_MS,
  advanceSimProgress,
  clampSimSpeed,
  loadSimSpeed,
  readShowMillHeadPref,
  saveSimSpeed,
  writeShowMillHeadPref,
} from './camSimPlayback';
import type { CamToolpathResult, StockSimulationResult } from './index';

type SimLoopOptions = {
  readonly enabled: boolean;
  readonly speedRef: RefObject<number>;
  readonly progressRef: RefObject<number>;
  readonly onProgress: (p01: number) => void;
  readonly onDone: () => void;
  readonly run: (p01: number) => Promise<void>;
};

/** Wall-clock playback loop: small steps, speed read live, one simulation job in flight. */
export function useSimPlaybackLoop(o: SimLoopOptions): void {
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });
  const { enabled } = o;
  useEffect(() => {
    if (!enabled) return undefined;
    let last = performance.now();
    let inFlight = false;
    const id = setInterval(() => {
      if (inFlight) return;
      const now = performance.now();
      const dt = Math.min(now - last, SIM_TICK_MS * 4);
      last = now;
      const cur = latest.current;
      const r = advanceSimProgress(cur.progressRef.current, dt, cur.speedRef.current);
      cur.onProgress(r.next01);
      if (r.done) cur.onDone();
      inFlight = true;
      void cur
        .run(r.next01)
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    }, SIM_TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, [enabled]);
}

/** Session-remembered playback speed shared by the stock and cylinder simulations. */
export function useSimSpeed() {
  const [simSpeed, setSimSpeedState] = useState(() => loadSimSpeed());
  const speedRef = useRef(simSpeed);
  const onChangeSimSpeed = useCallback((speed: number) => {
    const next = clampSimSpeed(speed);
    speedRef.current = next;
    setSimSpeedState(next);
    saveSimSpeed(next);
  }, []);
  return { simSpeed, speedRef, onChangeSimSpeed };
}

/** Persisted hide/show toggle for the mill head & tool holder in CAM simulation. */
export function useShowMillHead() {
  const [showMillHeadAndHolder, setShowState] = useState<boolean>(() => readShowMillHeadPref());
  const onToggleShowMillHead = useCallback((show: boolean) => {
    setShowState(show);
    writeShowMillHeadPref(show);
  }, []);
  return { showMillHeadAndHolder, onToggleShowMillHead };
}

/** Progress state plus a play flag, with the ref the playback loop reads. */
export function useSimProgress() {
  const [progress01, setProgressState] = useState(1);
  const [playing, setPlaying] = useState(false);
  const progressRef = useRef(1);
  const setProgress01 = useCallback((p01: number) => {
    progressRef.current = p01;
    setProgressState(p01);
  }, []);
  return { progress01, playing, setPlaying, progressRef, setProgress01 };
}

/** Runs the stock simulation at a progress value; ignores superseded or cancelled ticks. */
export function useStockSimRunner(deps: {
  readonly meshes: readonly HostBodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly result: CamToolpathResult | null;
  readonly activeToolId: string;
  readonly runStockSimAt: CamFeatureSessionBridge['runStockSimAt'];
  readonly setBusy: (v: boolean) => void;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
}) {
  return useCallback(
    async (p01: number, gcodeText?: string) => {
      if (!gcodeText && (!deps.result || deps.result.segments.length === 0)) return;
      deps.setBusy(true);
      try {
        const res = await deps.runStockSimAt({
          meshes: deps.meshes,
          setupDraft: deps.setupDraft,
          toolId: deps.activeToolId,
          segments: deps.result?.segments ?? [],
          progress01: p01,
          gcodeText,
        });
        if (res) deps.setSimResult(res);
      } catch {
        // Ignore superseded / cancelled simulation ticks during fast scrub.
      } finally {
        deps.setBusy(false);
      }
    },
    [deps],
  );
}

/** 4th-axis cylinder simulation playback: scrub, play and the one-shot `Sim Cyl` jump to 100 percent. */
export function useCylSimPlayback(deps: {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly speedRef: RefObject<number>;
  readonly runCylinderSimAt: (p01: number) => Promise<void>;
}) {
  const { progress01, playing, setPlaying, progressRef, setProgress01 } = useSimProgress();
  const { runCylinderSimAt, panel } = deps;
  useEffect(() => {
    if (panel !== 'rotary') setPlaying(false);
  }, [panel, setPlaying]);
  useSimPlaybackLoop({
    enabled: deps.active && panel === 'rotary' && playing,
    speedRef: deps.speedRef,
    progressRef,
    onProgress: setProgress01,
    onDone: () => {
      setPlaying(false);
    },
    run: runCylinderSimAt,
  });
  const onScrub = useCallback(
    (p01: number) => {
      setProgress01(p01);
      setPlaying(false);
      void runCylinderSimAt(p01);
    },
    [runCylinderSimAt, setPlaying, setProgress01],
  );
  const onTogglePlay = useCallback(() => {
    setPlaying((p) => !p);
  }, [setPlaying]);
  const runFull = useCallback(() => {
    setProgress01(1);
    setPlaying(false);
    void runCylinderSimAt(1);
  }, [runCylinderSimAt, setPlaying, setProgress01]);
  return { progress01, playing, setPlaying, onScrub, onTogglePlay, runFull };
}
