import type {
  IdGenerator,
  NodeId,
  Point2D,
  SketchEntity,
  SketchLayer,
  SketchLineEntity,
  SketchNode,
  SketchPointEntity,
  Vec2Mm,
} from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { flattenProfileRingMm } from './hatchMath';

/** Picks a unique layer name (`<baseName>`, `<baseName> 2`, ...) case-insensitively. */
export function nextUniqueLayerName(existing: readonly SketchLayer[], baseName: string): string {
  const used = new Set(existing.map((layer) => layer.name.trim().toLowerCase()));
  if (!used.has(baseName.toLowerCase())) return baseName;
  let idx = 2;
  while (used.has(`${baseName.toLowerCase()} ${String(idx)}`)) {
    idx += 1;
  }
  return `${baseName} ${String(idx)}`;
}

/** Builds closed loops of plain non-construction point and line entities on `layerId`. */
export function buildClosedLoopEntities(
  loops: readonly (readonly Vec2Mm[])[],
  layerId: NodeId,
  nextId: IdGenerator,
): SketchEntity[] {
  const entities: SketchEntity[] = [];
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const pointIds: NodeId[] = [];
    for (const pt of loop) {
      const pid = nextId();
      pointIds.push(pid);
      const pointEntity: SketchPointEntity = {
        id: pid,
        kind: 'point',
        xMm: pt.x,
        yMm: pt.y,
        construction: false,
        layerId,
      };
      entities.push(pointEntity);
    }
    for (let i = 0; i < pointIds.length; i += 1) {
      const startPointId = pointIds[i];
      const endPointId = pointIds[(i + 1) % pointIds.length];
      if (!startPointId || !endPointId) continue;
      const lineEntity: SketchLineEntity = {
        id: nextId(),
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
        layerId,
      };
      entities.push(lineEntity);
    }
  }
  return entities;
}

/** Converts a closed 2D ring in mm into a closed SVG path (`M...L...Z`). */
export function ringToSvgPath(
  ring: readonly Vec2Mm[],
  toScreen: (ptMm: Vec2Mm) => Point2D,
): string {
  if (ring.length === 0) return '';
  const cmds = ring.map((pt, idx) => {
    const px = toScreen(pt);
    return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
  });
  return `${cmds.join('')}Z`;
}

/** Converts a profile region (outer + holes) into an even-odd SVG path string. */
export function regionToSvgPath(
  sketch: SketchNode,
  region: ProfileRegion,
  toScreen: (ptMm: Vec2Mm) => Point2D,
): string {
  const outer = ringToSvgPath(flattenProfileRingMm(sketch, region.outer), toScreen);
  const holes = region.holes
    .map((hole) => ringToSvgPath(flattenProfileRingMm(sketch, hole), toScreen))
    .join(' ');
  return holes === '' ? outer : `${outer} ${holes}`;
}
