import type { ProjectDocument, SketchNode } from '@3da/core';
import type { ProjectedGeometry } from '../../../features/sketch-on-face/src/projectEdges';
import type { BodyMeshView } from '../model/rebuildController';
import { getActivePlaneFrame } from '../sketchProjection';
import type { ProjectFeatureModule } from './projectLoader';
import type { ProjectPickItem, ProjectPickKind, ProjectResult } from './projectTypes';

export type ProjectDraft = {
  readonly sketchId: string;
  readonly pick: ProjectPickKind;
  readonly result: ProjectResult;
  readonly picks: readonly ProjectPickItem[];
};

export function createInitialProjectDraft(sketchId: string): ProjectDraft {
  return { sketchId, pick: 'edges', result: 'link', picks: [] };
}

/** The picks dropped flat on the open sketch's plane. */
export function computeProjection(
  mod: ProjectFeatureModule,
  doc: ProjectDocument,
  draft: ProjectDraft,
  bodies: readonly BodyMeshView[],
) {
  const frame = getActivePlaneFrame(doc);
  const source = mod.expandPicks(draft.picks, bodies);
  return mod.projectSource(source, {
    originMm: frame.origin,
    normal: frame.normal,
    xAxis: frame.xAxis,
  });
}

const NOUN: Readonly<Record<ProjectPickKind, readonly [string, string]>> = {
  edges: ['edge', 'edges'],
  faces: ['face', 'faces'],
  points: ['point', 'points'],
  body: ['body', 'bodies'],
};

/** Counts how many projected segments will be linked vs copied on Apply. */
export function countProjectResult(
  geometry: ProjectedGeometry,
  result: ProjectResult,
): { readonly linked: number; readonly copied: number; readonly points: number } {
  if (result === 'copy') {
    return {
      linked: 0,
      copied: geometry.segments.length,
      points: geometry.strayPoints.length,
    };
  }
  let linked = 0;
  let copied = 0;
  for (const seg of geometry.segments) {
    if (seg.ref !== null) linked += 1;
    else copied += 1;
  }
  return { linked, copied, points: geometry.strayPoints.length };
}

/** One line under the Project rows: how many picks, from which body, and live linked/copied counts. */
export function projectSummary(
  draft: ProjectDraft,
  sketch: SketchNode,
  bodyName: (handleId: string) => string,
  geometry?: ProjectedGeometry,
): string {
  const n = draft.picks.length;
  if (n === 0) {
    return draft.pick === 'body'
      ? 'Click a ghosted body to project all its edges'
      : `Click ghosted body ${NOUN[draft.pick][1]} to pick them`;
  }
  const names = [...new Set(draft.picks.map((p) => bodyName(p.handleId)))];
  const from =
    names.length === 1 ? ` from ${names[0] ?? 'body'}` : ` from ${String(names.length)} bodies`;
  const noun = NOUN[draft.pick][n === 1 ? 0 : 1];
  const base = `${String(n)} ${noun}${from} onto ${sketch.name}`;
  if (!geometry) return base;
  const counts = countProjectResult(geometry, draft.result);
  const parts: string[] = [];
  if (counts.linked > 0) parts.push(`${String(counts.linked)} linked`);
  if (counts.copied > 0) parts.push(`${String(counts.copied)} copied`);
  if (parts.length === 0 && counts.points > 0) parts.push(`${String(counts.points)} points`);
  return parts.length > 0 ? `${base} \u00b7 ${parts.join(', ')}` : base;
}

/** Explains why curves, curved faces, or untagged seams fall back to Copy, and counts square skipped edges. */
export function projectNoteFor(
  hasGhostBodies: boolean,
  result: ProjectResult,
  geometry: ProjectedGeometry,
): string | null {
  if (!hasGhostBodies) return 'Turn on a body\u2019s eye in the Outliner, then pick from it.';
  const notes: string[] = [];
  if (result === 'link') {
    const looseCount = countProjectResult(geometry, 'link').copied;
    if (looseCount > 0) {
      const { curvedFaces, curvedEdges, untaggedSegments } = geometry.copyReasons;
      if (curvedFaces > 0) {
        notes.push(
          `${String(curvedFaces)} curved ${curvedFaces === 1 ? 'face' : 'faces'} copied (non-planar faces have no stable tag).`,
        );
      }
      if (curvedEdges > 0) {
        notes.push(
          `${String(curvedEdges)} curved ${curvedEdges === 1 ? 'edge' : 'edges'} copied (curved kernel faces are untagged).`,
        );
      }
      if (untaggedSegments > 0 || (curvedFaces === 0 && curvedEdges === 0)) {
        const u = untaggedSegments > 0 ? untaggedSegments : looseCount;
        notes.push(
          `${String(u)} ${u === 1 ? 'edge has' : 'edges have'} no stable tag to follow and will be copied.`,
        );
      }
    }
  }
  if (geometry.skipped > 0) {
    const s = geometry.skipped;
    notes.push(
      `${String(s)} ${s === 1 ? 'edge stands' : 'edges stand'} square to the plane and ${s === 1 ? 'is' : 'are'} skipped.`,
    );
  }
  return notes.length > 0 ? notes.join(' ') : null;
}
