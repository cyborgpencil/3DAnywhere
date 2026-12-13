import type { Vec3Mm } from '@3da/core';
import { fitCircularEdgeInLocalPlane } from './circleFit';
import { fitRectangularFaceInLocalPlane } from './rectFaceFit';
import type {
  CrossSectionGuide,
  SnapSolidInput,
  UniversalSnapKind,
  UniversalSnapTarget,
} from './types';

const targetCache = new WeakMap<SnapSolidInput['mesh'], readonly UniversalSnapTarget[]>();

function solidBoundsCenter(positionsMm: Float32Array): Vec3Mm | null {
  if (positionsMm.length < 3) return null;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    const x = positionsMm[i] ?? 0;
    const y = positionsMm[i + 1] ?? 0;
    const z = positionsMm[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 };
}

function computeFaceGroupCenter(
  positionsMm: Float32Array,
  indices: Uint32Array,
  start: number,
  count: number,
): Vec3Mm | null {
  if (count <= 0) return null;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  let hits = 0;
  // `faceGroups` stores triangle offsets (`start`, `count`), each triangle occupying 3 index entries.
  const idxBegin = Math.max(0, start) * 3;
  const idxEnd = Math.min(indices.length, (start + count) * 3);
  for (let i = idxBegin; i < idxEnd; i += 1) {
    const vi = (indices[i] ?? 0) * 3;
    if (vi + 2 >= positionsMm.length) continue;
    const x = positionsMm[vi] ?? 0;
    const y = positionsMm[vi + 1] ?? 0;
    const z = positionsMm[vi + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    hits += 1;
  }
  if (hits === 0) return null;
  return { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 };
}

function extractFaceCenterTargets(solid: SnapSolidInput): UniversalSnapTarget[] {
  const { positionsMm, indices, faceGroups, faceCentersMm } = solid.mesh;
  const targets: UniversalSnapTarget[] = [];
  if (!faceGroups) return targets;
  for (const fg of faceGroups) {
    const fittedRect = fitRectangularFaceInLocalPlane(positionsMm, indices, fg.start, fg.count);
    let center: Vec3Mm | null = null;
    const fcIdx = fg.faceId * 3;
    if (faceCentersMm && fcIdx + 2 < faceCentersMm.length) {
      const cx = faceCentersMm[fcIdx] ?? 0;
      const cy = faceCentersMm[fcIdx + 1] ?? 0;
      const cz = faceCentersMm[fcIdx + 2] ?? 0;
      if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)) {
        center = { x: cx, y: cy, z: cz };
      }
    }
    center ??=
      fittedRect?.centerMm ?? computeFaceGroupCenter(positionsMm, indices, fg.start, fg.count);
    if (!center) continue;
    const crossSection: CrossSectionGuide | undefined = fittedRect
      ? {
          shape: 'rect',
          centerMm: fittedRect.centerMm,
          axisU: fittedRect.u,
          axisV: fittedRect.v,
          halfU: fittedRect.halfU,
          halfV: fittedRect.halfV,
        }
      : undefined;
    targets.push({
      id: `${solid.handleId}:fc:${String(fg.faceId)}`,
      kind: 'face-center',
      label: 'Face Center',
      worldMm: center,
      normal: fittedRect?.normal,
      handleId: solid.handleId,
      featureId: solid.featureId,
      faceId: fg.faceId,
      crossSection,
    });
    if (fittedRect && crossSection) {
      for (const m of fittedRect.midpoints) {
        targets.push({
          id: `${solid.handleId}:rm:${String(fg.faceId)}:${m.dir}`,
          kind: 'rect-midpoint',
          label: m.label,
          worldMm: m.worldMm,
          normal: fittedRect.normal,
          handleId: solid.handleId,
          featureId: solid.featureId,
          faceId: fg.faceId,
          quadrant: m.dir,
          crossSection,
        });
      }
    }
  }
  return targets;
}

function distMm(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function extractEdgeChainAndMidpoint(
  edgePositionsMm: Float32Array,
  start: number,
  count: number,
): { readonly points: Vec3Mm[]; readonly midpoint: Vec3Mm; readonly closed: boolean } | null {
  if (count < 2) return null;
  const segs: { readonly a: Vec3Mm; readonly b: Vec3Mm; readonly len: number }[] = [];
  let total = 0;
  for (let i = 0; i + 1 < count; i += 2) {
    const idx = (start + i) * 3;
    if (idx + 5 >= edgePositionsMm.length) break;
    const a: Vec3Mm = {
      x: edgePositionsMm[idx] ?? 0,
      y: edgePositionsMm[idx + 1] ?? 0,
      z: edgePositionsMm[idx + 2] ?? 0,
    };
    const b: Vec3Mm = {
      x: edgePositionsMm[idx + 3] ?? 0,
      y: edgePositionsMm[idx + 4] ?? 0,
      z: edgePositionsMm[idx + 5] ?? 0,
    };
    const len = distMm(a, b);
    segs.push({ a, b, len });
    total += len;
  }
  const firstSeg = segs[0];
  if (!firstSeg) return null;

  const points: Vec3Mm[] = [firstSeg.a];
  for (const s of segs) {
    const last = points[points.length - 1];
    if (!last || distMm(last, s.a) > 1e-4) points.push(s.a);
    points.push(s.b);
  }
  const head = points[0];
  const tail = points[points.length - 1];
  const closed = Boolean(head && tail && points.length >= 4 && distMm(head, tail) <= 0.05);
  if (closed) points.pop();

  let midpoint = firstSeg.a;
  const half = total * 0.5;
  let run = 0;
  for (const s of segs) {
    if (run + s.len >= half && s.len > 0) {
      const t = (half - run) / s.len;
      midpoint = {
        x: s.a.x + (s.b.x - s.a.x) * t,
        y: s.a.y + (s.b.y - s.a.y) * t,
        z: s.a.z + (s.b.z - s.a.z) * t,
      };
      break;
    }
    run += s.len;
  }
  return { points, midpoint, closed };
}

function extractEdgeTargets(solid: SnapSolidInput): UniversalSnapTarget[] {
  const { edgePositionsMm, edgeGroups } = solid.mesh;
  if (!edgePositionsMm || !edgeGroups) return [];
  const targets: UniversalSnapTarget[] = [];
  for (const eg of edgeGroups) {
    const parsed = extractEdgeChainAndMidpoint(edgePositionsMm, eg.start, eg.count);
    if (!parsed) continue;
    const fitted = fitCircularEdgeInLocalPlane(parsed.points, parsed.closed);
    if (fitted) {
      const crossSection: CrossSectionGuide = {
        shape: 'circle',
        centerMm: fitted.centerMm,
        axisU: fitted.u,
        axisV: fitted.v,
        halfU: fitted.radiusMm,
        halfV: fitted.radiusMm,
      };
      targets.push({
        id: `${solid.handleId}:cc:${String(eg.edgeId)}`,
        kind: 'circle-center',
        label: 'Center',
        worldMm: fitted.centerMm,
        normal: fitted.normal,
        handleId: solid.handleId,
        featureId: solid.featureId,
        edgeId: eg.edgeId,
        radiusMm: fitted.radiusMm,
        circleCenterMm: fitted.centerMm,
        circleAxisU: fitted.u,
        circleAxisV: fitted.v,
        crossSection,
      });
      for (const q of fitted.quadrants) {
        targets.push({
          id: `${solid.handleId}:cq:${String(eg.edgeId)}:${q.dir}`,
          kind: 'circle-quadrant',
          label: q.label,
          worldMm: q.worldMm,
          normal: fitted.normal,
          handleId: solid.handleId,
          featureId: solid.featureId,
          edgeId: eg.edgeId,
          quadrant: q.dir,
          radiusMm: fitted.radiusMm,
          circleCenterMm: fitted.centerMm,
          circleAxisU: fitted.u,
          circleAxisV: fitted.v,
          crossSection,
        });
      }
      if (fitted.isClosed) continue;
    }
    targets.push({
      id: `${solid.handleId}:mid:${String(eg.edgeId)}`,
      kind: 'edge-midpoint',
      label: 'Midpoint',
      worldMm: parsed.midpoint,
      handleId: solid.handleId,
      featureId: solid.featureId,
      edgeId: eg.edgeId,
    });
  }
  return targets;
}

function dedupeTargets(raw: readonly UniversalSnapTarget[]): UniversalSnapTarget[] {
  const kept: UniversalSnapTarget[] = [];
  for (const item of raw) {
    const dup = kept.some(
      (prev) =>
        prev.kind === item.kind &&
        prev.quadrant === item.quadrant &&
        (item.kind !== 'rect-midpoint' || prev.faceId === item.faceId) &&
        distMm(prev.worldMm, item.worldMm) <= 0.08,
    );
    if (!dup) kept.push(item);
  }
  return kept;
}

function computeTargetsForSolid(solid: SnapSolidInput): readonly UniversalSnapTarget[] {
  const list: UniversalSnapTarget[] = [];
  const partCenter = solidBoundsCenter(solid.mesh.positionsMm);
  if (partCenter) {
    list.push({
      id: `${solid.handleId}:part-center`,
      kind: 'part-center',
      label: 'Part Center',
      worldMm: partCenter,
      handleId: solid.handleId,
      featureId: solid.featureId,
    });
  }
  list.push(...extractFaceCenterTargets(solid));
  list.push(...extractEdgeTargets(solid));
  return dedupeTargets(list);
}

/** Returns cached 3D snap targets (`Part Center`, `Face Center`, `Midpoint`, `Center`, `Quadrant`) for a solid. */
export function extractSolidSnapTargets(solid: SnapSolidInput): readonly UniversalSnapTarget[] {
  const cached = targetCache.get(solid.mesh);
  if (cached) return cached;
  const computed = computeTargetsForSolid(solid);
  targetCache.set(solid.mesh, computed);
  return computed;
}

export function collectUniversalSnapTargets(
  solids: readonly SnapSolidInput[],
  includeKinds?: ReadonlySet<UniversalSnapKind>,
): UniversalSnapTarget[] {
  const out: UniversalSnapTarget[] = [];
  for (const solid of solids) {
    if (solid.preview) continue;
    for (const t of extractSolidSnapTargets(solid)) {
      if (!includeKinds || includeKinds.has(t.kind)) out.push(t);
    }
  }
  return out;
}
