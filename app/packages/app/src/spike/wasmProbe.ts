/**
 * Browser capability probe for the Phase 0 `/spike` page.
 * Reports support only. It does not load the kernel or change the document.
 */

/** Empty module: magic + version. Validates wherever WebAssembly exists. */
const WASM_EMPTY_MODULE = Uint8Array.of(0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);

/**
 * SIMD detect module (function returning v128). `WebAssembly.validate` is true only
 * when the runtime implements the SIMD proposal. Byte sequence matches the public
 * wasm-feature-detect check.
 */
export const WASM_SIMD_MODULE = Uint8Array.of(
  0x00,
  0x61,
  0x73,
  0x6d,
  0x01,
  0x00,
  0x00,
  0x00,
  0x01,
  0x05,
  0x01,
  0x60,
  0x00,
  0x01,
  0x7b,
  0x03,
  0x02,
  0x01,
  0x00,
  0x0a,
  0x0a,
  0x01,
  0x08,
  0x00,
  0x41,
  0x00,
  0xfd,
  0x0f,
  0xfd,
  0x62,
  0x0b,
);

export type WasmFeatureReport = {
  readonly wasm: boolean;
  readonly simd: boolean;
  readonly threads: boolean;
  readonly crossOriginIsolated: boolean;
  readonly webgpu: boolean;
  readonly webgl2: boolean;
};

export type WasmProbeHost = {
  readonly validate: (bytes: BufferSource) => boolean;
  /** True when `new SharedArrayBuffer` succeeds. That is the threads signal. */
  readonly sharedArrayBuffer: boolean;
  readonly crossOriginIsolated: boolean;
  readonly webgpu: boolean;
  readonly webgl2: boolean;
};

export type WasmFeatureRow = {
  readonly id: string;
  readonly label: string;
  readonly supported: boolean;
};

function validateOrFalse(validate: WasmProbeHost['validate'], bytes: BufferSource): boolean {
  try {
    return validate(bytes);
  } catch {
    return false;
  }
}

/** Turns a host snapshot into the six-feature report shown on `/spike`. */
export function evaluateWasmFeatures(host: WasmProbeHost): WasmFeatureReport {
  const wasm = validateOrFalse(host.validate, WASM_EMPTY_MODULE);
  const simd = wasm ? validateOrFalse(host.validate, WASM_SIMD_MODULE) : false;
  return {
    wasm,
    simd,
    threads: host.sharedArrayBuffer,
    crossOriginIsolated: host.crossOriginIsolated,
    webgpu: host.webgpu,
    webgl2: host.webgl2,
  };
}

/** Label rows in display order. `id` is the stable `data-feature` key. */
export function wasmFeatureRows(report: WasmFeatureReport): readonly WasmFeatureRow[] {
  return [
    { id: 'wasm', label: 'Wasm', supported: report.wasm },
    { id: 'simd', label: 'SIMD', supported: report.simd },
    { id: 'threads', label: 'Threads (SharedArrayBuffer)', supported: report.threads },
    {
      id: 'cross-origin-isolated',
      label: 'Cross-Origin Isolated',
      supported: report.crossOriginIsolated,
    },
    { id: 'webgpu', label: 'WebGPU', supported: report.webgpu },
    { id: 'webgl2', label: 'WebGL2', supported: report.webgl2 },
  ];
}

function canConstructSharedArrayBuffer(): boolean {
  try {
    return typeof SharedArrayBuffer === 'function' && new SharedArrayBuffer(8).byteLength === 8;
  } catch {
    return false;
  }
}

function detectWebGPU(): boolean {
  return 'gpu' in globalThis.navigator;
}

function detectWebGL2(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (gl === null) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function validateWasm(bytes: BufferSource): boolean {
  if (typeof WebAssembly === 'undefined' || typeof WebAssembly.validate !== 'function') {
    return false;
  }
  return WebAssembly.validate(bytes);
}

/** Reads the current page. Safe to call during render; it does not instantiate a module. */
export function collectWasmFeatures(): WasmFeatureReport {
  return evaluateWasmFeatures({
    validate: validateWasm,
    sharedArrayBuffer: canConstructSharedArrayBuffer(),
    crossOriginIsolated: globalThis.crossOriginIsolated,
    webgpu: detectWebGPU(),
    webgl2: detectWebGL2(),
  });
}
