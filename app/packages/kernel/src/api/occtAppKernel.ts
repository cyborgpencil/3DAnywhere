import type {
  BooleanRequest,
  BooleanResult,
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ExtrudeRequest,
  ExtrudeResult,
  ImportIgesRequest,
  ImportIgesResult,
  ImportStepRequest,
  ImportStepResult,
  KernelRequestId,
  KernelRequestLane,
  MeasureElementRequest,
  MeasureElementResult,
  RebuildRequest,
  RebuildResult,
  TessellateBatchRequest,
  TessellateBatchResult,
  TessellateRequest,
  TessellateResult,
} from '../protocol/types';
import type { SpikeInitResult } from '../protocol/spikeTypes';
import type {
  Kernel,
  KernelCallOptions,
  KernelRestartEvent,
  KernelSupervisorSnapshot,
} from './types';
import { createOcctWorkerBridge, type OcctWorkerBridge } from './occtWorkerBridge';

export type OcctAppKernelOptions = {
  readonly timeoutMs?: number | undefined;
  readonly createWorker?: (() => Worker) | undefined;
  readonly supervisorEnabled?: boolean | undefined;
  readonly heapRecycleThresholdBytes?: number | undefined;
  readonly onRestart?: ((event: KernelRestartEvent) => void) | undefined;
};

export type OcctAppKernel = Kernel & {
  readonly init: (timeoutMs?: number) => Promise<SpikeInitResult>;
  readonly getSupervisorSnapshot: () => KernelSupervisorSnapshot;
  readonly setHeapRecycleThresholdBytes: (bytes: number) => void;
  readonly simulateCrash: (reason?: 'crash' | 'timeout') => void;
  readonly subscribeRestart: (listener: (event: KernelRestartEvent) => void) => () => void;
};

type KernelMutableState = {
  lastGood: RebuildResult | null;
  lastCommittedRebuild: RebuildRequest | null;
  readonly restartListeners: Set<(event: KernelRestartEvent) => void>;
};

function createSupervisedBridge(
  options: OcctAppKernelOptions,
  state: KernelMutableState,
): OcctWorkerBridge {
  return createOcctWorkerBridge({
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.createWorker !== undefined ? { createWorker: options.createWorker } : {}),
    ...(options.supervisorEnabled !== undefined
      ? { supervisorEnabled: options.supervisorEnabled }
      : {}),
    ...(options.heapRecycleThresholdBytes !== undefined
      ? { heapRecycleThresholdBytes: options.heapRecycleThresholdBytes }
      : {}),
    onRestart: (event) => {
      options.onRestart?.(event);
      for (const listener of [...state.restartListeners]) {
        listener(event);
      }
    },
    onBeforeRetry: async (op, directSend) => {
      if (op !== 'rebuild' && state.lastCommittedRebuild !== null) {
        const replayed = (await directSend('rebuild', state.lastCommittedRebuild, {
          lane: 'commit',
          skipHeapRecycle: true,
        })) as RebuildResult;
        if (replayed.status === 'ok') {
          state.lastGood = replayed;
        }
      }
    },
  });
}

/** Browser Kernel that talks to the OCCT worker through the standard request queue. */
export function createOcctAppKernel(options: OcctAppKernelOptions = {}): OcctAppKernel {
  const state: KernelMutableState = {
    lastGood: null,
    lastCommittedRebuild: null,
    restartListeners: new Set(),
  };
  const bridge = createSupervisedBridge(options, state);

  return {
    init: bridge.init,
    extrude: (request: ExtrudeRequest, callOptions?: KernelCallOptions): Promise<ExtrudeResult> =>
      bridge.send('extrude', request, callOptions),
    boolean: (request: BooleanRequest, callOptions?: KernelCallOptions): Promise<BooleanResult> =>
      bridge.send('boolean', request, callOptions),
    rebuild: async (
      request: RebuildRequest,
      callOptions?: KernelCallOptions,
    ): Promise<RebuildResult> => {
      const isPreview = (callOptions?.lane ?? 'commit') === 'preview';
      if (!isPreview) state.lastCommittedRebuild = request;
      const result = await bridge.send('rebuild', request, callOptions);
      if (!isPreview && result.status === 'ok') {
        state.lastGood = result;
      } else if (!isPreview && result.rolledBackToLastGood && state.lastGood === null) {
        state.lastGood = { ...result, status: 'ok', rolledBackToLastGood: false, error: undefined };
      }
      return result;
    },
    tessellate: (
      request: TessellateRequest,
      callOptions?: KernelCallOptions,
    ): Promise<TessellateResult> => bridge.send('tessellate', request, callOptions),
    tessellateBatch: (
      request: TessellateBatchRequest,
      callOptions?: KernelCallOptions,
    ): Promise<TessellateBatchResult> => bridge.send('tessellateBatch', request, callOptions),
    importStep: (
      request: ImportStepRequest,
      callOptions?: KernelCallOptions,
    ): Promise<ImportStepResult> => bridge.send('importStep', request, callOptions),
    importIges: (
      request: ImportIgesRequest,
      callOptions?: KernelCallOptions,
    ): Promise<ImportIgesResult> => bridge.send('importIges', request, callOptions),
    exportStep: (
      request: ExportStepRequest,
      callOptions?: KernelCallOptions,
    ): Promise<ExportStepResult> => bridge.send('exportStep', request, callOptions),
    exportMesh: (
      request: ExportMeshRequest,
      callOptions?: KernelCallOptions,
    ): Promise<ExportMeshResult> => bridge.send('exportMesh', request, callOptions),
    measureElement: (
      request: MeasureElementRequest,
      callOptions?: KernelCallOptions,
    ): Promise<MeasureElementResult> => bridge.send('measureElement', request, callOptions),
    cancel: (requestId: KernelRequestId): boolean => bridge.cancelRequest(requestId),
    cancelLane: (lane: KernelRequestLane): number => bridge.queue.cancelLane(lane),
    getLastGoodRebuild: (): RebuildResult | null => state.lastGood,
    getSupervisorSnapshot: bridge.getSupervisorSnapshot,
    setHeapRecycleThresholdBytes: bridge.setHeapRecycleThresholdBytes,
    simulateCrash: bridge.simulateCrash,
    subscribeRestart: (listener) => {
      state.restartListeners.add(listener);
      return () => {
        state.restartListeners.delete(listener);
      };
    },
    dispose: (): void => {
      state.restartListeners.clear();
      bridge.dispose();
    },
  };
}
