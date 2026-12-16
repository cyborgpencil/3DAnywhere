import {
  addSketchEntityCommand,
  createId,
  createSketchCommand,
  getSketchNode,
  moveSketchToDrawContainerCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
} from '@3da/core';
import type { SketchPrimitive } from './svgCurves';
import type { ParsedSvg, ParsedSvgShape } from './svgImport';
import { svgDistance, type SvgPt } from './svgMath';
import type { SvgImportCounts } from './svgReport';

export const SVG_JOIN_MM = 0.01;

export type SvgImportPlace = 'active' | 'new-xy' | 'document';

export type SvgImportBuild = {
  readonly commands: readonly Command[];
  readonly sketchId: NodeId | null;
  readonly imported: number;
  readonly entityIds: readonly NodeId[];
  readonly counts: SvgImportCounts;
};

type PointRec = { readonly id: NodeId; readonly x: number; readonly y: number };

type BuildBag = {
  readonly ids: IdGenerator;
  readonly joinMm: number;
  readonly points: PointRec[];
  readonly used: Set<NodeId>;
  readonly entities: SketchEntity[];
};

function intern(bag: BuildBag, point: SvgPt): NodeId {
  for (const existing of bag.points) {
    if (svgDistance(existing, point) <= bag.joinMm) return existing.id;
  }
  const id = bag.ids();
  bag.points.push({ id, x: point.x, y: point.y });
  return id;
}

function addLine(bag: BuildBag, a: SvgPt, b: SvgPt): boolean {
  const startPointId = intern(bag, a);
  const endPointId = intern(bag, b);
  if (startPointId === endPointId) return false;
  bag.used.add(startPointId);
  bag.used.add(endPointId);
  bag.entities.push({
    id: bag.ids(),
    kind: 'line',
    startPointId,
    endPointId,
    construction: false,
  });
  return true;
}

function addCircle(
  bag: BuildBag,
  primitive: Extract<SketchPrimitive, { kind: 'circle' }>,
): boolean {
  if (!(primitive.r > bag.joinMm)) return false;
  const centerPointId = intern(bag, primitive.c);
  bag.used.add(centerPointId);
  bag.entities.push({
    id: bag.ids(),
    kind: 'circle',
    centerPointId,
    diameterMm: primitive.r * 2,
    construction: false,
  });
  return true;
}

function addArc(bag: BuildBag, primitive: Extract<SketchPrimitive, { kind: 'arc' }>): boolean {
  const startPointId = intern(bag, primitive.start);
  const endPointId = intern(bag, primitive.end);
  if (startPointId === endPointId) return false;
  if (svgDistance(primitive.mid, primitive.start) <= bag.joinMm) return false;
  if (svgDistance(primitive.mid, primitive.end) <= bag.joinMm) return false;
  const midPointId = intern(bag, primitive.mid);
  if (midPointId === startPointId || midPointId === endPointId) return false;
  bag.used.add(startPointId);
  bag.used.add(endPointId);
  bag.used.add(midPointId);
  bag.entities.push({
    id: bag.ids(),
    kind: 'arc',
    startPointId,
    endPointId,
    midPointId,
    construction: false,
  });
  return true;
}

function addPoly(bag: BuildBag, points: readonly SvgPt[], closed: boolean): boolean {
  let added = false;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b && addLine(bag, a, b)) added = true;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && first && last && addLine(bag, last, first)) added = true;
  return added;
}

function addSpline(bag: BuildBag, rawPoints: readonly SvgPt[], closed: boolean): boolean {
  const filtered: SvgPt[] = [];
  for (const pt of rawPoints) {
    const prev = filtered[filtered.length - 1];
    if (!prev || svgDistance(prev, pt) > 1e-6) filtered.push(pt);
  }
  if (closed) {
    const first = filtered[0];
    const last = filtered[filtered.length - 1];
    if (first && last && filtered.length > 1 && svgDistance(first, last) <= bag.joinMm) {
      filtered.pop();
    }
    if (filtered.length < 3) return false;
    const ptIds = filtered.map((pt) => {
      const id = bag.ids();
      bag.points.push({ id, x: pt.x, y: pt.y });
      bag.used.add(id);
      return id;
    });
    const firstId = ptIds[0];
    if (!firstId) return false;
    bag.entities.push({
      id: bag.ids(),
      kind: 'spline',
      controlPointIds: [...ptIds, firstId],
      construction: false,
    });
    return true;
  }
  if (filtered.length < 2) return false;
  const firstPt = filtered[0];
  const lastPt = filtered[filtered.length - 1];
  if (!firstPt || !lastPt) return false;
  const startId = intern(bag, firstPt);
  const endId = intern(bag, lastPt);
  if (filtered.length === 2 && startId === endId) return false;
  const ptIds: NodeId[] = [startId];
  for (let i = 1; i < filtered.length - 1; i += 1) {
    const pt = filtered[i];
    if (!pt) continue;
    const id = bag.ids();
    bag.points.push({ id, x: pt.x, y: pt.y });
    ptIds.push(id);
  }
  ptIds.push(endId);
  for (const id of ptIds) bag.used.add(id);
  bag.entities.push({
    id: bag.ids(),
    kind: 'spline',
    controlPointIds: ptIds,
    construction: false,
  });
  return true;
}

function addEllipse(
  bag: BuildBag,
  primitive: Extract<SketchPrimitive, { kind: 'ellipse' }>,
): boolean {
  if (!(primitive.minorRadiusMm > bag.joinMm) || !(primitive.majorRadiusMm > bag.joinMm)) {
    return false;
  }
  const centerPointId = intern(bag, primitive.c);
  bag.used.add(centerPointId);
  bag.entities.push({
    id: bag.ids(),
    kind: 'ellipse',
    centerPointId,
    majorRadiusMm: primitive.majorRadiusMm,
    minorRadiusMm: primitive.minorRadiusMm,
    angleDeg: primitive.angleDeg,
    construction: false,
  });
  return true;
}

function addPrimitive(bag: BuildBag, primitive: SketchPrimitive): boolean {
  if (primitive.kind === 'line') return addLine(bag, primitive.a, primitive.b);
  if (primitive.kind === 'circle') return addCircle(bag, primitive);
  if (primitive.kind === 'arc') return addArc(bag, primitive);
  if (primitive.kind === 'ellipse') return addEllipse(bag, primitive);
  if (primitive.kind === 'spline') return addSpline(bag, primitive.points, primitive.closed);
  return addPoly(bag, primitive.points, primitive.closed);
}

function addShape(bag: BuildBag, shape: ParsedSvgShape): boolean {
  let added = false;
  for (const primitive of shape.primitives) {
    if (addPrimitive(bag, primitive)) added = true;
  }
  return added;
}

function targetSketchId(doc: ProjectDocument, place: SvgImportPlace): NodeId | null {
  if (place !== 'active' || doc.activeSketchId === null) return null;
  return getSketchNode(doc, doc.activeSketchId)?.id ?? null;
}

function countEntities(entities: readonly SketchEntity[]): SvgImportCounts {
  let lines = 0;
  let arcs = 0;
  let circles = 0;
  let splines = 0;
  let ellipses = 0;
  for (const entity of entities) {
    if (entity.kind === 'line') lines += 1;
    else if (entity.kind === 'arc') arcs += 1;
    else if (entity.kind === 'circle') circles += 1;
    else if (entity.kind === 'spline') splines += 1;
    else if (entity.kind === 'ellipse') ellipses += 1;
  }
  return { total: entities.length, lines, arcs, circles, splines, ellipses };
}

/** One undo step: merge endpoints, then add points and edges to the active or a new XY sketch. */
export function commandsForSvgImport(
  doc: ProjectDocument,
  parsed: ParsedSvg,
  options?: {
    readonly place?: SvgImportPlace | undefined;
    readonly targetDocumentId?: NodeId | undefined;
    readonly joinMm?: number | undefined;
    readonly ids?: IdGenerator | undefined;
  },
): SvgImportBuild {
  const bag: BuildBag = {
    ids: options?.ids ?? createId,
    joinMm: options?.joinMm ?? SVG_JOIN_MM,
    points: [],
    used: new Set(),
    entities: [],
  };
  let imported = 0;
  for (const shape of parsed.shapes) {
    if (addShape(bag, shape)) imported += 1;
  }
  const place = options?.place ?? 'active';
  if (imported === 0) {
    return {
      commands: [],
      sketchId: targetSketchId(doc, place),
      imported: 0,
      entityIds: [],
      counts: { total: 0, lines: 0, arcs: 0, circles: 0, splines: 0, ellipses: 0 },
    };
  }
  const targetDocNode =
    place === 'document' && options?.targetDocumentId
      ? doc.nodes[options.targetDocumentId]
      : undefined;
  const validTargetDoc =
    targetDocNode?.kind === 'svg-document' && !targetDocNode.locked ? targetDocNode : undefined;
  const existing = targetSketchId(doc, place);
  const sketchId = existing ?? bag.ids();
  const commands: Command[] = [];
  if (!existing) {
    commands.push(
      createSketchCommand({
        id: sketchId,
        ...(validTargetDoc ? { planeId: validTargetDoc.planeId } : {}),
        activate: true,
      }),
    );
  }
  for (const point of bag.points) {
    if (!bag.used.has(point.id)) continue;
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: point.id,
        kind: 'point',
        xMm: point.x,
        yMm: point.y,
        construction: false,
      }),
    );
  }
  for (const entity of bag.entities) commands.push(addSketchEntityCommand(sketchId, entity));
  if (!existing && validTargetDoc) {
    commands.push(moveSketchToDrawContainerCommand(sketchId, validTargetDoc.id));
  }
  return {
    commands,
    sketchId,
    imported,
    entityIds: bag.entities.map((entity) => entity.id),
    counts: countEntities(bag.entities),
  };
}
