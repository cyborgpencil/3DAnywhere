import {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  MAX_WORKSPACE_MEASUREMENTS,
  formatLength,
  type UnitSettings,
  type Vec3,
  type WorkspaceMeasurement,
} from '@3da/core';
import type { SolidElementFilters, WorldSolidMesh } from '@3da/render';

/** Part-mode Measure mode: `auto` is the edge/face click-element Measure, `two-point` picks A and B. */
export type MeasureMode = 'auto' | 'two-point';

export type MeasureSnapKind = 'vertex' | 'midpoint' | 'edge' | 'surface' | 'grid';

export type MeasureSnapChip = 'vertex' | 'midpoint' | 'edge' | 'grid';

/** The Snap toggle and its chips (card `Snap` row). Vertex, midpoint and edge start on; grid off. */
export type MeasureSnapState = {
  readonly enabled: boolean;
  readonly vertex: boolean;
  readonly midpoint: boolean;
  readonly edge: boolean;
  readonly grid: boolean;
};

export const DEFAULT_MEASURE_SNAP: MeasureSnapState = {
  enabled: true,
  vertex: true,
  midpoint: true,
  edge: true,
  grid: false,
};

/**
 * The pointer must be within this fraction of an edge's length (centred on its middle) to snap to
 * the midpoint; further along the edge it snaps to the nearest edge point instead.
 */
export const MIDPOINT_SNAP_FRACTION = 0.35;

/** Saved list cap, shared with the workspace parser. */
export const MAX_SAVED_MEASUREMENTS = MAX_WORKSPACE_MEASUREMENTS;

export type MeasurePoint = {
  readonly pointMm: Vec3;
  readonly kind: MeasureSnapKind;
};

export type Segment3 = { readonly a: Vec3; readonly b: Vec3 };

export function distance3(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/** Absolute per-axis difference between two points. */
export function delta3(a: Vec3, b: Vec3): Vec3 {
  return { x: Math.abs(b.x - a.x), y: Math.abs(b.y - a.y), z: Math.abs(b.z - a.z) };
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Rounds every axis to the nearest multiple of `gridMm` (unchanged when the grid is not positive). */
export function roundToGrid(point: Vec3, gridMm: number): Vec3 {
  if (!(gridMm > 0) || !Number.isFinite(gridMm)) return point;
  const snap = (v: number): number => {
    const rounded = Math.round(v / gridMm) * gridMm;
    return Math.abs(rounded) < 1e-9 ? 0 : rounded;
  };
  return { x: snap(point.x), y: snap(point.y), z: snap(point.z) };
}

export type MeasureReadout = {
  /** Distance with its unit, for example `80.62 mm`. */
  readonly distance: string;
  /** Per-axis deltas without a unit, for example `70.00`. */
  readonly dx: string;
  readonly dy: string;
  readonly dz: string;
};

/** Formats a point pair in the project's display unit and precision. */
export function formatMeasureReadout(a: Vec3, b: Vec3, units?: UnitSettings): MeasureReadout {
  const unit = units?.displayUnit ?? DEFAULT_DISPLAY_UNIT;
  const precision = units?.precision ?? DEFAULT_PRECISION_BY_UNIT[unit];
  const d = delta3(a, b);
  const bare = (mm: number): string => formatLength(mm, unit, { precision, includeUnit: false });
  return {
    distance: formatLength(distance3(a, b), unit, { precision }),
    dx: bare(d.x),
    dy: bare(d.y),
    dz: bare(d.z),
  };
}

/** The list row text: `M1 - 80.62 mm`. */
export function measurementRowLabel(item: WorkspaceMeasurement, units?: UnitSettings): string {
  return `M${String(item.n)} - ${formatMeasureReadout(item.a, item.b, units).distance}`;
}

/** The drawn label on a saved line: `M1 · 80.62 mm`. */
export function measurementLineLabel(item: WorkspaceMeasurement, units?: UnitSettings): string {
  return `M${String(item.n)} \u00b7 ${formatMeasureReadout(item.a, item.b, units).distance}`;
}

/** Hit-test filters for the BVH picker, so only enabled snap kinds can win. */
export function snapPickFilters(snap: MeasureSnapState): SolidElementFilters {
  return {
    body: true,
    face: true,
    vertex: snap.enabled && snap.vertex,
    edge: snap.enabled && (snap.midpoint || snap.edge),
  };
}

/** Segment pairs of one edge group (`start`/`count` count points, two per segment). */
export function edgeSegments(
  positionsMm: Float32Array,
  group: { readonly start: number; readonly count: number },
): Segment3[] {
  const out: Segment3[] = [];
  for (let i = 0; i + 1 < group.count; i += 2) {
    const i0 = (group.start + i) * 3;
    if (i0 + 5 >= positionsMm.length) break;
    out.push({
      a: { x: positionsMm[i0] ?? 0, y: positionsMm[i0 + 1] ?? 0, z: positionsMm[i0 + 2] ?? 0 },
      b: { x: positionsMm[i0 + 3] ?? 0, y: positionsMm[i0 + 4] ?? 0, z: positionsMm[i0 + 5] ?? 0 },
    });
  }
  return out;
}

/** The segments of edge `edgeId` on a kernel solid (empty when the solid has no such edge). */
export function solidEdgeSegments(solid: WorldSolidMesh, edgeId: number): Segment3[] {
  const positions = solid.mesh.edgePositionsMm;
  const group = solid.mesh.edgeGroups?.find((g) => g.edgeId === edgeId);
  if (positions === undefined || group === undefined) return [];
  return edgeSegments(positions, group);
}

export type PolylineProbe = {
  readonly nearest: Vec3;
  /** Arc length from the start of the polyline to `nearest`. */
  readonly arcMm: number;
  readonly totalMm: number;
  readonly midpoint: Vec3;
};

/** Nearest point on a segment chain to `point`, its arc position, and the chain's midpoint. */
export function probePolyline(segments: readonly Segment3[], point: Vec3): PolylineProbe | null {
  if (segments.length === 0) return null;
  let total = 0;
  for (const s of segments) total += distance3(s.a, s.b);
  let best: { p: Vec3; arc: number; d: number } | null = null;
  let run = 0;
  for (const s of segments) {
    const len = distance3(s.a, s.b);
    const abx = s.b.x - s.a.x;
    const aby = s.b.y - s.a.y;
    const abz = s.b.z - s.a.z;
    const len2 = abx * abx + aby * aby + abz * abz;
    const t =
      len2 > 0
        ? Math.min(
            1,
            Math.max(
              0,
              ((point.x - s.a.x) * abx + (point.y - s.a.y) * aby + (point.z - s.a.z) * abz) / len2,
            ),
          )
        : 0;
    const p = lerp3(s.a, s.b, t);
    const d = distance3(p, point);
    if (!best || d < best.d) best = { p, arc: run + t * len, d };
    run += len;
  }
  if (!best) return null;
  return {
    nearest: best.p,
    arcMm: best.arc,
    totalMm: total,
    midpoint: pointAtArc(segments, total / 2),
  };
}

function pointAtArc(segments: readonly Segment3[], arcMm: number): Vec3 {
  let run = 0;
  for (const s of segments) {
    const len = distance3(s.a, s.b);
    if (run + len >= arcMm && len > 0) return lerp3(s.a, s.b, (arcMm - run) / len);
    run += len;
  }
  const last = segments[segments.length - 1];
  return last ? last.b : { x: 0, y: 0, z: 0 };
}

export type MeasurePickHit = {
  readonly kind: 'vertex' | 'edge' | 'face' | 'body';
  /** Vertex position for a vertex hit; the surface point under the pointer otherwise. */
  readonly pointMm: Vec3;
};

/**
 * Turns a BVH pick into the measured point: a vertex hit gives the vertex, an edge hit gives the
 * midpoint (near the middle) or the nearest edge point, and anything else gives the surface point
 * (rounded to the grid when the Grid chip is on). Snap off, or a chip off, falls back to the
 * surface point.
 */
export function resolveMeasurePoint(args: {
  readonly hit: MeasurePickHit | null;
  readonly snap: MeasureSnapState;
  readonly gridSizeMm: number;
  /** Segments of the hit edge (only needed for an edge hit). */
  readonly edge?: readonly Segment3[] | undefined;
}): MeasurePoint | null {
  const { hit, snap } = args;
  if (!hit) return null;
  if (snap.enabled && hit.kind === 'vertex' && snap.vertex) {
    return { pointMm: hit.pointMm, kind: 'vertex' };
  }
  if (snap.enabled && hit.kind === 'edge' && (snap.midpoint || snap.edge)) {
    const probe = probePolyline(args.edge ?? [], hit.pointMm);
    if (probe) {
      const offMiddle = Math.abs(probe.arcMm - probe.totalMm / 2);
      if (snap.midpoint && offMiddle <= (probe.totalMm * MIDPOINT_SNAP_FRACTION) / 2) {
        return { pointMm: probe.midpoint, kind: 'midpoint' };
      }
      if (snap.edge) return { pointMm: probe.nearest, kind: 'edge' };
    }
  }
  if (snap.enabled && snap.grid) {
    return { pointMm: roundToGrid(hit.pointMm, args.gridSizeMm), kind: 'grid' };
  }
  return { pointMm: hit.pointMm, kind: 'surface' };
}

// ---- Saved list (pure reducer) ---------------------------------------------------------------

export type SavedMeasurements = {
  readonly items: readonly WorkspaceMeasurement[];
  /** The next `M<n>` number; never goes back, so a deleted number is not reused in a session. */
  readonly nextN: number;
};

export const EMPTY_SAVED: SavedMeasurements = { items: [], nextN: 1 };

export function addMeasurement(state: SavedMeasurements, a: Vec3, b: Vec3): SavedMeasurements {
  if (state.items.length >= MAX_SAVED_MEASUREMENTS) return state;
  const n = state.nextN;
  const item: WorkspaceMeasurement = { id: `m${String(n)}`, n, a, b, visible: true };
  return { items: [...state.items, item], nextN: n + 1 };
}

export function toggleMeasurementVisible(state: SavedMeasurements, id: string): SavedMeasurements {
  if (!state.items.some((item) => item.id === id)) return state;
  return {
    ...state,
    items: state.items.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item)),
  };
}

export function deleteMeasurement(state: SavedMeasurements, id: string): SavedMeasurements {
  if (!state.items.some((item) => item.id === id)) return state;
  return { ...state, items: state.items.filter((item) => item.id !== id) };
}

/** Empties the list; numbering carries on, so the next save is still a new number. */
export function clearMeasurements(state: SavedMeasurements): SavedMeasurements {
  return state.items.length === 0 ? state : { ...state, items: [] };
}

/** A restored list (from the workspace); numbering carries on after its highest number. */
export function restoreMeasurements(
  saved: readonly WorkspaceMeasurement[] | undefined,
): SavedMeasurements {
  const items = (saved ?? []).slice(0, MAX_SAVED_MEASUREMENTS);
  if (items.length === 0) return EMPTY_SAVED;
  return { items, nextN: Math.max(...items.map((item) => item.n)) + 1 };
}

// ---- Pending pair ----------------------------------------------------------------------------

/** Points A and B being picked; a third click starts a new pair. */
export type PendingPair = { readonly a: Vec3 | null; readonly b: Vec3 | null };

export const EMPTY_PENDING: PendingPair = { a: null, b: null };

export function clickPendingPoint(pending: PendingPair, point: Vec3): PendingPair {
  if (pending.a === null || pending.b !== null) return { a: point, b: null };
  return { a: pending.a, b: point };
}

export function pendingHint(pending: PendingPair): string {
  return pending.a === null || pending.b !== null
    ? 'Measure: click point A'
    : 'Measure: click point B';
}

/** The card's prompt before a pair exists. */
export function pendingPrompt(pending: PendingPair): string {
  return pending.a === null || pending.b !== null ? 'Click point A' : 'Click point B';
}

/** Resolves the 2-point Measure click position, preferring explicit vertex picks over universal proximity snaps. */
export function resolveTwoPointPickFromSources(args: {
  readonly hit:
    | (MeasurePickHit & {
        readonly handleId?: string | undefined;
        readonly edgeId?: number | undefined;
      })
    | null;
  readonly snap: MeasureSnapState;
  readonly gridSizeMm: number;
  readonly solids: readonly WorldSolidMesh[];
  readonly probeUniversal: () => { readonly target: { readonly worldMm: Vec3 } } | null;
}): MeasurePoint | null {
  const { hit, snap, gridSizeMm, solids, probeUniversal } = args;
  if (snap.enabled && snap.vertex && hit?.kind === 'vertex') {
    const exactVertex = resolveMeasurePoint({ hit, snap, gridSizeMm });
    if (exactVertex) return exactVertex;
  }
  const universalMatch = snap.enabled ? probeUniversal() : null;
  if (universalMatch) {
    return { kind: 'vertex', pointMm: universalMatch.target.worldMm };
  }
  const solid = hit?.handleId ? solids.find((s) => s.handleId === hit.handleId) : undefined;
  const edge =
    hit?.kind === 'edge' && hit.edgeId !== undefined && solid
      ? solidEdgeSegments(solid, hit.edgeId)
      : undefined;
  return resolveMeasurePoint({ hit, snap, gridSizeMm, edge });
}
