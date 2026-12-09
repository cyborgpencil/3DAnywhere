import type { PointerEvent as ReactPointerEvent } from 'react';
import { mmToDisplay, type CameraState, type DisplayUnit, type Vec3, type Vec3Mm } from '@3da/core';
import type { SplitDraft } from '../../../features/split/src/manifest';
import type { WorldViewModule } from '../world/worldViewLoader';
import type { SplitPlaneVisual } from './splitPlaneVisual';

export type Pt = { readonly x: number; readonly y: number };
export type ActiveHandleKind = 'offset-pos' | 'offset-neg' | 'tilt-u' | 'tilt-v';

export function addScaled(origin: Vec3Mm, dir: Vec3, dist: number): Vec3Mm {
  return {
    x: origin.x + dir.x * dist,
    y: origin.y + dir.y * dist,
    z: origin.z + dir.z * dist,
  };
}

export function localPoint(event: ReactPointerEvent<SVGElement>): Pt {
  const svg = event.currentTarget.ownerSVGElement ?? event.currentTarget;
  const rect = svg.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

export function snapValue(value: number, step: number): number {
  return Math.round(Math.round(value / step) * step * 100) / 100;
}

export function buildArcPoints(
  mod: WorldViewModule,
  center: Vec3Mm,
  axisA: Vec3,
  normal: Vec3,
  radius: number,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): Pt[] {
  const pts: Pt[] = [];
  for (let deg = -45; deg <= 45; deg += 9) {
    const a = (deg * Math.PI) / 180;
    const p3: Vec3Mm = {
      x: center.x + (axisA.x * Math.sin(a) + normal.x * Math.cos(a)) * radius,
      y: center.y + (axisA.y * Math.sin(a) + normal.y * Math.cos(a)) * radius,
      z: center.z + (axisA.z * Math.sin(a) + normal.z * Math.cos(a)) * radius,
    };
    const projected = mod.projectWorldToScreen(p3, camera, viewport);
    pts.push({ x: projected.x, y: projected.y });
  }
  return pts;
}

export function arcPointAt45Deg(center: Vec3Mm, axis: Vec3, normal: Vec3, radius: number): Vec3Mm {
  const a = Math.PI / 4;
  return {
    x: center.x + (axis.x * Math.sin(a) + normal.x * Math.cos(a)) * radius,
    y: center.y + (axis.y * Math.sin(a) + normal.y * Math.cos(a)) * radius,
    z: center.z + (axis.z * Math.sin(a) + normal.z * Math.cos(a)) * radius,
  };
}

export function arcTangentAt45Deg(axis: Vec3, normal: Vec3): Vec3 {
  const a = Math.PI / 4;
  return {
    x: axis.x * Math.cos(a) - normal.x * Math.sin(a),
    y: axis.y * Math.cos(a) - normal.y * Math.sin(a),
    z: axis.z * Math.cos(a) - normal.z * Math.sin(a),
  };
}

export function computeTiltDragSetup(args: {
  readonly mod: WorldViewModule;
  readonly visual: SplitPlaneVisual;
  readonly arcRadius: number;
  readonly gripWorld: Vec3Mm;
  readonly tangentWorld: Vec3;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): { readonly tangentDir: Pt; readonly pxPerDeg: number } {
  const { mod, visual, arcRadius, gripWorld, tangentWorld, camera, viewport } = args;
  const pGrip = mod.projectWorldToScreen(gripWorld, camera, viewport);
  const stepMm = Math.max(2, arcRadius * 0.2);
  const pStep = mod.projectWorldToScreen(
    addScaled(gripWorld, tangentWorld, stepMm),
    camera,
    viewport,
  );
  const pCenter = mod.projectWorldToScreen(visual.centerMm, camera, viewport);
  const radiusPx = Math.max(24, Math.hypot(pGrip.x - pCenter.x, pGrip.y - pCenter.y));
  const dx = pStep.x - pGrip.x;
  const dy = pStep.y - pGrip.y;
  const len = Math.hypot(dx, dy);
  return {
    tangentDir: len > 1e-3 ? { x: dx / len, y: dy / len } : { x: 1, y: 0 },
    pxPerDeg: Math.max(0.6, (radiusPx * Math.PI) / 180),
  };
}

export function formatReadoutText(
  active: ActiveHandleKind,
  draft: SplitDraft,
  unit: DisplayUnit,
): { readonly label: string; readonly value: string } {
  if (active === 'tilt-u') return { label: 'Tilt U', value: `${draft.tiltUDeg.toFixed(1)}°` };
  if (active === 'tilt-v') return { label: 'Tilt V', value: `${draft.tiltVDeg.toFixed(1)}°` };
  return {
    label: 'Offset',
    value: `${mmToDisplay(draft.offsetMm, unit).toFixed(2)} ${unit}`,
  };
}

export function projectSplitGizmoGeometry(args: {
  readonly mod: WorldViewModule;
  readonly visual: SplitPlaneVisual;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}) {
  const { mod, visual, camera, viewport } = args;
  const worldLen = mod.computeGizmoWorldLength(visual.centerMm, camera, viewport);
  const armLen = Math.max(8, worldLen * 0.72);
  const arcRadius = Math.max(6, worldLen * 0.52);
  const center2d = mod.projectWorldToScreen(visual.centerMm, camera, viewport);
  const pos2d = mod.projectWorldToScreen(
    addScaled(visual.centerMm, visual.moved.normal, armLen),
    camera,
    viewport,
  );
  const neg2d = mod.projectWorldToScreen(
    addScaled(visual.centerMm, visual.moved.normal, -armLen),
    camera,
    viewport,
  );
  const uArcPts = buildArcPoints(
    mod,
    visual.centerMm,
    visual.moved.yAxis,
    visual.moved.normal,
    arcRadius,
    camera,
    viewport,
  );
  const vArcPts = buildArcPoints(
    mod,
    visual.centerMm,
    visual.moved.xAxis,
    visual.moved.normal,
    arcRadius,
    camera,
    viewport,
  );
  const uGrip2d = uArcPts[uArcPts.length - 1] ?? { x: center2d.x, y: center2d.y };
  const vGrip2d = vArcPts[vArcPts.length - 1] ?? { x: center2d.x, y: center2d.y };
  const uGripWorld = arcPointAt45Deg(
    visual.centerMm,
    visual.moved.yAxis,
    visual.moved.normal,
    arcRadius,
  );
  const vGripWorld = arcPointAt45Deg(
    visual.centerMm,
    visual.moved.xAxis,
    visual.moved.normal,
    arcRadius,
  );
  return {
    arcRadius,
    center2d,
    pos2d,
    neg2d,
    uArcPts,
    vArcPts,
    uGrip2d,
    vGrip2d,
    uGripWorld,
    vGripWorld,
  };
}
