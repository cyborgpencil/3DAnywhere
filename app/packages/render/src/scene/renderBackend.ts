import { WebGLRenderer } from 'three';
import { type GpuContextController, type GpuQualityProfile } from './gpuContextState';

export type RenderBackendKind = 'webgl2' | 'webgpu';

export type RenderBackendCapabilities = {
  readonly webgl2: boolean;
  readonly webgpu: boolean;
  readonly offscreenCanvas: boolean;
};

export type RenderBackendState = {
  readonly active: RenderBackendKind;
  readonly requested: RenderBackendKind;
  readonly capabilities: RenderBackendCapabilities;
  readonly fallbackReason: string | null;
  readonly fallbackCount: number;
};

export type WorldRenderBackendAdapter = {
  readonly kind: RenderBackendKind;
  readonly renderer: WebGLRenderer;
};

export type RenderBackendController = {
  readonly getState: () => RenderBackendState;
  readonly triggerFallback: (reason?: string) => boolean;
};

/** Probes browser WebGL2, WebGPU, and OffscreenCanvas support safely. */
export function probeRenderBackendCapabilities(
  canvas?: HTMLCanvasElement | null,
): RenderBackendCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as { gpu?: unknown }) : undefined;
  const webgpu = Boolean(nav && 'gpu' in nav && nav.gpu);
  const offscreenCanvas =
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function';
  let webgl2 = typeof WebGL2RenderingContext !== 'undefined';
  if (canvas) {
    try {
      webgl2 = Boolean(canvas.getContext('webgl2'));
    } catch {
      webgl2 = false;
    }
  }
  return { webgl2, webgpu, offscreenCanvas };
}

/** Reads `?renderBackend=webgpu|webgl2` from a query string (default `'webgl2'`). */
export function readRequestedRenderBackend(search?: string): RenderBackendKind {
  try {
    const rawSearch = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    const raw = new URLSearchParams(rawSearch).get('renderBackend');
    return raw === 'webgpu' ? 'webgpu' : 'webgl2';
  } catch {
    return 'webgl2';
  }
}

/**
 * Tracks active vs requested backend and supports Figma-style mid-session downgrade to `'webgl2'`.
 * Per the P3-C spike, `WebGPURenderer` stays unbundled (`+266 KiB` gz, ignores `onBeforeCompile`),
 * so requesting `'webgpu'` without a custom active adapter falls back cleanly to `'webgl2'`.
 */
export function createRenderBackendController(options?: {
  readonly requested?: RenderBackendKind;
  readonly capabilities?: RenderBackendCapabilities;
  readonly initialActive?: RenderBackendKind;
  readonly onFallback?: (state: RenderBackendState) => void;
}): RenderBackendController {
  const capabilities = options?.capabilities ?? probeRenderBackendCapabilities();
  const requested = options?.requested ?? readRequestedRenderBackend();
  let active: RenderBackendKind = options?.initialActive ?? 'webgl2';
  let fallbackReason: string | null = null;
  let fallbackCount = 0;

  if (requested === 'webgpu' && active !== 'webgpu') {
    fallbackReason = capabilities.webgpu ? 'webgpu-spike-kept-webgl2' : 'webgpu-unavailable';
    fallbackCount = 1;
  }

  const getState = (): RenderBackendState => ({
    active,
    requested,
    capabilities,
    fallbackReason,
    fallbackCount,
  });

  const triggerFallback = (reason = 'runtime-device-lost'): boolean => {
    const prevActive = active;
    active = 'webgl2';
    fallbackReason = reason;
    fallbackCount += 1;
    options?.onFallback?.(getState());
    return prevActive !== 'webgl2' || fallbackCount > 0;
  };

  return { getState, triggerFallback };
}

/** Creates the active WebGL2 renderer behind the P3-C backend adapter + fallback controller. */
export function createWorldRenderBackend(args: {
  readonly canvas: HTMLCanvasElement;
  readonly qualityProfile: GpuQualityProfile;
  readonly gpuController: GpuContextController;
  readonly requested?: RenderBackendKind;
  readonly onFallback?: (state: RenderBackendState) => void;
}):
  | {
      readonly adapter: WorldRenderBackendAdapter;
      readonly controller: RenderBackendController;
    }
  | undefined {
  const capabilities = probeRenderBackendCapabilities(args.canvas);
  const controller = createRenderBackendController({
    capabilities,
    ...(args.requested !== undefined ? { requested: args.requested } : {}),
    ...(args.onFallback !== undefined ? { onFallback: args.onFallback } : {}),
  });
  try {
    const renderer = new WebGLRenderer({
      canvas: args.canvas,
      antialias: args.qualityProfile.antialias,
      alpha: false,
      powerPreference: args.qualityProfile.powerPreference,
    });
    return {
      adapter: { kind: 'webgl2', renderer },
      controller,
    };
  } catch {
    args.gpuController.recordContextLost('Could not create WebGL context');
    return undefined;
  }
}
