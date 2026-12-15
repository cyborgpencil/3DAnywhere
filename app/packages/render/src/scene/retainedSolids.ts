import { Group, Mesh, type Material, type Object3D } from 'three';
import type { DisplayScene, DisplaySceneApplyStats } from './displayScene';
import { disposeObject } from './disposeObject';
import {
  attachFaceHighlightShader,
  updateFaceHighlightUniforms,
  type FaceHighlightUniforms,
} from './faceHighlightShader';
import { scheduleSolidPickBvh } from './solidPickIndex';
import type { SelectionOutlineTarget } from './selectionOutlinePass';
import {
  addNominalRig,
  addStudioRig,
  applySolidMaterialStyle,
  createFeatureEdges,
  createGhostSolidMaterial,
  createSolidMaterial,
} from './worldLook';
import {
  buildIndexedSolidGeometry,
  resolveFaceHighlightInput,
  type ModelSelectionRef,
  type WorldSolidMesh,
  type WorldSolidMeshData,
} from './worldSolids';

export type RetainedSolidsInput = {
  readonly solids: readonly WorldSolidMesh[];
  readonly selected: readonly ModelSelectionRef[];
  readonly hovered: readonly ModelSelectionRef[];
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
  readonly applyDisplayScene: (displayScene: DisplayScene) => DisplaySceneApplyStats;
  readonly getOutlineMeshes: () => {
    readonly occluders: readonly Mesh[];
    readonly selected: readonly SelectionOutlineTarget[];
  };
  readonly dispose: () => void;
};

type BodyEntry = {
  readonly data: WorldSolidMeshData;
  readonly meshVersion: string | undefined;
  readonly preview: boolean;
  readonly ghost: boolean;
  readonly root: Group;
  readonly mesh: Mesh;
  readonly uniforms: FaceHighlightUniforms;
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
  return `${solid.style?.colorHex ?? ''}|${mine(input.selected)}|${mine(input.hovered)}`;
}

function createBody(solid: WorldSolidMesh, input: RetainedSolidsInput): BodyEntry {
  const root = new Group();
  const ghost = Boolean(solid.ghost);
  const material = ghost
    ? createGhostSolidMaterial(false)
    : createSolidMaterial(Boolean(solid.preview), false);
  if (!ghost && !solid.preview) applySolidMaterialStyle(material, solid.style);
  const geom = buildIndexedSolidGeometry(solid.mesh);
  if (!solid.preview) scheduleSolidPickBvh(solid.mesh);
  const hi = resolveFaceHighlightInput(solid, input.selected, input.hovered);
  const uniforms = attachFaceHighlightShader(material, hi.baseColorHex);
  updateFaceHighlightUniforms(uniforms, hi);
  const mesh = new Mesh(geom, material);
  mesh.userData = { handleId: solid.handleId, featureId: solid.featureId, kind: 'body' };
  root.add(mesh);
  const featureEdges = createFeatureEdges(
    solid.mesh.positionsMm,
    solid.mesh.indices,
    ghost,
    solid.mesh.edgePositionsMm,
  );
  if (featureEdges) root.add(featureEdges);
  const entry: BodyEntry = {
    data: solid.mesh,
    meshVersion: solid.mesh.meshVersion,
    preview: Boolean(solid.preview),
    ghost,
    root,
    mesh,
    uniforms,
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

/** Rewrites a kept body's shader uniforms when its highlight or style changed. */
function recolorBody(entry: BodyEntry, solid: WorldSolidMesh, input: RetainedSolidsInput): boolean {
  const key = highlightKey(solid, input);
  if (key === entry.colorKey) return false;
  updateFaceHighlightUniforms(
    entry.uniforms,
    resolveFaceHighlightInput(solid, input.selected, input.hovered),
  );
  entry.colorKey = key;
  return true;
}

function sameBodyTessellation(entry: BodyEntry, solid: WorldSolidMesh): boolean {
  if (entry.meshVersion !== undefined && solid.mesh.meshVersion !== undefined) {
    return entry.meshVersion === solid.mesh.meshVersion;
  }
  return entry.data === solid.mesh;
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
  if (input.solids.length === 0) {
    addNominalRig(rig);
    return;
  }
  addRig(
    rig,
    input.solids.map((solid) => solid.mesh.positionsMm),
  );
}

function orderedSelectedHandles(selected: readonly ModelSelectionRef[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const ref of selected ?? []) {
    if (ref.kind !== 'body' || seen.has(ref.handleId)) continue;
    seen.add(ref.handleId);
    out.push(ref.handleId);
  }
  return out;
}

function collectBodyOutlineMeshes(
  bodies: ReadonlyMap<string, BodyEntry>,
  selectedHandleOrder: readonly string[],
) {
  const occluders: Mesh[] = [];
  for (const entry of bodies.values()) {
    if (!entry.root.visible || entry.preview || entry.ghost) continue;
    occluders.push(entry.mesh);
  }
  const visibleSelected: string[] = [];
  for (const handleId of selectedHandleOrder) {
    const entry = bodies.get(handleId);
    if (!entry || !entry.root.visible || entry.preview) continue;
    visibleSelected.push(handleId);
  }
  const activeHandleId =
    visibleSelected.length > 0 ? visibleSelected[visibleSelected.length - 1] : null;
  const selected: SelectionOutlineTarget[] = [];
  for (const handleId of visibleSelected) {
    const entry = bodies.get(handleId);
    if (entry) selected.push({ mesh: entry.mesh, active: handleId === activeHandleId });
  }
  return { occluders, selected };
}

/**
 * Per-body retained solids layer. A body's geometry is built once per tessellation
 * (`mesh` identity) and kept: hover and selection rewrite its color attribute in place
 * (vertex and edge looks are separate marks, `selectionMarks.ts`). The light rig is rebuilt
 * only when bodies come or go.
 */
export function createRetainedSolids(
  layer: Object3D,
  addRig: (group: Object3D, positionSets: readonly Float32Array[]) => void = addStudioRig,
): RetainedSolids {
  const bodies = new Map<string, BodyEntry>();
  const bodyRoots = new Map<string, Object3D>();
  let selectedHandleOrder: string[] = [];
  let rigBuilt = false;
  const rig = new Group();
  rig.name = 'world-solids-rig';
  layer.add(rig);

  const removeBody = (handleId: string, entry: BodyEntry): void => {
    layer.remove(entry.root);
    disposeObject(entry.root);
    bodies.delete(handleId);
    bodyRoots.delete(handleId);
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
        (!sameBodyTessellation(entry, solid) ||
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
        bodyRoots.set(solid.handleId, entry.root);
        created += 1;
      } else {
        if (recolorBody(entry, solid, input)) recolored += 1;
        if (!entry.ghost && !entry.preview) {
          applySolidMaterialStyle(entry.material, solid.style);
        }
        applyXray(entry, Boolean(input.xray));
      }
    }
    return { created, removed, recolored };
  };

  return {
    update: (input) => {
      selectedHandleOrder = orderedSelectedHandles(input.selected);
      const stats = syncBodies(input);
      orderLayer(layer, rig, bodies, input.solids);
      if (!rigBuilt || stats.created > 0 || stats.removed > 0) {
        rigBuilt = true;
        rebuildRig(rig, input, addRig);
      }
      return stats;
    },
    applyDisplayScene: (displayScene) => displayScene.applyToObjectMap(bodyRoots),
    getOutlineMeshes: () => collectBodyOutlineMeshes(bodies, selectedHandleOrder),
    dispose: () => {
      for (const [handleId, entry] of [...bodies]) removeBody(handleId, entry);
      for (const child of [...rig.children]) disposeObject(child);
      layer.remove(rig);
    },
  };
}
