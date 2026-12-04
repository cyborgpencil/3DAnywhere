import type { CameraState, Vec3 } from '@3da/core';
import {
  CUBE_FACE_CHAMFER,
  CUBE_FACE_VISIBLE_DOT,
  CUBE_SVG_CENTER,
  CUBE_SVG_SCALE,
  cameraRotationBasis,
  type CubeRotationBasis,
} from './cubeProjection';

const K = 1 - CUBE_FACE_CHAMFER;

export type ChamferFacet = {
  readonly key: string;
  readonly points: string;
  readonly fill: string;
};

type Axis = 'x' | 'y' | 'z';
const AXES: readonly Axis[] = ['x', 'y', 'z'];
const SIGNS = [-1, 1] as const;
const DARK = [0x35, 0x3b, 0x41] as const;
const LIT = [0x66, 0x6e, 0x76] as const;

function vec(a: Axis, va: number, b: Axis, vb: number, c: Axis, vc: number): Vec3 {
  const v = { x: 0, y: 0, z: 0 };
  v[a] = va;
  v[b] = vb;
  v[c] = vc;
  return v;
}

function unit(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function toPoints(pts: readonly Vec3[], basis: CubeRotationBasis): string {
  return pts
    .map((p) => {
      const x = CUBE_SVG_CENTER + dot(p, basis.right) * CUBE_SVG_SCALE;
      const y = CUBE_SVG_CENTER - dot(p, basis.up) * CUBE_SVG_SCALE;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

/** Dim metal tone: dark unless the facet faces the key light (upper left, toward the viewer). */
function shade(normal: Vec3, basis: CubeRotationBasis): string {
  const { right, up, fromTarget } = basis;
  const light = unit({
    x: -0.35 * right.x + 0.75 * up.x + 0.55 * fromTarget.x,
    y: -0.35 * right.y + 0.75 * up.y + 0.55 * fromTarget.y,
    z: -0.35 * right.z + 0.75 * up.z + 0.55 * fromTarget.z,
  });
  const t = Math.max(0, Math.min(1, dot(normal, light))) ** 2;
  const hex = DARK.map((d, i) => Math.round(d + ((LIT[i] ?? d) - d) * t))
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  return `#${hex}`;
}

/** Visible edge chamfer strips and corner facets of the hard-surface view cube. */
export function projectCubeChamfers(camera: CameraState): readonly ChamferFacet[] {
  const basis = cameraRotationBasis(camera);
  const out: ChamferFacet[] = [];
  const add = (key: string, normal: Vec3, pts: readonly Vec3[]): void => {
    if (dot(normal, basis.fromTarget) <= CUBE_FACE_VISIBLE_DOT) return;
    out.push({ key, points: toPoints(pts, basis), fill: shade(normal, basis) });
  };
  for (const [i, a] of AXES.entries()) {
    const b = AXES[(i + 1) % 3] ?? 'x';
    const c = AXES[(i + 2) % 3] ?? 'x';
    for (const sb of SIGNS) {
      for (const sc of SIGNS) {
        add(`e-${a}${String(sb)}${String(sc)}`, unit(vec(a, 0, b, sb, c, sc)), [
          vec(a, -K, b, sb, c, sc * K),
          vec(a, K, b, sb, c, sc * K),
          vec(a, K, b, sb * K, c, sc),
          vec(a, -K, b, sb * K, c, sc),
        ]);
      }
    }
  }
  for (const sx of SIGNS) {
    for (const sy of SIGNS) {
      for (const sz of SIGNS) {
        add(`c${String(sx)}${String(sy)}${String(sz)}`, unit({ x: sx, y: sy, z: sz }), [
          { x: sx, y: sy * K, z: sz * K },
          { x: sx * K, y: sy, z: sz * K },
          { x: sx * K, y: sy * K, z: sz },
        ]);
      }
    }
  }
  return out;
}
