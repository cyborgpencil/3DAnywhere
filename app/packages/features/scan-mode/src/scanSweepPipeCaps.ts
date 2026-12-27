import type { Vec3, Vec3Mm } from '@3da/core';
import type { RmfFrame } from './scanSweepPipe';

const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale3 = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });

export function pushRingVertices(
  posArr: number[],
  frame: RmfFrame,
  profile: readonly { readonly x: number; readonly y: number }[],
): void {
  for (const pt of profile) {
    const world = add3(
      frame.origin,
      add3(scale3(frame.normal, pt.x), scale3(frame.binormal, pt.y)),
    );
    posArr.push(world.x, world.y, world.z);
  }
}

export function appendHollowPipeWall(
  posArr: number[],
  idxArr: number[],
  frames: readonly RmfFrame[],
  unitCircle: readonly { readonly x: number; readonly y: number }[],
  innerR: number,
  segs: number,
): void {
  const ringCount = frames.length;
  const innerBase = ringCount * segs;
  const innerProfile = unitCircle.map((p) => ({ x: p.x * innerR, y: p.y * innerR }));
  for (const f of frames) pushRingVertices(posArr, f, innerProfile);
  for (let i = 0; i < ringCount - 1; i += 1) {
    const b0 = innerBase + i * segs;
    const b1 = innerBase + (i + 1) * segs;
    for (let j = 0; j < segs; j += 1) {
      const jn = (j + 1) % segs;
      idxArr.push(b0 + j, b1 + jn, b0 + jn, b0 + j, b1 + j, b1 + jn);
    }
  }
  const lastOuter = (ringCount - 1) * segs;
  const lastInner = innerBase + (ringCount - 1) * segs;
  for (let j = 0; j < segs; j += 1) {
    const jn = (j + 1) % segs;
    idxArr.push(j, innerBase + jn, jn, j, innerBase + j, innerBase + jn);
    idxArr.push(
      lastOuter + j,
      lastOuter + jn,
      lastInner + jn,
      lastOuter + j,
      lastInner + jn,
      lastInner + j,
    );
  }
}

export function appendSolidPipeCaps(
  posArr: number[],
  idxArr: number[],
  frames: readonly RmfFrame[],
  fallbackPt: Vec3Mm,
  segs: number,
): void {
  const ringCount = frames.length;
  const startCenter = posArr.length / 3;
  const f0 = frames[0] ?? {
    origin: fallbackPt,
    tangent: { x: 0, y: 0, z: 1 },
    normal: { x: 1, y: 0, z: 0 },
    binormal: { x: 0, y: 1, z: 0 },
  };
  posArr.push(f0.origin.x, f0.origin.y, f0.origin.z);
  const endCenter = posArr.length / 3;
  const fEnd = frames[ringCount - 1] ?? f0;
  posArr.push(fEnd.origin.x, fEnd.origin.y, fEnd.origin.z);
  const lastRing = (ringCount - 1) * segs;
  for (let j = 0; j < segs; j += 1) {
    const jn = (j + 1) % segs;
    idxArr.push(startCenter, jn, j);
    idxArr.push(endCenter, lastRing + j, lastRing + jn);
  }
}
