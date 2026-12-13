import type { Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { face2DToWorldPoint, orthonormalizeHolePlane } from './holePlaneMath';
import { applyHoleSpacingPattern } from './holeReferenceMath';
import type { HoleDraft, HoleFacePlane } from './types';

export type HoleGhostSolidMeshData = {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
};

export type HoleGhostHoverInput = {
  readonly pt2dMm: Vec2Mm;
  readonly plane: HoleFacePlane;
  readonly targetBboxMm?:
    | {
        readonly min: Vec3Mm;
        readonly max: Vec3Mm;
      }
    | undefined;
};

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function buildCylinderMesh(
  centerTop: Vec3Mm,
  normal: Vec3,
  xAxis: Vec3,
  yAxis: Vec3,
  rTop: number,
  rBottom: number,
  depthMm: number,
  segments = 20,
): HoleGhostSolidMeshData {
  const positions: number[] = [];
  const indices: number[] = [];

  const pushPt = (p: Vec3Mm) => {
    positions.push(p.x, p.y, p.z);
  };

  // Top & bottom ring vertices: 0..segments-1 (top), segments..2*segments-1 (bottom)
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    pushPt({
      x: centerTop.x + (xAxis.x * cx + yAxis.x * cy) * rTop,
      y: centerTop.y + (xAxis.y * cx + yAxis.y * cy) * rTop,
      z: centerTop.z + (xAxis.z * cx + yAxis.z * cy) * rTop,
    });
  }
  const botCenter: Vec3Mm = {
    x: centerTop.x - normal.x * depthMm,
    y: centerTop.y - normal.y * depthMm,
    z: centerTop.z - normal.z * depthMm,
  };
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    pushPt({
      x: botCenter.x + (xAxis.x * cx + yAxis.x * cy) * rBottom,
      y: botCenter.y + (xAxis.y * cx + yAxis.y * cy) * rBottom,
      z: botCenter.z + (xAxis.z * cx + yAxis.z * cy) * rBottom,
    });
  }

  const topCenterIdx = positions.length / 3;
  pushPt(centerTop);
  const botCenterIdx = positions.length / 3;
  pushPt(botCenter);

  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments;
    const t0 = i;
    const t1 = next;
    const b0 = segments + i;
    const b1 = segments + next;
    // Side walls
    indices.push(t0, b0, b1, t0, b1, t1);
    // Top cap
    indices.push(topCenterIdx, t0, t1);
    // Bottom cap
    indices.push(botCenterIdx, b1, b0);
  }

  return {
    positionsMm: new Float32Array(positions),
    normals: new Float32Array(positions.length),
    indices: new Uint32Array(indices),
    triangleCount: indices.length / 3,
  };
}

function estimateGhostDepthMm(
  draft: HoleDraft,
  normal: Vec3,
  bbox?: { readonly min: Vec3Mm; readonly max: Vec3Mm },
): number {
  if (draft.depthMode === 'distance') {
    return Math.max(0.5, draft.distanceDepthMm);
  }
  if (!bbox) return 24;
  const spanX = Math.max(0, bbox.max.x - bbox.min.x);
  const spanY = Math.max(0, bbox.max.y - bbox.min.y);
  const spanZ = Math.max(0, bbox.max.z - bbox.min.z);
  const projected =
    Math.abs(normal.x) * spanX + Math.abs(normal.y) * spanY + Math.abs(normal.z) * spanZ;
  return Math.max(4, projected > 0.5 ? projected : Math.hypot(spanX, spanY, spanZ) || 24);
}

/**
 * Builds procedural translucent cyan (`#2ec4c6`) 3D ghost cylinder meshes oriented strictly along the
 * face plane normal — used live during hover (before first click) and throughout hole configuration.
 */
export function buildHoleGhostMeshes(
  draft: HoleDraft,
  targetBboxMm?: { readonly min: Vec3Mm; readonly max: Vec3Mm } | null,
  hover?: HoleGhostHoverInput | null,
): HoleGhostSolidMeshData[] {
  const planeRaw = draft.pointsMm.length > 0 && draft.facePlane ? draft.facePlane : hover?.plane;
  if (!planeRaw) return [];
  const plane = orthonormalizeHolePlane(planeRaw);
  const xAxis = normalize(plane.xAxis);
  const normal = normalize(plane.normal);
  const yAxis = normalize(cross(normal, xAxis));

  let points: readonly Vec2Mm[] = draft.pointsMm;
  if (points.length === 0 && hover) {
    const count = draft.holeCount ?? 1;
    points =
      count >= 2
        ? applyHoleSpacingPattern(
            hover.pt2dMm,
            count,
            draft.holeSpacingMm ?? 15,
            draft.spacingDirection2d ?? { x: 1, y: 0 },
          )
        : [hover.pt2dMm];
  }
  if (points.length === 0) return [];

  const rBore = Math.max(0.25, draft.diameterMm * 0.5);
  const bbox = targetBboxMm ?? hover?.targetBboxMm;
  const depthMm = estimateGhostDepthMm(draft, normal, bbox);
  const meshes: HoleGhostSolidMeshData[] = [];

  for (const pt of points) {
    const entry = face2DToWorldPoint(plane, pt);
    // Lift entry slightly (0.05 mm) along face normal so ghost rim avoids z-fighting on planar faces.
    const topPos: Vec3Mm = {
      x: entry.x + normal.x * 0.05,
      y: entry.y + normal.y * 0.05,
      z: entry.z + normal.z * 0.05,
    };
    meshes.push(buildCylinderMesh(topPos, normal, xAxis, yAxis, rBore, rBore, depthMm + 0.1));

    if (draft.holeType === 'counterbore' && draft.counterboreDiameterMm > draft.diameterMm) {
      const rCb = draft.counterboreDiameterMm * 0.5;
      const dCb = Math.min(Math.max(0.5, draft.counterboreDepthMm), depthMm);
      meshes.push(buildCylinderMesh(topPos, normal, xAxis, yAxis, rCb, rCb, dCb + 0.05));
    } else if (draft.holeType === 'countersink' && draft.countersinkDiameterMm > draft.diameterMm) {
      const rCs = draft.countersinkDiameterMm * 0.5;
      const halfRad = (draft.countersinkAngleDeg * Math.PI) / 360;
      const tanHalf = Math.tan(halfRad);
      if (tanHalf > 1e-4) {
        const dCs = Math.min((rCs - rBore) / tanHalf, depthMm);
        meshes.push(buildCylinderMesh(topPos, normal, xAxis, yAxis, rCs, rBore, dCs + 0.05));
      }
    }
  }
  return meshes;
}
