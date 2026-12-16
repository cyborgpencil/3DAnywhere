import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type Object3D,
} from 'three';
import type { RenderPlaneFrame } from './WorldViewCanvas';

export type WorldArtboardBackground = {
  readonly kind: 'white' | 'grid' | 'transparent' | 'color';
  readonly colorHex?: string | undefined;
};

export type WorldArtboardSpec = {
  readonly id: string;
  readonly name: string;
  readonly frame: RenderPlaneFrame;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly viewBox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly background: WorldArtboardBackground;
  readonly active: boolean;
  readonly locked: boolean;
};

const MAX_GRID_LINES_PER_AXIS = 40;
const ARTBOARD_RENDER_ORDER = -2;

function parseHexColor(hex: string | undefined, fallback: number): number {
  if (!hex || !hex.startsWith('#')) return fallback;
  const clean = hex.slice(1);
  const expanded = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  const parsed = Number.parseInt(expanded, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildArtboardBasis(frame: RenderPlaneFrame): Matrix4 {
  return new Matrix4().makeBasis(
    new Vector3(frame.xAxis.x, frame.xAxis.y, frame.xAxis.z),
    new Vector3(frame.yAxis.x, frame.yAxis.y, frame.yAxis.z),
    new Vector3(frame.normal.x, frame.normal.y, frame.normal.z),
  );
}

function buildGridPositions(w: number, h: number): number[] {
  const halfW = w / 2;
  const halfH = h / 2;
  const minStepW = w / MAX_GRID_LINES_PER_AXIS;
  const minStepH = h / MAX_GRID_LINES_PER_AXIS;
  const step = Math.max(10, Math.ceil(Math.max(minStepW, minStepH) / 5) * 5);
  const pos: number[] = [];
  for (let x = -Math.floor(halfW / step) * step; x <= halfW + 1e-6; x += step) {
    if (Math.abs(x) < 1e-4) continue;
    pos.push(x, -halfH, 0, x, halfH, 0);
  }
  for (let y = -Math.floor(halfH / step) * step; y <= halfH + 1e-6; y += step) {
    if (Math.abs(y) < 1e-4) continue;
    pos.push(-halfW, y, 0, halfW, y, 0);
  }
  return pos;
}

function addArtboardFill(
  group: Object3D,
  artboard: WorldArtboardSpec,
  basis: Matrix4,
  worldOrigin: Vector3,
  w: number,
  h: number,
): void {
  if (artboard.background.kind === 'transparent') return;
  const fillColor =
    artboard.background.kind === 'white'
      ? 0xf4f6f8
      : artboard.background.kind === 'grid'
        ? 0x1f262e
        : parseHexColor(artboard.background.colorHex, 0x262c34);
  const fillOpacity =
    artboard.background.kind === 'white' ? 0.16 : artboard.background.kind === 'grid' ? 0.2 : 0.24;
  const fill = new Mesh(
    new PlaneGeometry(w, h),
    new MeshBasicMaterial({
      color: fillColor,
      transparent: true,
      opacity: fillOpacity,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    }),
  );
  fill.quaternion.setFromRotationMatrix(basis);
  fill.position.copy(worldOrigin);
  fill.renderOrder = ARTBOARD_RENDER_ORDER;
  fill.userData = { kind: 'artboard', id: artboard.id, pickable: false };
  group.add(fill);
}

function addArtboardGridAndBorder(
  group: Object3D,
  artboard: WorldArtboardSpec,
  basis: Matrix4,
  worldOrigin: Vector3,
  w: number,
  h: number,
): void {
  if (artboard.background.kind === 'grid') {
    const gridPos = buildGridPositions(w, h);
    if (gridPos.length > 0) {
      const gridGeom = new BufferGeometry();
      gridGeom.setAttribute('position', new Float32BufferAttribute(gridPos, 3));
      const gridLines = new LineSegments(
        gridGeom,
        new LineBasicMaterial({
          color: 0x7f8ea3,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        }),
      );
      gridLines.quaternion.setFromRotationMatrix(basis);
      gridLines.position.copy(worldOrigin);
      gridLines.renderOrder = ARTBOARD_RENDER_ORDER + 0.5;
      gridLines.userData = { kind: 'artboard-grid', id: artboard.id, pickable: false };
      group.add(gridLines);
    }
  }
  const halfW = w / 2;
  const halfH = h / 2;
  const borderGeom = new BufferGeometry();
  borderGeom.setAttribute(
    'position',
    new Float32BufferAttribute(
      [-halfW, -halfH, 0, halfW, -halfH, 0, halfW, halfH, 0, -halfW, halfH, 0],
      3,
    ),
  );
  const borderColor = artboard.locked ? 0xff8a3d : artboard.active ? 0x2ec4c6 : 0x8b939b;
  const border = new LineLoop(
    borderGeom,
    new LineBasicMaterial({
      color: borderColor,
      transparent: true,
      opacity: artboard.active ? 0.92 : 0.6,
      depthWrite: false,
    }),
  );
  border.quaternion.setFromRotationMatrix(basis);
  border.position.copy(worldOrigin);
  border.renderOrder = ARTBOARD_RENDER_ORDER + 1;
  border.userData = { kind: 'artboard-border', id: artboard.id, pickable: false };
  group.add(border);
}

function addSingleArtboard(group: Object3D, artboard: WorldArtboardSpec): void {
  const vb = artboard.viewBox;
  const w = Math.max(1, vb.width);
  const h = Math.max(1, vb.height);
  const cxLocal = vb.x + w / 2;
  const cyLocal = -(vb.y + h / 2);
  const basis = buildArtboardBasis(artboard.frame);
  const worldOrigin = new Vector3(
    artboard.frame.origin.x + artboard.frame.xAxis.x * cxLocal + artboard.frame.yAxis.x * cyLocal,
    artboard.frame.origin.y + artboard.frame.xAxis.y * cxLocal + artboard.frame.yAxis.y * cyLocal,
    artboard.frame.origin.z + artboard.frame.xAxis.z * cxLocal + artboard.frame.yAxis.z * cyLocal,
  );
  addArtboardFill(group, artboard, basis, worldOrigin, w, h);
  addArtboardGridAndBorder(group, artboard, basis, worldOrigin, w, h);
}

/** Draws SVG Document artboard frames (white/grid/color fill + clamped grid + status border) in the world grid group. */
export function addArtboards(
  group: Object3D,
  artboards: readonly WorldArtboardSpec[] | null | undefined,
): void {
  if (!artboards || artboards.length === 0) return;
  for (const artboard of artboards) {
    addSingleArtboard(group, artboard);
  }
}
