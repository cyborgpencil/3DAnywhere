import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  LineSegments,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Uint32BufferAttribute,
  type Object3D,
} from 'three';
import type {
  ScanCropBoxMm,
  ScanTransform,
  WorldScanCloud,
  WorldScanMesh,
  WorldScanSectionSlice,
} from '@3da/core';
import { disposeObject } from './disposeObject';

export type { WorldScanCloud, WorldScanMesh, WorldScanSectionSlice };

export type RetainedPointsStats = {
  readonly created: number;
  readonly removed: number;
  readonly updated: number;
};

export type RetainedPoints = {
  readonly update: (clouds: readonly WorldScanCloud[]) => RetainedPointsStats;
  readonly dispose: () => void;
};

type PointEntry = {
  revision: number;
  visualKey: string;
  readonly group: Group;
};

function parseColorHex(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback;
  const cleaned = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return Number.parseInt(cleaned, 16);
}

function clampOpacity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(0.05, Math.min(1, value));
}

function buildVisualKey(cloud: WorldScanCloud): string {
  const t = cloud.transform;
  const tk = t
    ? `${String(t.positionMm.x)},${String(t.positionMm.y)},${String(t.positionMm.z)}|${String(t.rotationDeg.x)},${String(t.rotationDeg.y)},${String(t.rotationDeg.z)}|${String(t.scale.x)},${String(t.scale.y)},${String(t.scale.z)}`
    : '';
  return `${cloud.colorHex ?? ''}|${String(clampOpacity(cloud.opacity))}|${tk}`;
}

function applyTransform(group: Group, transform: ScanTransform | undefined): void {
  if (!transform) {
    group.position.set(0, 0, 0);
    group.rotation.set(0, 0, 0);
    group.scale.set(1, 1, 1);
    return;
  }
  group.position.set(transform.positionMm.x, transform.positionMm.y, transform.positionMm.z);
  group.rotation.set(
    MathUtils.degToRad(transform.rotationDeg.x),
    MathUtils.degToRad(transform.rotationDeg.y),
    MathUtils.degToRad(transform.rotationDeg.z),
  );
  group.scale.set(transform.scale.x, transform.scale.y, transform.scale.z);
}

const BOX_EDGE_PAIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 3],
  [3, 2],
  [2, 0],
  [4, 5],
  [5, 7],
  [7, 6],
  [6, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function buildPointsObject(
  positions: Float32Array,
  colors: Uint8Array | undefined,
  sizePx: number,
  fallbackHex: number,
  tintHex: string | undefined,
  opacity: number,
): Points | null {
  if (positions.length < 3) return null;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  let hasVertexColors = false;
  if (!tintHex && colors && colors.length === positions.length) {
    const normalized = new Float32Array(colors.length);
    for (let i = 0; i < colors.length; i += 1) {
      normalized[i] = (colors[i] ?? 200) / 255;
    }
    geom.setAttribute('color', new Float32BufferAttribute(normalized, 3));
    hasVertexColors = true;
  }
  const transparent = opacity < 0.999;
  const mat = new PointsMaterial({
    size: sizePx,
    sizeAttenuation: false,
    color: hasVertexColors ? 0xffffff : parseColorHex(tintHex, fallbackHex),
    vertexColors: hasVertexColors,
    transparent,
    opacity,
    depthWrite: !transparent,
  });
  return new Points(geom, mat);
}

function buildCropBoxLines(box: ScanCropBoxMm): LineSegments {
  const xs = [box.minX, box.maxX];
  const ys = [box.minY, box.maxY];
  const zs = [box.minZ, box.maxZ];
  const corners: [number, number, number][] = [];
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        corners.push([x, y, z]);
      }
    }
  }
  const verts: number[] = [];
  for (const [a, b] of BOX_EDGE_PAIRS) {
    const ca = corners[a];
    const cb = corners[b];
    if (!ca || !cb) continue;
    verts.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2]);
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(verts, 3));
  const mat = new LineDashedMaterial({
    color: 0x2ec4c6,
    dashSize: 4,
    gapSize: 3,
    transparent: true,
    opacity: 0.9,
  });
  const lines = new LineSegments(geom, mat);
  lines.computeLineDistances();
  return lines;
}

function buildSliceVisuals(group: Group, slice: WorldScanSectionSlice): void {
  const b = slice.boundsMm;
  const cx = (b.minX + b.maxX) * 0.5;
  const cy = (b.minY + b.maxY) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;
  const dx = Math.max(20, (b.maxX - b.minX) * 1.25);
  const dy = Math.max(20, (b.maxY - b.minY) * 1.25);
  const dz = Math.max(20, (b.maxZ - b.minZ) * 1.25);
  const planeGeom = new PlaneGeometry(
    slice.plane === 'YZ' ? dy : dx,
    slice.plane === 'XY' ? dy : dz,
  );
  const planeMat = new MeshBasicMaterial({
    color: 0xff8a3d,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: DoubleSide,
  });
  const planeMesh = new Mesh(planeGeom, planeMat);
  if (slice.plane === 'XY') {
    planeMesh.position.set(cx, cy, slice.offsetMm);
  } else if (slice.plane === 'XZ') {
    planeMesh.rotation.x = Math.PI * 0.5;
    planeMesh.position.set(cx, slice.offsetMm, cz);
  } else {
    planeMesh.rotation.y = Math.PI * 0.5;
    planeMesh.position.set(slice.offsetMm, cy, cz);
  }
  group.add(planeMesh);

  for (const pts of slice.loops) {
    if (pts.length < 2) continue;
    const flat: number[] = [];
    for (const p of pts) {
      flat.push(p.x, p.y, p.z);
    }
    const loopGeom = new BufferGeometry();
    loopGeom.setAttribute('position', new Float32BufferAttribute(flat, 3));
    const loopMat = new LineBasicMaterial({ color: 0x2ec4c6, depthTest: false });
    const loop = new LineLoop(loopGeom, loopMat);
    loop.renderOrder = 3;
    group.add(loop);
  }
}

function buildReconstructedMesh(
  meshData: WorldScanMesh,
  colorHex: string | undefined,
  opacity: number,
): Mesh | null {
  if (meshData.positions.length < 9 || meshData.indices.length < 3) return null;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(meshData.positions, 3));
  geom.setIndex(new Uint32BufferAttribute(meshData.indices, 1));
  if (meshData.normals && meshData.normals.length === meshData.positions.length) {
    geom.setAttribute('normal', new BufferAttribute(meshData.normals, 3));
  } else {
    geom.computeVertexNormals();
  }
  const transparent = opacity < 0.999;
  const mat = new MeshStandardMaterial({
    color: parseColorHex(colorHex, 0xb6bec6),
    roughness: 0.52,
    metalness: 0.18,
    side: DoubleSide,
    transparent,
    opacity,
    depthWrite: !transparent,
  });
  return new Mesh(geom, mat);
}

function populateCloudGroup(group: Group, cloud: WorldScanCloud): void {
  group.visible = cloud.visible;
  applyTransform(group, cloud.transform);
  if (!cloud.visible) return;
  const opacity = clampOpacity(cloud.opacity);
  const pts = buildPointsObject(
    cloud.positions,
    cloud.colors,
    cloud.pointSizePx ?? 2.4,
    0xc7d0d9,
    cloud.colorHex,
    opacity,
  );
  if (pts) group.add(pts);
  if (cloud.trimmedPositions && cloud.trimmedPositions.length >= 3) {
    const trimmed = buildPointsObject(
      cloud.trimmedPositions,
      undefined,
      cloud.pointSizePx ?? 2.4,
      0xff8a3d,
      undefined,
      1,
    );
    if (trimmed) group.add(trimmed);
  }
  if (cloud.cropBox) group.add(buildCropBoxLines(cloud.cropBox));
  if (cloud.reconstructedMesh) {
    const mesh = buildReconstructedMesh(cloud.reconstructedMesh, cloud.colorHex, opacity);
    if (mesh) group.add(mesh);
  }
  if (cloud.sectionSlice) buildSliceVisuals(group, cloud.sectionSlice);
}

function clearGroup(group: Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject(child);
  }
}

/**
 * Retained Three.js layer for Scan Mode point clouds, crop boxes, section slices, and
 * reconstructed meshes. Updates in place by `(id, revision, visualKey)` and disposes GPU buffers on removal.
 */
export function createRetainedPoints(group: Object3D): RetainedPoints {
  const entries = new Map<string, PointEntry>();
  return {
    update: (clouds) => {
      let created = 0;
      let removed = 0;
      let updated = 0;
      const wanted = new Set(clouds.map((c) => c.id));
      for (const [id, entry] of [...entries.entries()]) {
        if (!wanted.has(id)) {
          group.remove(entry.group);
          disposeObject(entry.group);
          entries.delete(id);
          removed += 1;
        }
      }
      for (const cloud of clouds) {
        const visualKey = buildVisualKey(cloud);
        const existing = entries.get(cloud.id);
        if (!existing) {
          const child = new Group();
          child.name = `world-scan-${cloud.id}`;
          populateCloudGroup(child, cloud);
          group.add(child);
          entries.set(cloud.id, { revision: cloud.revision, visualKey, group: child });
          created += 1;
        } else if (
          existing.revision !== cloud.revision ||
          existing.visualKey !== visualKey ||
          existing.group.visible !== cloud.visible
        ) {
          clearGroup(existing.group);
          populateCloudGroup(existing.group, cloud);
          existing.revision = cloud.revision;
          existing.visualKey = visualKey;
          updated += 1;
        }
      }
      return { created, removed, updated };
    },
    dispose: () => {
      for (const entry of entries.values()) {
        group.remove(entry.group);
        disposeObject(entry.group);
      }
      entries.clear();
    },
  };
}
