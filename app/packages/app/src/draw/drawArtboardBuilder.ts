import {
  isDrawNodeEffectivelyLocked,
  isDrawNodeEffectivelyVisible,
  isFeatureEnabled,
  type NodeId,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import type { WorldArtboardSpec } from '@3da/render';
import type { RenderSketchArtboard } from '@3da/ui';
import { collectSvgDocumentNodes } from './drawLayersState';
import { resolvePlaneNodeFrame } from '../sketchProjection';

/** Builds retained 3D world artboard specs for every visible SvgDocumentNode (lazy world layer). */
export function buildWorldArtboards(
  doc: ProjectDocument,
  activeDocumentId: NodeId | null,
): readonly WorldArtboardSpec[] | undefined {
  if (!isFeatureEnabled('drawMode')) return undefined;
  const docs = collectSvgDocumentNodes(doc);
  if (docs.length === 0) return undefined;
  const out: WorldArtboardSpec[] = [];
  for (const svgDoc of docs) {
    if (!isDrawNodeEffectivelyVisible(doc, svgDoc.id)) continue;
    const frame = resolvePlaneNodeFrame(doc, svgDoc.planeId);
    out.push({
      id: svgDoc.id,
      name: svgDoc.name,
      frame: { origin: frame.origin, normal: frame.normal, xAxis: frame.xAxis, yAxis: frame.yAxis },
      widthMm: svgDoc.widthMm,
      heightMm: svgDoc.heightMm,
      viewBox: svgDoc.viewBox,
      background: svgDoc.background,
      active: svgDoc.id === activeDocumentId,
      locked: isDrawNodeEffectivelyLocked(doc, svgDoc.id),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Projects visible SvgDocumentNode bounds on the active plane into 2D screen rectangles. */
export function buildSketchArtboards(
  doc: ProjectDocument,
  activeDocumentId: NodeId | null,
  activePlaneId: NodeId | null,
  toScreen: (pt: Vec2Mm) => Point2D,
): readonly RenderSketchArtboard[] | undefined {
  if (!isFeatureEnabled('drawMode') || !activePlaneId) return undefined;
  const docs = collectSvgDocumentNodes(doc);
  if (docs.length === 0) return undefined;
  const out: RenderSketchArtboard[] = [];
  for (const svgDoc of docs) {
    if (svgDoc.planeId !== activePlaneId || !isDrawNodeEffectivelyVisible(doc, svgDoc.id)) continue;
    const vb = svgDoc.viewBox;
    const p1 = toScreen({ x: vb.x, y: -vb.y });
    const p2 = toScreen({ x: vb.x + vb.width, y: -(vb.y + vb.height) });
    out.push({
      id: svgDoc.id,
      name: svgDoc.name,
      xPx: Math.min(p1.x, p2.x),
      yPx: Math.min(p1.y, p2.y),
      widthPx: Math.max(2, Math.abs(p2.x - p1.x)),
      heightPx: Math.max(2, Math.abs(p2.y - p1.y)),
      backgroundKind: svgDoc.background.kind,
      backgroundHex: svgDoc.background.colorHex,
      active: svgDoc.id === activeDocumentId,
      locked: isDrawNodeEffectivelyLocked(doc, svgDoc.id),
    });
  }
  return out.length > 0 ? out : undefined;
}
