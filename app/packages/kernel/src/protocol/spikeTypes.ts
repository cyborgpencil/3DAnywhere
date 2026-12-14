export type SpikeWorkerOp = 'init' | 'rebuild10' | 'stepRoundTrip' | 'memory';

export type SpikeInitResult = {
  readonly totalMs: number;
  readonly fetchMs: number;
  readonly compileMs: number;
  readonly initMs: number;
  readonly wasmBytes: number;
  /** Which OCCT build this worker loaded. Omitted by older callers. */
  readonly engine?: 'stock' | 'lean' | 'stock-fallback' | undefined;
};

export type SpikeRebuild10Result = {
  readonly ms: number;
  readonly volumeMm3: number;
  readonly featureCount: 10;
};

export type SpikeStepRoundTripResult = {
  readonly originalVolumeMm3: number;
  readonly importedVolumeMm3: number;
  readonly relativeDifference: number;
  readonly stepByteSize: number;
  readonly exportMs: number;
  readonly importMs: number;
  readonly totalMs: number;
};

export type SpikeMemoryResult = {
  readonly wasmHeapBytes: number;
  readonly wasmHeapMiB: number;
};

export type SpikeWorkerRequest = {
  readonly kind: 'request';
  readonly requestId: string;
  readonly op: SpikeWorkerOp;
};

export type SpikeWorkerResponse =
  | {
      readonly kind: 'result';
      readonly requestId: string;
      readonly op: 'init';
      readonly payload: SpikeInitResult;
    }
  | {
      readonly kind: 'result';
      readonly requestId: string;
      readonly op: 'rebuild10';
      readonly payload: SpikeRebuild10Result;
    }
  | {
      readonly kind: 'result';
      readonly requestId: string;
      readonly op: 'stepRoundTrip';
      readonly payload: SpikeStepRoundTripResult;
    }
  | {
      readonly kind: 'result';
      readonly requestId: string;
      readonly op: 'memory';
      readonly payload: SpikeMemoryResult;
    }
  | {
      readonly kind: 'error';
      readonly requestId: string;
      readonly op: SpikeWorkerOp;
      readonly message: string;
    };
