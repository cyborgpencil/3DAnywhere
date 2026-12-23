import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  type Object3D,
} from 'three';
import type {
  ElectronicsPointMm,
  Pcb3dOverlayClash,
  Pcb3dOverlayComponent,
  Pcb3dOverlaySpec,
  PcbCopperLayer,
} from '@3da/core';

function layerOffsetZ(spec: Pcb3dOverlaySpec, layer: PcbCopperLayer): number {
  const topZ = spec.boardOffsetZMm + spec.thicknessMm + 0.04;
  const botZ = spec.boardOffsetZMm - 0.04;
  if (layer === 'bottom') return botZ;
  if (layer === 'in1') return spec.boardOffsetZMm + spec.thicknessMm * 0.66;
  if (layer === 'in2') return spec.boardOffsetZMm + spec.thicknessMm * 0.34;
  return topZ;
}

function copperColor(layer: PcbCopperLayer): number {
  if (layer === 'bottom') return 0x4ea8de;
  if (layer === 'in1') return 0xa855f7;
  if (layer === 'in2') return 0xeab308;
  return 0xd98a55;
}

function ringToShapePath(pts: readonly ElectronicsPointMm[], target: Shape | Path): void {
  const first = pts[0];
  if (!first) return;
  target.moveTo(first.xMm, first.yMm);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) target.lineTo(p.xMm, p.yMm);
  }
  target.closePath();
}

function addSubstrateMesh(parent: Group, spec: Pcb3dOverlaySpec): void {
  if (spec.boardOutlineMm.length < 3) return;
  const shape = new Shape();
  ringToShapePath(spec.boardOutlineMm, shape);
  for (const hole of spec.holes) {
    if (hole.pointsMm.length < 3) continue;
    const p = new Path();
    ringToShapePath(hole.pointsMm, p);
    shape.holes.push(p);
  }
  const geom = new ExtrudeGeometry(shape, { depth: spec.thicknessMm, bevelEnabled: false });
  const mat = new MeshStandardMaterial({
    color: spec.solderMaskColor,
    roughness: 0.42,
    metalness: 0.08,
  });
  const mesh = new Mesh(geom, mat);
  mesh.name = 'pcb3d-substrate';
  mesh.position.z = spec.boardOffsetZMm;
  parent.add(mesh);
}

function addCopperGeometry(parent: Group, spec: Pcb3dOverlaySpec): void {
  const copperGroup = new Group();
  copperGroup.name = 'pcb3d-copper';
  for (const pour of spec.pours) {
    const z = layerOffsetZ(spec, pour.layer);
    const mat = new MeshStandardMaterial({
      color: copperColor(pour.layer),
      roughness: 0.32,
      metalness: 0.72,
      transparent: true,
      opacity: pour.layer === 'in1' || pour.layer === 'in2' ? 0.45 : 0.75,
    });
    for (const poly of pour.polygonsMm) {
      if (poly.length < 3) continue;
      const s = new Shape();
      ringToShapePath(poly, s);
      const mesh = new Mesh(new ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false }), mat);
      mesh.position.z = z;
      copperGroup.add(mesh);
    }
  }
  for (const tr of spec.traces) {
    const len = Math.hypot(tr.x2Mm - tr.x1Mm, tr.y2Mm - tr.y1Mm);
    if (len < 1e-4) continue;
    const mesh = new Mesh(
      new BoxGeometry(len, tr.widthMm, 0.04),
      new MeshStandardMaterial({ color: copperColor(tr.layer), metalness: 0.8, roughness: 0.3 }),
    );
    mesh.position.set(
      (tr.x1Mm + tr.x2Mm) / 2,
      (tr.y1Mm + tr.y2Mm) / 2,
      layerOffsetZ(spec, tr.layer),
    );
    mesh.rotation.z = Math.atan2(tr.y2Mm - tr.y1Mm, tr.x2Mm - tr.x1Mm);
    copperGroup.add(mesh);
  }
  const padMat = new MeshStandardMaterial({ color: 0xd9b36c, metalness: 0.85, roughness: 0.25 });
  for (const pad of spec.pads) {
    const mesh = new Mesh(new BoxGeometry(pad.wMm, pad.hMm, 0.05), padMat);
    mesh.position.set(pad.xMm, pad.yMm, layerOffsetZ(spec, pad.side));
    copperGroup.add(mesh);
  }
  const viaMat = new MeshStandardMaterial({ color: 0xb8c4cc, metalness: 0.85, roughness: 0.25 });
  for (const via of spec.vias) {
    const geom = new CylinderGeometry(
      via.diameterMm / 2,
      via.diameterMm / 2,
      spec.thicknessMm + 0.12,
      12,
    );
    geom.rotateX(Math.PI / 2);
    const mesh = new Mesh(geom, viaMat);
    mesh.position.set(via.xMm, via.yMm, spec.boardOffsetZMm + spec.thicknessMm / 2);
    copperGroup.add(mesh);
  }
  parent.add(copperGroup);
}

function addSilkscreenLines(parent: Group, spec: Pcb3dOverlaySpec): void {
  const verts: number[] = [];
  const pushRect = (x: number, y: number, w: number, d: number, z: number): void => {
    const hw = w / 2;
    const hd = d / 2;
    const c = [
      [x - hw, y - hd],
      [x + hw, y - hd],
      [x + hw, y + hd],
      [x - hw, y + hd],
    ];
    for (let i = 0; i < 4; i += 1) {
      const a = c[i];
      const b = c[(i + 1) % 4];
      if (a && b) verts.push(a[0] ?? 0, a[1] ?? 0, z, b[0] ?? 0, b[1] ?? 0, z);
    }
  };
  for (const rect of spec.silkRects) {
    const z =
      rect.side === 'top'
        ? spec.boardOffsetZMm + spec.thicknessMm + 0.08
        : spec.boardOffsetZMm - 0.08;
    pushRect(rect.xMm, rect.yMm, rect.wMm, rect.dMm, z);
  }
  if (verts.length === 0) return;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(verts, 3));
  const lines = new LineSegments(geom, new LineBasicMaterial({ color: spec.silkscreenColor }));
  lines.name = 'pcb3d-silkscreen';
  parent.add(lines);
}

function buildComponentMesh(c: Pcb3dOverlayComponent): Mesh {
  let geom: BufferGeometry;
  let useRawZ = false;
  if (c.customMesh && c.customMesh.positionsMm.length >= 9) {
    geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(c.customMesh.positionsMm, 3));
    if (c.customMesh.indices.length >= 3) geom.setIndex([...c.customMesh.indices]);
    geom.computeVertexNormals();
    useRawZ = true;
  } else {
    geom =
      c.shape === 'cylinder' || c.shape === 'disc'
        ? new CylinderGeometry(Math.max(0.2, c.wMm / 2), Math.max(0.2, c.dMm / 2), c.hMm, 16)
        : new BoxGeometry(c.wMm, c.dMm, c.hMm);
    if (c.shape === 'cylinder' || c.shape === 'disc') {
      geom.rotateX(Math.PI / 2);
    }
  }
  const color =
    c.clashState === 'clash' ? 0xff5a5f : c.clashState === 'warning' ? 0xffd166 : c.colorHex;
  const mesh = new Mesh(
    geom,
    new MeshStandardMaterial({
      color,
      roughness: 0.48,
      metalness: c.shape === 'connector' ? 0.35 : 0.12,
      emissive: c.focused ? 0x2ec4c6 : 0x000000,
      emissiveIntensity: c.focused ? 0.35 : 0,
    }),
  );
  mesh.name = `pcb3d-comp-${c.refDes}`;
  mesh.position.set(c.xMm, c.yMm, useRawZ ? c.zBaseMm : c.zBaseMm + c.hMm / 2);
  mesh.rotation.z = (c.rotationDeg * Math.PI) / 180;
  return mesh;
}

function addClashBoxes(parent: Group, clashes: readonly Pcb3dOverlayClash[]): void {
  const clashGroup = new Group();
  clashGroup.name = 'pcb3d-clashes';
  for (const cl of clashes) {
    const sx = Math.max(0.5, cl.boxMaxMm.x - cl.boxMinMm.x + 0.6);
    const sy = Math.max(0.5, cl.boxMaxMm.y - cl.boxMinMm.y + 0.6);
    const sz = Math.max(0.5, cl.boxMaxMm.z - cl.boxMinMm.z + 0.6);
    const box = new BoxGeometry(sx, sy, sz);
    const edges = new EdgesGeometry(box);
    box.dispose();
    const wire = new LineSegments(
      edges,
      new LineBasicMaterial({ color: cl.severity === 'clash' ? 0xff5a5f : 0xffd166 }),
    );
    wire.position.set(
      (cl.boxMinMm.x + cl.boxMaxMm.x) / 2,
      (cl.boxMinMm.y + cl.boxMaxMm.y) / 2,
      (cl.boxMinMm.z + cl.boxMaxMm.z) / 2,
    );
    clashGroup.add(wire);
  }
  parent.add(clashGroup);
}

/** Adds the populated 3D FR-4 PCB, copper, silkscreen, component bodies, and clash wireframes. */
export function addPcb3dOverlay(group: Object3D, spec: Pcb3dOverlaySpec | null | undefined): void {
  if (!spec) return;
  const root = new Group();
  root.name = 'pcb3d-overlay';
  addSubstrateMesh(root, spec);
  if (spec.showCopper) addCopperGeometry(root, spec);
  if (spec.showSilkscreen) addSilkscreenLines(root, spec);
  if (spec.showComponents) {
    const compGroup = new Group();
    compGroup.name = 'pcb3d-components';
    for (const c of spec.components) compGroup.add(buildComponentMesh(c));
    root.add(compGroup);
  }
  if (spec.clashes.length > 0) addClashBoxes(root, spec.clashes);
  group.add(root);
}
