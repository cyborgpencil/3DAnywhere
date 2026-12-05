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
import { EDGE_THRESHOLD_DEG } from './worldLook';
import type { WorldSolidMeshData } from './worldSolids';

export type ToolPreviewTone = 'add' | 'remove';

export type ToolPreviewSpec = {
  readonly meshes: readonly WorldSolidMeshData[];
  readonly tone: ToolPreviewTone;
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
    group.add(edges);
  }
}
