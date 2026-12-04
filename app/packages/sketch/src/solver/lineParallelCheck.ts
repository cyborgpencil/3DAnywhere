import type { NodeId, SketchConstraint, SketchEntity, SketchLineEntity } from '@3da/core';

type LineAxis = 'horizontal' | 'vertical';

function detectAxisOfLine(
  line: SketchLineEntity,
  entities: Readonly<Record<NodeId, SketchEntity>>,
): LineAxis | null {
  const a = entities[line.startPointId];
  const b = entities[line.endPointId];
  if (a?.kind !== 'point' || b?.kind !== 'point') return null;
  const dx = Math.abs(b.xMm - a.xMm);
  const dy = Math.abs(b.yMm - a.yMm);
  if (dy <= 1e-4 && dx > 1e-4) return 'horizontal';
  if (dx <= 1e-4 && dy > 1e-4) return 'vertical';
  return null;
}

function seedAxisOrientations(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
): Map<NodeId, LineAxis> {
  const axisByLine = new Map<NodeId, LineAxis>();
  const lines = Object.values(entities).filter((e): e is SketchLineEntity => e.kind === 'line');
  for (const c of Object.values(constraints)) {
    if (c.kind !== 'horizontal' && c.kind !== 'vertical') continue;
    for (const id of c.entityIds) {
      if (entities[id]?.kind === 'line') axisByLine.set(id, c.kind);
    }
    if (c.entityIds.length >= 2) {
      const p0 = c.entityIds[0];
      const p1 = c.entityIds[1];
      for (const ln of lines) {
        if (
          (ln.startPointId === p0 && ln.endPointId === p1) ||
          (ln.startPointId === p1 && ln.endPointId === p0)
        ) {
          axisByLine.set(ln.id, c.kind);
        }
      }
    }
  }
  return axisByLine;
}

function propagateAxes(
  axisByLine: Map<NodeId, LineAxis>,
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of Object.values(constraints)) {
      if ((c.kind !== 'parallel' && c.kind !== 'perpendicular') || c.entityIds.length < 2) {
        continue;
      }
      const l0 = c.entityIds[0];
      const l1 = c.entityIds[1];
      if (!l0 || !l1) continue;
      const a0 = axisByLine.get(l0);
      const a1 = axisByLine.get(l1);
      const flip = c.kind === 'perpendicular';
      const invert = (ax: LineAxis): LineAxis => (ax === 'horizontal' ? 'vertical' : 'horizontal');
      if (a0 && !a1) {
        axisByLine.set(l1, flip ? invert(a0) : a0);
        changed = true;
      } else if (a1 && !a0) {
        axisByLine.set(l0, flip ? invert(a1) : a1);
        changed = true;
      }
    }
  }
}

/** True when `sketchLine` is already constrained parallel to `refLine` (directly or via H/V). */
export function isLineAlreadyParallelTo(
  sketchLine: SketchLineEntity,
  refLine: SketchLineEntity,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
): boolean {
  for (const c of Object.values(constraints)) {
    if (
      c.kind === 'parallel' &&
      c.entityIds.includes(sketchLine.id) &&
      c.entityIds.includes(refLine.id)
    ) {
      return true;
    }
  }
  const refAxis = detectAxisOfLine(refLine, entities);
  if (!refAxis) return false;
  const axisByLine = seedAxisOrientations(entities, constraints);
  propagateAxes(axisByLine, constraints);
  return axisByLine.get(sketchLine.id) === refAxis;
}
