import type { DocumentStore } from '@3da/core';
import type { Kernel } from '@3da/kernel';
import { createRebuildController, type RebuildController } from './rebuildController';
import { createModelKernel, type ModelKernelHandle } from './createModelKernel';

export type AppModelRuntime = {
  readonly kernelHandle: ModelKernelHandle;
  readonly rebuild: RebuildController;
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
  return {
    kernelHandle,
    rebuild: createRebuildController(store, kernelHandle.kernel),
  };
}
