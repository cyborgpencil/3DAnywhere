import {
  is3DSketch,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type RevolveFeature,
  type SketchNode,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import {
  buildPickableProfileRegions,
  buildProfileRegions,
  computeProfileBoundsMm,
  detectOpenChainPaths,
  detectOpenChainPolylinesMm,
  detectSketchEdgePaths,
  detectSketchProfiles,
  polygonAreaMm2,
  thickenOpenPolylineMm,
  type ClosedProfile,
  type ProfileRegion,
} from '@3da/sketch';
import type {
  KernelAxisFrame,
  KernelBridgePoint,
  KernelPlaneFrame,
  KernelProfile2D,
  ProfileAxisLineMm,
  ProfileContourMm,
  ProfileLoopMm,
} from '@3da/kernel';
import { collectPlaneAndAxisFrames } from './kernelPlaneAxisFrames';
import { resolveConstructionPlane } from '../../../features/add-plane/src/index';
import {
  resolveFacePlane,
  type BuiltFaceResults,
} from '../../../features/sketch-on-face/src/index';
import {
  planeFrameFromNode,
  sketchToWorld,
  type PlaneFrame,
} from '../../../features/view-cube/src/index';
import { isFacePlaneDetachedByMove } from '../sketchProjection';
import { resolveBridgePoint, type KernelBuildContext } from '../bridge/bridgeKernelPoints';
import { build3DSketchKernelProfiles } from './buildKernelProfiles3d';

function boundsOf(points: readonly Vec2Mm[]): KernelProfile2D['boundsMm'] {
  let minX = points[0]?.x ?? 0;
  let maxX = minX;
  let minY = points[0]?.y ?? 0;
  let maxY = minY;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

export function frameForSketch(
  doc: ProjectDocument,
  sketch: SketchNode,
  built?: BuiltFaceResults | null,
): PlaneFrame {
  const plane = doc.nodes[sketch.planeId];
  if (plane?.kind === 'plane') {
    const faceLocked =
      plane.source.kind === 'face' ||
      (plane.source.kind === 'offset' && plane.source.face !== undefined);
    if (faceLocked && isFacePlaneDetachedByMove(doc, plane.id)) return planeFrameFromNode(plane);
    if (plane.source.kind === 'face' && built) {
      const resolved = resolveFacePlane(doc, built, plane.source);
      if (resolved !== null) {
        return planeFrameFromNode({
          originMm: resolved.originMm,
          normal: resolved.normal,
          xAxis: resolved.xAxis,
        });
      }
    }
    if (plane.source.kind === 'offset' || plane.source.kind === 'angle') {
      return resolveConstructionPlane(doc, plane, (face) => {
        const r = resolveFacePlane(doc, built ?? null, face);
        return r
          ? planeFrameFromNode({ originMm: r.originMm, normal: r.normal, xAxis: r.xAxis })
          : null;
      }).frame;
    }
    return planeFrameFromNode(plane);
  }
  return planeFrameFromNode({
    originMm: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
  });
}

function contourFromProfile(profile: ClosedProfile): ProfileContourMm {
  return {
    pointsMm: profile.polygonMm,
    ...(profile.startMm ? { startMm: profile.startMm } : {}),
    ...(profile.segmentsMm ? { segmentsMm: profile.segmentsMm } : {}),
  };
}

export function collectAxisLinesMm(sketch: SketchNode): Record<string, ProfileAxisLineMm> {
  const out: Record<string, ProfileAxisLineMm> = {};
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'line' || entity.reference === true) continue;
    const p0 = sketch.entities[entity.startPointId];
    const p1 = sketch.entities[entity.endPointId];
    if (p0?.kind !== 'point' || p1?.kind !== 'point') continue;
    if (Math.hypot(p1.xMm - p0.xMm, p1.yMm - p0.yMm) <= 1e-6) continue;
    out[entity.id] = {
      startMm: { x: p0.xMm, y: p0.yMm },
      endMm: { x: p1.xMm, y: p1.yMm },
    };
  }
  return out;
}

function kernelRecordFromRegion(
  region: ProfileRegion,
  frame: PlaneFrame,
  axisLinesMm: Record<string, ProfileAxisLineMm>,
): KernelProfile2D {
  const outerContour = contourFromProfile(region.outer);
  const loop: ProfileLoopMm =
    region.holes.length > 0
      ? {
          ...outerContour,
          holesMm: region.holes.map(contourFromProfile),
        }
      : outerContour;
  return {
    id: region.outer.id,
    closed: true,
    boundsMm: computeProfileBoundsMm(
      region.outer.segmentsMm
        ? { startMm: region.outer.startMm, segmentsMm: region.outer.segmentsMm }
        : undefined,
      region.outer.polygonMm,
    ),
    areaMm2: region.netAreaMm2,
    loopsMm: [loop],
    axisLinesMm,
    planeOriginMm: frame.origin,
    planeNormal: frame.normal,
    planeXAxis: frame.xAxis,
  };
}

/** Builds kernel profiles (every pickable loop individually, plus whole-sketch even-odd union). */
export function buildKernelProfiles(
  doc: ProjectDocument,
  sketch: SketchNode,
  built?: BuiltFaceResults | null,
): Record<string, KernelProfile2D> {
  if (is3DSketch(sketch)) {
    return build3DSketchKernelProfiles(doc, sketch);
  }
  const frame = frameForSketch(doc, sketch, built);
  const axisLinesMm = collectAxisLinesMm(sketch);
  const analysis = detectSketchProfiles(sketch);
  const wholeRecords = buildProfileRegions(analysis.profiles).map((region) =>
    kernelRecordFromRegion(region, frame, axisLinesMm),
  );
  const pickRegions = buildPickableProfileRegions(analysis.profiles);
  const records: Record<string, KernelProfile2D> = {};
  for (const region of pickRegions) {
    records[region.outer.id] = kernelRecordFromRegion(region, frame, axisLinesMm);
  }
  records[sketch.id] = {
    ...combineSketchProfile(sketch.id, wholeRecords, frame.normal),
    axisLinesMm,
  };
  return records;
}

function combineSketchProfile(
  sketchId: string,
  profiles: readonly KernelProfile2D[],
  fallbackNormal: Vec3,
): KernelProfile2D {
  const closed = profiles.filter((p) => p.id !== sketchId && p.closed);
  const first = closed[0];
  if (closed.length === 0 || first === undefined) {
    return {
      id: sketchId,
      closed: false,
      boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      areaMm2: 0,
      loopsMm: [],
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: fallbackNormal,
      planeXAxis: { x: 1, y: 0, z: 0 },
    };
  }
  let minX = first.boundsMm.minX;
  let minY = first.boundsMm.minY;
  let maxX = first.boundsMm.maxX;
  let maxY = first.boundsMm.maxY;
  let area = 0;
  const loops: ProfileLoopMm[] = [];
  for (const p of closed) {
    minX = Math.min(minX, p.boundsMm.minX);
    minY = Math.min(minY, p.boundsMm.minY);
    maxX = Math.max(maxX, p.boundsMm.maxX);
    maxY = Math.max(maxY, p.boundsMm.maxY);
    area += p.areaMm2 ?? 0;
    loops.push(...(p.loopsMm ?? []));
  }
  return {
    id: sketchId,
    closed: true,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2: area,
    loopsMm: loops,
    planeOriginMm: first.planeOriginMm,
    planeNormal: first.planeNormal,
    planeXAxis: first.planeXAxis,
  };
}

export function getSketchKernelProfiles(
  doc: ProjectDocument,
  sketchId: string,
  built?: BuiltFaceResults | null,
): Record<string, KernelProfile2D> {
  const node = doc.nodes[sketchId];
  if (node?.kind !== 'sketch') return {};
  return buildKernelProfiles(doc, node, built);
}

/** Profile key for an open sketch thickened to a wall of `thicknessMm` (DESIGN.md §8). */
export function thinProfileKey(
  sketchId: string,
  thicknessMm: number,
  pickedCurveIds?: readonly string[],
): string {
  return pickedCurveIds && pickedCurveIds.length > 0
    ? `${sketchId}::thin:${String(thicknessMm)}:${pickedCurveIds.join(',')}`
    : `${sketchId}::thin:${String(thicknessMm)}`;
}

/** True when the sketch has open chains (lines or arcs not in a closed profile). */
export function sketchHasOpenChains(sketch: SketchNode): boolean {
  return detectOpenChainPolylinesMm(sketch).length > 0;
}

/** Builds a closed kernel profile by thickening open chains of the sketch (all or picked), or null. */
export function buildThinKernelProfile(
  doc: ProjectDocument,
  sketch: SketchNode,
  thicknessMm: number,
  built?: BuiltFaceResults | null,
  pickedCurveIds?: readonly string[],
): KernelProfile2D | null {
  const frame = frameForSketch(doc, sketch, built);
  const filter = pickedCurveIds && pickedCurveIds.length > 0 ? new Set(pickedCurveIds) : null;
  const rawChains = filter ? detectSketchEdgePaths(sketch) : detectOpenChainPaths(sketch);
  const chains = rawChains.filter((c) => !filter || filter.has(c.id));
  const loops: ProfileLoopMm[] = [];
  let area = 0;
  for (const chain of chains) {
    const outline = thickenOpenPolylineMm(chain.pointsMm, thicknessMm);
    if (outline === null) continue;
    loops.push({ pointsMm: outline });
    area += Math.abs(polygonAreaMm2(outline));
  }
  if (loops.length === 0) return null;
  const all = loops.flatMap((l) => l.pointsMm);
  return {
    id: thinProfileKey(sketch.id, thicknessMm, pickedCurveIds),
    closed: true,
    boundsMm: boundsOf(all),
    areaMm2: area,
    loopsMm: loops,
    planeOriginMm: frame.origin,
    planeNormal: frame.normal,
    planeXAxis: frame.xAxis,
  };
}

/** Surface profile key for an open sketch extruded at 0 mm thickness. */
export function surfaceProfileKey(sketchId: string, pickedCurveIds?: readonly string[]): string {
  return pickedCurveIds && pickedCurveIds.length > 0
    ? `${sketchId}::surface:${pickedCurveIds.join(',')}`
    : `${sketchId}::surface`;
}

/** Builds a surface profile (open chains, all or picked, no thickness) for an open sketch, or null. */
export function buildSurfaceKernelProfile(
  doc: ProjectDocument,
  sketch: SketchNode,
  built?: BuiltFaceResults | null,
  pickedCurveIds?: readonly string[],
): KernelProfile2D | null {
  const filter = pickedCurveIds && pickedCurveIds.length > 0 ? new Set(pickedCurveIds) : null;
  const rawChains = filter ? detectSketchEdgePaths(sketch) : detectOpenChainPaths(sketch);
  const chains = rawChains.filter((c) => !filter || filter.has(c.id));
  if (chains.length === 0) return null;
  const frame = frameForSketch(doc, sketch, built);
  return {
    id: surfaceProfileKey(sketch.id, pickedCurveIds),
    closed: false,
    surface: true,
    boundsMm: boundsOf(chains.flatMap((c) => c.pointsMm)),
    areaMm2: 0,
    loopsMm: [],
    openPolylinesMm: chains.map((chain) => ({
      pointsMm: chain.pointsMm,
      startMm: chain.startMm,
      segmentsMm: chain.segmentsMm,
    })),
    planeOriginMm: frame.origin,
    planeNormal: frame.normal,
    planeXAxis: frame.xAxis,
  };
}

function resolvePickedSketchProfile(
  doc: ProjectDocument,
  node: SketchNode,
  feature: Extract<Feature, { readonly kind: 'extrude' | 'cut' | 'revolve' }>,
  profiles: Record<string, KernelProfile2D>,
  built?: BuiltFaceResults | null,
): Feature {
  const pickedIds = feature.profileIds;
  if (!pickedIds || pickedIds.length === 0) return feature;
  const matched = pickedIds
    .map((id) => profiles[id])
    .filter((p): p is KernelProfile2D => p !== undefined);
  if (matched.length === 0) return feature;
  const pickedKey = `${node.id}::pick:${pickedIds.join(',')}`;
  const frame = frameForSketch(doc, node, built);
  profiles[pickedKey] = {
    ...combineSketchProfile(pickedKey, matched, frame.normal),
    axisLinesMm: profiles[node.id]?.axisLinesMm ?? {},
  };
  return { ...feature, profileId: pickedKey };
}

const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Revolve input: the picked profiles become one kernel profile (like Extrude), and an axis line
 * of another (ghosted) sketch is mapped into the profile sketch's plane under a derived key so the
 * kernel finds it in `axisLinesMm`. A line that is not coplanar is left unresolved (kernel error).
 */
function resolveRevolveInput(
  doc: ProjectDocument,
  node: SketchNode,
  feature: RevolveFeature,
  profiles: Record<string, KernelProfile2D>,
  built?: BuiltFaceResults | null,
): Feature {
  const picked =
    feature.profileIds && feature.profileIds.length > 0
      ? (resolvePickedSketchProfile(doc, node, feature, profiles, built) as RevolveFeature)
      : feature;
  const axis = picked.axis;
  const base = profiles[picked.profileId ?? node.id];
  if (!base) return picked;
  const to = frameForSketch(doc, node, built);
  if (axis.kind === 'axis-node') {
    const axisNode = doc.nodes[axis.axisId];
    if (axisNode?.kind !== 'axis') return picked;
    const len = Math.hypot(axisNode.direction.x, axisNode.direction.y, axisNode.direction.z);
    if (len < 1e-9) return picked;
    const dir = {
      x: axisNode.direction.x / len,
      y: axisNode.direction.y / len,
      z: axisNode.direction.z / len,
    };
    const d0 = {
      x: axisNode.originMm.x - to.origin.x,
      y: axisNode.originMm.y - to.origin.y,
      z: axisNode.originMm.z - to.origin.z,
    };
    if (Math.abs(dot3(dir, to.normal)) > 1e-4 || Math.abs(dot3(d0, to.normal)) > 1e-4) {
      return picked;
    }
    const startMm = { x: dot3(d0, to.xAxis), y: dot3(d0, to.yAxis) };
    const endMm = {
      x: startMm.x + dot3(dir, to.xAxis) * 50,
      y: startMm.y + dot3(dir, to.yAxis) * 50,
    };
    const lineKey = `axis-node:${axis.axisId}`;
    const derivedKey = `${picked.profileId ?? node.id}::axis:${lineKey}`;
    profiles[derivedKey] = {
      ...base,
      id: derivedKey,
      axisLinesMm: { ...base.axisLinesMm, [lineKey]: { startMm, endMm } },
    };
    return { ...picked, profileId: derivedKey, axis: { kind: 'line', entityId: lineKey } };
  }
  if (axis.kind !== 'line' || !axis.sketchId || axis.sketchId === node.id) return picked;
  const axisSketch = doc.nodes[axis.sketchId];
  const line = axisSketch?.kind === 'sketch' ? collectAxisLinesMm(axisSketch)[axis.entityId] : null;
  if (axisSketch?.kind !== 'sketch' || !line) return picked;
  const from = frameForSketch(doc, axisSketch, built);
  const local = (pt: Vec2Mm): Vec2Mm | null => {
    const w = sketchToWorld(pt, from);
    const d = { x: w.x - to.origin.x, y: w.y - to.origin.y, z: w.z - to.origin.z };
    if (Math.abs(dot3(d, to.normal)) > 1e-4) return null;
    return { x: dot3(d, to.xAxis), y: dot3(d, to.yAxis) };
  };
  const startMm = local(line.startMm);
  const endMm = local(line.endMm);
  if (!startMm || !endMm) return picked;
  const lineKey = `${axis.sketchId}:${axis.entityId}`;
  const derivedKey = `${picked.profileId ?? node.id}::axis:${lineKey}`;
  profiles[derivedKey] = {
    ...base,
    id: derivedKey,
    axisLinesMm: { ...base.axisLinesMm, [lineKey]: { startMm, endMm } },
  };
  return { ...picked, profileId: derivedKey, axis: { kind: 'line', entityId: lineKey } };
}

/**
 * Kernel input for a feature list: every sketch profile, plus a thickened profile for each
 * open-sketch feature with a thickness (its profileId is pointed at that profile).
 */
function mapNonSpecialFeature(
  doc: ProjectDocument,
  feature: Feature,
  profiles: Record<string, KernelProfile2D>,
  built: BuiltFaceResults | null | undefined,
  addSketchProfile: (sketchId: NodeId, allowOpen?: boolean) => void,
): Feature {
  if (feature.kind !== 'extrude' && feature.kind !== 'cut' && feature.kind !== 'revolve') {
    return feature;
  }
  const node = doc.nodes[feature.sketchId];
  if (node?.kind !== 'sketch') return feature;
  addSketchProfile(node.id);
  if (feature.kind === 'revolve') return resolveRevolveInput(doc, node, feature, profiles, built);
  const t = feature.thicknessMm ?? 0;
  if (feature.curveIds && feature.curveIds.length > 0) {
    const pickedCurves =
      t > 0
        ? buildThinKernelProfile(doc, node, t, built, feature.curveIds)
        : buildSurfaceKernelProfile(doc, node, built, feature.curveIds);
    if (pickedCurves) {
      profiles[pickedCurves.id] = pickedCurves;
      return { ...feature, profileId: pickedCurves.id };
    }
  }
  if (feature.profileIds && feature.profileIds.length > 0) {
    return resolvePickedSketchProfile(doc, node, feature, profiles, built);
  }
  if (profiles[node.id]?.closed !== true) {
    const open =
      t > 0
        ? buildThinKernelProfile(doc, node, t, built)
        : buildSurfaceKernelProfile(doc, node, built);
    if (open) {
      profiles[open.id] = open;
      return { ...feature, profileId: open.id };
    }
  }
  return feature;
}

export function prepareKernelInput(
  doc: ProjectDocument,
  features: readonly Feature[],
  built?: KernelBuildContext | null,
): {
  readonly features: readonly Feature[];
  readonly profiles: Record<string, KernelProfile2D>;
  readonly planes: Readonly<Record<NodeId, KernelPlaneFrame>>;
  readonly axes: Readonly<Record<NodeId, KernelAxisFrame>>;
  readonly points: Readonly<Record<NodeId, KernelBridgePoint>>;
} {
  const profiles: Record<string, KernelProfile2D> = {};
  const points: Record<NodeId, KernelBridgePoint> = {};
  const { planes, axes } = collectPlaneAndAxisFrames(doc);
  const addSketchProfile = (sketchId: NodeId, allowOpen = false): void => {
    const sk = doc.nodes[sketchId];
    if (sk?.kind !== 'sketch') return;
    Object.assign(profiles, buildKernelProfiles(doc, sk, built));
    if (allowOpen && !is3DSketch(sk) && !profiles[sk.id]?.closed) {
      const open = buildSurfaceKernelProfile(doc, sk, built);
      if (open) profiles[sk.id] = open;
    }
  };
  const mapped = features.map((feature) => {
    if (feature.kind === 'split' && feature.tool.kind === 'sketch') {
      addSketchProfile(feature.tool.sketchId);
      return feature;
    }
    if (feature.kind === 'sweep') {
      addSketchProfile(feature.profileSketchId);
      addSketchProfile(feature.pathSketchId, true);
      return feature;
    }
    if (feature.kind === 'loft') {
      for (const sid of feature.profileSketchIds) addSketchProfile(sid);
      return feature;
    }
    if (feature.kind === 'bridge') {
      const ptA = resolveBridgePoint(doc, feature.nodeA, frameForSketch, built);
      const ptB = feature.nodeB
        ? resolveBridgePoint(doc, feature.nodeB, frameForSketch, built)
        : null;
      if (ptA) points[`${feature.nodeA.sketchId}:${feature.nodeA.pointId}`] = ptA;
      if (ptB && feature.nodeB) points[`${feature.nodeB.sketchId}:${feature.nodeB.pointId}`] = ptB;
      if (feature.profile.kind === 'sketch') addSketchProfile(feature.profile.sketchId);
      return feature;
    }
    return mapNonSpecialFeature(doc, feature, profiles, built, addSketchProfile);
  });
  return { features: mapped, profiles, planes, axes, points };
}
