import {
  addNodeCommand,
  addSketchEntityCommand,
  createSketchCommand,
  type BasePlaneName,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchEntity,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import type { ScanPointCloudData, ScanSliceOptions, ScanSliceResult } from './scanTypes';

function projectCoord(x: number, y: number, z: number, plane: BasePlaneName): Vec2Mm {
  if (plane === 'XY') return { x, y };
  if (plane === 'XZ') return { x, y: z };
  return { x: y, y: z };
}

function unprojectCoord(u: number, v: number, offsetMm: number, plane: BasePlaneName): Vec3 {
  if (plane === 'XY') return { x: u, y: v, z: offsetMm };
  if (plane === 'XZ') return { x: u, y: offsetMm, z: v };
  return { x: offsetMm, y: u, z: v };
}

function axisVal(x: number, y: number, z: number, plane: BasePlaneName): number {
  return plane === 'XY' ? z : plane === 'XZ' ? y : x;
}

type Seg2 = { readonly a: Vec2Mm; readonly b: Vec2Mm };

function intersectTriPlane(
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  p2: readonly [number, number, number],
  plane: BasePlaneName,
  offsetMm: number,
): Seg2 | null {
  const d0 = axisVal(p0[0], p0[1], p0[2], plane) - offsetMm;
  const d1 = axisVal(p1[0], p1[1], p1[2], plane) - offsetMm;
  const d2 = axisVal(p2[0], p2[1], p2[2], plane) - offsetMm;
  const pts: Vec2Mm[] = [];
  const checkEdge = (
    a: readonly [number, number, number],
    da: number,
    b: readonly [number, number, number],
    db: number,
  ) => {
    if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
      const t = da / (da - db || 1);
      pts.push(
        projectCoord(
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
          plane,
        ),
      );
    }
  };
  checkEdge(p0, d0, p1, d1);
  checkEdge(p1, d1, p2, d2);
  checkEdge(p2, d2, p0, d0);
  if (pts.length !== 2) return null;
  const a = pts[0];
  const b = pts[1];
  if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) return null;
  return { a, b };
}

function chainSegmentsToLoops(segments: readonly Seg2[]): readonly (readonly Vec2Mm[])[] {
  const unused = [...segments];
  const loops: Vec2Mm[][] = [];
  const tol = 0.08;
  const close = (p: Vec2Mm, q: Vec2Mm) => Math.hypot(p.x - q.x, p.y - q.y) <= tol;

  while (unused.length > 0) {
    const first = unused.shift();
    if (!first) break;
    const loop: Vec2Mm[] = [first.a, first.b];
    let extended = true;
    while (extended) {
      extended = false;
      const tail = loop[loop.length - 1];
      const head = loop[0];
      if (!tail || !head) break;
      if (loop.length >= 3 && close(tail, head)) break;
      for (let i = 0; i < unused.length; i += 1) {
        const seg = unused[i];
        if (!seg) continue;
        if (close(tail, seg.a)) {
          loop.push(seg.b);
          unused.splice(i, 1);
          extended = true;
          break;
        }
        if (close(tail, seg.b)) {
          loop.push(seg.a);
          unused.splice(i, 1);
          extended = true;
          break;
        }
      }
    }
    const firstPt = loop[0];
    const lastPt = loop[loop.length - 1];
    if (loop.length >= 3 && firstPt && lastPt) {
      if (close(lastPt, firstPt)) loop.pop();
      if (loop.length >= 3) loops.push(loop);
    }
  }
  return loops;
}

function douglasPeucker(pts: readonly Vec2Mm[], tol: number): readonly Vec2Mm[] {
  if (pts.length <= 4 || tol <= 0) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return pts;
  let maxDist = 0;
  let idx = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const d = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / len;
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > tol) {
    const left = douglasPeucker(pts.slice(0, idx + 1), tol);
    const right = douglasPeucker(pts.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function slicePointSlab(
  positions: Float32Array,
  plane: BasePlaneName,
  offsetMm: number,
  slabHalfMm: number,
): readonly (readonly Vec2Mm[])[] {
  const pts: Vec2Mm[] = [];
  const n = Math.floor(positions.length / 3);
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const x = positions[s] ?? 0;
    const y = positions[s + 1] ?? 0;
    const z = positions[s + 2] ?? 0;
    if (Math.abs(axisVal(x, y, z, plane) - offsetMm) <= slabHalfMm) {
      pts.push(projectCoord(x, y, z, plane));
    }
  }
  if (pts.length < 3) return [];
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  // Bucket into angular sectors so dense rings simplify cleanly.
  const sectors = 32;
  const bucketed: Vec2Mm[] = [];
  for (let s = 0; s < sectors; s += 1) {
    const lo = -Math.PI + (s / sectors) * Math.PI * 2;
    const hi = -Math.PI + ((s + 1) / sectors) * Math.PI * 2;
    let sx = 0;
    let sy = 0;
    let cnt = 0;
    for (const p of sorted) {
      const ang = Math.atan2(p.y - cy, p.x - cx);
      if (ang >= lo && ang < hi) {
        sx += p.x;
        sy += p.y;
        cnt += 1;
      }
    }
    if (cnt > 0) bucketed.push({ x: sx / cnt, y: sy / cnt });
  }
  return bucketed.length >= 3 ? [bucketed] : [];
}

/** Extracts closed 2D section loops at `plane + offsetMm` from a scan's mesh or point slab. */
export function computeSectionSlice(
  cloud: ScanPointCloudData,
  options: ScanSliceOptions,
): ScanSliceResult {
  const { plane, offsetMm, flip } = options;
  const tol = options.simplifyTolMm ?? 0.35;
  let rawLoops: readonly (readonly Vec2Mm[])[];

  if (cloud.mesh && cloud.mesh.indices.length >= 3) {
    const pos = cloud.mesh.positions;
    const idx = cloud.mesh.indices;
    const segs: Seg2[] = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i0 = (idx[t] ?? 0) * 3;
      const i1 = (idx[t + 1] ?? 0) * 3;
      const i2 = (idx[t + 2] ?? 0) * 3;
      const seg = intersectTriPlane(
        [pos[i0] ?? 0, pos[i0 + 1] ?? 0, pos[i0 + 2] ?? 0],
        [pos[i1] ?? 0, pos[i1 + 1] ?? 0, pos[i1 + 2] ?? 0],
        [pos[i2] ?? 0, pos[i2 + 1] ?? 0, pos[i2 + 2] ?? 0],
        plane,
        offsetMm,
      );
      if (seg) segs.push(seg);
    }
    rawLoops = chainSegmentsToLoops(segs);
  } else {
    const span = Math.max(
      2,
      cloud.boundsMm.maxX - cloud.boundsMm.minX,
      cloud.boundsMm.maxY - cloud.boundsMm.minY,
      cloud.boundsMm.maxZ - cloud.boundsMm.minZ,
    );
    rawLoops = slicePointSlab(cloud.positions, plane, offsetMm, Math.max(1.5, span * 0.06));
  }

  const loops2D = rawLoops.map((loop) => {
    const simplified = douglasPeucker(loop, tol);
    const oriented = flip ? [...simplified].reverse() : simplified;
    return oriented.length >= 3 ? oriented : loop;
  });
  const loops3D = loops2D.map((loop) => loop.map((p) => unprojectCoord(p.x, p.y, offsetMm, plane)));
  return { plane, offsetMm, flip, loops2D, loops3D };
}

function planeFrame(plane: BasePlaneName, offsetMm: number) {
  if (plane === 'XY') {
    return {
      originMm: { x: 0, y: 0, z: offsetMm },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
  }
  if (plane === 'XZ') {
    return {
      originMm: { x: 0, y: offsetMm, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
  }
  return {
    originMm: { x: offsetMm, y: 0, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
  };
}

/** Builds commands creating an offset PlaneNode + SketchNode populated with closed slice loops. */
export function buildSliceSketchCommands(
  doc: ProjectDocument,
  slice: ScanSliceResult,
  nextId: IdGenerator,
  sketchName = 'Scan Slice Sketch',
): { readonly commands: readonly Command[]; readonly sketchId: NodeId } {
  const planeId = nextId();
  const sketchId = nextId();
  const frame = planeFrame(slice.plane, slice.offsetMm);
  const basePlaneNode = Object.values(doc.nodes).find(
    (n): n is PlaneNode =>
      n.kind === 'plane' &&
      n.parentId === doc.activeComponentId &&
      n.source.kind === 'base' &&
      n.source.plane === slice.plane,
  );
  const planeNode: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name: `${slice.plane} Slice ${slice.offsetMm.toFixed(1)} mm`,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: frame.originMm,
    normal: frame.normal,
    xAxis: frame.xAxis,
    source:
      Math.abs(slice.offsetMm) < 1e-4 && basePlaneNode
        ? basePlaneNode.source
        : {
            kind: 'offset',
            referencePlaneId: basePlaneNode?.id,
            offsetMm: slice.offsetMm,
          },
  };

  const entities: Record<NodeId, SketchEntity> = {};
  for (const loop of slice.loops2D) {
    if (loop.length < 3) continue;
    const ptIds: NodeId[] = [];
    for (const p of loop) {
      const pid = nextId();
      ptIds.push(pid);
      entities[pid] = {
        id: pid,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      };
    }
    for (let i = 0; i < ptIds.length; i += 1) {
      const startPointId = ptIds[i];
      const endPointId = ptIds[(i + 1) % ptIds.length];
      if (!startPointId || !endPointId) continue;
      const lid = nextId();
      entities[lid] = {
        id: lid,
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
      };
    }
  }

  return {
    sketchId,
    commands: [
      addNodeCommand(planeNode),
      createSketchCommand({
        id: sketchId,
        parentId: doc.activeComponentId,
        planeId,
        name: sketchName,
        activate: true,
      }),
      ...Object.values(entities).map((entity) => addSketchEntityCommand(sketchId, entity)),
    ],
  };
}
