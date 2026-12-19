import type {
  CamGuideCurveVisual,
  CamMachineVisual,
  CamOverlaySpec,
  CamStockBoxVisual,
  CamStockMeshVisual,
  CamToolpathSegment,
  CamToolpathSegmentKind,
  Vec3Mm,
} from '@3da/core';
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
import {
  addCarveraAirMachineShapes,
  addSpindleAndEndMill,
  CARVERA_AIR_DIMENSIONS_MM,
} from './carveraAirMachine';

export { CARVERA_AIR_DIMENSIONS_MM };
export type {
  CamGuideCurveVisual,
  CamMachineVisual,
  CamOverlaySpec,
  CamStockBoxVisual,
  CamStockMeshVisual,
  CamToolpathSegment,
  CamToolpathSegmentKind,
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

function rotateRotaryPt(pt: Vec3Mm, aDeg: number): Vec3Mm {
  const rad = (aDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: pt.x, y: pt.y * c + pt.z * s, z: -pt.y * s + pt.z * c };
}

function appendWrappedSegment(
  coords: number[],
  seg: CamToolpathSegment,
  startA: number,
  endA: number,
): void {
  if (seg.aDeg === undefined) {
    coords.push(seg.start.x, seg.start.y, seg.start.z, seg.end.x, seg.end.y, seg.end.z);
    return;
  }
  const steps = Math.max(1, Math.min(24, Math.ceil(Math.abs(endA - startA) / 8)));
  for (let k = 0; k < steps; k += 1) {
    const u0 = k / steps;
    const u1 = (k + 1) / steps;
    const p0 = rotateRotaryPt(
      {
        x: seg.start.x + (seg.end.x - seg.start.x) * u0,
        y: seg.start.y + (seg.end.y - seg.start.y) * u0,
        z: seg.start.z + (seg.end.z - seg.start.z) * u0,
      },
      startA + (endA - startA) * u0,
    );
    const p1 = rotateRotaryPt(
      {
        x: seg.start.x + (seg.end.x - seg.start.x) * u1,
        y: seg.start.y + (seg.end.y - seg.start.y) * u1,
        z: seg.start.z + (seg.end.z - seg.start.z) * u1,
      },
      startA + (endA - startA) * u1,
    );
    coords.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
  }
}

function addSegmentsForKind(
  group: Group,
  segments: readonly CamToolpathSegment[],
  kind: CamToolpathSegmentKind,
): void {
  const coords: number[] = [];
  let prevA = segments[0]?.aDeg ?? 0;
  for (const s of segments) {
    const endA = s.aDeg ?? prevA;
    if (s.kind === kind) appendWrappedSegment(coords, s, prevA, endA);
    prevA = endA;
  }
  if (coords.length === 0) return;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(new Float32Array(coords), 3));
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
    color: 0x8ea3bd,
    roughness: 0.44,
    metalness: 0.14,
  });
  const mesh = new Mesh(geom, mat);
  mesh.name = 'cam-sim-stock';
  group.add(mesh);
}

function addGuideCurves(group: Group, curves: readonly CamGuideCurveVisual[]): void {
  curves.forEach((curve, idx) => {
    if (curve.points.length < 2) return;
    const segCount = curve.points.length - 1;
    const pos = new Float32Array(segCount * 6);
    for (let i = 0; i < segCount; i += 1) {
      const a = curve.points[i] as Vec3Mm;
      const b = curve.points[i + 1] as Vec3Mm;
      const base = i * 6;
      pos[base] = a.x;
      pos[base + 1] = a.y;
      pos[base + 2] = a.z;
      pos[base + 3] = b.x;
      pos[base + 4] = b.y;
      pos[base + 5] = b.z;
    }
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(pos, 3));
    const mat = new LineBasicMaterial({
      color: curve.role === 'guide-a' ? 0xffc857 : 0xd966ff,
    });
    const line = new LineSegments(geom, mat);
    line.name = `cam-flowline-${curve.role}-${String(idx)}`;
    line.renderOrder = 5;
    group.add(line);
  });
}

/** Builds wireframe stock, WCS triad, Carvera Air machine shapes, toolpath segments, and optional simulated stock mesh. */
export function addCamOverlay(parent: Object3D, spec: CamOverlaySpec | null | undefined): void {
  if (!spec) return;
  const hasStock = Boolean(spec.stock);
  const segs = spec.segments ?? [];
  const guides = spec.guideCurves ?? [];
  if (!hasStock && segs.length === 0 && guides.length === 0 && !spec.stockMesh) return;
  const group = new Group();
  group.name = 'cam-overlay';
  if (spec.cleanStockView) {
    if (spec.stockMesh && !spec.heightfield) addSimulatedStockMesh(group, spec.stockMesh);
    if (spec.machine?.showInCleanView) addSpindleAndEndMill(group, spec.machine);
    parent.add(group);
    return;
  }
  if (spec.stock && spec.machine) {
    addCarveraAirMachineShapes(group, spec.stock, {
      ...spec.machine,
      showStockBlock: spec.machine.showStockBlock !== false && !spec.stockMesh,
    });
  }
  if (spec.stock) addStockWireframe(group, spec.stock);
  if (guides.length > 0) addGuideCurves(group, guides);
  const rotaryGroup = new Group();
  rotaryGroup.name = 'cam-rotary-group';
  if (typeof spec.rotaryAngleDeg === 'number') {
    rotaryGroup.rotation.x = (spec.rotaryAngleDeg * Math.PI) / 180;
  }
  if (spec.stockMesh && !spec.heightfield) addSimulatedStockMesh(rotaryGroup, spec.stockMesh);
  addSegmentsForKind(rotaryGroup, segs, 'rapid');
  addSegmentsForKind(rotaryGroup, segs, 'plunge');
  addSegmentsForKind(rotaryGroup, segs, 'feed');
  group.add(rotaryGroup);
  parent.add(group);
}
