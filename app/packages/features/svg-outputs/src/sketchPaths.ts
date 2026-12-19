import {
  defaultLayerSettingFor,
  getSketchLayers,
  isMachineDxfFormat,
  reconcileCncSettings,
  resolveEntityLayer,
  type CamTool,
  type MachineExportSettings,
  type NodeId,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  computeProfileBoundsMm,
  computeThreePointArc,
  detectOpenChainPaths,
  detectSketchProfiles,
  isPointInPolygonMm,
  type ClosedProfile,
  type ProfileSegmentMm,
} from '@3da/sketch';
import { planCncToolpaths } from './cncToolpaths';
import { DRAG_KNIFE_FLATTEN_TOLERANCE_MM, applyDragKnifeToPaths } from './dragKnife';
import { applyLaserKerfToPaths } from './kerfOffset';
import { DEFAULT_CHORD_TOLERANCE_MM, flattenSplineControlPoints } from './splineFlatten';
import type { MachineExportPlan, MachinePathSegment, PlannedCutPath, TravelMove } from './types';

function entityOrderMap(sketch: SketchNode): ReadonlyMap<NodeId, number> {
  const order = new Map<NodeId, number>();
  let idx = 0;
  for (const id of Object.keys(sketch.entities)) {
    order.set(id, idx);
    idx += 1;
  }
  return order;
}

function minDrawOrder(ids: readonly NodeId[], orderMap: ReadonlyMap<NodeId, number>): number {
  let min = Number.MAX_SAFE_INTEGER;
  for (const id of ids) {
    const val = orderMap.get(id);
    if (val !== undefined && val < min) min = val;
  }
  return min;
}

function resolveLayerForEntities(sketch: SketchNode, entityIds: readonly NodeId[]): SketchLayer {
  for (const id of entityIds) {
    const ent = sketch.entities[id];
    if (ent) return resolveEntityLayer(sketch, ent);
  }
  const firstLayer = getSketchLayers(sketch)[0];
  if (!firstLayer) throw new Error('Sketch has no layers');
  return firstLayer;
}

function profileNestingDepths(profiles: readonly ClosedProfile[]): readonly number[] {
  return profiles.map((inner, idx) => {
    let depth = 0;
    for (let j = 0; j < profiles.length; j += 1) {
      if (idx === j) continue;
      const outer = profiles[j];
      if (
        outer &&
        outer.areaMm2 > inner.areaMm2 + 1e-6 &&
        inner.polygonMm.every((pt) => isPointInPolygonMm(pt, outer.polygonMm))
      ) {
        depth += 1;
      }
    }
    return depth;
  });
}

function pointNestingDepth(pt: Vec2Mm, profiles: readonly ClosedProfile[]): number {
  let depth = 0;
  for (const profile of profiles) {
    if (isPointInPolygonMm(pt, profile.polygonMm)) depth += 1;
  }
  return depth;
}

function convertProfileSegments(
  startMm: Vec2Mm,
  rawSegments: readonly ProfileSegmentMm[],
): { readonly startMm: Vec2Mm; readonly endMm: Vec2Mm; readonly segments: MachinePathSegment[] } {
  const segments: MachinePathSegment[] = [];
  let cursor = startMm;
  for (const seg of rawSegments) {
    if (seg.kind === 'line') {
      segments.push({ kind: 'line', endMm: seg.endMm });
      cursor = seg.endMm;
    } else if (seg.kind === 'arc') {
      const geom = computeThreePointArc(cursor, seg.endMm, seg.midMm);
      if (geom.isCollinear || geom.radiusMm <= 1e-6) {
        segments.push({ kind: 'line', endMm: seg.endMm });
      } else {
        segments.push({
          kind: 'arc',
          startMm: cursor,
          midMm: seg.midMm,
          endMm: seg.endMm,
          centerMm: geom.centerMm,
          radiusMm: geom.radiusMm,
          ccw: geom.ccw,
        });
      }
      cursor = seg.endMm;
    } else {
      const start = { x: seg.centerMm.x + seg.radiusMm, y: seg.centerMm.y };
      segments.push({ kind: 'circle', centerMm: seg.centerMm, radiusMm: seg.radiusMm });
      return { startMm: start, endMm: start, segments };
    }
  }
  return { startMm, endMm: cursor, segments };
}

function collectClosedCandidates(
  sketch: SketchNode,
  profiles: readonly ClosedProfile[],
  depths: readonly number[],
  orderMap: ReadonlyMap<NodeId, number>,
  settings: MachineExportSettings,
): PlannedCutPath[] {
  const out: PlannedCutPath[] = [];
  for (let i = 0; i < profiles.length; i += 1) {
    const profile = profiles[i];
    if (!profile) continue;
    const layer = resolveLayerForEntities(sketch, profile.entityIds);
    const layerSetting =
      settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
    if (!layerSetting.enabled) continue;
    const rawSegs = profile.segmentsMm ?? [];
    const first = rawSegs[0];
    if (profile.kind === 'circle' && first?.kind === 'circle') {
      const start = { x: first.centerMm.x + first.radiusMm, y: first.centerMm.y };
      out.push({
        id: profile.id,
        kind: 'circle',
        closed: true,
        layerId: layer.id,
        layerName: layer.name,
        layerColor: layer.color,
        layerSetting,
        nestingDepth: depths[i] ?? 0,
        drawOrder: minDrawOrder(profile.entityIds, orderMap),
        startMm: start,
        endMm: start,
        labelPosMm: first.centerMm,
        segments: [{ kind: 'circle', centerMm: first.centerMm, radiusMm: first.radiusMm }],
      });
      continue;
    }
    const initialStart = profile.startMm ?? profile.polygonMm[0];
    if (!initialStart || rawSegs.length === 0) continue;
    const converted = convertProfileSegments(initialStart, rawSegs);
    const hasInnerLoop = depths.some((d, j) => {
      if (j === i || d <= (depths[i] ?? 0)) return false;
      const other = profiles[j];
      return other
        ? other.polygonMm.every((pt) => isPointInPolygonMm(pt, profile.polygonMm))
        : false;
    });
    const bounds = computeProfileBoundsMm(
      { startMm: profile.startMm, segmentsMm: rawSegs },
      profile.polygonMm,
    );
    const labelPosMm = hasInnerLoop
      ? { x: (bounds.minX + bounds.maxX) / 2, y: bounds.maxY }
      : profile.centroidMm;
    out.push({
      id: profile.id,
      kind: 'closed-loop',
      closed: true,
      layerId: layer.id,
      layerName: layer.name,
      layerColor: layer.color,
      layerSetting,
      nestingDepth: depths[i] ?? 0,
      drawOrder: minDrawOrder(profile.entityIds, orderMap),
      startMm: converted.startMm,
      endMm: converted.endMm,
      labelPosMm,
      segments: converted.segments,
    });
  }
  return out;
}

function midpointOfPolyline(points: readonly Vec2Mm[]): Vec2Mm {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  if (points.length === 1) return first;
  const midIdx = Math.floor((points.length - 1) / 2);
  const a = points[midIdx] ?? first;
  const b = points[midIdx + 1] ?? a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function collectOpenAndSplineCandidates(
  sketch: SketchNode,
  profiles: readonly ClosedProfile[],
  orderMap: ReadonlyMap<NodeId, number>,
  settings: MachineExportSettings,
  splineToleranceMm: number,
): PlannedCutPath[] {
  const out: PlannedCutPath[] = [];
  const chains = detectOpenChainPaths(sketch);
  chains.forEach((chain, idx) => {
    const entityIds = chain.entityIds ?? [];
    const layer = resolveLayerForEntities(sketch, entityIds);
    const layerSetting =
      settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
    if (!layerSetting.enabled) return;
    const converted = convertProfileSegments(chain.startMm, chain.segmentsMm);
    const midPt = midpointOfPolyline(chain.pointsMm);
    out.push({
      id: `open-${String(idx + 1)}`,
      kind: 'open-path',
      closed: false,
      layerId: layer.id,
      layerName: layer.name,
      layerColor: layer.color,
      layerSetting,
      nestingDepth: pointNestingDepth(midPt, profiles),
      drawOrder: minDrawOrder(entityIds, orderMap),
      startMm: converted.startMm,
      endMm: converted.endMm,
      labelPosMm: midPt,
      segments: converted.segments,
    });
  });

  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'spline' || entity.construction || entity.reference) continue;
    const layer = resolveEntityLayer(sketch, entity);
    const layerSetting =
      settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
    if (!layerSetting.enabled) continue;
    const controls: Vec2Mm[] = [];
    for (const ptId of entity.controlPointIds) {
      const pt = sketch.entities[ptId];
      if (pt?.kind === 'point') controls.push({ x: pt.xMm, y: pt.yMm });
    }
    const pts = flattenSplineControlPoints(controls, splineToleranceMm);
    const startPt = pts[0];
    const endPt = pts[pts.length - 1];
    if (pts.length < 2 || !startPt || !endPt) continue;
    const midPt = midpointOfPolyline(pts);
    out.push({
      id: `spline-${entity.id}`,
      kind: 'spline',
      closed: false,
      layerId: layer.id,
      layerName: layer.name,
      layerColor: layer.color,
      layerSetting,
      nestingDepth: pointNestingDepth(midPt, profiles),
      drawOrder: orderMap.get(entity.id) ?? Number.MAX_SAFE_INTEGER,
      startMm: startPt,
      endMm: endPt,
      labelPosMm: midPt,
      segments: pts.slice(1).map((endMm) => ({ kind: 'line' as const, endMm })),
    });
  }
  return out;
}

/** Clamps a numeric input string into `[min, max]`, falling back on NaN. */
export function parseMachineNumber(
  raw: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function planCncMachineExport(
  sketch: SketchNode,
  settings: MachineExportSettings,
  layers: ReturnType<typeof getSketchLayers>,
  camTools?: readonly CamTool[],
): MachineExportPlan {
  const cnc = reconcileCncSettings(settings.cnc, layers);
  const cncPlan = planCncToolpaths(sketch, { ...settings, cnc }, camTools);
  const activeLayerCount = layers.filter((l) => {
    const op = cnc.layers[l.id];
    return op !== undefined && op.operation !== 'off';
  }).length;
  return {
    paths: [],
    travels: [],
    totalPaths: cncPlan.totalPaths,
    activeLayerCount,
    collapsedHoleCount: 0,
    cnc: cncPlan,
  };
}

/** Plans ordered cut paths and rapid travel moves for a sketch under the active machine settings. */
export function planMachineExport(
  sketch: SketchNode,
  settings: MachineExportSettings,
  camTools?: readonly CamTool[],
): MachineExportPlan {
  const layers = getSketchLayers(sketch);
  if (settings.machine === 'cnc-router') {
    return planCncMachineExport(sketch, settings, layers, camTools);
  }
  const analysis = detectSketchProfiles(sketch);
  const depths = profileNestingDepths(analysis.profiles);
  const orderMap = entityOrderMap(sketch);
  const layerOrder = new Map<NodeId, number>(layers.map((layer, idx) => [layer.id, idx]));

  const isDxf = isMachineDxfFormat(settings);
  const splineToleranceMm =
    settings.machine === 'drag-knife' && !isDxf
      ? DRAG_KNIFE_FLATTEN_TOLERANCE_MM
      : DEFAULT_CHORD_TOLERANCE_MM;
  const candidates = [
    ...collectClosedCandidates(sketch, analysis.profiles, depths, orderMap, settings),
    ...collectOpenAndSplineCandidates(
      sketch,
      analysis.profiles,
      orderMap,
      settings,
      splineToleranceMm,
    ),
  ];

  const sorted = [...candidates].sort((a, b) => {
    if (settings.order === 'inside-first' && a.nestingDepth !== b.nestingDepth) {
      return b.nestingDepth - a.nestingDepth;
    }
    if (settings.order === 'inside-first') {
      const la = layerOrder.get(a.layerId) ?? 0;
      const lb = layerOrder.get(b.layerId) ?? 0;
      if (la !== lb) return la - lb;
    }
    return a.drawOrder - b.drawOrder;
  });

  let finalPaths: readonly PlannedCutPath[] = sorted;
  let collapsedHoleCount = 0;
  if (settings.machine === 'laser') {
    const kerfed = applyLaserKerfToPaths(sorted, settings.kerfMm);
    finalPaths = kerfed.paths;
    collapsedHoleCount = kerfed.collapsedHoleCount;
  } else if (settings.machine === 'drag-knife' && !isDxf) {
    finalPaths = applyDragKnifeToPaths(sorted, settings.knifeOffsetMm, settings.knifeSwivelDeg);
  }

  const travels: TravelMove[] = [];
  let cursor: Vec2Mm = { x: 0, y: 0 };
  for (const path of finalPaths) {
    if (Math.hypot(path.startMm.x - cursor.x, path.startMm.y - cursor.y) > 1e-4) {
      travels.push({ fromMm: cursor, toMm: path.startMm });
    }
    cursor = path.endMm;
  }

  const activeLayers = layers.filter((layer) => {
    const s = settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
    return s.enabled;
  }).length;

  return {
    paths: finalPaths,
    travels,
    totalPaths: finalPaths.length,
    activeLayerCount: activeLayers,
    collapsedHoleCount,
  };
}
