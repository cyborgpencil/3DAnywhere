// Browser frame-time harness for /spike. Draws one indexed sphere with the app's solid
// material (face-highlight shader) and orbits, pans, or zooms it. Numbers stay in the page;
// nothing is uploaded.

import { PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from 'three';
import { addWorldSolids, type WorldSolidMesh } from '@3da/render';
import {
  FRAME_BUDGET_MS,
  FRAME_LEDGER_NOTE,
  isAbortRequested,
  LEDGER_GESTURES,
  LEDGER_GESTURE_TIMEOUT_MS,
  LEDGER_SUSTAIN_MS,
  LEDGER_SUSTAIN_TRIANGLES,
  LEDGER_TARGET_FRAMES,
  LEDGER_TRIANGLE_COUNTS,
  LEDGER_WARMUP_FRAMES,
  summarizeFrames,
  type FrameGesture,
  type FrameLedger,
  type FrameLedgerRow,
} from './frameLedger';
import { makeSphereMesh } from './perfMesh';

export type FrameHarnessRun = {
  readonly counts: readonly number[];
  readonly gestures: readonly FrameGesture[];
  readonly targetFrames: number;
  readonly timeoutMs: number;
  readonly warmupFrames: number;
  readonly sustain: { readonly triangles: number; readonly durationMs: number } | null;
};

export const FULL_GESTURE_RUN: FrameHarnessRun = {
  counts: LEDGER_TRIANGLE_COUNTS,
  gestures: LEDGER_GESTURES,
  targetFrames: LEDGER_TARGET_FRAMES,
  timeoutMs: LEDGER_GESTURE_TIMEOUT_MS,
  warmupFrames: LEDGER_WARMUP_FRAMES,
  sustain: null,
};

export const SMOKE_GESTURE_RUN: FrameHarnessRun = {
  counts: [2_000],
  gestures: ['orbit'],
  targetFrames: 12,
  timeoutMs: 8_000,
  warmupFrames: 1,
  sustain: null,
};

export function sustainRun(durationMs = LEDGER_SUSTAIN_MS): FrameHarnessRun {
  return {
    counts: [],
    gestures: [],
    targetFrames: 1,
    timeoutMs: durationMs,
    warmupFrames: LEDGER_WARMUP_FRAMES,
    sustain: { triangles: LEDGER_SUSTAIN_TRIANGLES, durationMs },
  };
}

type GlSession = {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly info: { readonly renderer: string; readonly software: boolean };
};

export type FrameHarnessResult = {
  readonly ledger: FrameLedger;
  readonly cancelled: boolean;
};

const BASE_DIST = 280;
const BASE_HEIGHT = 120;

function rendererLabel(gl: WebGLRenderingContext): { renderer: string; software: boolean } {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  const software = /llvmpipe|swiftshader|softpipe|software/i.test(raw);
  return { renderer: raw, software };
}

function createSession(canvas: HTMLCanvasElement): GlSession {
  const gl =
    canvas.getContext('webgl2', { antialias: true, alpha: false }) ??
    canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) {
    throw new Error('WebGL is not available in this browser.');
  }
  const info = rendererLabel(gl);
  const renderer = new WebGLRenderer({
    canvas,
    context: gl,
    antialias: true,
    alpha: false,
  });
  const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 3);
  const root = canvas.ownerDocument.documentElement;
  const width = Math.max(320, root.clientWidth || canvas.clientWidth || 1280);
  const height = Math.max(240, root.clientHeight || canvas.clientHeight || 720);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x141619, 1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, width / height, 0.1, 5000);
  camera.up.set(0, 0, 1);
  return { renderer, scene, camera, info };
}

function disposeDrawn(root: Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as {
      geometry?: { dispose: () => void };
      material?: { dispose: () => void } | Array<{ dispose: () => void }>;
    };
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) {
      for (const item of mesh.material) item.dispose();
    } else {
      mesh.material?.dispose();
    }
  });
}

function clearScene(scene: Scene): void {
  for (const child of [...scene.children]) {
    scene.remove(child);
    disposeDrawn(child);
  }
}

function placeCamera(camera: PerspectiveCamera, gesture: FrameGesture, frameIndex: number): void {
  if (gesture === 'orbit') {
    const angle = frameIndex * 0.04;
    camera.position.set(Math.sin(angle) * BASE_DIST, -Math.cos(angle) * BASE_DIST, BASE_HEIGHT);
  } else if (gesture === 'pan') {
    const shift = Math.sin(frameIndex * 0.08) * 40;
    camera.position.set(shift, -BASE_DIST, BASE_HEIGHT);
    camera.lookAt(shift, 0, 0);
    camera.updateMatrixWorld();
    return;
  } else {
    const dist = BASE_DIST * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(frameIndex * 0.06)));
    camera.position.set(0, -dist, BASE_HEIGHT * (dist / BASE_DIST));
  }
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
}

function mountSphere(scene: Scene, triangles: number): number {
  const start = performance.now();
  const mesh = makeSphereMesh(triangles);
  const solid: WorldSolidMesh = {
    handleId: 'ledger',
    featureId: null,
    mesh,
  };
  addWorldSolids(scene, [solid]);
  return performance.now() - start;
}

function watchLongTasks(): {
  readonly durations: number[];
  readonly supported: boolean;
  readonly stop: () => void;
} {
  const durations: number[] = [];
  if (typeof PerformanceObserver === 'undefined') {
    return {
      durations,
      supported: false,
      stop() {
        return;
      },
    };
  }
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) durations.push(entry.duration);
    });
    observer.observe({ entryTypes: ['longtask'] });
    return {
      durations,
      supported: true,
      stop() {
        observer.disconnect();
      },
    };
  } catch {
    return {
      durations,
      supported: false,
      stop() {
        return;
      },
    };
  }
}

function sampleFrames(
  session: GlSession,
  gesture: FrameGesture,
  targetFrames: number,
  timeoutMs: number,
  warmupFrames: number,
  signal: AbortSignal,
): Promise<{
  readonly stats: ReturnType<typeof summarizeFrames>;
  readonly timedOut: boolean;
  readonly longTaskSupported: boolean;
}> {
  const deltas: number[] = [];
  const watch = watchLongTasks();
  const started = performance.now();
  let last = 0;
  let frameIndex = 0;
  return new Promise((resolve) => {
    const tick = (now: number): void => {
      if (last > 0) deltas.push(now - last);
      last = now;
      placeCamera(session.camera, gesture, frameIndex);
      frameIndex += 1;
      session.renderer.render(session.scene, session.camera);
      const recorded = Math.max(0, deltas.length - warmupFrames);
      const elapsed = performance.now() - started;
      const timedOut = elapsed >= timeoutMs && recorded < targetFrames;
      if (isAbortRequested(signal) || recorded >= targetFrames || elapsed >= timeoutMs) {
        watch.stop();
        const kept = deltas.slice(warmupFrames);
        resolve({
          stats: summarizeFrames(kept, watch.durations),
          timedOut,
          longTaskSupported: watch.supported,
        });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function rowFrom(
  triangles: number,
  gesture: FrameGesture,
  meshBuildMs: number,
  sample: Awaited<ReturnType<typeof sampleFrames>>,
): FrameLedgerRow {
  return {
    triangles,
    gesture,
    meshBuildMs: Math.round(meshBuildMs * 100) / 100,
    ...sample.stats,
    timedOut: sample.timedOut,
    longTaskSupported: sample.longTaskSupported,
  };
}

export type FrameHarnessProgress = {
  readonly label: string;
};

/**
 * Runs the requested gesture passes and optional sustained orbit.
 * The drawing buffer matches the window (capped at 3x) so a phone inner screen fills real pixels.
 */
function emptyLedger(session: GlSession, warmupFrames: number): FrameLedger {
  return {
    kind: 'frame-time-ledger',
    frameBudgetMs: FRAME_BUDGET_MS,
    note: FRAME_LEDGER_NOTE,
    softwareRenderer: session.info.software,
    renderer: session.info.renderer,
    pixelRatio: globalThis.devicePixelRatio || 1,
    pixelRatioUsed: Math.min(globalThis.devicePixelRatio || 1, 3),
    bufferWidth: session.renderer.domElement.width,
    bufferHeight: session.renderer.domElement.height,
    warmupFrames,
    rows: [],
    sustained: null,
  };
}

export async function runFrameHarness(
  canvas: HTMLCanvasElement,
  run: FrameHarnessRun,
  signal: AbortSignal,
  onProgress: (progress: FrameHarnessProgress) => void,
): Promise<FrameHarnessResult> {
  const session = createSession(canvas);
  const rows: FrameLedgerRow[] = [];
  let sustained: FrameLedgerRow | null = null;
  try {
    let step = 0;
    const steps = run.counts.length * run.gestures.length + (run.sustain ? 1 : 0);
    for (const triangles of run.counts) {
      if (isAbortRequested(signal)) break;
      clearScene(session.scene);
      onProgress({
        label: `Building ${String(triangles)} triangles (${String(step + 1)}/${String(steps)})`,
      });
      const meshBuildMs = mountSphere(session.scene, triangles);
      for (const gesture of run.gestures) {
        if (isAbortRequested(signal)) break;
        step += 1;
        onProgress({
          label: `${gesture} at ${String(triangles)} triangles (${String(step)}/${String(steps)})`,
        });
        const sample = await sampleFrames(
          session,
          gesture,
          run.targetFrames,
          run.timeoutMs,
          run.warmupFrames,
          signal,
        );
        rows.push(rowFrom(triangles, gesture, meshBuildMs, sample));
      }
    }
    if (run.sustain && !isAbortRequested(signal)) {
      clearScene(session.scene);
      onProgress({
        label: `Building ${String(run.sustain.triangles)} triangles for the sustained orbit`,
      });
      const meshBuildMs = mountSphere(session.scene, run.sustain.triangles);
      onProgress({
        label: `Sustained orbit at ${String(run.sustain.triangles)} triangles (${String(Math.round(run.sustain.durationMs / 1000))} s)`,
      });
      const sample = await sampleFrames(
        session,
        'orbit',
        Number.MAX_SAFE_INTEGER,
        run.sustain.durationMs,
        run.warmupFrames,
        signal,
      );
      sustained = rowFrom(run.sustain.triangles, 'orbit', meshBuildMs, sample);
    }
  } finally {
    clearScene(session.scene);
    session.renderer.dispose();
  }
  const ledger = emptyLedger(session, run.warmupFrames);
  return {
    cancelled: isAbortRequested(signal),
    ledger: { ...ledger, rows, sustained },
  };
}

let harnessTail: Promise<unknown> = Promise.resolve();

/** Runs one harness after the previous one has released the canvas. */
export function enqueueFrameHarness(
  canvas: HTMLCanvasElement,
  run: FrameHarnessRun,
  signal: AbortSignal,
  onProgress: (progress: FrameHarnessProgress) => void,
): Promise<FrameHarnessResult> {
  const job = harnessTail.then(() => runFrameHarness(canvas, run, signal, onProgress));
  harnessTail = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

export function readLedgerMode(search: string): 'smoke' | 'full' | null {
  const mode = new URLSearchParams(search).get('frameLedger');
  if (mode === 'smoke') return 'smoke';
  if (mode === 'full') return 'full';
  return null;
}
