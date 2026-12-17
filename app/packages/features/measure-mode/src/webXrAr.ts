export type Point3 = { readonly x: number; readonly y: number; readonly z: number };

export type XrHitTestPoseLike = {
  readonly transform: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
  };
};

export type XrHitTestResultLike = {
  getPose(baseSpace: unknown): XrHitTestPoseLike | null;
};

export type XrFrameLike = {
  getHitTestResults(source: unknown): readonly XrHitTestResultLike[];
};

export type XrHitTestSourceLike = {
  cancel?: () => void;
};

export type XrSessionLike = {
  requestReferenceSpace(type: string): Promise<unknown>;
  requestHitTestSource?: (opts: { space: unknown }) => Promise<XrHitTestSourceLike>;
  requestAnimationFrame(cb: (time: number, frame: XrFrameLike) => void): number;
  cancelAnimationFrame?(id: number): void;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
  end(): Promise<void>;
};

export type XrSystemLike = {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(
    mode: string,
    opts?: { requiredFeatures?: readonly string[]; optionalFeatures?: readonly string[] },
  ): Promise<XrSessionLike>;
};

export type WebXrSupportResult = {
  readonly status: 'supported' | 'unsupported' | 'unavailable';
  readonly reason: string;
};

export type LiveArReading = {
  readonly id: number;
  readonly a: Point3;
  readonly b: Point3;
  readonly distanceMm: number;
  readonly horizMm: number;
  readonly vertMm: number;
  readonly label: string;
};

export type WebXrMeasureCallbacks = {
  readonly onReticle: (point: Point3 | null) => void;
  readonly onPendingPoint: (point: Point3 | null) => void;
  readonly onReading: (reading: LiveArReading) => void;
  readonly onStatus: (text: string) => void;
  readonly onEnd: () => void;
};

export type WebXrMeasureController = {
  readonly placePoint: () => boolean;
  readonly stop: () => Promise<void>;
};

function defaultXr(): XrSystemLike | null {
  const nav = (globalThis as { navigator?: { xr?: XrSystemLike } }).navigator;
  return nav?.xr ?? null;
}

/** Probes whether WebXR `immersive-ar` sessions are supported on this browser/device. */
export async function probeWebXrArSupport(
  xr: XrSystemLike | null = defaultXr(),
): Promise<WebXrSupportResult> {
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return {
      status: 'unavailable',
      reason: 'WebXR is unavailable here; using calibrated photo measuring.',
    };
  }
  try {
    const ok = await xr.isSessionSupported('immersive-ar');
    return ok
      ? { status: 'supported', reason: 'WebXR immersive-ar hit-test is ready.' }
      : {
          status: 'unsupported',
          reason: 'AR hit-test unsupported on this device; using calibrated photo fallback.',
        };
  } catch {
    return {
      status: 'unsupported',
      reason: 'WebXR check blocked or failed; using calibrated photo fallback.',
    };
  }
}

/** Euclidean 3D distance in millimetres between two WebXR meter coordinates. */
export function arDistanceMm(a: Point3, b: Point3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 1000;
}

/** Horizontal (XZ) and vertical (Y) deltas in millimetres between two WebXR meter points. */
export function arDeltaMm(
  a: Point3,
  b: Point3,
): { readonly horizMm: number; readonly vertMm: number } {
  return {
    horizMm: Math.hypot(b.x - a.x, b.z - a.z) * 1000,
    vertMm: Math.abs(b.y - a.y) * 1000,
  };
}

async function openXrSession(xr: XrSystemLike): Promise<XrSessionLike | null> {
  try {
    return await xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'] });
  } catch {
    try {
      return await xr.requestSession('immersive-ar', { optionalFeatures: ['hit-test'] });
    } catch {
      return null;
    }
  }
}

function makeReading(id: number, a: Point3, b: Point3): LiveArReading {
  const distanceMm = arDistanceMm(a, b);
  const { horizMm, vertMm } = arDeltaMm(a, b);
  return { id, a, b, distanceMm, horizMm, vertMm, label: `AR ${distanceMm.toFixed(1)} mm` };
}

/** Starts a WebXR `immersive-ar` hit-test session that pairs consecutive taps into 3D readings. */
export async function createWebXrMeasureSession(
  xr: XrSystemLike | null,
  callbacks: WebXrMeasureCallbacks,
): Promise<WebXrMeasureController | null> {
  if (!xr) {
    callbacks.onStatus('WebXR AR is unavailable; use a calibrated photo.');
    return null;
  }
  const session = await openXrSession(xr);
  if (!session) {
    callbacks.onStatus('Could not start AR session; using calibrated photo fallback.');
    return null;
  }

  let closed = false;
  let rafId = 0;
  let latestHit: Point3 | null = null;
  let pending: Point3 | null = null;
  let nextId = 1;
  const localSpace = await session.requestReferenceSpace('local');
  const viewerSpace = await session.requestReferenceSpace('viewer');
  const hitSource = session.requestHitTestSource
    ? await session.requestHitTestSource({ space: viewerSpace })
    : null;

  const placePoint = (): boolean => {
    if (closed || !latestHit) return false;
    if (!pending) {
      pending = latestHit;
      callbacks.onPendingPoint(pending);
      callbacks.onStatus('AR point 1 locked; tap second point.');
      return true;
    }
    const reading = makeReading(nextId++, pending, latestHit);
    pending = null;
    callbacks.onPendingPoint(null);
    callbacks.onReading(reading);
    callbacks.onStatus(`${reading.label} recorded.`);
    return true;
  };

  const onSelect = (): void => {
    placePoint();
  };
  const onEnd = (): void => {
    if (closed) return;
    closed = true;
    hitSource?.cancel?.();
    callbacks.onReticle(null);
    callbacks.onEnd();
  };
  session.addEventListener?.('select', onSelect);
  session.addEventListener?.('end', onEnd);

  const onFrame = (_time: number, frame: XrFrameLike): void => {
    if (closed) return;
    const pose = hitSource ? frame.getHitTestResults(hitSource)[0]?.getPose(localSpace) : null;
    latestHit = pose ? { ...pose.transform.position } : null;
    callbacks.onReticle(latestHit);
    rafId = session.requestAnimationFrame(onFrame);
  };
  rafId = session.requestAnimationFrame(onFrame);
  callbacks.onStatus('Move camera slowly until AR surface reticle locks.');

  return {
    placePoint,
    stop: async () => {
      if (closed) return;
      closed = true;
      session.cancelAnimationFrame?.(rafId);
      session.removeEventListener?.('select', onSelect);
      session.removeEventListener?.('end', onEnd);
      hitSource?.cancel?.();
      try {
        await session.end();
      } catch {
        // Ignore already-ended sessions.
      }
      callbacks.onReticle(null);
      callbacks.onEnd();
    },
  };
}
