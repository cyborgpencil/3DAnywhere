import type { ProjectDocument, SketchNode } from '@3da/core';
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

/** One line under the Project rows: how many picks, from which body, onto which sketch. */
export function projectSummary(
  draft: ProjectDraft,
  sketch: SketchNode,
  bodyName: (handleId: string) => string,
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
  return `${String(n)} ${noun}${from} onto ${sketch.name}`;
}
