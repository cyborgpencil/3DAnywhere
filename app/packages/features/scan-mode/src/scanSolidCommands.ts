import {
  addFeatureCommand,
  collectComponentAnd2DSketchIds,
  is3DSketch,
  upsertScanReFeatureCommand,
  type BridgeFeature,
  type BridgeOperation,
  type BridgeProfile,
  type Command,
  type EdgeRef,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type ExtrudeOperation,
  type FilletFeature,
  type FilletMode,
  type IdGenerator,
  type LoftFeature,
  type NodeId,
  type ProjectDocument,
  type RevolveAxis,
  type RevolveFeature,
  type RevolveOperation,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { detectSketchProfiles } from '@3da/sketch';
import type {
  ScanClosedSketchChoice,
  ScanExactBridgePointChoice,
  ScanMountReferenceChoice,
  ScanTargetSolidChoice,
} from './scanSolidTypes';

export {
  HOLE_METRIC_CLEARANCE_MM,
  buildMountingBossCommands,
  buildMountingHoleCommands,
  buildMountingSlotCommands,
} from './scanSolidMountCommands';

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function buildOrthoFrameFromNormal(normal: Vec3): { readonly normal: Vec3; readonly xAxis: Vec3 } {
  const n = normalizeVec3(normal);
  const up: Vec3 = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const xRaw: Vec3 = {
    x: up.y * n.z - up.z * n.y,
    y: up.z * n.x - up.x * n.z,
    z: up.x * n.y - up.y * n.x,
  };
  return { normal: n, xAxis: normalizeVec3(xRaw) };
}

function nextComponentFeatureName(doc: ProjectDocument, prefix: string): string {
  const comp = doc.nodes[doc.activeComponentId];
  const count =
    comp?.kind === 'component'
      ? comp.features.filter((f) => f.name.startsWith(prefix)).length + 1
      : 1;
  return `${prefix} ${String(count)}`;
}

/** Lists all closed 2D sketches across the active component and 2D folder, scan-derived first. */
export function collectClosedProjectSketches(doc: ProjectDocument): ScanClosedSketchChoice[] {
  const comp = doc.nodes[doc.activeComponentId];
  const direct = new Set<NodeId>(comp?.kind === 'component' ? comp.childIds : []);
  const scanDerivedIds = new Set<NodeId>();
  for (const rec of doc.scanRe?.features ?? []) {
    const skId = rec.params.sketchId;
    if (typeof skId === 'string') scanDerivedIds.add(skId);
  }
  const out: ScanClosedSketchChoice[] = [];
  const seen = new Set<NodeId>();
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch' || is3DSketch(node)) continue;
    if (detectSketchProfiles(node).profiles.length === 0) continue;
    out.push({
      id: node.id,
      name: node.name,
      fromScan: scanDerivedIds.has(node.id) || /scan|slice|fitted|offset/i.test(node.name),
      from2DFolder: !direct.has(node.id),
    });
  }
  out.sort((a, b) => Number(b.fromScan) - Number(a.fromScan));
  return out;
}

/** Lists fitted `AxisNode`s and `PlaneNode`s suitable for holes/slots/bosses. */
export function collectFittedMountReferences(doc: ProjectDocument): ScanMountReferenceChoice[] {
  const axisDia = new Map<string, number>();
  for (const rec of doc.scanRe?.features ?? []) {
    if (rec.kind === 'scan-primitive-cylinder') {
      const axisId = rec.params.axisId;
      const dia = rec.params.diameterMm;
      if (typeof axisId === 'string' && typeof dia === 'number' && Number.isFinite(dia)) {
        axisDia.set(axisId, dia);
      }
    }
  }
  const out: ScanMountReferenceChoice[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'axis') {
      const frame = buildOrthoFrameFromNormal(node.direction);
      out.push({
        id: node.id,
        kind: 'axis',
        name: node.name,
        originMm: node.originMm,
        normal: frame.normal,
        xAxis: frame.xAxis,
        suggestedDiameterMm: axisDia.get(node.id) ?? null,
      });
    } else if (node.kind === 'plane') {
      const frame = buildOrthoFrameFromNormal(node.normal);
      out.push({
        id: node.id,
        kind: 'plane',
        name: node.name,
        originMm: node.originMm,
        normal: frame.normal,
        xAxis: normalizeVec3(node.xAxis),
        suggestedDiameterMm: null,
      });
    }
  }
  return out;
}

/** Lists native Parts solid bodies in the active component eligible as target solids. */
export function collectSolidTargetChoices(doc: ProjectDocument): ScanTargetSolidChoice[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const bodiesByFeature = new Map<NodeId, NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.geometry !== 'mesh' && node.sourceFeatureId) {
      bodiesByFeature.set(node.sourceFeatureId, node.id);
    }
  }
  const out: ScanTargetSolidChoice[] = [];
  for (const feat of comp.features) {
    if (feat.suppressed) continue;
    if (
      feat.kind === 'extrude' ||
      feat.kind === 'revolve' ||
      feat.kind === 'loft' ||
      feat.kind === 'sweep' ||
      feat.kind === 'bridge' ||
      feat.kind === 'boolean'
    ) {
      out.push({
        featureId: feat.id,
        bodyId: bodiesByFeature.get(feat.id) ?? null,
        name: feat.name,
      });
    }
  }
  return out;
}

export type PlaneFrameResolver = (planeId: NodeId) => {
  readonly origin: Vec3Mm;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly normal: Vec3;
};

/**
 * Collects EVERY explicit user/sketch point across 2D sketches (including offset construction
 * planes) and `space: '3d'` sketches snapped to scans. Exact coordinates only — zero proximity auto-pick.
 */
export function collectExactScanBridgePoints(
  doc: ProjectDocument,
  resolvePlaneFrame: PlaneFrameResolver,
): ScanExactBridgePointChoice[] {
  const out: ScanExactBridgePointChoice[] = [];
  const seen = new Set<NodeId>();
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch') continue;
    const is3d = is3DSketch(node);
    const planeNode = !is3d ? doc.nodes[node.planeId] : undefined;
    const isOffsetPlane =
      planeNode?.kind === 'plane' &&
      (planeNode.source.kind === 'offset' || planeNode.source.kind === 'free');
    const frame = is3d ? null : resolvePlaneFrame(node.planeId);
    let idx = 0;
    for (const ent of Object.values(node.entities)) {
      if (ent.kind !== 'point' || ent.reference) continue;
      idx += 1;
      const worldMm: Vec3Mm =
        is3d || !frame
          ? { x: ent.xMm, y: ent.yMm, z: ent.zMm ?? 0 }
          : {
              x: frame.origin.x + frame.xAxis.x * ent.xMm + frame.yAxis.x * ent.yMm,
              y: frame.origin.y + frame.xAxis.y * ent.xMm + frame.yAxis.y * ent.yMm,
              z: frame.origin.z + frame.xAxis.z * ent.xMm + frame.yAxis.z * ent.yMm,
            };
      out.push({
        key: `${node.id}:${ent.id}`,
        sketchId: node.id,
        pointId: ent.id,
        label: `${node.name} · Pt ${String(idx)}${is3d ? ' (3D)' : isOffsetPlane ? ' (Offset)' : ''}`,
        worldMm,
        is3D: is3d,
        isOffsetPlane,
      });
    }
  }
  return out;
}

/** F5.1 — Emits a native Parts `ExtrudeFeature` from a closed scan/project sketch. */
export function buildScanExtrudeCommands(
  doc: ProjectDocument,
  params: {
    readonly sketchId: NodeId;
    readonly distanceMm: number;
    readonly direction: ExtrudeDirection;
    readonly operation: ExtrudeOperation;
    readonly targetBodyId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextComponentFeatureName(doc, 'Scan Extrude');
  const dist = Math.max(0.1, Number.isFinite(params.distanceMm) ? params.distanceMm : 10);
  const feature: ExtrudeFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'extrude',
    sketchId: params.sketchId,
    profileId: null,
    distanceMm: dist,
    direction: params.direction,
    operation: params.operation,
    ...(params.operation !== 'new-body' && params.targetBodyId
      ? { targetBodyIds: [params.targetBodyId] }
      : {}),
  };
  return {
    featureId,
    name,
    commands: [
      addFeatureCommand(doc.activeComponentId, feature),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-extrude',
        name,
        scanId: params.scanId ?? params.sketchId,
        suppressed: false,
        params: {
          featureId,
          sketchId: params.sketchId,
          distanceMm: dist,
          operation: params.operation,
        },
      }),
    ],
  };
}

/** F5.1 — Emits a native Parts `RevolveFeature` around a base axis or fitted `AxisNode`. */
export function buildScanRevolveCommands(
  doc: ProjectDocument,
  params: {
    readonly sketchId: NodeId;
    readonly angleDeg: number;
    readonly axisKind: 'base-x' | 'base-y' | 'fitted-axis';
    readonly fittedAxisId?: NodeId | null;
    readonly operation: RevolveOperation;
    readonly targetBodyId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextComponentFeatureName(doc, 'Scan Revolve');
  const angle = Math.min(
    360,
    Math.max(1, Number.isFinite(params.angleDeg) ? params.angleDeg : 360),
  );
  const axis: RevolveAxis =
    params.axisKind === 'fitted-axis' && params.fittedAxisId
      ? { kind: 'axis-node', axisId: params.fittedAxisId }
      : { kind: 'base', axis: params.axisKind === 'base-y' ? 'y' : 'x' };
  const feature: RevolveFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'revolve',
    sketchId: params.sketchId,
    profileId: null,
    axis,
    angleMode: angle >= 359.99 ? 'full' : 'one-side',
    angleDeg: angle,
    flip: false,
    operation: params.operation,
    ...(params.operation !== 'new-body' && params.targetBodyId
      ? { targetBodyIds: [params.targetBodyId] }
      : {}),
  };
  return {
    featureId,
    name,
    commands: [
      addFeatureCommand(doc.activeComponentId, feature),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-revolve',
        name,
        scanId: params.scanId ?? params.sketchId,
        suppressed: false,
        params: {
          featureId,
          sketchId: params.sketchId,
          angleDeg: angle,
          operation: params.operation,
        },
      }),
    ],
  };
}

/**
 * F5.4 — Emits a native parametric `BridgeFeature` connecting two EXACT picked sketch points
 * (including offset construction planes and 3D scan sketches; zero proximity auto-pick).
 */
export function buildScanBridgeCommands(
  doc: ProjectDocument,
  params: {
    readonly start: { readonly sketchId: NodeId; readonly pointId: NodeId };
    readonly end: { readonly sketchId: NodeId; readonly pointId: NodeId };
    readonly profile: BridgeProfile;
    readonly operation: BridgeOperation;
    readonly targetBodyId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextComponentFeatureName(doc, 'Scan Bridge');
  const feature: BridgeFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'bridge',
    mode: 'two-nodes',
    nodeA: { sketchId: params.start.sketchId, pointId: params.start.pointId },
    nodeB: { sketchId: params.end.sketchId, pointId: params.end.pointId },
    profile: params.profile,
    rotationDeg: 0,
    operation: params.operation,
    ...(params.operation === 'join' && params.targetBodyId
      ? { targetBodyIds: [params.targetBodyId] }
      : {}),
  };
  return {
    featureId,
    name,
    commands: [
      addFeatureCommand(doc.activeComponentId, feature),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-bridge',
        name,
        scanId: params.scanId ?? params.start.sketchId,
        suppressed: false,
        params: {
          featureId,
          nodeA: params.start,
          nodeB: params.end,
          profileKind: params.profile.kind,
          operation: params.operation,
        },
      }),
    ],
  };
}

/** F5.4 — Emits a native parametric `LoftFeature` across 2+ distinct closed profile sketches. */
export function buildScanLoftCommands(
  doc: ProjectDocument,
  params: {
    readonly profileSketchIds: readonly NodeId[];
    readonly ruled: boolean;
    readonly targetBodyId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): {
  readonly commands: readonly Command[];
  readonly featureId: NodeId;
  readonly name: string;
} | null {
  const unique = Array.from(new Set(params.profileSketchIds));
  if (unique.length < 2) return null;
  const featureId = nextId();
  const name = nextComponentFeatureName(doc, 'Scan Loft');
  const feature: LoftFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'loft',
    profileSketchIds: unique,
    ruled: params.ruled,
    operation: params.targetBodyId ? 'join' : 'new-body',
    ...(params.targetBodyId ? { targetBodyIds: [params.targetBodyId] } : {}),
  };
  return {
    featureId,
    name,
    commands: [
      addFeatureCommand(doc.activeComponentId, feature),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-loft',
        name,
        scanId: params.scanId ?? (unique[0] as NodeId),
        suppressed: false,
        params: { featureId, profileSketchIds: unique, ruled: params.ruled },
      }),
    ],
  };
}

/** F5.6 — Emits a native `FilletFeature` (fillet or chamfer) for selected edges. */
export function buildScanFilletCommands(
  doc: ProjectDocument,
  params: {
    readonly mode: FilletMode;
    readonly edges: readonly EdgeRef[];
    readonly radiusMm: number;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): {
  readonly commands: readonly Command[];
  readonly featureId: NodeId;
  readonly name: string;
} | null {
  if (params.edges.length === 0) return null;
  const radius = Math.max(0.05, Number.isFinite(params.radiusMm) ? params.radiusMm : 1.0);
  const featureId = nextId();
  const name = nextComponentFeatureName(
    doc,
    params.mode === 'chamfer' ? 'Scan Chamfer' : 'Scan Fillet',
  );
  const feature: FilletFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'fillet',
    mode: params.mode,
    edges: [...params.edges],
    radiusMm: radius,
    ...(params.mode === 'chamfer' ? { chamferType: 'equal', distanceMm: radius } : {}),
    tangentChain: true,
  };
  return {
    featureId,
    name,
    commands: [
      addFeatureCommand(doc.activeComponentId, feature),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-fillet',
        name,
        scanId: params.scanId ?? params.edges[0]?.featureId ?? featureId,
        suppressed: false,
        params: { featureId, mode: params.mode, radiusMm: radius, edgeCount: params.edges.length },
      }),
    ],
  };
}

/** F5.6 — Checks rebuild reports so callers retain the previous valid solid on fillet failure. */
export function validateSafeFilletResult(
  result: {
    readonly status?: string;
    readonly featureReports?: readonly {
      readonly featureId: NodeId;
      readonly status: string;
      readonly message?: string;
    }[];
    readonly error?: { readonly message?: string };
  } | null,
  featureId: NodeId,
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  if (!result) return { ok: true };
  const report = result.featureReports?.find((r) => r.featureId === featureId);
  if (result.status === 'rolled-back' || report?.status === 'failed') {
    const raw =
      report?.message ??
      result.error?.message ??
      'Fillet/chamfer radius could not fit the selected edges.';
    return { ok: false, message: `${raw} Previous valid solid retained; try a smaller radius.` };
  }
  return { ok: true };
}
