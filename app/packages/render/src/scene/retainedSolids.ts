import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  type Material,
  type Object3D,
} from 'three';
import type { Vec3Mm } from '@3da/core';
import { disposeObject } from './disposeObject';
import {
  addStudioRig,
  createFeatureEdges,
  createGhostSolidMaterial,
  createSolidMaterial,
} from './worldLook';
import {
  fillSolidColors,
  offsetBoundsPositions,
  solidTrianglePositions,
  type ModelSelectionRef,
  type WorldSolidMesh,
  type WorldSolidMeshData,
} from './worldSolids';

export type RetainedSolidsInput = {
  readonly solids: readonly WorldSolidMesh[];
  readonly selected: readonly ModelSelectionRef[];
  readonly hovered: readonly ModelSelectionRef[];
  /** Bodies drawn at an offset while Move drags them (null when nothing moves). */
  readonly moveOffset: { readonly handleIds: ReadonlySet<string>; readonly deltaMm: Vec3Mm } | null;
  /** X-ray: bodies drawn see-through so far-side vertices and edges show. */
  readonly xray?: boolean | undefined;
};

/** Body opacity in X-ray (a guess; the frames only name the toggle). */
export const XRAY_OPACITY = 0.35;

export type RetainedSolidsStats = {
  readonly created: number;
  readonly removed: number;
  readonly recolored: number;
};

export type RetainedSolids = {
  readonly update: (input: RetainedSolidsInput) => RetainedSolidsStats;
  readonly dispose: () => void;
};

type BodyEntry = {
  readonly data: WorldSolidMeshData;
  readonly preview: boolean;
  readonly ghost: boolean;
  readonly root: Group;
  readonly colors: Float32BufferAttribute;
  readonly material: Material;
  colorKey: string;
  xray: boolean;
};

function highlightKey(solid: WorldSolidMesh, input: RetainedSolidsInput): string {
  const mine = (refs: readonly ModelSelectionRef[]) =>
    refs
      // Only body and face refs change body colors; vertex and edge looks are marks.
      .filter((r) => r.handleId === solid.handleId && (r.kind === 'body' || r.kind === 'face'))
      .map((r) => `${r.kind}:${String(r.faceId ?? '')}:${String(r.edgeId ?? '')}`)
      .join(',');
  return `${mine(input.selected)}|${mine(input.hovered)}`;
}

function createBody(solid: WorldSolidMesh, input: RetainedSolidsInput): BodyEntry {
  const root = new Group();
  const positions = solidTrianglePositions(solid);
  const colorArray = new Float32Array(positions.length);
  fillSolidColors(colorArray, solid, input.selected, input.hovered);
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const colors = new Float32BufferAttribute(colorArray, 3);
  geom.setAttribute('color', colors);
  geom.computeVertexNormals();
  const ghost = Boolean(solid.ghost);
  const material = ghost ? createGhostSolidMaterial() : createSolidMaterial(Boolean(solid.preview));
  const mesh = new Mesh(geom, material);
  mesh.userData = { handleId: solid.handleId, featureId: solid.featureId, kind: 'body' };
  root.add(mesh);
  const featureEdges = createFeatureEdges(solid.mesh.positionsMm, solid.mesh.indices, ghost);
  if (featureEdges) root.add(featureEdges);
  const entry: BodyEntry = {
    data: solid.mesh,
    preview: Boolean(solid.preview),
    ghost,
    root,
    colors,
    material,
    colorKey: highlightKey(solid, input),
    xray: false,
  };
  applyXray(entry, Boolean(input.xray));
  return entry;
}

/** Switches a body's material in and out of X-ray in place (no geometry change). */
function applyXray(entry: BodyEntry, xray: boolean): void {
  if (entry.xray === xray || entry.preview || entry.ghost) return;
  entry.xray = xray;
  entry.material.transparent = xray;
  entry.material.opacity = xray ? XRAY_OPACITY : 1;
  entry.material.depthWrite = !xray;
  entry.material.needsUpdate = true;
}

function offsetKey(input: RetainedSolidsInput): string {
  const m = input.moveOffset;
  if (!m) return '';
  const d = m.deltaMm;
  return `${[...m.handleIds].join('|')}@${String(d.x)},${String(d.y)},${String(d.z)}`;
}

/** Rewrites a kept body's colors when its highlight changed; true when it did. */
function recolorBody(entry: BodyEntry, solid: WorldSolidMesh, input: RetainedSolidsInput): boolean {
  const key = highlightKey(solid, input);
  if (key === entry.colorKey) return false;
  fillSolidColors(entry.colors.array as Float32Array, solid, input.selected, input.hovered);
  entry.colors.needsUpdate = true;
  entry.colorKey = key;
  return true;
}

/** Keeps the rig first and bodies in `solids` order (re-adds children only on a change). */
function orderLayer(
  layer: Object3D,
  rig: Object3D,
  bodies: ReadonlyMap<string, BodyEntry>,
  solids: readonly WorldSolidMesh[],
): void {
  const order: Object3D[] = [rig];
  for (const solid of solids) {
    const entry = bodies.get(solid.handleId);
    if (entry) order.push(entry.root);
  }
  const same =
    order.length === layer.children.length && order.every((o, i) => layer.children[i] === o);
  if (same) return;
  for (const child of [...layer.children]) layer.remove(child);
  for (const child of order) layer.add(child);
}

function rebuildRig(
  rig: Group,
  input: RetainedSolidsInput,
  addRig: (group: Object3D, positionSets: readonly Float32Array[]) => void,
): void {
  for (const child of [...rig.children]) {
    rig.remove(child);
    disposeObject(child);
  }
  if (input.solids.length === 0) return;
  const m = input.moveOffset;
  addRig(
    rig,
    input.solids.map((solid) =>
      m?.handleIds.has(solid.handleId)
        ? offsetBoundsPositions(solid.mesh.positionsMm, m.deltaMm)
        : solid.mesh.positionsMm,
    ),
  );
}

/**
 * Per-body retained solids layer. A body's geometry is built once per tessellation
 * (`mesh` identity) and kept: hover and selection rewrite its color attribute in place
 * (vertex and edge looks are separate marks, `selectionMarks.ts`); Move sets the body's position. The light rig is rebuilt
 * only when bodies come or go or their moved bounds change.
 */
export function createRetainedSolids(
  layer: Object3D,
  addRig: (group: Object3D, positionSets: readonly Float32Array[]) => void = addStudioRig,
): RetainedSolids {
  const bodies = new Map<string, BodyEntry>();
  const rig = new Group();
  rig.name = 'world-solids-rig';
  layer.add(rig);
  let rigKey: string | null = null;

  const removeBody = (handleId: string, entry: BodyEntry): void => {
    layer.remove(entry.root);
    disposeObject(entry.root);
    bodies.delete(handleId);
  };

  const syncBodies = (input: RetainedSolidsInput) => {
    let created = 0;
    let removed = 0;
    let recolored = 0;
    const wanted = new Set(input.solids.map((s) => s.handleId));
    for (const [handleId, entry] of [...bodies]) {
      if (!wanted.has(handleId)) {
        removeBody(handleId, entry);
        removed += 1;
      }
    }
    for (const solid of input.solids) {
      let entry = bodies.get(solid.handleId);
      if (
        entry &&
        (entry.data !== solid.mesh ||
          entry.preview !== Boolean(solid.preview) ||
          entry.ghost !== Boolean(solid.ghost))
      ) {
        removeBody(solid.handleId, entry);
        removed += 1;
        entry = undefined;
      }
      if (!entry) {
        entry = createBody(solid, input);
        bodies.set(solid.handleId, entry);
        created += 1;
      } else {
        if (recolorBody(entry, solid, input)) recolored += 1;
        applyXray(entry, Boolean(input.xray));
      }
      const d = input.moveOffset?.handleIds.has(solid.handleId) ? input.moveOffset.deltaMm : null;
      entry.root.position.set(d?.x ?? 0, d?.y ?? 0, d?.z ?? 0);
    }
    return { created, removed, recolored };
  };

  return {
    update: (input) => {
      const stats = syncBodies(input);
      orderLayer(layer, rig, bodies, input.solids);
      const key = offsetKey(input);
      if (stats.created > 0 || stats.removed > 0 || key !== rigKey) {
        rigKey = key;
        rebuildRig(rig, input, addRig);
      }
      return stats;
    },
    dispose: () => {
      for (const [handleId, entry] of [...bodies]) removeBody(handleId, entry);
      for (const child of [...rig.children]) disposeObject(child);
      layer.remove(rig);
    },
  };
}
