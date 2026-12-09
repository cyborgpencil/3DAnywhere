import type { CamFixturePresetId, CamStockBox, CamToolpathSegment, Vec3Mm } from '@3da/core';

export type CamKeepOutBox = {
  readonly id: string;
  readonly name: string;
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
};

export type CamFixtureCollision = {
  readonly segmentIndex: number;
  readonly fixtureId: string;
  readonly fixtureName: string;
  readonly kind: CamToolpathSegment['kind'];
};

export const SMW_PLATE_DIMENSIONS_MM = {
  widthX: 306,
  depthY: 222,
  heightZ: 17.8,
  holePitchMm: 19.05,
} as const;

export const HOBBY_MOD_VISE_DIMENSIONS_MM = {
  baseWidthX: 128,
  baseDepthY: 49.8,
  baseHeightZ: 12.65,
  jawWidthX: 95.5,
  jawDepthY: 59.2,
  jawHeightZ: 14.4,
  overallHeightZ: 27.05,
  parallelHeightZ: 25.4,
  maxGripAboveParallelMm: 4.57,
} as const;

/** Builds SMW fixture plate & Hobby Mod Vise keep-out bounding boxes relative to stock bounds. */
export function computeFixtureKeepOuts(
  preset: CamFixturePresetId,
  stock: CamStockBox,
): readonly CamKeepOutBox[] {
  if (preset === 'none') return [];
  const out: CamKeepOutBox[] = [];
  const cx = (stock.min.x + stock.max.x) / 2;
  const cy = (stock.min.y + stock.max.y) / 2;
  const hasVise = preset === 'hobby-mod-vise' || preset === 'smw-and-vise';
  const hasPlate = preset === 'smw-plate' || preset === 'smw-and-vise';
  const plateTopZ = hasVise
    ? stock.min.z - HOBBY_MOD_VISE_DIMENSIONS_MM.parallelHeightZ
    : stock.min.z;

  if (hasPlate) {
    const hw = SMW_PLATE_DIMENSIONS_MM.widthX / 2;
    const hd = SMW_PLATE_DIMENSIONS_MM.depthY / 2;
    out.push({
      id: 'fixture-smw-plate',
      name: 'SMW 1/4"-20 Fixture Plate',
      min: { x: cx - hw, y: cy - hd, z: plateTopZ - SMW_PLATE_DIMENSIONS_MM.heightZ },
      max: { x: cx + hw, y: cy + hd, z: plateTopZ },
    });
  }

  if (hasVise) {
    const jhw = HOBBY_MOD_VISE_DIMENSIONS_MM.jawWidthX / 2;
    const jawTopZ = plateTopZ + HOBBY_MOD_VISE_DIMENSIONS_MM.overallHeightZ;
    out.push(
      {
        id: 'fixture-vise-front-jaw',
        name: 'Hobby Mod Vise (Front Jaw)',
        min: {
          x: cx - jhw,
          y: stock.min.y - HOBBY_MOD_VISE_DIMENSIONS_MM.jawDepthY,
          z: plateTopZ,
        },
        max: { x: cx + jhw, y: stock.min.y, z: jawTopZ },
      },
      {
        id: 'fixture-vise-back-jaw',
        name: 'Hobby Mod Vise (Fixed Jaw)',
        min: { x: cx - jhw, y: stock.max.y, z: plateTopZ },
        max: {
          x: cx + jhw,
          y: stock.max.y + HOBBY_MOD_VISE_DIMENSIONS_MM.jawDepthY,
          z: jawTopZ,
        },
      },
    );
  }
  return out;
}

function segmentIntersectsAabb(
  a: Vec3Mm,
  b: Vec3Mm,
  boxMin: Vec3Mm,
  boxMax: Vec3Mm,
  toolRadiusMm: number,
): boolean {
  let tMin = 0;
  let tMax = 1;
  const axes: Array<readonly ['x' | 'y' | 'z', number]> = [
    ['x', toolRadiusMm],
    ['y', toolRadiusMm],
    ['z', 0],
  ];
  for (const [axis, pad] of axes) {
    const p0 = a[axis];
    const d = b[axis] - p0;
    const minB = boxMin[axis] - pad;
    const maxB = boxMax[axis] + pad;
    if (Math.abs(d) < 1e-9) {
      if (p0 < minB || p0 > maxB) return false;
      continue;
    }
    const inv = 1 / d;
    let t1 = (minB - p0) * inv;
    let t2 = (maxB - p0) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  return true;
}

/** Checks toolpath segments (radius-expanded in XY) against fixture keep-out boxes. */
export function checkToolpathFixtureCollisions(
  segments: readonly CamToolpathSegment[],
  keepOuts: readonly CamKeepOutBox[],
  toolRadiusMm = 0,
): readonly CamFixtureCollision[] {
  const hits: CamFixtureCollision[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg) continue;
    for (const box of keepOuts) {
      if (segmentIntersectsAabb(seg.start, seg.end, box.min, box.max, toolRadiusMm)) {
        hits.push({
          segmentIndex: i,
          fixtureId: box.id,
          fixtureName: box.name,
          kind: seg.kind,
        });
      }
    }
  }
  return hits;
}
