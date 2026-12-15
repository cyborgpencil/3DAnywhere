import type { BuiltFaceResults, FacePlane, FacePlaneSource, FeatureTaggedFaces } from './types';

function baseFaceRole(role: string): string {
  const hash = role.indexOf('#');
  return hash > 0 ? role.slice(0, hash) : role;
}

/** Falls back across split suffixes (`#0/#1`) and plane normal alignment when `source.topo` exists. */
export function matchBestTopoPlaneCandidate<
  T extends {
    readonly role?: string | undefined;
    readonly sourceFeatureId?: string | undefined;
    readonly plane?: FacePlane | undefined;
  },
>(candidates: readonly T[], source: FacePlaneSource): T | undefined {
  if (!source.topo) return undefined;
  const wantBase = baseFaceRole(source.role);
  const byBase = candidates.filter(
    (c) =>
      c.plane !== undefined &&
      c.role !== undefined &&
      baseFaceRole(c.role) === wantBase &&
      (c.sourceFeatureId === source.featureId || c.sourceFeatureId === undefined),
  );
  if (byBase.length === 0) return undefined;
  if (byBase.length === 1) return byBase[0];
  const wantN = source.topo.normal;
  const idx = source.topo.splitIndex;
  if (idx !== undefined && byBase[idx] !== undefined && !wantN) return byBase[idx];
  if (!wantN) return byBase[0];
  let best: T | undefined;
  let bestDot = 0.98;
  for (const cand of byBase) {
    const n = cand.plane?.normal;
    if (!n) continue;
    const dot = n.x * wantN.x + n.y * wantN.y + n.z * wantN.z;
    if (dot > bestDot) {
      bestDot = dot;
      best = cand;
    }
  }
  return best ?? byBase[0];
}

/** Resolves a tagged planar face from a feature report, falling back to `TopoSignature`. */
export function findReportTaggedFace(
  report: FeatureTaggedFaces | undefined,
  source: FacePlaneSource,
): NonNullable<FeatureTaggedFaces['taggedFaces']>[number] | undefined {
  if (!report || report.skipped || !report.taggedFaces) return undefined;
  const exact =
    report.taggedFaces.find(
      (f) => f.role === source.role && f.sourceFeatureId === source.featureId,
    ) ?? report.taggedFaces.find((f) => f.role === source.role && f.sourceFeatureId === undefined);
  return exact ?? matchBestTopoPlaneCandidate(report.taggedFaces, source);
}

/** Resolves a live planar face from built shapes, falling back to `TopoSignature`. */
export function findStrictLiveFace(
  built: BuiltFaceResults,
  source: FacePlaneSource,
): FacePlane | null {
  for (const shape of built.shapes ?? []) {
    const exact = shape.faces?.find(
      (f) =>
        f.planar &&
        f.plane !== undefined &&
        f.role === source.role &&
        f.sourceFeatureId === source.featureId,
    );
    if (exact?.plane) return exact.plane;
  }
  for (const shape of built.shapes ?? []) {
    if (shape.featureId !== source.featureId) continue;
    const legacy = shape.faces?.find(
      (f) =>
        f.planar &&
        f.plane !== undefined &&
        f.role === source.role &&
        f.sourceFeatureId === undefined,
    );
    if (legacy?.plane) return legacy.plane;
  }
  if (source.topo) {
    for (const shape of built.shapes ?? []) {
      const planarFaces = shape.faces?.filter((f) => f.planar && f.plane !== undefined) ?? [];
      const fallback = matchBestTopoPlaneCandidate(planarFaces, source);
      if (fallback?.plane) return fallback.plane;
    }
  }
  return null;
}
