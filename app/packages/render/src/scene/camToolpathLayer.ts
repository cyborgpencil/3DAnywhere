import type { Vec3Mm } from '@3da/core';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { CamHeightfieldVisualInput } from './camHeightfieldLayer';
import { addCarveraAirMachineShapes, CARVERA_AIR_DIMENSIONS_MM } from './carveraAirMachine';

export { CARVERA_AIR_DIMENSIONS_MM };

export type CamStockBoxVisual = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
  readonly wcsOriginMm: Vec3Mm;
};

export type CamToolpathSegmentKind = 'rapid' | 'feed' | 'plunge';

export type CamToolpathSegment = {
  readonly start: Vec3Mm;
  readonly end: Vec3Mm;
  readonly kind: CamToolpathSegmentKind;
};

export type CamStockMeshVisual = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export type CamMachineVisual = {
  readonly toolDiameterMm: number;
  readonly toolLengthMm: number;
  readonly toolTipMm: Vec3Mm;
  readonly showStockBlock?: boolean | undefined;
};

export type CamOverlaySpec = {
  readonly stock?: CamStockBoxVisual | null | undefined;
  readonly segments?: readonly CamToolpathSegment[] | undefined;
  readonly stockMesh?: CamStockMeshVisual | null | undefined;
  readonly heightfield?: CamHeightfieldVisualInput | null | undefined;
  readonly simBackend?: string | undefined;
  readonly machine?: CamMachineVisual | null | undefined;
};

const SEGMENT_COLORS: Record<CamToolpathSegmentKind, number> = {
  rapid: 0xff8a3d,
  feed: 0x35d0cf,
  plunge: 0xf4c44e,
};

function addStockWireframe(group: Group, stock: CamStockBoxVisual): void {
  const dx = Math.max(0.1, stock.max.x - stock.min.x);
  const dy = Math.max(0.1, stock.max.y - stock.min.y);
  const dz = Math.max(0.1, stock.max.z - stock.min.z);
  const box = new BoxGeometry(dx, dy, dz);
  const edges = new EdgesGeometry(box);
  box.dispose();
  const mat = new LineBasicMaterial({ color: 0x2ec4c6, transparent: true, opacity: 0.72 });
  const wire = new LineSegments(edges, mat);
  wire.name = 'cam-stock-box';
  wire.position.set(
    (stock.min.x + stock.max.x) / 2,
    (stock.min.y + stock.max.y) / 2,
    (stock.min.z + stock.max.z) / 2,
  );
  group.add(wire);
  addWcsGnomon(group, stock.wcsOriginMm);
}

function addWcsGnomon(group: Group, origin: Vec3Mm): void {
  const len = 8;
  const axes: Array<[Vec3Mm, number]> = [
    [{ x: len, y: 0, z: 0 }, 0xe5534b],
    [{ x: 0, y: len, z: 0 }, 0x57ab5a],
    [{ x: 0, y: 0, z: len }, 0x539bf5],
  ];
  for (const [d, color] of axes) {
    const geom = new BufferGeometry();
    geom.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([
          origin.x,
          origin.y,
          origin.z,
          origin.x + d.x,
          origin.y + d.y,
          origin.z + d.z,
        ]),
        3,
      ),
    );
    const mat = new LineBasicMaterial({ color });
    group.add(new LineSegments(geom, mat));
  }
}

function addSegmentsForKind(
  group: Group,
  segments: readonly CamToolpathSegment[],
  kind: CamToolpathSegmentKind,
): void {
  const filtered = segments.filter((s) => s.kind === kind);
  if (filtered.length === 0) return;
  const pos = new Float32Array(filtered.length * 6);
  for (let i = 0; i < filtered.length; i += 1) {
    const s = filtered[i] as CamToolpathSegment;
    const base = i * 6;
    pos[base] = s.start.x;
    pos[base + 1] = s.start.y;
    pos[base + 2] = s.start.z;
    pos[base + 3] = s.end.x;
    pos[base + 4] = s.end.y;
    pos[base + 5] = s.end.z;
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(pos, 3));
  const mat = new LineBasicMaterial({
    color: SEGMENT_COLORS[kind],
    transparent: kind === 'rapid',
    opacity: kind === 'rapid' ? 0.65 : 0.96,
  });
  const line = new LineSegments(geom, mat);
  line.name = `cam-toolpath-${kind}`;
  line.renderOrder = 4;
  group.add(line);
}

function addSimulatedStockMesh(group: Group, meshData: CamStockMeshVisual): void {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(meshData.positions, 3));
  geom.setIndex(new BufferAttribute(meshData.indices, 1));
  geom.computeVertexNormals();
  const mat = new MeshStandardMaterial({
    color: 0x73849b,
    roughness: 0.55,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });
  const mesh = new Mesh(geom, mat);
  mesh.name = 'cam-sim-stock';
  group.add(mesh);
}

/** Builds wireframe stock, WCS triad, Carvera Air machine shapes, toolpath segments, and optional simulated stock mesh. */
export function addCamOverlay(parent: Object3D, spec: CamOverlaySpec | null | undefined): void {
  if (!spec) return;
  const hasStock = Boolean(spec.stock);
  const segs = spec.segments ?? [];
  if (!hasStock && segs.length === 0 && !spec.stockMesh) return;
  const group = new Group();
  group.name = 'cam-overlay';
  if (spec.stock && spec.machine) {
    addCarveraAirMachineShapes(group, spec.stock, {
      ...spec.machine,
      showStockBlock: spec.machine.showStockBlock !== false && !spec.stockMesh,
    });
  }
  if (spec.stockMesh && !spec.heightfield) addSimulatedStockMesh(group, spec.stockMesh);
  if (spec.stock) addStockWireframe(group, spec.stock);
  addSegmentsForKind(group, segs, 'rapid');
  addSegmentsForKind(group, segs, 'plunge');
  addSegmentsForKind(group, segs, 'feed');
  parent.add(group);
}
