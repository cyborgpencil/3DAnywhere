import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
  type Object3D,
} from 'three';
import type { Vec3 } from '@3da/core';
import { disposeObject } from './disposeObject';

export type WorldImageQuad = {
  readonly id: string;
  readonly sourceKey: string;
  readonly bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement | null;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly originMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly rotationDeg: number;
  readonly opacity: number;
  readonly locked?: boolean | undefined;
  readonly preview?: boolean | undefined;
};

export type RetainedImagesStats = {
  readonly created: number;
  readonly removed: number;
  readonly updated: number;
};

export type RetainedImages = {
  readonly update: (images: readonly WorldImageQuad[]) => RetainedImagesStats;
  readonly dispose: () => void;
};

type ImageEntry = {
  readonly sourceKey: string;
  readonly group: Group;
  readonly mesh: Mesh;
  readonly border: LineLoop;
  readonly material: MeshBasicMaterial;
  readonly borderMaterial: LineBasicMaterial;
  readonly texture: Texture | null;
};

function createBorderGeometry(): BufferGeometry {
  const geom = new BufferGeometry();
  geom.setAttribute(
    'position',
    new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  );
  return geom;
}

function applyQuadPose(entry: ImageEntry, quad: WorldImageQuad): void {
  const n = new Vector3(quad.normal.x, quad.normal.y, quad.normal.z);
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  else n.normalize();

  const xRaw = new Vector3(quad.xAxis.x, quad.xAxis.y, quad.xAxis.z);
  xRaw.addScaledVector(n, -xRaw.dot(n));
  if (xRaw.lengthSq() < 1e-8) {
    xRaw.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0);
    xRaw.addScaledVector(n, -xRaw.dot(n));
  }
  xRaw.normalize();

  const rad = (quad.rotationDeg * Math.PI) / 180;
  if (Math.abs(rad) > 1e-9) {
    xRaw.applyAxisAngle(n, rad).normalize();
  }
  const y = new Vector3().crossVectors(n, xRaw).normalize();

  const basis = new Matrix4().makeBasis(xRaw, y, n);
  entry.group.position.set(quad.originMm.x, quad.originMm.y, quad.originMm.z);
  entry.group.quaternion.setFromRotationMatrix(basis);
  entry.group.scale.set(Math.max(1e-3, quad.widthMm), Math.max(1e-3, quad.heightMm), 1);
}

function disposeEntry(entry: ImageEntry, parent: Object3D): void {
  parent.remove(entry.group);
  disposeObject(entry.group);
  entry.texture?.dispose();
}

function buildEntry(quad: WorldImageQuad): ImageEntry {
  const group = new Group();
  group.name = `world-image-${quad.id}`;
  let texture: Texture | null = null;
  if (quad.bitmap) {
    texture = new Texture(quad.bitmap);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
  }
  const material = new MeshBasicMaterial({
    map: texture,
    color: texture ? 0xffffff : 0x323a42,
    transparent: true,
    opacity: quad.opacity,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = 1;

  const borderMaterial = new LineBasicMaterial({
    color: quad.locked ? 0xff8a3d : 0x8b939b,
    transparent: true,
    opacity: Math.min(0.85, Math.max(0.25, quad.opacity)),
    depthWrite: false,
  });
  const border = new LineLoop(createBorderGeometry(), borderMaterial);
  border.renderOrder = 1;

  group.add(mesh);
  group.add(border);
  const entry: ImageEntry = {
    sourceKey: quad.sourceKey,
    group,
    mesh,
    border,
    material,
    borderMaterial,
    texture,
  };
  applyQuadPose(entry, quad);
  return entry;
}

/**
 * Retained Three.js layer for document reference images: keeps Textures/Geometries across
 * camera/opacity/pose updates and disposes GPU resources immediately when removed.
 */
export function createRetainedImages(group: Object3D): RetainedImages {
  const entries = new Map<string, ImageEntry>();
  return {
    update: (images) => {
      let created = 0;
      let removed = 0;
      let updated = 0;
      const wanted = new Set(images.map((item) => item.id));
      for (const [id, entry] of [...entries.entries()]) {
        if (!wanted.has(id)) {
          disposeEntry(entry, group);
          entries.delete(id);
          removed += 1;
        }
      }
      for (const quad of images) {
        const current = entries.get(quad.id);
        if (current && current.sourceKey === quad.sourceKey) {
          current.material.opacity = quad.opacity;
          current.borderMaterial.color.setHex(quad.locked ? 0xff8a3d : 0x8b939b);
          current.borderMaterial.opacity = Math.min(0.85, Math.max(0.25, quad.opacity));
          applyQuadPose(current, quad);
          updated += 1;
          continue;
        }
        if (current) {
          disposeEntry(current, group);
          entries.delete(quad.id);
          removed += 1;
        }
        const next = buildEntry(quad);
        entries.set(quad.id, next);
        group.add(next.group);
        created += 1;
      }
      return { created, removed, updated };
    },
    dispose: () => {
      for (const entry of entries.values()) {
        disposeEntry(entry, group);
      }
      entries.clear();
    },
  };
}
