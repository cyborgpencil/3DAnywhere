import type { Vec3Mm } from '@3da/core';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';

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

function addCamMachineShapes(
  group: Group,
  stock: CamStockBoxVisual,
  machine: CamMachineVisual,
): void {
  const dx = Math.max(4, stock.max.x - stock.min.x);
  const dy = Math.max(4, stock.max.y - stock.min.y);
  const dz = Math.max(2, stock.max.z - stock.min.z);
  const cx = (stock.min.x + stock.max.x) * 0.5;
  const cy = (stock.min.y + stock.max.y) * 0.5;

  // Bed slab underneath vise and stock.
  const bedH = 10;
  const bedViseGap = 14;
  const bed = new Mesh(
    new BoxGeometry(Math.max(120, dx + 64), Math.max(90, dy + 64), bedH),
    new MeshStandardMaterial({ color: 0x2b3138, roughness: 0.85, metalness: 0.15 }),
  );
  bed.name = 'cam-machine-bed';
  bed.position.set(cx, cy, stock.min.z - bedViseGap - bedH * 0.5);
  group.add(bed);

  // Vise base + two simple jaw blocks clamping along Y.
  const vise = new Group();
  vise.name = 'cam-machine-vise';
  const viseMat = new MeshStandardMaterial({ color: 0x464f59, roughness: 0.7, metalness: 0.3 });
  const viseBase = new Mesh(new BoxGeometry(dx + 24, dy + 36, bedViseGap), viseMat);
  viseBase.position.set(cx, cy, stock.min.z - bedViseGap * 0.5);
  vise.add(viseBase);
  const jawH = Math.min(18, Math.max(8, dz * 0.55));
  const jawZ = stock.min.z + jawH * 0.5;
  for (const yPos of [stock.min.y - 6, stock.max.y + 6]) {
    const jaw = new Mesh(new BoxGeometry(dx + 18, 12, jawH), viseMat);
    jaw.position.set(cx, yPos, jawZ);
    vise.add(jaw);
  }
  group.add(vise);

  // Translucent stock block sized from CAM stock bounds (hidden when Z-map stock mesh is active).
  if (machine.showStockBlock !== false) {
    const stockBlock = new Mesh(
      new BoxGeometry(dx, dy, dz),
      new MeshStandardMaterial({
        color: 0x2ec4c6,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        roughness: 0.6,
      }),
    );
    stockBlock.name = 'cam-machine-stock';
    stockBlock.position.set(cx, cy, (stock.min.z + stock.max.z) * 0.5);
    group.add(stockBlock);
  }

  // End mill cylinder (Z-up) and spindle head stacked above toolTipMm.
  const r = Math.max(0.4, machine.toolDiameterMm * 0.5);
  const toolLen = Math.max(8, machine.toolLengthMm);
  const tip = machine.toolTipMm;
  const endMill = new Mesh(
    new CylinderGeometry(r, r, toolLen, 16),
    new MeshStandardMaterial({ color: 0xcfd8e3, roughness: 0.35, metalness: 0.6 }),
  );
  endMill.name = 'cam-machine-endmill';
  endMill.rotation.x = Math.PI / 2;
  endMill.position.set(tip.x, tip.y, tip.z + toolLen * 0.5);
  group.add(endMill);

  const spindle = new Group();
  spindle.name = 'cam-machine-spindle';
  const colletH = 10;
  const collet = new Mesh(
    new CylinderGeometry(Math.max(r * 1.9, 6.5), Math.max(r * 1.5, 5), colletH, 16),
    new MeshStandardMaterial({ color: 0x3b434c, roughness: 0.5, metalness: 0.45 }),
  );
  collet.rotation.x = Math.PI / 2;
  collet.position.set(tip.x, tip.y, tip.z + toolLen + colletH * 0.5);
  spindle.add(collet);

  const headH = 34;
  const head = new Mesh(
    new BoxGeometry(30, 30, headH),
    new MeshStandardMaterial({ color: 0x55606b, roughness: 0.65, metalness: 0.25 }),
  );
  head.position.set(tip.x, tip.y, tip.z + toolLen + colletH + headH * 0.5);
  spindle.add(head);
  group.add(spindle);
}

/** Builds wireframe stock, WCS triad, basic machine shapes, toolpath segments, and optional simulated stock mesh. */
export function addCamOverlay(parent: Object3D, spec: CamOverlaySpec | null | undefined): void {
  if (!spec) return;
  const hasStock = Boolean(spec.stock);
  const segs = spec.segments ?? [];
  if (!hasStock && segs.length === 0 && !spec.stockMesh) return;
  const group = new Group();
  group.name = 'cam-overlay';
  if (spec.stock && spec.machine) {
    addCamMachineShapes(group, spec.stock, {
      ...spec.machine,
      showStockBlock: spec.machine.showStockBlock !== false && !spec.stockMesh,
    });
  }
  if (spec.stockMesh) addSimulatedStockMesh(group, spec.stockMesh);
  if (spec.stock) addStockWireframe(group, spec.stock);
  addSegmentsForKind(group, segs, 'rapid');
  addSegmentsForKind(group, segs, 'plunge');
  addSegmentsForKind(group, segs, 'feed');
  parent.add(group);
}
