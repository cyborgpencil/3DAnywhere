import {
  findImagesFolder,
  getImageNodes,
  resolveImageSizeMm,
  type CameraState,
  type ImageNode,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import type { WorldImageQuad } from '@3da/render';
import type { RenderSketchImage, ViewportRect } from '@3da/ui';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import type { ImageRuntimeRecord } from './imageRegistry';

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function effectiveOrigin(img: ImageNode): Vec3 {
  const { originMm, normal, offsetMm } = img.placement;
  return {
    x: originMm.x + normal.x * offsetMm,
    y: originMm.y + normal.y * offsetMm,
    z: originMm.z + normal.z * offsetMm,
  };
}

function visibleDocumentImages(
  doc: ProjectDocument,
  previewOverride?: ImageNode | null,
): readonly ImageNode[] {
  const folder = findImagesFolder(doc);
  const folderHidden = Boolean(folder && !folder.visible);
  const out: ImageNode[] = [];
  for (const img of getImageNodes(doc)) {
    if (previewOverride && previewOverride.id === img.id) {
      out.push({ ...previewOverride, visible: true });
      continue;
    }
    if (!folderHidden && img.visible) {
      out.push(img);
    }
  }
  return out;
}

/** Builds retained 3D world quads for all visible loaded reference images. */
export function buildWorldImageQuads(
  doc: ProjectDocument,
  entries: Readonly<Record<string, ImageRuntimeRecord>>,
  previewOverride?: ImageNode | null,
): readonly WorldImageQuad[] {
  const quads: WorldImageQuad[] = [];
  for (const img of visibleDocumentImages(doc, previewOverride)) {
    const entry = entries[img.id];
    if (!entry || entry.status !== 'ready') {
      continue;
    }
    const size = resolveImageSizeMm(img);
    quads.push({
      id: img.id,
      sourceKey: `${img.id}:${String(entry.version)}`,
      bitmap: entry.bitmap,
      widthMm: size.widthMm,
      heightMm: size.heightMm,
      originMm: effectiveOrigin(img),
      normal: img.placement.normal,
      xAxis: img.placement.xAxis,
      rotationDeg: img.placement.rotationDeg,
      opacity: img.opacity,
      locked: img.locked,
      preview: previewOverride?.id === img.id,
    });
  }
  return quads;
}

/** Projects coplanar reference images into 2D SVG `<image>` overlays for Sketch mode. */
export function buildSketchImageRenderables(
  doc: ProjectDocument,
  sketchFrame: PlaneFrame,
  camera: CameraState,
  viewport: ViewportRect,
  entries: Readonly<Record<string, ImageRuntimeRecord>>,
  previewOverride?: ImageNode | null,
): readonly RenderSketchImage[] {
  const out: RenderSketchImage[] = [];
  for (const img of visibleDocumentImages(doc, previewOverride)) {
    const entry = entries[img.id];
    if (!entry || entry.status !== 'ready' || !entry.objectUrl) {
      continue;
    }
    if (dot3(img.placement.normal, sketchFrame.normal) < 0.999) {
      continue;
    }
    const worldOrigin = effectiveOrigin(img);
    const delta = {
      x: worldOrigin.x - sketchFrame.origin.x,
      y: worldOrigin.y - sketchFrame.origin.y,
      z: worldOrigin.z - sketchFrame.origin.z,
    };
    if (Math.abs(dot3(delta, sketchFrame.normal)) > 0.05) {
      continue;
    }
    const centerMm = {
      x: dot3(delta, sketchFrame.xAxis),
      y: dot3(delta, sketchFrame.yAxis),
    };
    const sizeMm = resolveImageSizeMm(img);
    const centerPx = projectSketchToCanvas(centerMm, viewport, camera, sketchFrame);
    const rightPx = projectSketchToCanvas(
      { x: centerMm.x + sizeMm.widthMm, y: centerMm.y },
      viewport,
      camera,
      sketchFrame,
    );
    const topPx = projectSketchToCanvas(
      { x: centerMm.x, y: centerMm.y + sizeMm.heightMm },
      viewport,
      camera,
      sketchFrame,
    );
    const widthPx = Math.hypot(rightPx.x - centerPx.x, rightPx.y - centerPx.y);
    const heightPx = Math.hypot(topPx.x - centerPx.x, topPx.y - centerPx.y);
    out.push({
      id: img.id,
      name: img.name,
      href: entry.objectUrl,
      centerPx,
      widthPx,
      heightPx,
      rotationDeg: img.placement.rotationDeg,
      opacity: img.opacity,
      locked: img.locked,
    });
  }
  return out;
}
