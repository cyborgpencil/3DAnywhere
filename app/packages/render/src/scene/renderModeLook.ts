import type { BodyStyle, RenderFinishId, RenderLookSpec } from '@3da/core';
import {
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  ShadowMaterial,
  SRGBColorSpace,
  type LineSegments,
  type Material,
  type Object3D,
} from 'three';
import type { FaceHighlightUniforms } from './faceHighlightShader';
import { applySolidMaterialStyle } from './worldLook';

export type RenderAabb = {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
};

export type RenderFinishProfile = {
  readonly colorHex: number;
  readonly rgb: readonly [number, number, number];
  readonly roughness: number;
  readonly metalness: number;
  readonly textureKind: 'none' | 'wood' | 'brushed';
  readonly edgeOpacity: number;
};

export const RENDER_FINISH_PROFILES: Readonly<Record<RenderFinishId, RenderFinishProfile>> = {
  scene: {
    colorHex: 0xc8ced4,
    rgb: [200, 206, 212],
    roughness: 0.6,
    metalness: 0,
    textureKind: 'none',
    edgeOpacity: 0.75,
  },
  hardwood: {
    colorHex: 0xc89a67,
    rgb: [200, 154, 103],
    roughness: 0.62,
    metalness: 0.02,
    textureKind: 'wood',
    edgeOpacity: 0.16,
  },
  walnut: {
    colorHex: 0x6f4a2e,
    rgb: [111, 74, 46],
    roughness: 0.56,
    metalness: 0.03,
    textureKind: 'wood',
    edgeOpacity: 0.14,
  },
  maple: {
    colorHex: 0xe0c497,
    rgb: [224, 196, 151],
    roughness: 0.65,
    metalness: 0.01,
    textureKind: 'wood',
    edgeOpacity: 0.18,
  },
  'brushed-aluminium': {
    colorHex: 0xcad1d8,
    rgb: [202, 209, 216],
    roughness: 0.34,
    metalness: 0.78,
    textureKind: 'brushed',
    edgeOpacity: 0.22,
  },
  steel: {
    colorHex: 0x8f98a2,
    rgb: [143, 152, 162],
    roughness: 0.28,
    metalness: 0.86,
    textureKind: 'brushed',
    edgeOpacity: 0.2,
  },
  'matte-plastic': {
    colorHex: 0x9aa4ae,
    rgb: [154, 164, 174],
    roughness: 0.82,
    metalness: 0,
    textureKind: 'none',
    edgeOpacity: 0.25,
  },
  clay: {
    colorHex: 0xd9cfc1,
    rgb: [217, 207, 193],
    roughness: 0.92,
    metalness: 0,
    textureKind: 'none',
    edgeOpacity: 0.12,
  },
};

export function resolveRenderFinishProfile(finish: RenderFinishId): RenderFinishProfile {
  return RENDER_FINISH_PROFILES[finish];
}

/** Converts horizontal azimuth (deg) and elevation above XY (deg) to a unit light vector (+Z up, -Y front). */
export function computeSphericalLightDir(
  azimuthDeg: number,
  elevationDeg: number,
): { readonly x: number; readonly y: number; readonly z: number } {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (Math.max(5, Math.min(85, elevationDeg)) * Math.PI) / 180;
  const cosEl = Math.cos(el);
  return {
    x: cosEl * Math.sin(az),
    y: -cosEl * Math.cos(az),
    z: Math.sin(el),
  };
}

/** Stable string key for diffing Render Mode look changes without rebuilding geometry. */
export function renderLookSignature(look: RenderLookSpec | null | undefined): string {
  if (!look || !look.active) return 'off';
  return [
    look.presetId,
    look.keyAzimuthDeg.toFixed(1),
    look.keyElevationDeg.toFixed(1),
    look.keyIntensity.toFixed(2),
    look.ambientFill.toFixed(2),
    look.softShadows ? 's1' : 's0',
    look.creviceAo ? 'a1' : 'a0',
    look.creviceStrength.toFixed(2),
    look.finish,
    look.slopeContrast ? 'sl1' : 'sl0',
    look.woodGrain ? 'wg1' : 'wg0',
    look.cleanView ? 'cv1' : 'cv0',
    look.hideGrid ? 'hg1' : 'hg0',
  ].join('|');
}

/** Separate key for lighting-rig rebuilds (excludes heightfield-only or UI flags). */
export function renderRigSignature(look: RenderLookSpec | null | undefined): string {
  if (!look || !look.active) return 'off';
  return [
    look.keyAzimuthDeg.toFixed(1),
    look.keyElevationDeg.toFixed(1),
    look.keyIntensity.toFixed(2),
    look.ambientFill.toFixed(2),
    look.softShadows ? 's1' : 's0',
  ].join('|');
}

let cachedWoodTexture: CanvasTexture | null = null;
let cachedBrushedTexture: CanvasTexture | null = null;

function createWoodGrainTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedWoodTexture) return cachedWoodTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(256, 256);
    const data = img.data;
    for (let y = 0; y < 256; y += 1) {
      for (let x = 0; x < 256; x += 1) {
        const warp = Math.sin((x / 256) * Math.PI * 2) * 3.2 + Math.sin(x * 0.08) * 1.4;
        const ring = Math.sin((y + warp) * 0.42) * 0.5 + Math.sin((y + warp) * 1.15) * 0.25;
        const fine = Math.sin(y * 3.1 + x * 0.04) * 0.1;
        const v = Math.max(185, Math.min(255, Math.round(234 + (ring + fine) * 24)));
        const idx = (y * 256 + x) * 4;
        data[idx] = v;
        data[idx + 1] = Math.round(v * 0.96);
        data[idx + 2] = Math.round(v * 0.9);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  cachedWoodTexture = tex;
  return tex;
}

function createBrushedMetalTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedBrushedTexture) return cachedBrushedTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(128, 128);
    const data = img.data;
    for (let y = 0; y < 128; y += 1) {
      const rowNoise = Math.sin(y * 12.9898) * 43758.5453;
      const frac = rowNoise - Math.floor(rowNoise);
      const streak = Math.round(224 + frac * 30);
      for (let x = 0; x < 128; x += 1) {
        const mod = Math.round(Math.sin(x * 0.19 + y * 0.7) * 5);
        const v = Math.max(200, Math.min(255, streak + mod));
        const idx = (y * 128 + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  cachedBrushedTexture = tex;
  return tex;
}

/** Re-uploads cached Render Mode procedural textures after a WebGL context restore. */
export function refreshRenderModeTextures(): void {
  if (cachedWoodTexture) cachedWoodTexture.needsUpdate = true;
  if (cachedBrushedTexture) cachedBrushedTexture.needsUpdate = true;
}

/** Adds dedicated raking-key, configurable fill, rim, and shadow-receiving ground plane for Render Mode. */
export function addRenderModeRig(rig: Object3D, bounds: RenderAabb, look: RenderLookSpec): void {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const span = Math.max(
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ - bounds.minZ,
    40,
  );
  const dist = Math.max(span * 2.2, 120);
  const fillScale = Math.max(0, Math.min(1, look.ambientFill));

  const hemi = new HemisphereLight(0xeef3f8, 0x1c2026, 0.12 + fillScale * 1.18);
  rig.add(hemi);

  const keyDir = computeSphericalLightDir(look.keyAzimuthDeg, look.keyElevationDeg);
  const key = new DirectionalLight(0xfff5e8, Math.max(0.2, look.keyIntensity));
  key.position.set(cx + keyDir.x * dist, cy + keyDir.y * dist, cz + keyDir.z * dist);
  key.target.position.set(cx, cy, cz);
  if (look.softShadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const pad = span * 0.72;
    key.shadow.camera.left = -pad;
    key.shadow.camera.right = pad;
    key.shadow.camera.top = pad;
    key.shadow.camera.bottom = -pad;
    key.shadow.camera.near = Math.max(1, dist * 0.15);
    key.shadow.camera.far = dist * 2.6;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = Math.max(0.02, span * 0.00045);
    key.shadow.radius = 2.5;
  }
  rig.add(key.target);
  rig.add(key);

  const fillDir = computeSphericalLightDir(
    look.keyAzimuthDeg + 150,
    Math.max(24, look.keyElevationDeg + 16),
  );
  const fill = new DirectionalLight(0xc2d2e4, 0.08 + fillScale * 0.85);
  fill.position.set(cx + fillDir.x * dist, cy + fillDir.y * dist, cz + fillDir.z * dist);
  rig.add(fill);

  const rimDir = computeSphericalLightDir(look.keyAzimuthDeg + 205, 32);
  const rim = new DirectionalLight(0xf6efe6, 0.25 + (1 - fillScale) * 0.2);
  rim.position.set(cx + rimDir.x * dist, cy + rimDir.y * dist, cz + rimDir.z * dist);
  rig.add(rim);

  if (look.softShadows) {
    const planeSize = span * 3.2;
    const catcher = new Mesh(
      new PlaneGeometry(planeSize, planeSize),
      new ShadowMaterial({ opacity: 0.34, color: new Color(0x090b0d), depthWrite: false }),
    );
    catcher.name = 'render-shadow-catcher';
    catcher.position.set(cx, cy, bounds.minZ - 0.05);
    catcher.receiveShadow = true;
    catcher.renderOrder = 1;
    rig.add(catcher);
  }
}

/**
 * Non-destructively applies Render Mode finish/shadow/edge look to a solid body in place,
 * or restores its exact standard style when Render Mode is inactive.
 */
export function applyRenderFinishToSolid(args: {
  readonly mesh: Mesh;
  readonly material: Material;
  readonly featureEdges: LineSegments | null;
  readonly solidStyle: BodyStyle | undefined;
  readonly uniforms: FaceHighlightUniforms;
  readonly look: RenderLookSpec | null | undefined;
}): void {
  const { mesh, material, featureEdges, solidStyle, uniforms, look } = args;
  const active = Boolean(look?.active);
  const useShadows = Boolean(active && look?.softShadows);
  mesh.castShadow = useShadows;
  mesh.receiveShadow = useShadows;

  if (!active || !look) {
    if (material instanceof MeshStandardMaterial && material.map !== null) {
      material.map = null;
      material.needsUpdate = true;
    }
    applySolidMaterialStyle(material, solidStyle);
    if (featureEdges) featureEdges.visible = true;
    return;
  }

  if (look.finish === 'scene') {
    if (material instanceof MeshStandardMaterial && material.map !== null) {
      material.map = null;
      material.needsUpdate = true;
    }
    applySolidMaterialStyle(material, solidStyle);
    if (featureEdges) featureEdges.visible = !look.cleanView;
    return;
  }

  const profile = resolveRenderFinishProfile(look.finish);
  uniforms.uBaseColor.value.setHex(profile.colorHex);
  uniforms.uBodyMode.value = 0;
  uniforms.uSelectedFaceCount.value = 0;
  uniforms.uHoveredFaceId.value = -1;

  if (material instanceof MeshStandardMaterial) {
    material.roughness = profile.roughness;
    material.metalness = profile.metalness;
    const nextMap =
      profile.textureKind === 'wood' && look.woodGrain
        ? createWoodGrainTexture()
        : profile.textureKind === 'brushed'
          ? createBrushedMetalTexture()
          : null;
    if (material.map !== nextMap) {
      material.map = nextMap;
      material.needsUpdate = true;
    }
  }
  if (featureEdges) {
    featureEdges.visible = false;
  }
}
