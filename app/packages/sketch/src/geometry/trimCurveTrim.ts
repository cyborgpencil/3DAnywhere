import type {
  IdGenerator,
  SketchArcEntity,
  SketchCircleEntity,
  SketchLineEntity,
  SketchNode,
  Vec2Mm,
} from '@3da/core';
import { computeThreePointArc, type ThreePointArcGeometry } from './arcMath';
import { finalizeTrimPatch, splitCutsAroundParam, toCutPreviewPoints } from './trimPatch';
import {
  angleDegFromCenter,
  arcParamForPoint,
  arcPointAtParam,
  buildPreviewArcFromGeom,
  collectCircleLikeCuts,
  collectLineCuts,
  createBoundaryResolver,
  getPointMm,
  makePointEntity,
  normalizePositiveDeg,
  pointOnCircleAtDeg,
  projectParamOnSegment,
  resolveBoundaryPoint,
  type CurveCut,
  type Cutter,
  type TrimCandidate,
  type TrimCleanUp,
} from './trimShared';

function buildLineEndTrim(
  sketch: SketchNode,
  line: SketchLineEntity,
  cut: CurveCut,
  dropSide: 'start' | 'end',
  previewSegments: TrimCandidate['previewSegments'],
  previewPoints: TrimCandidate['previewPoints'],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate {
  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const cutPtId = resolveBoundaryPoint(resolver, cut.posMm, cut.cutterId, cut.existingPointId);
  const dropPtId = dropSide === 'start' ? line.startPointId : line.endPointId;
  const replaceLine =
    dropSide === 'start'
      ? { id: line.id, startPointId: cutPtId, endPointId: line.endPointId }
      : { id: line.id, startPointId: line.startPointId, endPointId: cutPtId };
  return {
    targetId: line.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: line.id,
      targetLengthChanged: true,
      candidateDropPointIds: [dropPtId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceLines: [replaceLine],
    }),
    previewSegments,
    previewCircles: [],
    previewArcs: [],
    previewPoints,
    statusLabel: 'Remove 1 piece',
  };
}

function buildLineMiddleSplit(
  sketch: SketchNode,
  line: SketchLineEntity,
  loCut: CurveCut,
  hiCut: CurveCut,
  previewSegments: TrimCandidate['previewSegments'],
  previewPoints: TrimCandidate['previewPoints'],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate {
  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const loPtId = resolveBoundaryPoint(resolver, loCut.posMm, loCut.cutterId, loCut.existingPointId);
  const hiPtId = resolveBoundaryPoint(resolver, hiCut.posMm, hiCut.cutterId, hiCut.existingPointId);
  resolver.addEntities.push({
    id: nextId(),
    kind: 'line',
    startPointId: hiPtId,
    endPointId: line.endPointId,
    construction: line.construction,
    ...(line.layerId !== undefined ? { layerId: line.layerId } : {}),
  });
  return {
    targetId: line.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: line.id,
      targetLengthChanged: true,
      candidateDropPointIds: [],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceLines: [{ id: line.id, startPointId: line.startPointId, endPointId: loPtId }],
    }),
    previewSegments,
    previewCircles: [],
    previewArcs: [],
    previewPoints,
    statusLabel: 'Remove 1 piece',
  };
}

export function buildLineTrimCandidate(
  sketch: SketchNode,
  line: SketchLineEntity,
  clickMm: Vec2Mm,
  cutters: readonly Cutter[],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate | null {
  const a = getPointMm(sketch, line.startPointId);
  const b = getPointMm(sketch, line.endPointId);
  if (!a || !b) return null;

  const cuts = collectLineCuts(a, b, cutters);
  if (cuts.length === 0) {
    return {
      targetId: line.id,
      mode: 'trim',
      patch: finalizeTrimPatch(sketch, {
        targetId: line.id,
        targetLengthChanged: false,
        candidateDropPointIds: [line.startPointId, line.endPointId],
        removeEntityIds: [line.id],
      }),
      previewSegments: [{ startMm: a, endMm: b, construction: line.construction, tone: 'remove' }],
      previewCircles: [],
      previewArcs: [],
      previewPoints: [],
      statusLabel: 'Remove 1 piece',
    };
  }

  const tClick = Math.max(0, Math.min(1, projectParamOnSegment(clickMm, a, b)));
  const { loCut, hiCut } = splitCutsAroundParam(cuts, tClick);
  const previewSegments = [
    {
      startMm: loCut ? loCut.posMm : a,
      endMm: hiCut ? hiCut.posMm : b,
      construction: line.construction,
      tone: 'remove' as const,
    },
  ];
  const previewPoints = toCutPreviewPoints([loCut, hiCut]);
  if (!loCut && hiCut) {
    return buildLineEndTrim(
      sketch,
      line,
      hiCut,
      'start',
      previewSegments,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  if (loCut && !hiCut) {
    return buildLineEndTrim(
      sketch,
      line,
      loCut,
      'end',
      previewSegments,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  if (loCut && hiCut) {
    return buildLineMiddleSplit(
      sketch,
      line,
      loCut,
      hiCut,
      previewSegments,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  return null;
}

function buildTrimmedArcPreview(geom: ThreePointArcGeometry, rmU0: number, rmU1: number) {
  const rmGeom = computeThreePointArc(
    arcPointAtParam(geom, rmU0),
    arcPointAtParam(geom, rmU1),
    arcPointAtParam(geom, (rmU0 + rmU1) / 2),
  );
  return rmGeom.isCollinear ? [] : [buildPreviewArcFromGeom(rmGeom, 'remove', false)];
}

function buildArcEndTrim(
  sketch: SketchNode,
  arc: SketchArcEntity,
  geom: ThreePointArcGeometry,
  cut: CurveCut,
  dropSide: 'start' | 'end',
  previewArcs: TrimCandidate['previewArcs'],
  previewPoints: TrimCandidate['previewPoints'],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate {
  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const cutPtId = resolveBoundaryPoint(resolver, cut.posMm, cut.cutterId, cut.existingPointId);
  const newMidId = nextId();
  const midU = dropSide === 'start' ? (cut.param + 1) / 2 : cut.param / 2;
  resolver.addEntities.push(makePointEntity(newMidId, arcPointAtParam(geom, midU)));
  const dropEndId = dropSide === 'start' ? arc.startPointId : arc.endPointId;
  return {
    targetId: arc.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: arc.id,
      targetLengthChanged: true,
      candidateDropPointIds: [dropEndId, arc.midPointId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceArcs: [
        {
          id: arc.id,
          startPointId: dropSide === 'start' ? cutPtId : arc.startPointId,
          endPointId: dropSide === 'end' ? cutPtId : arc.endPointId,
          midPointId: newMidId,
        },
      ],
    }),
    previewSegments: [],
    previewCircles: [],
    previewArcs,
    previewPoints,
    statusLabel: 'Remove 1 piece',
  };
}

function buildArcMiddleSplit(
  sketch: SketchNode,
  arc: SketchArcEntity,
  geom: ThreePointArcGeometry,
  loCut: CurveCut,
  hiCut: CurveCut,
  previewArcs: TrimCandidate['previewArcs'],
  previewPoints: TrimCandidate['previewPoints'],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate {
  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const loPtId = resolveBoundaryPoint(resolver, loCut.posMm, loCut.cutterId, loCut.existingPointId);
  const hiPtId = resolveBoundaryPoint(resolver, hiCut.posMm, hiCut.cutterId, hiCut.existingPointId);
  const leftMidId = nextId();
  const rightMidId = nextId();
  resolver.addEntities.push(makePointEntity(leftMidId, arcPointAtParam(geom, loCut.param / 2)));
  resolver.addEntities.push(
    makePointEntity(rightMidId, arcPointAtParam(geom, (hiCut.param + 1) / 2)),
  );
  resolver.addEntities.push({
    id: nextId(),
    kind: 'arc',
    startPointId: hiPtId,
    endPointId: arc.endPointId,
    midPointId: rightMidId,
    construction: arc.construction,
    ...(arc.layerId !== undefined ? { layerId: arc.layerId } : {}),
  });
  return {
    targetId: arc.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: arc.id,
      targetLengthChanged: true,
      candidateDropPointIds: [arc.midPointId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceArcs: [
        { id: arc.id, startPointId: arc.startPointId, endPointId: loPtId, midPointId: leftMidId },
      ],
    }),
    previewSegments: [],
    previewCircles: [],
    previewArcs,
    previewPoints,
    statusLabel: 'Remove 1 piece',
  };
}

function buildUncutArcCandidate(
  sketch: SketchNode,
  arc: SketchArcEntity,
  geom: ThreePointArcGeometry,
): TrimCandidate {
  return {
    targetId: arc.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: arc.id,
      targetLengthChanged: false,
      candidateDropPointIds: [arc.startPointId, arc.endPointId, arc.midPointId],
      removeEntityIds: [arc.id],
    }),
    previewSegments: [],
    previewCircles: [],
    previewArcs: [buildPreviewArcFromGeom(geom, 'remove', false)],
    previewPoints: [],
    statusLabel: 'Remove 1 piece',
  };
}

export function buildArcTrimCandidate(
  sketch: SketchNode,
  arc: SketchArcEntity,
  clickMm: Vec2Mm,
  cutters: readonly Cutter[],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate | null {
  const s = getPointMm(sketch, arc.startPointId);
  const e = getPointMm(sketch, arc.endPointId);
  const m = getPointMm(sketch, arc.midPointId);
  if (!s || !e || !m) return null;
  const geom = computeThreePointArc(s, e, m);
  if (geom.isCollinear || geom.radiusMm <= 1e-6) return null;

  const cuts = collectCircleLikeCuts(geom.centerMm, geom.radiusMm, geom, cutters);
  if (cuts.length === 0) return buildUncutArcCandidate(sketch, arc, geom);

  const { loCut, hiCut } = splitCutsAroundParam(
    cuts,
    Math.max(0, Math.min(1, arcParamForPoint(geom, clickMm))),
  );
  const previewArcs = buildTrimmedArcPreview(
    geom,
    loCut ? loCut.param : 0,
    hiCut ? hiCut.param : 1,
  );
  const previewPoints = toCutPreviewPoints([loCut, hiCut]);
  if (!loCut && hiCut) {
    return buildArcEndTrim(
      sketch,
      arc,
      geom,
      hiCut,
      'start',
      previewArcs,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  if (loCut && !hiCut) {
    return buildArcEndTrim(
      sketch,
      arc,
      geom,
      loCut,
      'end',
      previewArcs,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  if (loCut && hiCut) {
    return buildArcMiddleSplit(
      sketch,
      arc,
      geom,
      loCut,
      hiCut,
      previewArcs,
      previewPoints,
      cleanUp,
      nextId,
    );
  }
  return null;
}

function findCircleSectorPair(
  cuts: readonly CurveCut[],
  clickParam: number,
): { readonly rmStartCut: CurveCut; readonly rmEndCut: CurveCut } | null {
  for (let i = 0; i < cuts.length; i += 1) {
    const cur = cuts[i];
    const nxt = cuts[(i + 1) % cuts.length];
    if (!cur || !nxt) continue;
    const hit =
      i === cuts.length - 1
        ? clickParam >= cur.param || clickParam <= nxt.param
        : clickParam >= cur.param && clickParam <= nxt.param;
    if (hit) return { rmStartCut: cur, rmEndCut: nxt };
  }
  return null;
}

function buildUncutCircleCandidate(
  sketch: SketchNode,
  circle: SketchCircleEntity,
  center: Vec2Mm,
  cuts: readonly CurveCut[],
): TrimCandidate {
  return {
    targetId: circle.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: circle.id,
      targetLengthChanged: false,
      candidateDropPointIds: [circle.centerPointId],
      removeEntityIds: [circle.id],
    }),
    previewSegments: [],
    previewCircles: [
      {
        centerMm: center,
        diameterMm: circle.diameterMm,
        construction: circle.construction,
        tone: 'remove',
      },
    ],
    previewArcs: [],
    previewPoints: toCutPreviewPoints(cuts),
    statusLabel: 'Remove 1 piece',
  };
}

export function buildCircleTrimCandidate(
  sketch: SketchNode,
  circle: SketchCircleEntity,
  clickMm: Vec2Mm,
  cutters: readonly Cutter[],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate | null {
  const center = getPointMm(sketch, circle.centerPointId);
  const radius = circle.diameterMm / 2;
  if (!center || radius <= 1e-6) return null;

  const cuts = collectCircleLikeCuts(center, radius, null, cutters);
  if (cuts.length < 2) return buildUncutCircleCandidate(sketch, circle, center, cuts);

  const pair = findCircleSectorPair(cuts, angleDegFromCenter(center, clickMm) / 360);
  if (!pair) return null;
  const { rmStartCut, rmEndCut } = pair;
  const rmSweepDeg = normalizePositiveDeg(rmEndCut.param * 360 - rmStartCut.param * 360);
  const rmGeom = computeThreePointArc(
    rmStartCut.posMm,
    rmEndCut.posMm,
    pointOnCircleAtDeg(center, radius, rmStartCut.param * 360 + rmSweepDeg / 2),
  );
  const resolver = createBoundaryResolver(sketch, cleanUp, nextId, new Set([circle.id]));
  const arcStartId = resolveBoundaryPoint(
    resolver,
    rmEndCut.posMm,
    rmEndCut.cutterId,
    rmEndCut.existingPointId,
  );
  const arcEndId = resolveBoundaryPoint(
    resolver,
    rmStartCut.posMm,
    rmStartCut.cutterId,
    rmStartCut.existingPointId,
  );
  const arcMidId = nextId();
  resolver.addEntities.push(
    makePointEntity(
      arcMidId,
      pointOnCircleAtDeg(center, radius, rmEndCut.param * 360 + (360 - rmSweepDeg) / 2),
    ),
  );
  resolver.addEntities.push({
    id: nextId(),
    kind: 'arc',
    startPointId: arcStartId,
    endPointId: arcEndId,
    midPointId: arcMidId,
    construction: circle.construction,
    ...(circle.layerId !== undefined ? { layerId: circle.layerId } : {}),
  });
  return {
    targetId: circle.id,
    mode: 'trim',
    patch: finalizeTrimPatch(sketch, {
      targetId: circle.id,
      targetLengthChanged: false,
      candidateDropPointIds: [circle.centerPointId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      removeEntityIds: [circle.id],
    }),
    previewSegments: [],
    previewCircles: [],
    previewArcs: rmGeom.isCollinear ? [] : [buildPreviewArcFromGeom(rmGeom, 'remove', false)],
    previewPoints: toCutPreviewPoints([rmStartCut, rmEndCut]),
    statusLabel: 'Remove 1 piece',
  };
}
