import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Uint32BufferAttribute,
} from 'three';
import type { WorldScanMesh } from '@3da/core';

/** Short hash fingerprint for retained diffing of vertex-colored heatmaps + clip planes. */
export function heatmapFingerprint(hm: WorldScanMesh | null | undefined): string {
  if (!hm?.vertexColors || hm.vertexColors.length === 0) return '';
  const c = hm.vertexColors;
  const step = Math.max(1, Math.floor(c.length / 12));
  let acc = 0;
  for (let i = 0; i < c.length; i += step) {
    acc = (acc * 31 + Math.round((c[i] ?? 0) * 255)) | 0;
  }
  const cp = hm.clipPlane
    ? `${hm.clipPlane.axis}:${String(hm.clipPlane.offsetMm)}:${hm.clipPlane.flip ? '1' : '0'}`
    : '';
  return `${String(hm.indices.length)}:${String(acc)}:${cp}`;
}

function filterIndicesByClipPlane(meshData: WorldScanMesh): Uint32Array {
  const clip = meshData.clipPlane;
  if (!clip) return meshData.indices;
  const { positions, indices } = meshData;
  const axisOff = clip.axis === 'X' ? 0 : clip.axis === 'Y' ? 1 : 2;
  const sign = clip.flip ? -1 : 1;
  const kept: number[] = [];
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3] ?? 0;
    const i1 = indices[t * 3 + 1] ?? 0;
    const i2 = indices[t * 3 + 2] ?? 0;
    const avg =
      ((positions[i0 * 3 + axisOff] ?? 0) +
        (positions[i1 * 3 + axisOff] ?? 0) +
        (positions[i2 * 3 + axisOff] ?? 0)) /
      3;
    if ((avg - clip.offsetMm) * sign > 0) continue;
    kept.push(i0, i1, i2);
  }
  return new Uint32Array(kept);
}

function buildClipPlaneIndicator(meshData: WorldScanMesh): Mesh | null {
  const clip = meshData.clipPlane;
  if (!clip) return null;
  const pos = meshData.positions;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < pos.length; i += 3) {
    minX = Math.min(minX, pos[i] ?? 0);
    maxX = Math.max(maxX, pos[i] ?? 0);
    minY = Math.min(minY, pos[i + 1] ?? 0);
    maxY = Math.max(maxY, pos[i + 1] ?? 0);
    minZ = Math.min(minZ, pos[i + 2] ?? 0);
    maxZ = Math.max(maxZ, pos[i + 2] ?? 0);
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const w = Math.max(20, (clip.axis === 'X' ? maxY - minY : maxX - minX) * 1.3);
  const h = Math.max(20, (clip.axis === 'Z' ? maxY - minY : maxZ - minZ) * 1.3);
  const quad = new Mesh(
    new PlaneGeometry(w, h),
    new MeshBasicMaterial({
      color: 0x2ec4c6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  quad.name = 'scan-heatmap-clip-plane';
  if (clip.axis === 'Z') {
    quad.position.set(cx, cy, clip.offsetMm);
  } else if (clip.axis === 'Y') {
    quad.rotation.x = Math.PI * 0.5;
    quad.position.set(cx, clip.offsetMm, cz);
  } else {
    quad.rotation.y = Math.PI * 0.5;
    quad.position.set(clip.offsetMm, cy, cz);
  }
  return quad;
}

/** Builds a vertex-colored heatmap overlay mesh with optional centroid-based section clipping. */
export function buildHeatmapOverlayMesh(meshData: WorldScanMesh): Group | null {
  if (!meshData.vertexColors || meshData.positions.length < 9) return null;
  const drawIndices = filterIndicesByClipPlane(meshData);
  const g = new Group();
  g.name = 'scan-heatmap-group';
  if (drawIndices.length >= 3) {
    const geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(meshData.positions, 3));
    geom.setAttribute('color', new Float32BufferAttribute(meshData.vertexColors, 3));
    geom.setIndex(new Uint32BufferAttribute(drawIndices, 1));
    if (meshData.normals && meshData.normals.length === meshData.positions.length) {
      geom.setAttribute('normal', new BufferAttribute(meshData.normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    const mesh = new Mesh(
      geom,
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.65,
        metalness: 0.05,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    mesh.name = 'scan-heatmap-overlay';
    mesh.renderOrder = 3;
    g.add(mesh);
  }
  const quad = buildClipPlaneIndicator(meshData);
  if (quad) g.add(quad);
  return g;
}
