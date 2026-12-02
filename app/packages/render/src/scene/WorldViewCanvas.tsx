import { useEffect, useRef, type ReactElement } from 'react';
import './worldView.css';
import type { CameraState, Vec3 } from '@3da/core';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
  type Camera,
} from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import { addMoveGhostSolids, addMoveGizmoToScene } from '../gizmo/moveGizmoThree';
import { addFadingGrid } from './worldGrid';
import { configureWorldRenderer, studioBackground } from './worldLook';
import { addWorldSolids, type ModelSelectionRef, type WorldSolidMesh } from './worldSolids';
export type RenderPlaneFrame = {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type WorldLineSeg = {
  readonly start: Vec3;
  readonly end: Vec3;
  readonly preview?: boolean | undefined;
};

export type WorldPolyline = {
  readonly points: readonly Vec3[];
  readonly preview?: boolean | undefined;
  readonly closed?: boolean | undefined;
};

export type WorldPointMark = {
  readonly position: Vec3;
  readonly selected?: boolean | undefined;
};

export type WorldViewCanvasProps = {
  readonly visible: boolean;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frame: RenderPlaneFrame;
  readonly gridSizeMm: number;
  readonly lines: readonly WorldLineSeg[];
  readonly polylines: readonly WorldPolyline[];
  readonly points: readonly WorldPointMark[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showGrid?: boolean | undefined;
};

const SKETCH = 0xe9eef2;
const PREVIEW = 0x1fd1c1;

function disposeObj(root: { traverse: (fn: (o: object) => void) => void }): void {
  root.traverse((obj) => {
    const mesh = obj as {
      geometry?: { dispose: () => void };
      material?: { dispose: () => void } | Array<{ dispose: () => void }>;
    };
    const shadow = (obj as { shadow?: { dispose?: () => void } }).shadow;
    if (typeof shadow?.dispose === 'function') shadow.dispose();
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => {
        m.dispose();
      });
    } else {
      mesh.material?.dispose();
    }
  });
}

function addLine(scene: Scene, a: Vec3, b: Vec3, color: number, dashed = false): void {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z], 3));
  const mat = new LineBasicMaterial({
    color,
    linewidth: 1,
    transparent: dashed,
    opacity: dashed ? 0.85 : 1,
  });
  scene.add(new Line(geom, mat));
}

function addLoop(scene: Scene, pts: readonly Vec3[], color: number, closed: boolean): void {
  if (pts.length < 2) return;
  const flat: number[] = [];
  for (const p of pts) {
    flat.push(p.x, p.y, p.z);
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(flat, 3));
  const mat = new LineBasicMaterial({ color });
  scene.add(closed ? new LineLoop(geom, mat) : new Line(geom, mat));
}

function buildSceneContent(props: WorldViewCanvasProps, scene: Scene): void {
  scene.background = studioBackground();
  if (props.showGrid !== false) addFadingGrid(scene, props.frame, props.gridSizeMm);

  for (const seg of props.lines) {
    addLine(scene, seg.start, seg.end, seg.preview ? PREVIEW : SKETCH, Boolean(seg.preview));
  }
  for (const pl of props.polylines) {
    addLoop(scene, pl.points, pl.preview ? PREVIEW : SKETCH, Boolean(pl.closed));
  }
  for (const pt of props.points) {
    const sph = new Mesh(
      new SphereGeometry(pt.selected ? 1.2 : 0.8, 8, 8),
      new MeshBasicMaterial({ color: pt.selected ? PREVIEW : SKETCH }),
    );
    sph.position.set(pt.position.x, pt.position.y, pt.position.z);
    scene.add(sph);
  }
  const gizmo = props.moveGizmo ?? null;
  const movingSet = gizmo ? new Set(gizmo.movingHandleIds) : null;
  const hasDelta =
    gizmo !== null && Math.hypot(gizmo.deltaMm.x, gizmo.deltaMm.y, gizmo.deltaMm.z) > 1e-6;
  addWorldSolids(
    scene,
    props.solids ?? [],
    props.selectedSolids ?? [],
    props.hoveredSolids ?? [],
    gizmo && movingSet && hasDelta ? { handleIds: movingSet, deltaMm: gizmo.deltaMm } : null,
  );
  if (gizmo) {
    if (movingSet && hasDelta) {
      addMoveGhostSolids(
        scene,
        props.solids ?? [],
        movingSet,
        gizmo.pivotMm,
        props.camera,
        props.viewport,
      );
    }
    addMoveGizmoToScene(scene, props.camera, props.viewport, gizmo);
  }
}

/** Three.js world view of the active sketch plane, grid, and sketched entities. */
export function WorldViewCanvas(props: WorldViewCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const storeRef = useRef<{
    renderer: WebGLRenderer;
    scene: Scene;
    camera: Camera;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !props.visible) return undefined;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch {
      return undefined;
    }
    configureWorldRenderer(renderer, window.devicePixelRatio || 1);
    const scene = new Scene();
    const camera = createMatchedThreeCamera(props.camera);
    storeRef.current = { renderer, scene, camera };
    return () => {
      disposeObj(scene);
      renderer.dispose();
      storeRef.current = null;
    };
    // Recreate the renderer when the world view becomes visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.visible]);

  useEffect(() => {
    const store = storeRef.current;
    const canvas = canvasRef.current;
    if (!store || !canvas || !props.visible) return;
    const { renderer, scene } = store;
    let { camera } = store;
    const wantPersp = props.camera.projection === 'perspective';
    const isPersp = camera instanceof PerspectiveCamera;
    if (wantPersp !== isPersp) {
      camera = createMatchedThreeCamera(props.camera);
      store.camera = camera;
    }
    while (scene.children.length > 0) {
      const child = scene.children[0];
      if (!child) break;
      scene.remove(child);
      disposeObj(child);
    }
    buildSceneContent(props, scene);
    renderer.setSize(props.viewport.width, props.viewport.height, false);
    syncThreeCamera(camera, props.camera, props.viewport);
    renderer.render(scene, camera);
  }, [props]);

  return (
    <canvas
      ref={canvasRef}
      className={`world-view${props.visible ? ' world-view--active' : ''}`}
      data-testid="world-view-canvas"
      data-solid-count={props.solids?.length ?? 0}
      width={Math.max(1, Math.floor(props.viewport.width))}
      height={Math.max(1, Math.floor(props.viewport.height))}
      hidden={!props.visible}
    />
  );
}
