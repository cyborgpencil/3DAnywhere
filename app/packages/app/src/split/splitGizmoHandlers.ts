import type { PointerEvent as ReactPointerEvent } from 'react';
import { acquireGizmoCameraLock, clampSplitTiltDeg, type CameraState } from '@3da/core';
import type { SplitDraft } from '../../../features/split/src/manifest';
import type { WorldViewModule } from '../world/worldViewLoader';
import {
  arcTangentAt45Deg,
  computeTiltDragSetup,
  localPoint,
  snapValue,
  type ActiveHandleKind,
  type Pt,
  type projectSplitGizmoGeometry,
} from './splitGizmoGeometry';
import type { SplitPlaneVisual } from './splitPlaneVisual';

export type DragSession =
  | {
      readonly kind: 'offset';
      readonly handle: 'offset-pos' | 'offset-neg';
      readonly grabOffsetMm: number;
    }
  | {
      readonly kind: 'tilt';
      readonly handle: 'tilt-u' | 'tilt-v';
      readonly startPointer: Pt;
      readonly startAngleDeg: number;
      readonly tangentDir: Pt;
      readonly pxPerDeg: number;
    };

const OFFSET_STEP_DEFAULT = 0.5;
const OFFSET_STEP_FINE = 0.1;
const OFFSET_STEP_COARSE = 5;
const ANGLE_STEP_DEFAULT = 5;
const ANGLE_STEP_FINE = 1;

function capturePointerSafe(event: ReactPointerEvent<SVGCircleElement>): void {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // Ignore synthetic pointer errors.
  }
}

function releasePointerSafe(event: ReactPointerEvent<SVGElement>): void {
  try {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  } catch {
    // Ignore synthetic pointer errors.
  }
}

function applyGizmoMove(args: {
  readonly sess: DragSession;
  readonly event: ReactPointerEvent<SVGElement>;
  readonly reachAlongNormal: (pt: Pt) => number | null;
  readonly onUpdateDraft: (patch: Partial<SplitDraft>) => void;
}): void {
  const { sess, event, reachAlongNormal, onUpdateDraft } = args;
  const pt = localPoint(event);
  if (sess.kind === 'offset') {
    const reach = reachAlongNormal(pt);
    if (reach === null) return;
    const step = event.shiftKey
      ? OFFSET_STEP_FINE
      : event.ctrlKey
        ? OFFSET_STEP_COARSE
        : OFFSET_STEP_DEFAULT;
    onUpdateDraft({ offsetMm: snapValue(reach + sess.grabOffsetMm, step) });
    return;
  }
  const projPx =
    (pt.x - sess.startPointer.x) * sess.tangentDir.x +
    (pt.y - sess.startPointer.y) * sess.tangentDir.y;
  const rawDeg = sess.startAngleDeg + projPx / sess.pxPerDeg;
  const snapped = clampSplitTiltDeg(
    snapValue(rawDeg, event.shiftKey ? ANGLE_STEP_FINE : ANGLE_STEP_DEFAULT),
  );
  onUpdateDraft(sess.handle === 'tilt-u' ? { tiltUDeg: snapped } : { tiltVDeg: snapped });
}

function buildTiltSession(args: {
  readonly handle: 'tilt-u' | 'tilt-v';
  readonly event: ReactPointerEvent<SVGCircleElement>;
  readonly mod: WorldViewModule;
  readonly visual: SplitPlaneVisual;
  readonly draft: SplitDraft;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly geom: ReturnType<typeof projectSplitGizmoGeometry>;
}): DragSession {
  const { handle, event, mod, visual, draft, camera, viewport, geom } = args;
  const tangentWorld =
    handle === 'tilt-u'
      ? arcTangentAt45Deg(visual.moved.yAxis, visual.moved.normal)
      : arcTangentAt45Deg(visual.moved.xAxis, visual.moved.normal);
  const setup = computeTiltDragSetup({
    mod,
    visual,
    arcRadius: geom.arcRadius,
    gripWorld: handle === 'tilt-u' ? geom.uGripWorld : geom.vGripWorld,
    tangentWorld,
    camera,
    viewport,
  });
  return {
    kind: 'tilt',
    handle,
    startPointer: localPoint(event),
    startAngleDeg: handle === 'tilt-u' ? draft.tiltUDeg : draft.tiltVDeg,
    tangentDir: setup.tangentDir,
    pxPerDeg: setup.pxPerDeg,
  };
}

function createLockController(lockRef: { current: (() => void) | null }) {
  const release = () => {
    const prev = lockRef.current;
    lockRef.current = null;
    prev?.();
  };
  const acquire = () => {
    release();
    lockRef.current = acquireGizmoCameraLock();
  };
  return { acquire, release };
}

export function createGizmoDragHandlers(args: {
  readonly mod: WorldViewModule;
  readonly visual: SplitPlaneVisual;
  readonly draft: SplitDraft;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly geom: ReturnType<typeof projectSplitGizmoGeometry>;
  readonly dragRef: { current: DragSession | null };
  readonly lockRef: { current: (() => void) | null };
  readonly setActive: (handle: ActiveHandleKind | null) => void;
  readonly onUpdateDraft: (patch: Partial<SplitDraft>) => void;
}) {
  const { mod, visual, draft, camera, viewport, geom, dragRef, lockRef, setActive, onUpdateDraft } =
    args;
  const lock = createLockController(lockRef);
  const reachAlongNormal = (pt: Pt): number | null =>
    mod.projectRayOntoAxis(
      mod.screenRayAt(pt, camera, viewport),
      visual.base.originMm,
      visual.base.normal,
    );
  const onMove = (event: ReactPointerEvent<SVGElement>) => {
    const sess = dragRef.current;
    if (!sess) return;
    event.stopPropagation();
    applyGizmoMove({ sess, event, reachAlongNormal, onUpdateDraft });
  };
  const onEnd = (event: ReactPointerEvent<SVGElement>) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    releasePointerSafe(event);
    dragRef.current = null;
    lock.release();
    setActive(null);
  };
  const onStartOffset = (
    handle: 'offset-pos' | 'offset-neg',
    event: ReactPointerEvent<SVGCircleElement>,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    lock.acquire();
    capturePointerSafe(event);
    const reach = reachAlongNormal(localPoint(event));
    dragRef.current = {
      kind: 'offset',
      handle,
      grabOffsetMm: reach === null ? 0 : draft.offsetMm - reach,
    };
    setActive(handle);
  };
  const onStartTilt = (handle: 'tilt-u' | 'tilt-v', event: ReactPointerEvent<SVGCircleElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    lock.acquire();
    capturePointerSafe(event);
    dragRef.current = buildTiltSession({
      handle,
      event,
      mod,
      visual,
      draft,
      camera,
      viewport,
      geom,
    });
    setActive(handle);
  };
  return { onMove, onEnd, onStartOffset, onStartTilt };
}
