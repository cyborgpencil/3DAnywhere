import { getSketchNode, type CameraState, type ProjectDocument, type Vec2Mm } from '@3da/core';
import { getEntityDisplayName } from '@3da/sketch';
import type { AlignFeatureModule } from './alignFeatureLoader';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';

export type SketchAlignUiState = {
  readonly fromId: string | null;
  readonly toId: string | null;
  readonly anchor: 'bottom' | 'top' | 'left' | 'right' | 'center' | 'auto';
  readonly offsetMm: number;
  readonly hint: string | null;
};

type ScreenPt = { readonly x: number; readonly y: number };

function sampleCircle(
  center: Vec2Mm,
  radius: number,
  project: (p: Vec2Mm) => ScreenPt,
): readonly ScreenPt[] {
  const points: ScreenPt[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const angle = (i / 48) * Math.PI * 2;
    points.push(
      project({
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      }),
    );
  }
  return points;
}

export function buildSketchAlignView(input: {
  readonly doc: ProjectDocument;
  readonly state: SketchAlignUiState;
  readonly mod: AlignFeatureModule | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}) {
  const sketch =
    input.doc.activeSketchId !== null
      ? (getSketchNode(input.doc, input.doc.activeSketchId) ?? null)
      : null;
  const fromLabel =
    sketch && input.state.fromId ? getEntityDisplayName(sketch, input.state.fromId) : null;
  const toLabel =
    sketch && input.state.toId ? getEntityDisplayName(sketch, input.state.toId) : null;
  const plan =
    sketch && input.mod && input.state.fromId && input.state.toId
      ? input.mod.planSketchAlign({
          sketch,
          fromId: input.state.fromId,
          toId: input.state.toId,
          anchor: input.state.anchor,
          offsetMm: input.state.offsetMm,
        })
      : null;
  const project = (point: Vec2Mm): ScreenPt =>
    projectSketchToCanvas(point, input.viewport, input.camera, getActivePlaneFrame(input.doc));
  const ghost =
    plan?.ok && plan.ghostCircle
      ? sampleCircle(plan.ghostCircle.center, plan.ghostCircle.radius, project)
      : plan?.ok && plan.ghostSegment
        ? [project(plan.ghostSegment.a), project(plan.ghostSegment.b)]
        : [];
  const guide =
    plan?.ok === true
      ? {
          x1: project(plan.guideFrom).x,
          y1: project(plan.guideFrom).y,
          x2: project(plan.guideTo).x,
          y2: project(plan.guideTo).y,
        }
      : null;
  return {
    sketch,
    fromLabel,
    toLabel,
    plan,
    ghost,
    guide,
    hint: plan && !plan.ok ? plan.hint : input.state.hint,
    summary: plan?.ok ? plan.summary : null,
    showAnchors: plan?.ok === true && plan.showAnchors,
    activeAnchor: plan?.ok ? plan.anchor : null,
    canApply: plan?.ok === true,
  };
}
