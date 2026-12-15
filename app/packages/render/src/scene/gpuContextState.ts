import { MAX_WORLD_PIXEL_RATIO } from './worldLook';

export type GpuQualityMode = 'normal' | 'low';
export type GpuContextStatus = 'ready' | 'lost' | 'restoring' | 'released';

export const REPEAT_LOSS_FALLBACK_THRESHOLD = 2;
export const LOW_QUALITY_PIXEL_RATIO = 1;

export type GpuContextSnapshot = {
  readonly status: GpuContextStatus;
  readonly qualityMode: GpuQualityMode;
  readonly lossCount: number;
  readonly restoredCount: number;
  readonly releasedCount: number;
  readonly lastReason: string | null;
};

export type GpuQualityProfile = {
  readonly mode: GpuQualityMode;
  readonly antialias: boolean;
  readonly maxPixelRatio: number;
  readonly powerPreference: 'default' | 'low-power';
};

export type GpuContextController = {
  readonly getSnapshot: () => GpuContextSnapshot;
  readonly markReady: () => GpuContextSnapshot;
  readonly recordContextLost: (reason?: string) => GpuContextSnapshot;
  readonly recordContextRestored: (activeRendererQuality: GpuQualityMode) => {
    readonly snapshot: GpuContextSnapshot;
    readonly needsQualityRemount: boolean;
  };
  readonly beginRetry: () => GpuContextSnapshot;
  readonly markReleased: () => GpuContextSnapshot;
};

/** Returns WebGL renderer quality settings for normal or repeat-loss fallback mode. */
export function gpuQualityProfile(mode: GpuQualityMode): GpuQualityProfile {
  if (mode === 'low') {
    return {
      mode: 'low',
      antialias: false,
      maxPixelRatio: LOW_QUALITY_PIXEL_RATIO,
      powerPreference: 'low-power',
    };
  }
  return {
    mode: 'normal',
    antialias: true,
    maxPixelRatio: MAX_WORLD_PIXEL_RATIO,
    powerPreference: 'default',
  };
}

/** Tracks WebGL context loss, repeat-loss quality fallback, and hidden-view release state. */
export function createGpuContextController(
  onChange?: (snapshot: GpuContextSnapshot) => void,
): GpuContextController {
  let snapshot: GpuContextSnapshot = {
    status: 'ready',
    qualityMode: 'normal',
    lossCount: 0,
    restoredCount: 0,
    releasedCount: 0,
    lastReason: null,
  };

  const commit = (next: GpuContextSnapshot): GpuContextSnapshot => {
    snapshot = next;
    onChange?.(snapshot);
    return snapshot;
  };

  return {
    getSnapshot: () => snapshot,
    markReady: () => {
      const recovered = snapshot.status === 'lost' || snapshot.status === 'restoring';
      return commit({
        ...snapshot,
        status: 'ready',
        restoredCount: recovered ? snapshot.restoredCount + 1 : snapshot.restoredCount,
        lastReason: null,
      });
    },
    recordContextLost: (reason?: string) => {
      const lossCount = snapshot.lossCount + 1;
      const qualityMode: GpuQualityMode =
        lossCount >= REPEAT_LOSS_FALLBACK_THRESHOLD ? 'low' : snapshot.qualityMode;
      const trimmed = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
      return commit({
        ...snapshot,
        status: 'lost',
        qualityMode,
        lossCount,
        lastReason: trimmed,
      });
    },
    recordContextRestored: (activeRendererQuality: GpuQualityMode) => {
      const next = commit({
        ...snapshot,
        status: 'ready',
        restoredCount: snapshot.restoredCount + 1,
        lastReason: null,
      });
      return {
        snapshot: next,
        needsQualityRemount: next.qualityMode === 'low' && activeRendererQuality !== 'low',
      };
    },
    beginRetry: () =>
      commit({
        ...snapshot,
        status: 'restoring',
      }),
    markReleased: () =>
      commit({
        ...snapshot,
        status: 'released',
        releasedCount: snapshot.releasedCount + 1,
      }),
  };
}

/** Extracts an optional status message from a `webglcontextlost` event without leaking objects. */
export function readContextLossReason(event: Event): string | undefined {
  const status = (event as Partial<WebGLContextEvent>).statusMessage;
  if (typeof status !== 'string') return undefined;
  const trimmed = status.trim();
  return trimmed ? trimmed : undefined;
}

/** Releases a WebGL context via `WEBGL_lose_context` when available (no-op if already lost). */
export function releaseRendererContext(
  getContext: () => WebGLRenderingContext | WebGL2RenderingContext,
): void {
  try {
    const gl = getContext();
    if (!gl.isContextLost()) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // Context already lost or extension unavailable in this environment.
  }
}
