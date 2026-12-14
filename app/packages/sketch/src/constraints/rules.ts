import type {
  IdGenerator,
  NodeId,
  SketchConstraint,
  SketchConstraintKind,
  SketchEntity,
  SketchNode,
} from '@3da/core';
import { getEntityDisplayName } from '../geometry/picking';

export type ConstraintTypeDefinition = {
  readonly kind: SketchConstraintKind;
  readonly glyph: string;
  readonly label: string;
};

/** The 11 v1 constraint types in the exact grid order of design/3d-view/mockups/3dv-05. */
export const CONSTRAINT_DEFINITIONS: readonly ConstraintTypeDefinition[] = [
  { kind: 'coincident', glyph: '⊙', label: 'Coincident' },
  { kind: 'horizontal', glyph: 'H', label: 'Horizontal' },
  { kind: 'vertical', glyph: 'V', label: 'Vertical' },
  { kind: 'parallel', glyph: '∥', label: 'Parallel' },
  { kind: 'perpendicular', glyph: '⊥', label: 'Perpendicular' },
  { kind: 'tangent', glyph: '⌒', label: 'Tangent' },
  { kind: 'concentric', glyph: '◎', label: 'Concentric' },
  { kind: 'equal', glyph: '=', label: 'Equal' },
  { kind: 'midpoint', glyph: '◇', label: 'Midpoint' },
  { kind: 'symmetric', glyph: '⇔', label: 'Symmetric' },
  { kind: 'fix', glyph: '⊗', label: 'Fix' },
];

export const CONSTRAINT_GLYPH_BY_KIND: Readonly<Record<SketchConstraintKind, string>> = {
  coincident: '⊙',
  horizontal: 'H',
  vertical: 'V',
  parallel: '∥',
  perpendicular: '⊥',
  tangent: '⌒',
  concentric: '◎',
  equal: '=',
  midpoint: '◇',
  symmetric: '⇔',
  fix: '⊗',
  'along-x': '∥X',
  'along-y': '∥Y',
  'along-z': '∥Z',
  'on-plane': '▭',
};

export const CONSTRAINT_LABEL_BY_KIND: Readonly<Record<SketchConstraintKind, string>> = {
  coincident: 'Coincident',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  tangent: 'Tangent',
  concentric: 'Concentric',
  equal: 'Equal',
  midpoint: 'Midpoint',
  symmetric: 'Symmetric',
  fix: 'Fix',
  'along-x': 'Along X',
  'along-y': 'Along Y',
  'along-z': 'Along Z',
  'on-plane': 'On Plane',
};

function isCurve(e: SketchEntity): boolean {
  return e.kind === 'line' || e.kind === 'circle' || e.kind === 'arc';
}

function isCircular(e: SketchEntity): boolean {
  return e.kind === 'circle' || e.kind === 'arc';
}

function checkTwoPickKinds(a: SketchEntity, b: SketchEntity, out: Set<SketchConstraintKind>): void {
  const kinds = [a.kind, b.kind];
  const pts = kinds.filter((k) => k === 'point').length;
  const lines = kinds.filter((k) => k === 'line').length;
  const circs = (isCircular(a) ? 1 : 0) + (isCircular(b) ? 1 : 0);

  if (pts === 2) {
    out.add('coincident');
    out.add('horizontal');
    out.add('vertical');
    out.add('fix');
    return;
  }
  if (pts === 1 && lines === 1) {
    out.add('coincident');
    out.add('midpoint');
    out.add('fix');
    return;
  }
  if (pts === 1 && circs === 1) {
    out.add('coincident');
    out.add('concentric');
    out.add('fix');
    return;
  }
  if (lines === 2) {
    out.add('horizontal');
    out.add('vertical');
    out.add('parallel');
    out.add('perpendicular');
    out.add('equal');
    out.add('fix');
    return;
  }
  if (lines === 1 && circs === 1) {
    out.add('tangent');
    if (a.kind === 'arc' || b.kind === 'arc') {
      out.add('perpendicular');
    }
    out.add('fix');
    return;
  }
  if (circs === 2) {
    out.add('tangent');
    out.add('concentric');
    out.add('equal');
    if (a.kind === 'arc' && b.kind === 'arc') {
      out.add('perpendicular');
    }
    out.add('fix');
  }
}

/** Returns the set of constraint kinds applicable to the currently picked sketch entities. */
export function getApplicableConstraintKinds(
  sketch: SketchNode | null,
  pickedEntityIds: readonly NodeId[],
): ReadonlySet<SketchConstraintKind> {
  const out = new Set<SketchConstraintKind>();
  if (!sketch || pickedEntityIds.length === 0) {
    return out;
  }
  const entities = pickedEntityIds
    .map((id) => sketch.entities[id])
    .filter((e): e is SketchEntity => e !== undefined && e.kind !== 'spline');

  if (entities.length !== pickedEntityIds.length) {
    return out;
  }

  if (entities.length === 1) {
    const e0 = entities[0];
    if (!e0) {
      return out;
    }
    out.add('fix');
    if (e0.kind === 'line') {
      out.add('horizontal');
      out.add('vertical');
    }
    return out;
  }

  if (entities.length === 2) {
    const [e0, e1] = entities;
    if (e0 && e1) {
      checkTwoPickKinds(e0, e1, out);
    }
    return out;
  }

  if (entities.length === 3) {
    const pts = entities.filter((e) => e.kind === 'point');
    const lines = entities.filter((e) => e.kind === 'line');
    if ((pts.length === 2 && lines.length === 1) || pts.length === 3 || lines.length === 3) {
      out.add('symmetric');
    }
    if (entities.every((e) => e.kind === 'point' || isCurve(e))) {
      out.add('fix');
    }
  }
  return out;
}

/** Normalizes entity ordering and builds 1+ SketchConstraint records for the chosen kind and picks. */
export function buildConstraintsForSelection(
  sketch: SketchNode,
  kind: SketchConstraintKind,
  pickedEntityIds: readonly NodeId[],
  nextId: IdGenerator,
): readonly SketchConstraint[] {
  const applicable = getApplicableConstraintKinds(sketch, pickedEntityIds);
  if (!applicable.has(kind)) {
    return [];
  }
  const entities = pickedEntityIds
    .map((id) => sketch.entities[id])
    .filter((e): e is SketchEntity => e !== undefined);

  // Applying Horizontal, Vertical, or Fix to multiple lines/entities creates one icon per entity.
  if (kind === 'fix') {
    return entities.map((e) => ({ id: nextId(), kind: 'fix', entityIds: [e.id] }));
  }
  if ((kind === 'horizontal' || kind === 'vertical') && entities.every((e) => e.kind === 'line')) {
    return entities.map((e) => ({ id: nextId(), kind, entityIds: [e.id] }));
  }

  if (kind === 'symmetric' && entities.length === 3) {
    const pts = entities.filter((e) => e.kind === 'point');
    const lines = entities.filter((e) => e.kind === 'line');
    if (pts.length === 2 && lines.length === 1 && pts[0] && pts[1] && lines[0]) {
      return [{ id: nextId(), kind, entityIds: [pts[0].id, pts[1].id, lines[0].id] }];
    }
  }

  if ((kind === 'coincident' || kind === 'midpoint') && entities.length === 2) {
    const pt = entities.find((e) => e.kind === 'point');
    const other = entities.find((e) => e.id !== pt?.id);
    if (pt && other) {
      return [{ id: nextId(), kind, entityIds: [pt.id, other.id] }];
    }
  }

  return [{ id: nextId(), kind, entityIds: entities.map((e) => e.id) }];
}

/** Formats a human-readable constraint summary (e.g. "Vertical · Line 2"). */
export function formatConstraintDescription(
  sketch: SketchNode | null,
  constraint: SketchConstraint,
): string {
  const label = CONSTRAINT_LABEL_BY_KIND[constraint.kind];
  const names = constraint.entityIds.map((id) => getEntityDisplayName(sketch, id));
  return names.length > 0 ? `${label} · ${names.join(', ')}` : label;
}
