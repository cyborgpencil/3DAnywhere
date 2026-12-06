import {
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Uint32BufferAttribute,
  type Object3D,
} from 'three';
import type { Vec3Mm } from '@3da/core';
import { EDGE_THRESHOLD_DEG } from './worldLook';
import type { WorldSolidMeshData } from './worldSolids';

export type ToolPreviewTone = 'add' | 'remove';

export type ToolPreviewSpec = {
  readonly meshes: readonly WorldSolidMeshData[];
  readonly tone: ToolPreviewTone;
  /** Optional world-space translation applied via Three.js object position without copying buffers. */
  readonly offsetMm?: Vec3Mm | undefined;
};

export const TOOL_PREVIEW_STYLE: Readonly<
  Record<ToolPreviewTone, { readonly color: number; readonly opacity: number }>
> = {
  add: { color: 0x2ec4c6, opacity: 0.4 },
  remove: { color: 0xe5534b, opacity: 0.5 },
};

export const TOOL_PREVIEW_EDGE_OPACITY = 0.9;
export const TOOL_PREVIEW_RENDER_ORDER = 10;
export const TOOL_PREVIEW_EDGE_RENDER_ORDER = 11;

/**
 * Draws proposed tool bodies (Extrude, Revolve, Cut, etc.) as translucent unlit overlays with tinted feature edges.
 * Never pickable or selectable (`userData.pickable = false`, omitted from pick solid lists).
 */
export function addToolPreviewSolids(
  group: Object3D,
  spec: ToolPreviewSpec | null | undefined,
): void {
  if (!spec || spec.meshes.length === 0) return;
  const style = TOOL_PREVIEW_STYLE[spec.tone];
  for (const meshData of spec.meshes) {
    if (meshData.indices.length < 3 || meshData.positionsMm.length < 9) continue;
    const geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(meshData.positionsMm, 3));
    geom.setIndex(new Uint32BufferAttribute(meshData.indices, 1));
    const fill = new Mesh(
      geom,
      new MeshBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: style.opacity,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      }),
    );
    fill.renderOrder = TOOL_PREVIEW_RENDER_ORDER;
    fill.userData = { kind: 'tool-preview', pickable: false };
    if (spec.offsetMm) {
      fill.position.set(spec.offsetMm.x, spec.offsetMm.y, spec.offsetMm.z);
    }
    group.add(fill);

    const edgesGeom = new EdgesGeometry(geom, EDGE_THRESHOLD_DEG);
    if (edgesGeom.getAttribute('position').count < 2) {
      edgesGeom.dispose();
      continue;
    }
    const edges = new LineSegments(
      edgesGeom,
      new LineBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: TOOL_PREVIEW_EDGE_OPACITY,
        depthWrite: false,
      }),
    );
    edges.renderOrder = TOOL_PREVIEW_EDGE_RENDER_ORDER;
    edges.userData = { kind: 'tool-preview', pickable: false };
    if (spec.offsetMm) {
      edges.position.set(spec.offsetMm.x, spec.offsetMm.y, spec.offsetMm.z);
    }
    group.add(edges);
  }
}

/**
 * The tool preview's footprint, `"<x>x<y>"` in mm (one decimal), or `""` with no preview. Shown
 * on the canvas as `data-tool-preview-extent` so journeys and live checks can tell that the ghost
 * covers only the picked profiles.
 */
export function toolPreviewExtent(spec: ToolPreviewSpec | null | undefined): string {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const mesh of spec?.meshes ?? []) {
    const p = mesh.positionsMm;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const x = p[i] ?? 0;
      const y = p[i + 1] ?? 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (minX > maxX) return '';
  return `${(maxX - minX).toFixed(1)}x${(maxY - minY).toFixed(1)}`;
}
