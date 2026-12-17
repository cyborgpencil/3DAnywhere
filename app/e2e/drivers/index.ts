import { env } from 'node:process';
import type { Page, TestInfo } from '@playwright/test';
import type {
  CameraState,
  DisplayUnit,
  FeatureHostStats,
  HistorySnapshot,
  Point2D,
  ProjectDocument,
  ToolLeaveState,
  Vec2Mm,
} from '@3da/core';
import type { LaunchStatus, SnapshotReason } from '@3da/io';
import { createMouseDriver } from './mouse';
import { createPenDriver } from './pen';
import { createTouchDriver } from './touch';
import type { InputDriver, InputKind } from './types';

export type { CanvasOffset, InputDriver, InputKind, ScreenPoint } from './types';
export {
  enterNumericValue,
  setExtrudeDepth,
  setExtrudeThickness,
  typeOnNumberPad,
} from './extrudePanel';
export { expectOverlaysWithinTolerance } from './overlayChecks';
export { expectV2Screenshot } from './screenshot';
export {
  closeSelectOptions,
  expectSelectMode,
  openSelectOptions,
  pickSelectMode,
  pickSelectModeIfShown,
  selectOption,
  type SelectOptionMode,
} from './selectOptions';

/** Entry path + query for Playwright runs (preserves `?3da-test=1` when `PLAYWRIGHT_LIVE_URL` is set). */
export function resolveAppEntryPath(): string {
  const liveUrl = env.PLAYWRIGHT_LIVE_URL;
  if (!liveUrl) {
    return '/';
  }
  const parsed = new URL(liveUrl);
  return `${parsed.pathname || '/'}${parsed.search}`;
}

/** Navigates to the app entry URL and waits for the lazy test harness to mount. */
export async function gotoApp(page: Page, url?: string): Promise<void> {
  await page.goto(url ?? resolveAppEntryPath());
  await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
}

export type HarnessOverlayAnchor = {
  readonly id: string;
  readonly expectedCenterPx: Point2D;
  readonly visible: boolean;
};

export type HarnessSnapshot = {
  readonly camera: CameraState;
  /** True while a view snap (view cube, Look at, Fit) is still running. */
  readonly cameraAnimating?: boolean;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly tool: {
    readonly activeToolId: string | null;
    readonly activeToolLabel: string | null;
    readonly canLeave: ToolLeaveState;
  };
  readonly counts: {
    readonly toolEventCount: number;
    readonly viewGestureCount: number;
    readonly lastHoverMm: Vec2Mm | null;
  };
  readonly launch: {
    readonly status: LaunchStatus;
    readonly activeProjectId: string | null;
    readonly hasRecovery: boolean;
    readonly persisted: boolean | null;
  };
  readonly solver?: {
    readonly ready: boolean;
    readonly backend?: 'main-thread' | 'worker' | 'main-thread-fallback';
    readonly status: 'idle' | 'solved' | 'under-constrained' | 'over-constrained' | 'failed';
    readonly dof: number | null;
    readonly conflictsCount: number;
    readonly error: string | null;
  };
  readonly overlays?: {
    readonly constraintIcons: readonly HarnessOverlayAnchor[];
    readonly staticDimensions: readonly HarnessOverlayAnchor[];
    readonly profileTags: readonly (HarnessOverlayAnchor & { readonly closed: boolean })[];
    readonly openEndBadges: readonly HarnessOverlayAnchor[];
    readonly selectedNode: HarnessOverlayAnchor | null;
  };
  readonly idleDrag?: {
    readonly dragging: boolean;
    readonly pointId: string | null;
    readonly targetMm: Vec2Mm | null;
    readonly reachedMm: Vec2Mm | null;
    readonly blocked: boolean;
    readonly blockerIds: readonly string[];
    readonly lastOutcome: {
      readonly kind: 'moved' | 'merged';
      readonly closedShape: boolean;
      readonly blocked: boolean;
      readonly blockerIds: readonly string[];
      readonly reachedMm: Vec2Mm;
      readonly targetMm: Vec2Mm;
    } | null;
    readonly pendingBlockedFix?: {
      readonly sketchId: string;
      readonly pointId: string;
      readonly blockerIds: readonly string[];
      readonly reachedMm: Vec2Mm;
      readonly targetMm: Vec2Mm;
    } | null;
  };
  /** Last kernel rebuild (null before the first one). */
  readonly model?: {
    readonly status: 'ok' | 'rolled-back';
    readonly error?: string | null;
    readonly shapes: readonly {
      readonly featureId: string | null;
      readonly volumeMm3: number;
      readonly boundingBoxMm: {
        readonly min: { readonly x: number; readonly y: number; readonly z: number };
        readonly max: { readonly x: number; readonly y: number; readonly z: number };
      };
      readonly faceCount: number;
    }[];
  } | null;
  readonly modelMeshCount?: number | undefined;
  readonly storageActionCount: number;
  readonly sketchSelection?: { readonly entityIds: readonly string[] };
  readonly history?: HistorySnapshot;
  readonly flagsFrozen?: boolean;
};

export type HarnessUniversalSnapTarget = {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly featureId: string | null;
  readonly faceId?: number | undefined;
  readonly quadrant?: string | undefined;
  readonly normal?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly worldMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly circleAxisU?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleAxisV?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleCenterMm?:
    { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly crossSection?:
    | {
        readonly shape: 'circle' | 'rect';
        readonly centerMm: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisU: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisV: { readonly x: number; readonly y: number; readonly z: number };
        readonly halfU: number;
        readonly halfV: number;
      }
    | undefined;
  readonly screen: { readonly x: number; readonly y: number; readonly visible: boolean };
};

export type HarnessBvhWorkerStats = {
  readonly enabled: boolean;
  readonly mode: 'worker-sab' | 'worker-transfer' | 'main-thread';
  readonly readyCount: number;
  readonly pendingCount: number;
  readonly fallbackBoxPicks: number;
};

export type HarnessClient = {
  readonly reset: (options?: {
    readonly deterministicIds?: boolean;
    readonly withActiveSketch?: boolean;
  }) => Promise<void>;
  readonly activateTool: (toolId: string) => Promise<void>;
  readonly deactivateTool: (force?: 'apply' | 'discard') => Promise<void>;
  readonly applyTool: () => Promise<void>;
  readonly cancelTool: () => Promise<void>;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
  readonly setCamera: (camera: CameraState) => Promise<void>;
  readonly setDisplayUnit: (unit: DisplayUnit, precision?: number) => Promise<void>;
  readonly waitForSolverReady: () => Promise<void>;
  readonly saveAcknowledged: () => Promise<void>;
  readonly flushSnapshot: (reason?: SnapshotReason) => Promise<void>;
  readonly startKernel: () => Promise<void>;
  readonly simulateError: (
    kind: 'rebuild' | 'kernel' | 'storage-full' | 'corrupt-file' | 'clear',
    options?: {
      readonly message?: string;
      readonly fileName?: string;
      readonly featureLabel?: string;
    },
  ) => Promise<void>;
  readonly simulateUpdate: (visible: boolean) => Promise<void>;
  readonly readDocument: () => Promise<ProjectDocument>;
  readonly readHarnessState: () => Promise<HarnessSnapshot>;
  readonly queryUniversalSnapTargets: () => Promise<readonly HarnessUniversalSnapTarget[]>;
  readonly readBvhWorkerStats: () => Promise<HarnessBvhWorkerStats | null>;
  readonly forcePanelCrash: (boundaryId: string, message?: string) => Promise<void>;
  readonly clearCrashLog: () => Promise<void>;
  readonly readCrashContainmentState: () => Promise<{
    readonly count: number;
    readonly lastAutosaveFlushAt: number | null;
    readonly lastCopiedReport: string | null;
  }>;
  readonly simulateKernelCrash: (reason?: 'crash' | 'timeout') => Promise<void>;
  readonly setKernelHeapThreshold: (bytes: number) => Promise<void>;
  readonly readKernelSupervisorState: () => Promise<{
    readonly enabled: boolean;
    readonly generation: number;
    readonly restartCount: number;
    readonly recycleCount: number;
    readonly lastRestart: {
      readonly id: number;
      readonly reason: 'crash' | 'timeout' | 'heap-recycle';
      readonly generation: number;
      readonly previousWasmHeapBytes: number | null;
      readonly detail?: string | undefined;
      readonly timestamp: number;
    } | null;
    readonly wasmHeapBytes: number | null;
    readonly peakWasmHeapBytes: number | null;
    readonly heapRecycleThresholdBytes: number;
    readonly recyclePending: boolean;
  } | null>;
  readonly readFeatureHostState: () => Promise<FeatureHostStats>;
};

async function readSequencedTestPayload<T>(
  page: Page,
  sendCommand: (detail: Record<string, unknown>) => Promise<void>,
  testId: string,
  commandType: string,
  fallbackJson: string,
): Promise<T> {
  const el = page.getByTestId(testId);
  const before = (await el.getAttribute('data-seq')) ?? '0';
  await sendCommand({ type: commandType });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const current = (await el.getAttribute('data-seq')) ?? '0';
    if (current !== before) {
      const text = await el.textContent();
      return JSON.parse(text ?? fallbackJson) as T;
    }
    await page.waitForTimeout(20);
  }
  throw new Error(`Timed out waiting for sequenced payload ${testId}`);
}

/** Selects the matching input driver (mouse, touch, or pen) for the active Playwright project. */
export async function createInputDriver(page: Page, testInfo: TestInfo): Promise<InputDriver> {
  const meta = testInfo.project.metadata as { readonly inputKind?: InputKind } | undefined;
  const kind = meta?.inputKind ?? 'mouse';
  if (kind === 'touch') {
    return createTouchDriver(page);
  }
  if (kind === 'pen') {
    return createPenDriver(page);
  }
  return createMouseDriver(page);
}

/** Provides typed access to the dev/test-only document state hook without window globals. */
export function createHarnessClient(page: Page): HarnessClient {
  const sendCommand = async (detail: Record<string, unknown>): Promise<void> => {
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    await page.evaluate((payload) => {
      window.dispatchEvent(new CustomEvent('3da:test-command', { detail: payload }));
    }, detail);
  };

  const readHarnessState = async (): Promise<HarnessSnapshot> => {
    const text = await page.getByTestId('test-harness-state').textContent();
    return JSON.parse(text ?? '{}') as HarnessSnapshot;
  };

  const sendStorageCommand = async (detail: Record<string, unknown>): Promise<void> => {
    const before = (await readHarnessState()).storageActionCount;
    await sendCommand(detail);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const current = await readHarnessState();
      if (current.storageActionCount > before) {
        return;
      }
      await page.waitForTimeout(20);
    }
    throw new Error(`Timed out waiting for storage command ${String(detail.type)}`);
  };

  return {
    reset: (options) => sendCommand({ type: 'reset', ...options }),
    activateTool: (toolId) => sendCommand({ type: 'activateTool', toolId }),
    deactivateTool: (force) => sendCommand({ type: 'deactivateTool', ...(force ? { force } : {}) }),
    applyTool: () => sendCommand({ type: 'applyTool' }),
    cancelTool: () => sendCommand({ type: 'cancelTool' }),
    undo: () => sendCommand({ type: 'undo' }),
    redo: () => sendCommand({ type: 'redo' }),
    setCamera: (camera) => sendCommand({ type: 'setCamera', camera }),
    setDisplayUnit: (unit, precision) =>
      sendCommand({
        type: 'setDisplayUnit',
        unit,
        ...(precision !== undefined ? { precision } : {}),
      }),
    waitForSolverReady: async () => {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const snap = await readHarnessState();
        if (snap.solver?.ready) {
          return;
        }
        await page.waitForTimeout(25);
      }
      throw new Error('Timed out waiting for planegcs solver WASM to initialize');
    },
    saveAcknowledged: () => sendStorageCommand({ type: 'saveAcknowledged' }),
    flushSnapshot: (reason) =>
      sendStorageCommand({ type: 'flushSnapshot', ...(reason ? { reason } : {}) }),
    startKernel: () => sendCommand({ type: 'startKernel' }),
    simulateError: (kind, options) => sendCommand({ type: 'simulateError', kind, ...options }),
    simulateUpdate: (visible) => sendCommand({ type: 'simulateUpdate', visible }),
    readDocument: async () => {
      const text = await page.getByTestId('test-document-state').textContent();
      return JSON.parse(text ?? '{}') as ProjectDocument;
    },
    readHarnessState,
    queryUniversalSnapTargets: () =>
      readSequencedTestPayload<readonly HarnessUniversalSnapTarget[]>(
        page,
        sendCommand,
        'test-universal-snap-targets',
        'refreshUniversalSnapTargets',
        '[]',
      ),
    readBvhWorkerStats: () =>
      readSequencedTestPayload<HarnessBvhWorkerStats | null>(
        page,
        sendCommand,
        'test-bvh-worker-stats',
        'refreshBvhStats',
        'null',
      ),
    forcePanelCrash: (boundaryId, message) =>
      sendCommand({ type: 'forcePanelCrash', boundaryId, ...(message ? { message } : {}) }),
    clearCrashLog: () => sendCommand({ type: 'clearCrashLog' }),
    readCrashContainmentState: () =>
      readSequencedTestPayload<{
        readonly count: number;
        readonly lastAutosaveFlushAt: number | null;
        readonly lastCopiedReport: string | null;
      }>(
        page,
        sendCommand,
        'test-crash-containment-state',
        'refreshCrashContainmentState',
        '{"count":0,"lastAutosaveFlushAt":null,"lastCopiedReport":null}',
      ),
    simulateKernelCrash: (reason) =>
      sendCommand({ type: 'simulateKernelCrash', ...(reason ? { reason } : {}) }),
    setKernelHeapThreshold: (bytes) => sendCommand({ type: 'setKernelHeapThreshold', bytes }),
    readKernelSupervisorState: () =>
      readSequencedTestPayload(
        page,
        sendCommand,
        'test-kernel-supervisor-state',
        'refreshKernelSupervisorState',
        'null',
      ),
    readFeatureHostState: () =>
      readSequencedTestPayload<FeatureHostStats>(
        page,
        sendCommand,
        'test-feature-host-state',
        'refreshFeatureHostState',
        '{"enabled":false,"registeredSessions":[],"activeSessions":[],"lazySessions":[]}',
      ),
  };
}
