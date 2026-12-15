import type { DocumentStore } from '@3da/core';
import type { Kernel } from '@3da/kernel';
import { createRebuildController, type RebuildController } from './rebuildController';
import { createModelKernel, type ModelKernelHandle } from './createModelKernel';
import {
  createExternalToolPreviewStore,
  type ExternalToolPreviewStore,
} from './externalToolPreviewStore';

export type AppModelRuntime = {
  readonly kernelHandle: ModelKernelHandle;
  readonly rebuild: RebuildController;
  /** Tool-body overlay request from Part tools that live outside the model workspace (Split). */
  readonly externalToolPreview: ExternalToolPreviewStore;
};

export type AttachAppModelOptions = {
  readonly kernel?: Kernel | undefined;
  readonly useFakeKernel?: boolean | undefined;
};

/** Wires the model kernel and rebuild controller onto the document store. */
export function attachAppModel(
  store: DocumentStore,
  options?: AttachAppModelOptions,
): AppModelRuntime {
  const kernelHandle = createModelKernel({
    kernel: options?.kernel,
    useFakeKernel: options?.useFakeKernel,
  });
  const rebuild = createRebuildController(store, kernelHandle.kernel);
  const unsubRestart = kernelHandle.onRestart(() => {
    void rebuild.replayAfterRestart().catch(() => undefined);
  });
  const baseDispose = rebuild.dispose;
  return {
    kernelHandle,
    rebuild: {
      ...rebuild,
      dispose: () => {
        unsubRestart();
        baseDispose();
      },
    },
    externalToolPreview: createExternalToolPreviewStore(),
  };
}
