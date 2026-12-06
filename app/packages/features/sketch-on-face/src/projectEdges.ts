import {
  canonicalizeEdgeRef,
  edgeRefKey,
  type EdgeRef,
  type IdGenerator,
  type NodeId,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import { extractFaceBoundarySegments } from './outline';
import { projectWorldToFacePlane } from './outlineReferences';
import type { FacePlane, PickedSolidMesh } from './types';

/** What Project picks on a body (frame `mt-04`): its edges, faces, points or the whole body. */
export type ProjectPickKind = 'edges' | 'faces' | 'points' | 'body';

/** Link keeps locked references that follow the body; Copy adds ordinary sketch lines. */
export type ProjectResult = 'link' | 'copy';

export type ProjectPickItem =
  | { readonly kind: 'edge'; readonly handleId: string; readonly edgeId: number }
  | { readonly kind: 'face'; readonly handleId: string; readonly faceId: number }
  | {
      readonly kind: 'vertex';
      readonly handleId: string;
      readonly pointMm: Vec3;
      readonly vertexId?: number | undefined;
    }
  | { readonly kind: 'body'; readonly handleId: string };

/** A built body with the edge data Project reads (a `BodyMeshView` fits). */
export type ProjectBody = PickedSolidMesh & {
  readonly mesh: PickedSolidMesh['mesh'] & {
    readonly edgePositionsMm?: Float32Array | undefined;
    readonly edgeGroups?:
      | readonly {
          readonly start: number;
          readonly count: number;
          readonly edgeId: number;
          readonly ref?: EdgeRef | undefined;
        }[]
      | undefined;
  };
};

export type WorldSegment = { readonly a: Vec3; readonly b: Vec3; readonly ref: EdgeRef | null };

export type ProjectCopyReasons = {
  readonly curvedEdges: number;
  readonly curvedFaces: number;
  readonly untaggedSegments: number;
};

/** The picked elements as world segments and loose points. */
export type ProjectSource = {
  readonly segments: readonly WorldSegment[];
  readonly vertices: readonly Vec3[];
  readonly copyReasons?: ProjectCopyReasons | undefined;
};

export type ProjectedSegment = {
  readonly a: number;
  readonly b: number;
  /** Set only for a straight edge with a stable reference: the one case Link can follow. */
  readonly ref: EdgeRef | null;
};

export type ProjectedGeometry = {
  readonly points: readonly Vec2Mm[];
  readonly segments: readonly ProjectedSegment[];
  /** Picked points that no segment ends on. */
  readonly strayPoints: readonly Vec2Mm[];
  /** Segments dropped because the edge stands square to the sketch plane (it projects to a point). */
  readonly skipped: number;
  /** Why some segments fall back to Copy under Link mode (curved faces/edges or untagged seams). */
  readonly copyReasons: ProjectCopyReasons;
};

const WELD_MM = 1e-3;

/** Stable key of a pick, so a second click on the same element removes it. */
export function projectPickKey(item: ProjectPickItem): string {
  switch (item.kind) {
    case 'edge':
      return `edge:${item.handleId}:${String(item.edgeId)}`;
    case 'face':
      return `face:${item.handleId}:${String(item.faceId)}`;
    case 'vertex':
      return `vertex:${item.handleId}:${[item.pointMm.x, item.pointMm.y, item.pointMm.z]
        .map((v) => String(Math.round(v / WELD_MM)))
        .join(',')}`;
    case 'body':
      return `body:${item.handleId}`;
  }
}

/** Adds or removes a pick (toggle), keeping click order. */
export function togglePick(
  current: readonly ProjectPickItem[],
  item: ProjectPickItem,
): readonly ProjectPickItem[] {
  const key = projectPickKey(item);
  return current.some((c) => projectPickKey(c) === key)
    ? current.filter((c) => projectPickKey(c) !== key)
    : [...current, item];
}

function edgeSegments(body: ProjectBody, edgeId: number): readonly WorldSegment[] {
  const pos = body.mesh.edgePositionsMm;
  const group = body.mesh.edgeGroups?.find((g) => g.edgeId === edgeId);
  if (!pos || !group) return [];
  const pairs = Math.floor(group.count / 2);
  const ref = pairs === 1 && group.ref ? canonicalizeEdgeRef(group.ref) : null;
  const out: WorldSegment[] = [];
  for (let i = 0; i + 1 < group.count; i += 2) {
    const i0 = (group.start + i) * 3;
    out.push({
      a: { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 },
      b: { x: pos[i0 + 3] ?? 0, y: pos[i0 + 4] ?? 0, z: pos[i0 + 5] ?? 0 },
      ref,
    });
  }
  return out;
}

function quantKey3D(p: Vec3): string {
  return `${String(Math.round(p.x / WELD_MM))}:${String(Math.round(p.y / WELD_MM))}:${String(Math.round(p.z / WELD_MM))}`;
}

function quantSegKey3D(a: Vec3, b: Vec3): string {
  const ka = quantKey3D(a);
  const kb = quantKey3D(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

type BodyEdgeIndex = {
  readonly straightTaggedByKey: ReadonlyMap<string, EdgeRef>;
  readonly curvedEdgeByChordKey: ReadonlyMap<string, number>;
};

function indexBodyEdges(body: ProjectBody): BodyEdgeIndex {
  const pos = body.mesh.edgePositionsMm;
  const straightTaggedByKey = new Map<string, EdgeRef>();
  const curvedEdgeByChordKey = new Map<string, number>();
  if (!pos) return { straightTaggedByKey, curvedEdgeByChordKey };
  for (const group of body.mesh.edgeGroups ?? []) {
    const pairs = Math.floor(group.count / 2);
    if (pairs === 1 && group.ref) {
      const i0 = group.start * 3;
      const a: Vec3 = { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 };
      const b: Vec3 = { x: pos[i0 + 3] ?? 0, y: pos[i0 + 4] ?? 0, z: pos[i0 + 5] ?? 0 };
      straightTaggedByKey.set(quantSegKey3D(a, b), canonicalizeEdgeRef(group.ref));
    } else if (pairs > 1) {
      for (let i = 0; i + 1 < group.count; i += 2) {
        const i0 = (group.start + i) * 3;
        const a: Vec3 = { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 };
        const b: Vec3 = { x: pos[i0 + 3] ?? 0, y: pos[i0 + 4] ?? 0, z: pos[i0 + 5] ?? 0 };
        curvedEdgeByChordKey.set(quantSegKey3D(a, b), group.edgeId);
      }
    }
  }
  return { straightTaggedByKey, curvedEdgeByChordKey };
}

type ExpandReasonState = {
  readonly curvedEdgeKeys: Set<string>;
  curvedFaces: number;
  untaggedSegments: number;
};

function pushEdgeSegments(
  body: ProjectBody,
  edgeId: number,
  segments: WorldSegment[],
  state: ExpandReasonState,
): void {
  const group = body.mesh.edgeGroups?.find((g) => g.edgeId === edgeId);
  if (!group) return;
  const segs = edgeSegments(body, edgeId);
  segments.push(...segs);
  const pairs = Math.floor(group.count / 2);
  if (pairs > 1) {
    state.curvedEdgeKeys.add(`${body.handleId}:${String(group.edgeId)}`);
  } else if (pairs === 1 && !group.ref) {
    state.untaggedSegments += 1;
  }
}

function pushFaceBoundarySegments(
  body: ProjectBody,
  faceId: number,
  segments: WorldSegment[],
  state: ExpandReasonState,
  edgeIndexCache: Map<string, BodyEdgeIndex>,
): void {
  const faceGroup = body.mesh.faceGroups?.find((g) => g.faceId === faceId);
  const boundary = extractFaceBoundarySegments(body, faceId);
  if (faceGroup?.planar === false) {
    state.curvedFaces += 1;
    for (const seg of boundary) {
      segments.push({ a: seg.a, b: seg.b, ref: null });
    }
    return;
  }
  let idx = edgeIndexCache.get(body.handleId);
  if (!idx) {
    idx = indexBodyEdges(body);
    edgeIndexCache.set(body.handleId, idx);
  }
  for (const seg of boundary) {
    const key = quantSegKey3D(seg.a, seg.b);
    const ref = idx.straightTaggedByKey.get(key) ?? null;
    if (ref !== null) {
      segments.push({ a: seg.a, b: seg.b, ref });
      continue;
    }
    const curvedId = idx.curvedEdgeByChordKey.get(key);
    if (curvedId !== undefined) {
      state.curvedEdgeKeys.add(`${body.handleId}:${String(curvedId)}`);
    } else {
      state.untaggedSegments += 1;
    }
    segments.push({ a: seg.a, b: seg.b, ref: null });
  }
}

/** Expands the picks into world segments and points (a face gives its outline, a body all edges). */
export function expandPicks(
  picks: readonly ProjectPickItem[],
  bodies: readonly ProjectBody[],
): ProjectSource {
  const segments: WorldSegment[] = [];
  const vertices: Vec3[] = [];
  const state: ExpandReasonState = {
    curvedEdgeKeys: new Set<string>(),
    curvedFaces: 0,
    untaggedSegments: 0,
  };
  const edgeIndexCache = new Map<string, BodyEdgeIndex>();
  for (const pick of picks) {
    const body = bodies.find((b) => b.handleId === pick.handleId);
    if (!body) continue;
    if (pick.kind === 'edge') {
      pushEdgeSegments(body, pick.edgeId, segments, state);
    } else if (pick.kind === 'body') {
      for (const group of body.mesh.edgeGroups ?? []) {
        pushEdgeSegments(body, group.edgeId, segments, state);
      }
    } else if (pick.kind === 'face') {
      pushFaceBoundarySegments(body, pick.faceId, segments, state, edgeIndexCache);
    } else {
      vertices.push(pick.pointMm);
    }
  }
  return {
    segments,
    vertices,
    copyReasons: {
      curvedEdges: state.curvedEdgeKeys.size,
      curvedFaces: state.curvedFaces,
      untaggedSegments: state.untaggedSegments,
    },
  };
}

function weldKey(p: Vec2Mm): string {
  return `${String(Math.round(p.x / WELD_MM))}:${String(Math.round(p.y / WELD_MM))}`;
}

/** Drops the plane-normal part of every picked segment and point, welding coincident results. */
export function projectSource(source: ProjectSource, plane: FacePlane): ProjectedGeometry {
  const points: Vec2Mm[] = [];
  const index = new Map<string, number>();
  const weld = (p: Vec2Mm): number => {
    const key = weldKey(p);
    const found = index.get(key);
    if (found !== undefined) return found;
    index.set(key, points.length);
    points.push(p);
    return points.length - 1;
  };
  const segments: ProjectedSegment[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;
  for (const seg of source.segments) {
    const a = projectWorldToFacePlane(seg.a, plane);
    const b = projectWorldToFacePlane(seg.b, plane);
    if (Math.hypot(a.x - b.x, a.y - b.y) < WELD_MM) {
      skipped += 1;
      continue;
    }
    const ia = weld(a);
    const ib = weld(b);
    const key = ia < ib ? `${String(ia)}|${String(ib)}` : `${String(ib)}|${String(ia)}`;
    const prior = seen.get(key);
    if (prior !== undefined) {
      const first = segments[prior];
      if (first && first.ref === null && seg.ref !== null)
        segments[prior] = { ...first, ref: seg.ref };
      continue;
    }
    seen.set(key, segments.length);
    segments.push({ a: ia, b: ib, ref: seg.ref });
  }
  const stray: Vec2Mm[] = [];
  for (const vertex of source.vertices) {
    const p = projectWorldToFacePlane(vertex, plane);
    if (index.has(weldKey(p)) || stray.some((s) => weldKey(s) === weldKey(p))) continue;
    stray.push(p);
  }
  return {
    points,
    segments,
    strayPoints: stray,
    skipped,
    copyReasons: source.copyReasons ?? { curvedEdges: 0, curvedFaces: 0, untaggedSegments: 0 },
  };
}

export type ProjectEntities = {
  readonly entities: readonly SketchEntity[];
  /** Locked linked lines added. */
  readonly linked: number;
  /** Ordinary editable lines added. */
  readonly copied: number;
  readonly strayPoints: number;
};

function point(id: NodeId, p: Vec2Mm, extra: Partial<SketchPointEntity>): SketchPointEntity {
  return { id, kind: 'point', xMm: p.x, yMm: p.y, construction: false, ...extra };
}

/**
 * The sketch entities for a projection. Copy: welded points and ordinary lines. Link: every
 * straight edge with a stable reference becomes its own locked pair of points and line that
 * follows the edge; the rest fall back to ordinary lines.
 */
export function buildProjectEntities(
  geometry: ProjectedGeometry,
  result: ProjectResult,
  nextId: IdGenerator,
): ProjectEntities {
  const entities: SketchEntity[] = [];
  let linked = 0;
  let copied = 0;
  const pointIds = new Map<number, NodeId>();
  const copyPoint = (i: number): NodeId => {
    const have = pointIds.get(i);
    if (have !== undefined) return have;
    const id = nextId();
    const p = geometry.points[i];
    if (p) entities.push(point(id, p, {}));
    pointIds.set(i, id);
    return id;
  };
  for (const seg of geometry.segments) {
    const pa = geometry.points[seg.a];
    const pb = geometry.points[seg.b];
    if (!pa || !pb) continue;
    if (result === 'link' && seg.ref !== null) {
      const projectedFrom = { ref: seg.ref };
      const ids = [nextId(), nextId()] as const;
      entities.push(point(ids[0], pa, { reference: true, projectedFrom }));
      entities.push(point(ids[1], pb, { reference: true, projectedFrom }));
      const line: SketchLineEntity = {
        id: nextId(),
        kind: 'line',
        startPointId: ids[0],
        endPointId: ids[1],
        construction: false,
        reference: true,
        projectedFrom,
      };
      entities.push(line);
      linked += 1;
      continue;
    }
    const line: SketchLineEntity = {
      id: nextId(),
      kind: 'line',
      startPointId: copyPoint(seg.a),
      endPointId: copyPoint(seg.b),
      construction: false,
    };
    entities.push(line);
    copied += 1;
  }
  for (const p of geometry.strayPoints) entities.push(point(nextId(), p, {}));
  return { entities, linked, copied, strayPoints: geometry.strayPoints.length };
}

export type ProjectionSyncPlan = {
  readonly moves: readonly {
    readonly pointId: NodeId;
    readonly xMm: number;
    readonly yMm: number;
  }[];
  readonly flags: readonly { readonly entityId: NodeId; readonly stale: boolean }[];
};

function singleSegmentByRef(bodies: readonly ProjectBody[]): Map<string, WorldSegment | null> {
  const found = new Map<string, WorldSegment | null>();
  for (const body of bodies) {
    for (const group of body.mesh.edgeGroups ?? []) {
      if (!group.ref) continue;
      const segs = edgeSegments(body, group.edgeId);
      found.set(edgeRefKey(group.ref), segs.length === 1 ? (segs[0] ?? null) : null);
    }
  }
  return found;
}

/**
 * After a rebuild: the linked lines follow their edges to the new place (the points move, the
 * ids stay, so dimensions and constraints hold). An edge that is gone, curved now or standing
 * square to the plane turns its line into a fixed copy (stale); it links again if the edge returns.
 */
export function planProjectionSync(
  sketch: SketchNode,
  bodies: readonly ProjectBody[],
  plane: FacePlane,
): ProjectionSyncPlan | null {
  if (bodies.length === 0) return null;
  const edges = singleSegmentByRef(bodies);
  const moves: { pointId: NodeId; xMm: number; yMm: number }[] = [];
  const flags: { entityId: NodeId; stale: boolean }[] = [];
  const stamp = (ids: readonly NodeId[], stale: boolean): void => {
    for (const id of ids) {
      const e = sketch.entities[id];
      if (
        (e?.kind === 'line' || e?.kind === 'point') &&
        (e.projectedFrom?.stale === true) !== stale
      ) {
        flags.push({ entityId: id, stale });
      }
    }
  };
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'line' || entity.projectedFrom === undefined) continue;
    const ids = [entity.id, entity.startPointId, entity.endPointId];
    const seg = edges.get(edgeRefKey(entity.projectedFrom.ref));
    const a = seg ? projectWorldToFacePlane(seg.a, plane) : null;
    const b = seg ? projectWorldToFacePlane(seg.b, plane) : null;
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < WELD_MM) {
      stamp(ids, true);
      continue;
    }
    stamp(ids, false);
    const start = sketch.entities[entity.startPointId];
    const end = sketch.entities[entity.endPointId];
    if (
      start?.kind === 'point' &&
      (Math.abs(start.xMm - a.x) > 1e-6 || Math.abs(start.yMm - a.y) > 1e-6)
    ) {
      moves.push({ pointId: start.id, xMm: a.x, yMm: a.y });
    }
    if (
      end?.kind === 'point' &&
      (Math.abs(end.xMm - b.x) > 1e-6 || Math.abs(end.yMm - b.y) > 1e-6)
    ) {
      moves.push({ pointId: end.id, xMm: b.x, yMm: b.y });
    }
  }
  return moves.length === 0 && flags.length === 0 ? null : { moves, flags };
}
