import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Euler,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';
import {
  IDENTITY_SCALE,
  isIdentityScale,
  type ToolPreviewSpec,
  type ToolPreviewTone,
} from '@3da/core';
import { EDGE_THRESHOLD_DEG, MAX_MAIN_THREAD_EDGES_TRIANGLES } from './worldLook';
import type { WorldSolidMeshData } from './worldSolids';

export type { ToolPreviewSpec, ToolPreviewTone };

export const TOOL_PREVIEW_STYLE: Readonly<
  Record<ToolPreviewTone, { readonly color: number; readonly opacity: number }>
> = {
  add: { color: 0x2ec4c6, opacity: 0.35 },
  remove: { color: 0xe5534b, opacity: 0.5 },
};

export const TOOL_PREVIEW_CUT_OVERLAY_STYLE = { color: 0xe5534b, opacity: 0.24 } as const;
export const TOOL_PREVIEW_EDGE_OPACITY = 0.9;
export const TOOL_PREVIEW_CUT_EDGE_OPACITY = 0.78;
export const TOOL_PREVIEW_RENDER_ORDER = 10;
export const TOOL_PREVIEW_EDGE_RENDER_ORDER = 11;
export const TOOL_PREVIEW_CUT_RENDER_ORDER = 12;
export const TOOL_PREVIEW_CUT_EDGE_RENDER_ORDER = 13;

function buildPreviewEdgesGeometry(
  meshData: WorldSolidMeshData,
  fillGeom: BufferGeometry,
): BufferGeometry | null {
  if (meshData.edgePositionsMm !== undefined) {
    if (meshData.edgePositionsMm.length < 6) return null;
    const edgeGeom = new BufferGeometry();
    edgeGeom.setAttribute('position', new BufferAttribute(meshData.edgePositionsMm, 3));
    return edgeGeom;
  }
  if (Math.floor(meshData.indices.length / 3) > MAX_MAIN_THREAD_EDGES_TRIANGLES) {
    return null;
  }
  const edgesGeom = new EdgesGeometry(fillGeom, EDGE_THRESHOLD_DEG);
  if (edgesGeom.getAttribute('position').count < 2) {
    edgesGeom.dispose();
    return null;
  }
  return edgesGeom;
}

function addMeshContainer(
  meshData: WorldSolidMeshData,
  style: { readonly color: number; readonly opacity: number },
  target: Object3D,
  off: { readonly x: number; readonly y: number; readonly z: number },
  edgeOpacity = TOOL_PREVIEW_EDGE_OPACITY,
  fillRenderOrder = TOOL_PREVIEW_RENDER_ORDER,
  edgeRenderOrder = TOOL_PREVIEW_EDGE_RENDER_ORDER,
): void {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(meshData.positionsMm, 3));
  geom.setIndex(new BufferAttribute(meshData.indices, 1));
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
  fill.position.set(off.x, off.y, off.z);
  fill.renderOrder = fillRenderOrder;
  fill.userData = { kind: 'tool-preview', pickable: false };
  target.add(fill);

  const edgesGeom = buildPreviewEdgesGeometry(meshData, geom);
  if (edgesGeom === null) return;
  const edges = new LineSegments(
    edgesGeom,
    new LineBasicMaterial({
      color: style.color,
      transparent: true,
      opacity: edgeOpacity,
      depthWrite: false,
    }),
  );
  edges.position.set(off.x, off.y, off.z);
  edges.renderOrder = edgeRenderOrder;
  edges.userData = { kind: 'tool-preview', pickable: false };
  target.add(edges);
}

/**
 * Draws proposed tool bodies (Extrude, Revolve, Cut, etc.) as translucent unlit overlays with tinted feature edges.
 * Never pickable or selectable (`userData.pickable = false`, omitted from pick solid lists).
 */
export function addToolPreviewSolids(
  group: Object3D,
  spec: ToolPreviewSpec | null | undefined,
): void {
  if (!spec || (spec.meshes.length === 0 && (spec.cutMeshes?.length ?? 0) === 0)) return;
  const style = TOOL_PREVIEW_STYLE[spec.tone];
  const off = spec.offsetMm ?? { x: 0, y: 0, z: 0 };
  const rot = spec.rotationDeg;
  const sc = spec.scale ?? IDENTITY_SCALE;
  const hasRot = rot !== undefined && Math.hypot(rot.x, rot.y, rot.z) > 1e-6;
  const hasScale = spec.scale !== undefined && !isIdentityScale(spec.scale);
  let target: Object3D = group;
  const meshOff = hasRot || hasScale ? { x: 0, y: 0, z: 0 } : off;
  if (hasRot || hasScale) {
    const pivot = spec.pivotMm ?? { x: 0, y: 0, z: 0 };
    const outer = new Group();
    outer.position.set(pivot.x + off.x, pivot.y + off.y, pivot.z + off.z);
    if (rot !== undefined && Math.hypot(rot.x, rot.y, rot.z) > 1e-6) {
      outer.rotation.copy(
        new Euler((rot.x * Math.PI) / 180, (rot.y * Math.PI) / 180, (rot.z * Math.PI) / 180, 'ZYX'),
      );
    }
    outer.scale.set(sc.x, sc.y, sc.z);
    const container = new Group();
    container.position.set(-pivot.x, -pivot.y, -pivot.z);
    outer.add(container);
    group.add(outer);
    target = container;
  }
  for (const meshData of spec.meshes) {
    if (meshData.indices.length < 3 || meshData.positionsMm.length < 9) continue;
    addMeshContainer(meshData, style, target, meshOff);
  }
  for (const cutMesh of spec.cutMeshes ?? []) {
    if (cutMesh.indices.length < 3 || cutMesh.positionsMm.length < 9) continue;
    addMeshContainer(
      cutMesh,
      TOOL_PREVIEW_CUT_OVERLAY_STYLE,
      target,
      meshOff,
      TOOL_PREVIEW_CUT_EDGE_OPACITY,
      TOOL_PREVIEW_CUT_RENDER_ORDER,
      TOOL_PREVIEW_CUT_EDGE_RENDER_ORDER,
    );
  }
}

/**
 * The tool preview's footprint, `"<x>x<y>"` in mm (one decimal), or `""` with no preview. Shown
 * on the canvas as `data-tool-preview-extent` so journeys and live checks can tell that the ghost
 * covers only the picked profiles.
 */
export function toolPreviewExtent(spec: ToolPreviewSpec | null | undefined): string {
  const sourceMeshes = spec && spec.meshes.length > 0 ? spec.meshes : (spec?.cutMeshes ?? []);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const mesh of sourceMeshes) {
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
