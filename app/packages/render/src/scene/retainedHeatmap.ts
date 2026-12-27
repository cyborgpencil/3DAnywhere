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
  ShaderMaterial,
  Uint32BufferAttribute,
} from 'three';
import type { WorldScanMesh } from '@3da/core';

const ZEBRA_VERT = `
varying vec3 vViewPos;
varying vec3 vViewNormal;
void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mvPos.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const ZEBRA_FRAG = `
uniform float uStripeCount;
uniform float uAngleRad;
varying vec3 vViewPos;
varying vec3 vViewNormal;
void main() {
  vec3 vDir = normalize(-vViewPos);
  vec3 nDir = normalize(gl_FrontFacing ? vViewNormal : -vViewNormal);
  vec3 r = reflect(-vDir, nDir);
  float ca = cos(uAngleRad);
  float sa = sin(uAngleRad);
  float proj = r.x * ca + r.y * sa;
  float band = sin(uStripeCount * 3.14159265 * proj);
  float shade = smoothstep(-0.18, 0.18, band);
  vec3 col = mix(vec3(0.08, 0.10, 0.12), vec3(0.95, 0.97, 0.99), shade);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Short hash fingerprint for retained diffing of vertex-colored heatmaps, zebra shader & clip planes. */
export function heatmapFingerprint(hm: WorldScanMesh | null | undefined): string {
  if (!hm) return '';
  const hasColors = Boolean(hm.vertexColors && hm.vertexColors.length > 0);
  const hasZebra = Boolean(hm.zebraShader);
  if (!hasColors && !hasZebra) return '';
  let acc = 0;
  if (hm.vertexColors && hm.vertexColors.length > 0) {
    const c = hm.vertexColors;
    const step = Math.max(1, Math.floor(c.length / 12));
    for (let i = 0; i < c.length; i += step) {
      acc = (acc * 31 + Math.round((c[i] ?? 0) * 255)) | 0;
    }
  }
  const zb = hm.zebraShader
    ? `z:${String(hm.zebraShader.stripeCount)}:${String(hm.zebraShader.angleDeg)}`
    : '';
  const cp = hm.clipPlane
    ? `${hm.clipPlane.axis}:${String(hm.clipPlane.offsetMm)}:${hm.clipPlane.flip ? '1' : '0'}`
    : '';
  return `${String(hm.indices.length)}:${String(acc)}:${zb}:${cp}`;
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

/** Builds a vertex-colored heatmap or WebGL zebra-stripe reflection shader overlay mesh with optional section clipping. */
export function buildHeatmapOverlayMesh(meshData: WorldScanMesh): Group | null {
  const hasZebra = Boolean(meshData.zebraShader);
  const hasColors = Boolean(meshData.vertexColors && meshData.vertexColors.length > 0);
  if ((!hasZebra && !hasColors) || meshData.positions.length < 9) return null;
  const drawIndices = filterIndicesByClipPlane(meshData);
  const g = new Group();
  g.name = 'scan-heatmap-group';
  if (drawIndices.length >= 3) {
    const geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(meshData.positions, 3));
    if (!hasZebra && meshData.vertexColors) {
      geom.setAttribute('color', new Float32BufferAttribute(meshData.vertexColors, 3));
    }
    geom.setIndex(new Uint32BufferAttribute(drawIndices, 1));
    if (meshData.normals && meshData.normals.length === meshData.positions.length) {
      geom.setAttribute('normal', new BufferAttribute(meshData.normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    const material =
      hasZebra && meshData.zebraShader
        ? new ShaderMaterial({
            uniforms: {
              uStripeCount: { value: Math.max(2, meshData.zebraShader.stripeCount) },
              uAngleRad: { value: (meshData.zebraShader.angleDeg * Math.PI) / 180 },
            },
            vertexShader: ZEBRA_VERT,
            fragmentShader: ZEBRA_FRAG,
            side: DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          })
        : new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.65,
            metalness: 0.05,
            side: DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
    const mesh = new Mesh(geom, material);
    mesh.name = hasZebra ? 'scan-zebra-overlay' : 'scan-heatmap-overlay';
    mesh.renderOrder = 3;
    g.add(mesh);
  }
  const quad = buildClipPlaneIndicator(meshData);
  if (quad) g.add(quad);
  return g;
}
