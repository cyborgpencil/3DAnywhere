import type { ParametricFeatureBuildSpec, Vec3, Vec3Mm } from '@3da/core';
import { pushTri, type GhostMeshAcc } from './parametricGhostSweep';

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-8 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 1 };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function appendFrustumRing(
  acc: GhostMeshAcc,
  topCenter: Vec3Mm,
  inward: Vec3,
  xAxis: Vec3,
  yAxis: Vec3,
  rTop: number,
  rBottom: number,
  depthMm: number,
): void {
  if (!(depthMm > 1e-4) || !(Math.max(rTop, rBottom) > 1e-4)) return;
  const segs = 14;
  const top: Vec3[] = [];
  const bot: Vec3[] = [];
  const botCenter: Vec3 = {
    x: topCenter.x + inward.x * depthMm,
    y: topCenter.y + inward.y * depthMm,
    z: topCenter.z + inward.z * depthMm,
  };
  for (let i = 0; i < segs; i += 1) {
    const a = (2 * Math.PI * i) / segs;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const dirX = xAxis.x * cx + yAxis.x * cy;
    const dirY = xAxis.y * cx + yAxis.y * cy;
    const dirZ = xAxis.z * cx + yAxis.z * cy;
    top.push({
      x: topCenter.x + dirX * rTop,
      y: topCenter.y + dirY * rTop,
      z: topCenter.z + dirZ * rTop,
    });
    bot.push({
      x: botCenter.x + dirX * rBottom,
      y: botCenter.y + dirY * rBottom,
      z: botCenter.z + dirZ * rBottom,
    });
  }
  for (let i = 0; i < segs; i += 1) {
    const j = (i + 1) % segs;
    const t0 = top[i];
    const t1 = top[j];
    const b0 = bot[i];
    const b1 = bot[j];
    if (t0 && t1 && b0 && b1) {
      pushTri(acc, t0, b0, b1, false);
      pushTri(acc, t0, b1, t1, false);
    }
    if (t0 && t1) pushTri(acc, topCenter, t0, t1, false);
    if (b0 && b1) pushTri(acc, botCenter, b1, b0, false);
  }
}

/** Appends preview cut frustums for a parametric `HoleFeature` onto `cutAcc`. */
export function appendParametricHoleFeature(
  acc: GhostMeshAcc,
  feat: ParametricFeatureBuildSpec,
): void {
  const hole = feat.hole;
  const fp = hole?.facePlane;
  if (!hole || !fp) return;
  const normal = norm3(fp.normal);
  const inward: Vec3 = { x: -normal.x, y: -normal.y, z: -normal.z };
  const xAxis = norm3(fp.xAxis);
  const yAxis = norm3(cross3(normal, xAxis));
  const totalDepth = Math.max(
    1,
    hole.depth === 'through' ? feat.distanceMm : hole.depth || feat.distanceMm,
  );
  const rBore = Math.max(0.25, hole.diameterMm * 0.5);
  for (const pt of hole.pointsMm) {
    const entry: Vec3Mm = {
      x: fp.originMm.x + xAxis.x * pt.x + yAxis.x * pt.y,
      y: fp.originMm.y + xAxis.y * pt.x + yAxis.y * pt.y,
      z: fp.originMm.z + xAxis.z * pt.x + yAxis.z * pt.y,
    };
    appendFrustumRing(acc, entry, inward, xAxis, yAxis, rBore, rBore, totalDepth);
    if (hole.holeType === 'counterbore' && hole.counterboreDiameterMm) {
      const rCb = hole.counterboreDiameterMm * 0.5;
      const dCb = Math.min(totalDepth, hole.counterboreDepthMm ?? 2);
      appendFrustumRing(acc, entry, inward, xAxis, yAxis, rCb, rCb, dCb);
    } else if (hole.holeType === 'countersink' && hole.countersinkDiameterMm) {
      const rCs = hole.countersinkDiameterMm * 0.5;
      const tanHalf = Math.tan(((hole.countersinkAngleDeg ?? 90) * Math.PI) / 360);
      const dCs = Math.min(totalDepth, (rCs - rBore) / Math.max(1e-4, tanHalf));
      appendFrustumRing(acc, entry, inward, xAxis, yAxis, rCs, rBore, dCs);
    } else if (hole.holeType === 'counterdrill' && hole.counterboreDiameterMm) {
      const rCb = hole.counterboreDiameterMm * 0.5;
      const dCb = Math.min(totalDepth, hole.counterboreDepthMm ?? 2);
      appendFrustumRing(acc, entry, inward, xAxis, yAxis, rCb, rCb, dCb);
      const tanHalf = Math.tan(((hole.countersinkAngleDeg ?? 90) * Math.PI) / 360);
      const dCone = Math.min(
        Math.max(0, totalDepth - dCb),
        (rCb - rBore) / Math.max(1e-4, tanHalf),
      );
      const coneTop: Vec3Mm = {
        x: entry.x + inward.x * dCb,
        y: entry.y + inward.y * dCb,
        z: entry.z + inward.z * dCb,
      };
      appendFrustumRing(acc, coneTop, inward, xAxis, yAxis, rCb, rBore, dCone);
    } else if (hole.holeType === 'threaded' && hole.threadSpec) {
      const rMaj = hole.threadSpec.majorDiaMm * 0.5;
      const bandH = Math.min(0.6, hole.threadSpec.pitchMm * 0.5);
      const step = Math.max(hole.threadSpec.pitchMm, totalDepth / 6);
      for (let z = step * 0.4; z + bandH <= totalDepth; z += step) {
        appendFrustumRing(
          acc,
          { x: entry.x + inward.x * z, y: entry.y + inward.y * z, z: entry.z + inward.z * z },
          inward,
          xAxis,
          yAxis,
          rMaj,
          rMaj,
          bandH,
        );
      }
    }
  }
}
