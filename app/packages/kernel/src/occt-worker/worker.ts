import { setOC, type Shape3D } from 'replicad';
import initOpenCascade, { type InitOpenCascadeOptions } from 'replicad-opencascadejs';
import opencascadeWasmUrl from 'replicad-opencascadejs/wasm?url';
import type {
  SpikeInitResult,
  SpikeMemoryResult,
  SpikeWorkerOp,
  SpikeWorkerRequest,
  SpikeWorkerResponse,
} from '../protocol/spikeTypes';
import type { KernelWorkerRequestMessage, KernelWorkerResponseMessage } from '../protocol/types';
import { buildBenchmarkPart10, runStepRoundTrip } from './benchmarkPart';
import { dispatchKernelMessage } from './kernelDispatch';
import { fetchWasmBytes } from './fetchWasm';
import { isLeanOcctWorker } from './leanOcctFlag';

const LEAN_OCCT_JS = '/lean-occt/replicad_single.js';
const LEAN_OCCT_WASM = '/lean-occt/replicad_single.wasm';

type OcctEngineName = 'stock' | 'lean' | 'stock-fallback';

let activeEngine: OcctEngineName = 'stock';

function workerName(): string {
  const scope = globalThis as { readonly name?: string };
  return scope.name ?? '';
}

async function resolveOcctModule(): Promise<{
  readonly init: typeof initOpenCascade;
  readonly wasmUrl: string;
  readonly engine: OcctEngineName;
}> {
  if (!isLeanOcctWorker(workerName())) {
    return { init: initOpenCascade, wasmUrl: opencascadeWasmUrl, engine: 'stock' };
  }
  try {
    const loaded = (await import(/* @vite-ignore */ LEAN_OCCT_JS)) as {
      default: typeof initOpenCascade;
    };
    return { init: loaded.default, wasmUrl: LEAN_OCCT_WASM, engine: 'lean' };
  } catch {
    return { init: initOpenCascade, wasmUrl: opencascadeWasmUrl, engine: 'stock-fallback' };
  }
}

type WorkerOutgoing = SpikeWorkerResponse | KernelWorkerResponseMessage;

type WorkerGlobalScopeLike = {
  onmessage:
    ((event: MessageEvent<SpikeWorkerRequest | KernelWorkerRequestMessage>) => void) | null;
  postMessage: (message: WorkerOutgoing, transfer?: Transferable[]) => void;
};

const SPIKE_OPS: ReadonlySet<SpikeWorkerOp> = new Set([
  'init',
  'rebuild10',
  'stepRoundTrip',
  'memory',
]);

function isSpikeRequest(
  message: SpikeWorkerRequest | KernelWorkerRequestMessage,
): message is SpikeWorkerRequest {
  return message.kind === 'request' && SPIKE_OPS.has(message.op as SpikeWorkerOp);
}

type InstantiateWasmCallback = (
  imports: WebAssembly.Imports,
  receiveInstance: (instance: WebAssembly.Instance) => void,
) => Record<string, never>;

type ExtendedInitOptions = InitOpenCascadeOptions & {
  instantiateWasm?: InstantiateWasmCallback;
};

const workerSelf = globalThis as unknown as WorkerGlobalScopeLike;

let initialized = false;
let wasmMemory: WebAssembly.Memory | null = null;
let cachedPart: Shape3D | null = null;

function disposeCachedPart(): void {
  if (cachedPart !== null) {
    cachedPart.delete();
    cachedPart = null;
  }
}

function readWasmMemoryBytes(): number {
  if (wasmMemory === null) {
    throw new Error('OCCT WASM memory is not initialized.');
  }
  return wasmMemory.buffer.byteLength;
}

function readOptionalWasmMemoryBytes(): number | undefined {
  return wasmMemory?.buffer.byteLength;
}

let initInFlight: Promise<SpikeInitResult> | null = null;

/** Shares one WASM load between init requests (a retry after a slow first load joins it). */
function handleInit(): Promise<SpikeInitResult> {
  if (initInFlight === null) {
    initInFlight = loadOcct().finally(() => {
      initInFlight = null;
    });
  }
  return initInFlight;
}

async function loadOcct(): Promise<SpikeInitResult> {
  if (initialized) {
    return { totalMs: 0, fetchMs: 0, compileMs: 0, initMs: 0, wasmBytes: 0, engine: activeEngine };
  }

  const binding = await resolveOcctModule();
  activeEngine = binding.engine;
  const startTotal = performance.now();

  const startFetch = performance.now();
  const wasmBytesBuffer = await fetchWasmBytes(binding.wasmUrl);
  const fetchMs = performance.now() - startFetch;

  const startCompile = performance.now();
  const compiledModule = await WebAssembly.compile(wasmBytesBuffer);
  const compileMs = performance.now() - startCompile;

  const startInit = performance.now();
  const memoryRef: { current: WebAssembly.Memory | null } = { current: null };
  let rejectInstantiate: ((reason: unknown) => void) | undefined;
  const instantiateFailure = new Promise<never>((_resolve, reject) => {
    rejectInstantiate = reject;
  });

  const options: ExtendedInitOptions = {
    locateFile: () => binding.wasmUrl,
    instantiateWasm: (imports, receiveInstance) => {
      void WebAssembly.instantiate(compiledModule, imports).then(
        (instance) => {
          for (const exported of Object.values(instance.exports)) {
            if (exported instanceof WebAssembly.Memory) {
              memoryRef.current = exported;
              break;
            }
          }
          receiveInstance(instance);
        },
        (error: unknown) => {
          rejectInstantiate?.(error);
        },
      );
      return {};
    },
  };

  const oc = await Promise.race([binding.init(options), instantiateFailure]);
  setOC(oc);
  const initMs = performance.now() - startInit;
  const totalMs = performance.now() - startTotal;

  if (memoryRef.current === null && 'wasmMemory' in oc) {
    const maybeMem = (oc as { wasmMemory?: unknown }).wasmMemory;
    if (maybeMem instanceof WebAssembly.Memory) {
      memoryRef.current = maybeMem;
    }
  }
  wasmMemory = memoryRef.current;
  initialized = true;

  return {
    totalMs,
    fetchMs,
    compileMs,
    initMs,
    wasmBytes: wasmBytesBuffer.byteLength,
    engine: activeEngine,
  };
}

function requireInitialized(): void {
  if (!initialized) {
    throw new Error('OCCT worker is not initialized. Call init first.');
  }
}

async function processRequest(request: SpikeWorkerRequest): Promise<SpikeWorkerResponse> {
  switch (request.op) {
    case 'init': {
      const payload = await handleInit();
      return { kind: 'result', requestId: request.requestId, op: 'init', payload };
    }
    case 'rebuild10': {
      requireInitialized();
      disposeCachedPart();
      const start = performance.now();
      const built = buildBenchmarkPart10();
      const ms = performance.now() - start;
      cachedPart = built.shape;
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'rebuild10',
        payload: {
          ms,
          volumeMm3: built.volumeMm3,
          featureCount: built.featureCount,
        },
      };
    }
    case 'stepRoundTrip': {
      requireInitialized();
      if (cachedPart === null) {
        const built = buildBenchmarkPart10();
        cachedPart = built.shape;
      }
      const payload = await runStepRoundTrip(cachedPart);
      return { kind: 'result', requestId: request.requestId, op: 'stepRoundTrip', payload };
    }
    case 'memory': {
      requireInitialized();
      const wasmHeapBytes = readWasmMemoryBytes();
      const payload: SpikeMemoryResult = {
        wasmHeapBytes,
        wasmHeapMiB: wasmHeapBytes / (1024 * 1024),
      };
      return { kind: 'result', requestId: request.requestId, op: 'memory', payload };
    }
  }
}

workerSelf.onmessage = (
  event: MessageEvent<SpikeWorkerRequest | KernelWorkerRequestMessage>,
): void => {
  const request = event.data;
  if (!isSpikeRequest(request)) {
    void dispatchKernelMessage(
      request,
      (message, transfer) => {
        if (transfer !== undefined && transfer.length > 0) {
          workerSelf.postMessage(message, transfer);
          return;
        }
        workerSelf.postMessage(message);
      },
      async () => {
        await handleInit();
      },
      readOptionalWasmMemoryBytes,
    );
    return;
  }
  void processRequest(request)
    .then((response) => {
      workerSelf.postMessage(response);
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      workerSelf.postMessage({
        kind: 'error',
        requestId: request.requestId,
        op: request.op,
        message,
      });
    });
};
