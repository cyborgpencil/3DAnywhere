import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type Object3D,
  type Scene,
} from 'three';
import { type CameraState, type RenderLookSpec, type Vec3 } from '@3da/core';
import type { GhostEmphasis } from './WorldViewCanvas';
import { addArtboards } from './artboardLayer';
import { addMoveGhostSolids, addMoveGizmoToScene } from '../gizmo/moveGizmoThree';
import type { DisplayScene, DisplaySceneApplyStats } from './displayScene';
import { disposeObject } from './disposeObject';
import {
  createRetainedCamHeightfieldLayer,
  setCleanCamVisibility,
  shouldSuppressCamOutline,
} from './camHeightfieldLayer';
import { addCamOverlay } from './camToolpathLayer';
import { addPcb3dOverlay } from './pcb3dLayer';
import { addPreviewPlanes } from './planePreview';
import { addPrintabilityOverlay } from './printabilityOverlay';
import { createRetainedImages } from './retainedImages';
import { createRetainedPoints } from './retainedPoints';
import { createRetainedSolids, type RetainedSolids } from './retainedSolids';
import type { SelectionOutlineTarget } from './selectionOutlinePass';
import { BODY_OUTLINE_ORANGE, buildSelectionMarks, resizeSelectionMarks } from './selectionMarks';
import { addToolPreviewSolids } from './toolPreviewSolids';
import { addFadingGrid } from './worldGrid';
import {
  planWorldSceneUpdate,
  type WorldSceneInput,
  type WorldSceneLayer,
  type WorldScenePlan,
} from './worldSceneDiff';

const SKETCH = 0xe9eef2;
const PREVIEW = 0x1fd1c1;
/** Opacity of another sketch's ghost linework (Part mode, eye turned on); drawn over bodies. */
const GHOST_LINE_OPACITY = 0.38;
/** Picked ghost lines use the selection turquoise; hovered ones the hover white, both near opaque. */
const GHOST_HOVER_OPACITY = 0.95;
const GHOST_HOVER = 0xffffff;
const GHOST_SELECTED = 0x2ec4c6;

function ghostLook(
  emphasis: GhostEmphasis | undefined,
  color: number,
): { color: number; opacity: number; dashed: boolean } {
  if (emphasis === 'hover')
    return { color: GHOST_HOVER, opacity: GHOST_HOVER_OPACITY, dashed: false };
  if (emphasis === 'selected')
    return { color: GHOST_SELECTED, opacity: GHOST_HOVER_OPACITY, dashed: false };
  if (emphasis === 'selected-orange')
    return { color: BODY_OUTLINE_ORANGE, opacity: 0.95, dashed: false };
  if (emphasis === 'ghost-hidden-orange')
    return { color: BODY_OUTLINE_ORANGE, opacity: 0.78, dashed: true };
  return { color, opacity: GHOST_LINE_OPACITY, dashed: false };
}
const LAYERS: readonly WorldSceneLayer[] = [
  'grid',
  'images',
  'points',
  'sketch',
  'solids',
  'marks',
  'overlay',
];

type LayerBuild = (group: Object3D, input: WorldSceneInput) => void;

/** A layer that keeps its own objects between updates (the solids layer). */
export type RetainedLayer = {
  readonly update: (input: WorldSceneInput) => void;
  readonly applyDisplayScene?: (displayScene: DisplayScene) => DisplaySceneApplyStats;
  readonly dispose: () => void;
};

/**
 * Layer builders, injected in tests (no WebGL or DOM needed). Grid, sketch and the Move
 * overlay are cleared and rebuilt when their inputs change; solids update in place.
 */
export type WorldLayerBuilders = {
  readonly grid: LayerBuild;
  readonly images: (group: Object3D) => RetainedLayer & {
    readonly getOutlineMeshes?: () => readonly SelectionOutlineTarget[];
  };
  readonly points?: ((group: Object3D) => RetainedLayer) | undefined;
  readonly sketch: LayerBuild;
  readonly overlay: LayerBuild;
  /** Vertex dots and edge / face highlight marks (small, rebuilt on hover or selection). */
  readonly marks: LayerBuild;
  readonly solids: (group: Object3D) => RetainedLayer & {
    readonly getOutlineMeshes?: RetainedSolids['getOutlineMeshes'];
  };
};

function addLine(
  group: Object3D,
  a: Vec3,
  b: Vec3,
  color: number,
  dashed: boolean,
  ghost = false,
  emphasis?: GhostEmphasis,
): void {
  const look = ghostLook(emphasis, color);
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z], 3));
  const useDashed = ghost && look.dashed;
  const mat = useDashed
    ? new LineDashedMaterial({
        color: look.color,
        dashSize: 5,
        gapSize: 3,
        transparent: true,
        opacity: look.opacity,
        depthWrite: false,
        depthTest: false,
      })
    : new LineBasicMaterial({
        color: ghost ? look.color : color,
        linewidth: 1,
        transparent: dashed || ghost,
        opacity: ghost ? look.opacity : dashed ? 0.85 : 1,
        depthWrite: !ghost,
        depthTest: !ghost,
      });
  const line = new Line(geom, mat);
  if (useDashed) line.computeLineDistances();
  group.add(line);
}

function addLoop(
  group: Object3D,
  pts: readonly Vec3[],
  color: number,
  closed: boolean,
  ghost = false,
  emphasis?: GhostEmphasis,
): void {
  if (pts.length < 2) return;
  const look = ghostLook(emphasis, color);
  const flat: number[] = [];
  for (const p of pts) {
    flat.push(p.x, p.y, p.z);
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(flat, 3));
  const useDashed = ghost && look.dashed;
  const mat = useDashed
    ? new LineDashedMaterial({
        color: look.color,
        dashSize: 5,
        gapSize: 3,
        transparent: true,
        opacity: look.opacity,
        depthWrite: false,
        depthTest: false,
      })
    : new LineBasicMaterial({
        color: ghost ? look.color : color,
        transparent: ghost,
        opacity: ghost ? look.opacity : 1,
        depthWrite: !ghost,
        depthTest: !ghost,
      });
  const obj = closed ? new LineLoop(geom, mat) : new Line(geom, mat);
  if (useDashed) obj.computeLineDistances();
  group.add(obj);
}

function buildSketch(group: Object3D, input: WorldSceneInput): void {
  for (const seg of input.lines) {
    addLine(
      group,
      seg.start,
      seg.end,
      seg.color ?? (seg.preview ? PREVIEW : SKETCH),
      Boolean(seg.preview || seg.dashed),
      Boolean(seg.ghost),
      seg.emphasis,
    );
  }
  for (const pl of input.polylines) {
    addLoop(
      group,
      pl.points,
      pl.color ?? (pl.preview ? PREVIEW : SKETCH),
      Boolean(pl.closed),
      Boolean(pl.ghost),
      pl.emphasis,
    );
  }
  for (const pt of input.points) {
    const sph = new Mesh(
      new SphereGeometry(pt.selected ? 1.2 : 0.8, 8, 8),
      new MeshBasicMaterial({ color: pt.color ?? (pt.selected ? PREVIEW : SKETCH) }),
    );
    sph.position.set(pt.position.x, pt.position.y, pt.position.z);
    group.add(sph);
  }
}

function movingOffset(input: WorldSceneInput) {
  const gizmo = input.moveGizmo ?? null;
  if (!gizmo) return null;
  const d = gizmo.deltaMm;
  if (Math.hypot(d.x, d.y, d.z) <= 1e-6) return null;
  return { handleIds: new Set(gizmo.movingHandleIds), deltaMm: d };
}

function buildOverlay(group: Object3D, input: WorldSceneInput): void {
  addToolPreviewSolids(group, input.toolPreview);
  addPreviewPlanes(group, input.previewPlanes);
  addCamOverlay(group, input.camOverlay);
  addPcb3dOverlay(group, input.pcb3dOverlay);
  addPrintabilityOverlay(group, input.printabilityOverlay);
  const gizmo = input.moveGizmo ?? null;
  if (!gizmo) return;
  const offset = movingOffset(input);
  if (offset) {
    addMoveGhostSolids(
      group,
      input.solids ?? [],
      offset.handleIds,
      gizmo.pivotMm,
      input.camera,
      input.viewport,
    );
  }
  addMoveGizmoToScene(group, input.camera, input.viewport, gizmo);
}

export const DEFAULT_WORLD_LAYER_BUILDERS: WorldLayerBuilders = {
  grid: (group, input) => {
    addFadingGrid(group, input.frame, input.gridSizeMm, {
      showGridLines: input.showGrid !== false,
      tempSnapGrid: input.tempSnapGrid?.frame ?? null,
    });
    addArtboards(group, input.artboards);
  },
  images: (group) => {
    const images = createRetainedImages(group);
    return {
      update: (input) => {
        images.update(input.images ?? []);
      },
      getOutlineMeshes: images.getOutlineMeshes,
      dispose: images.dispose,
    };
  },
  points: (group) => {
    const points = createRetainedPoints(group);
    return {
      update: (input) => {
        points.update(input.scanClouds ?? []);
      },
      dispose: points.dispose,
    };
  },
  sketch: buildSketch,
  solids: (group) => {
    const solids = createRetainedSolids(group);
    return {
      update: (input) => {
        solids.update({
          solids: input.solids ?? [],
          selected: input.selectedSolids ?? [],
          hovered: input.hoveredSolids ?? [],
          xray: Boolean(input.xray),
          renderLook: input.renderLook,
          extraBounds: input.camOverlay?.heightfield?.stock ?? null,
        });
      },
      applyDisplayScene: solids.applyDisplayScene,
      getOutlineMeshes: solids.getOutlineMeshes,
      dispose: solids.dispose,
    };
  },
  overlay: buildOverlay,
  marks: (group, input) => {
    buildSelectionMarks(group, {
      solids: input.solids ?? [],
      selected: input.selectedSolids ?? [],
      hovered: input.hoveredSolids ?? [],
      mode: input.selectMode ?? 'body',
      xray: Boolean(input.xray),
      viewport: input.viewport,
      pixelRatio: input.pixelRatio ?? 1,
      ghostOutlines: input.ghostOutlines,
    });
  },
};

export type RetainedWorldScene = {
  /** Rebuilds only the layers whose inputs changed; `redraw` says whether to draw a frame. */
  readonly update: (input: WorldSceneInput) => WorldScenePlan;
  /** Re-projects camera-dependent overlays without rebuilding static world geometry. */
  readonly updateCamera: (camera: CameraState) => WorldScenePlan;
  /** Applies display-scene transforms and visibility in place without rebuilding geometry. */
  readonly applyDisplayScene: (displayScene: DisplayScene) => DisplaySceneApplyStats;
  /** Current occluder & selected target meshes for the screen-space selection outline pass. */
  readonly getSelectionOutlineData: () => {
    readonly occluders: readonly Mesh[];
    readonly targets: readonly SelectionOutlineTarget[];
    readonly xray: boolean;
  };
  readonly dispose: () => void;
};

const NOOP_DISPLAY_STATS: DisplaySceneApplyStats = {
  transformsApplied: 0,
  visibilityChanged: 0,
};

function clearLayerGroup(group: Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject(child);
  }
}

function attachNamedGroup(scene: Scene, name: string): Group {
  const group = new Group();
  group.name = name;
  scene.add(group);
  return group;
}

type CamHeightfieldLayer = ReturnType<typeof createRetainedCamHeightfieldLayer>;
type CamHeightfieldInput = Parameters<CamHeightfieldLayer['update']>[0];
interface CamHeightfieldState {
  group: Group | null;
  layer: CamHeightfieldLayer | null;
}

function syncCamHeightfieldLayer(
  scene: Scene,
  state: CamHeightfieldState,
  heightfield: CamHeightfieldInput,
  renderLook?: RenderLookSpec | null,
): void {
  if (!heightfield) {
    state.layer?.update(null);
    if (state.group) scene.remove(state.group);
    return;
  }
  if (!state.group || !state.layer) {
    state.group = new Group();
    state.group.name = 'world-cam-heightfield';
    state.layer = createRetainedCamHeightfieldLayer(state.group);
  }
  if (state.group.parent !== scene) scene.add(state.group);
  state.layer.update(heightfield, renderLook);
}

function disposeCamHeightfieldLayer(scene: Scene, state: CamHeightfieldState): void {
  state.layer?.dispose();
  if (state.group) {
    clearLayerGroup(state.group);
    scene.remove(state.group);
  }
  state.group = null;
  state.layer = null;
}

function disposeRetainedWorld(
  scene: Scene,
  groups: Map<WorldSceneLayer, Group>,
  imagesLayer: ReturnType<WorldLayerBuilders['images']> | null,
  pointsLayer: ReturnType<NonNullable<WorldLayerBuilders['points']>> | null,
  solidsLayer: ReturnType<WorldLayerBuilders['solids']> | null,
  camHeightfieldState: CamHeightfieldState,
): void {
  imagesLayer?.dispose();
  pointsLayer?.dispose();
  solidsLayer?.dispose();
  disposeCamHeightfieldLayer(scene, camHeightfieldState);
  for (const group of groups.values()) {
    clearLayerGroup(group);
    scene.remove(group);
  }
}

function syncWorldDisplay(
  input: WorldSceneInput,
  plan: WorldScenePlan,
  applyDisplay: (displayScene: DisplayScene) => DisplaySceneApplyStats,
): void {
  if (!input.displayScene) return;
  if (plan.rebuild.includes('solids')) {
    input.displayScene.syncBodies(
      (input.solids ?? []).map((solid) => ({ id: solid.handleId, meshRef: solid.mesh })),
    );
    applyDisplay(input.displayScene);
  } else if (plan.displaySceneDirty) {
    applyDisplay(input.displayScene);
  }
}

/**
 * Keeps the world scene between frames: one group per layer, in draw order, each rebuilt
 * only when its inputs change (`worldSceneDiff.ts`). Camera-only changes rebuild nothing
 * except the screen-sized Move overlay.
 */
export function createRetainedWorldScene(
  scene: Scene,
  builders: WorldLayerBuilders = DEFAULT_WORLD_LAYER_BUILDERS,
): RetainedWorldScene {
  const groups = new Map<WorldSceneLayer, Group>(
    LAYERS.map((l) => [l, attachNamedGroup(scene, `world-${l}`)]),
  );
  const solidsLayer = groups.get('solids') ? builders.solids(groups.get('solids') as Group) : null;
  const imagesLayer = groups.get('images') ? builders.images(groups.get('images') as Group) : null;
  const pointsGroup = groups.get('points');
  const pointsLayer = pointsGroup && builders.points ? builders.points(pointsGroup) : null;
  const camHeightfieldState: CamHeightfieldState = { group: null, layer: null };
  let last: WorldSceneInput | null = null;
  const applyDisplay = (displayScene: DisplayScene): DisplaySceneApplyStats => {
    const stats = solidsLayer?.applyDisplayScene?.(displayScene) ?? NOOP_DISPLAY_STATS;
    displayScene.clearDirty();
    return stats;
  };
  const runUpdate = (input: WorldSceneInput): WorldScenePlan => {
    const plan = planWorldSceneUpdate(last, input);
    for (const layer of plan.rebuild) {
      if (layer === 'images') imagesLayer?.update(input);
      else if (layer === 'points') pointsLayer?.update(input);
      else if (layer === 'solids') solidsLayer?.update(input);
      else {
        const group = groups.get(layer);
        if (!group) continue;
        clearLayerGroup(group);
        builders[layer](group, input);
        if (layer === 'overlay') {
          syncCamHeightfieldLayer(
            scene,
            camHeightfieldState,
            input.camOverlay?.heightfield ?? null,
            input.renderLook,
          );
        }
      }
    }
    syncWorldDisplay(input, plan, applyDisplay);
    setCleanCamVisibility(groups, input.camOverlay, input.renderLook);
    const marks = groups.get('marks');
    if (marks && plan.viewportChanged && !plan.rebuild.includes('marks')) {
      resizeSelectionMarks(marks, input.viewport);
    }
    last = input;
    return plan;
  };
  return {
    update: runUpdate,
    updateCamera: (camera) =>
      last
        ? runUpdate({ ...last, camera })
        : { rebuild: [], cameraChanged: false, viewportChanged: false, redraw: false },
    applyDisplayScene: applyDisplay,
    getSelectionOutlineData: () => {
      if (shouldSuppressCamOutline(last?.camOverlay, last?.renderLook)) {
        return { occluders: [], targets: [], xray: false };
      }
      const solidData = solidsLayer?.getOutlineMeshes?.() ?? { occluders: [], selected: [] };
      const imageTargets = imagesLayer?.getOutlineMeshes?.() ?? [];
      return {
        occluders: solidData.occluders,
        targets: [...solidData.selected, ...imageTargets],
        xray: Boolean(last?.xray),
      };
    },
    dispose: () => {
      disposeRetainedWorld(
        scene,
        groups,
        imagesLayer,
        pointsLayer,
        solidsLayer,
        camHeightfieldState,
      );
      last = null;
    },
  };
}
