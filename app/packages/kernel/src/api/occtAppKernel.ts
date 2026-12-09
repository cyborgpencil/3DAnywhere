import type {
  BooleanRequest,
  BooleanResult,
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ExtrudeRequest,
  ExtrudeResult,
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
import type { Kernel, KernelCallOptions } from './types';
import { createOcctWorkerBridge } from './occtWorkerBridge';

export type OcctAppKernelOptions = {
  readonly timeoutMs?: number;
  readonly createWorker?: () => Worker;
};

export type OcctAppKernel = Kernel & {
  readonly init: (timeoutMs?: number) => Promise<SpikeInitResult>;
};

/** Browser Kernel that talks to the OCCT worker through the standard request queue. */
export function createOcctAppKernel(options: OcctAppKernelOptions = {}): OcctAppKernel {
  const bridge = createOcctWorkerBridge(options);
  let lastGood: RebuildResult | null = null;

  return {
    init: bridge.init,
    extrude: (request: ExtrudeRequest, options?: KernelCallOptions): Promise<ExtrudeResult> =>
      bridge.send('extrude', request, options),
    boolean: (request: BooleanRequest, options?: KernelCallOptions): Promise<BooleanResult> =>
      bridge.send('boolean', request, options),
    rebuild: async (
      request: RebuildRequest,
      options?: KernelCallOptions,
    ): Promise<RebuildResult> => {
      const result = await bridge.send('rebuild', request, options);
      const isPreview = (options?.lane ?? 'commit') === 'preview';
      if (!isPreview && result.status === 'ok') {
        lastGood = result;
      } else if (!isPreview && result.rolledBackToLastGood && lastGood === null) {
        lastGood = { ...result, status: 'ok', rolledBackToLastGood: false, error: undefined };
      }
      return result;
    },
    tessellate: (
      request: TessellateRequest,
      options?: KernelCallOptions,
    ): Promise<TessellateResult> => bridge.send('tessellate', request, options),
    tessellateBatch: (
      request: TessellateBatchRequest,
      options?: KernelCallOptions,
    ): Promise<TessellateBatchResult> => bridge.send('tessellateBatch', request, options),
    importStep: (
      request: ImportStepRequest,
      options?: KernelCallOptions,
    ): Promise<ImportStepResult> => bridge.send('importStep', request, options),
    exportStep: (
      request: ExportStepRequest,
      options?: KernelCallOptions,
    ): Promise<ExportStepResult> => bridge.send('exportStep', request, options),
    exportMesh: (
      request: ExportMeshRequest,
      options?: KernelCallOptions,
    ): Promise<ExportMeshResult> => bridge.send('exportMesh', request, options),
    measureElement: (
      request: MeasureElementRequest,
      options?: KernelCallOptions,
    ): Promise<MeasureElementResult> => bridge.send('measureElement', request, options),
    cancel: (requestId: KernelRequestId): boolean => bridge.cancelRequest(requestId),
    cancelLane: (lane: KernelRequestLane): number => bridge.queue.cancelLane(lane),
    getLastGoodRebuild: (): RebuildResult | null => lastGood,
    dispose: (): void => {
      bridge.dispose();
    },
  };
}
