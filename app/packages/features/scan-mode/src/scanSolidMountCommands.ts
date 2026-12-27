import {
  addFeatureCommand,
  addPlaneCommand,
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type ExtrudeOperation,
  type HoleFeature,
  type HoleType,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import type { ScanMountReferenceChoice } from './scanSolidTypes';

export const HOLE_METRIC_CLEARANCE_MM: Readonly<Record<'M3' | 'M4' | 'M5' | 'M6', number>> = {
  M3: 3.2,
  M4: 4.3,
  M5: 5.3,
  M6: 6.4,
};

const norm3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l <= 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / l, y: v.y / l, z: v.z / l };
};
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const nextName = (doc: ProjectDocument, prefix: string): string => {
  const c = doc.nodes[doc.activeComponentId];
  return `${prefix} ${String(c?.kind === 'component' ? c.features.filter((f) => f.name.startsWith(prefix)).length + 1 : 1)}`;
};

function makePlaneSketch(
  doc: ProjectDocument,
  name: string,
  ref: { readonly originMm: Vec3; readonly normal: Vec3; readonly xAxis: Vec3 },
  nextId: IdGenerator,
): { readonly sketchId: NodeId; readonly commands: Command[] } {
  const planeId = nextId();
  const sketchId = nextId();
  const plane = addPlaneCommand({
    id: planeId,
    kind: 'plane',
    name: `${name} Plane`,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    originMm: ref.originMm,
    normal: ref.normal,
    xAxis: ref.xAxis,
    source: { kind: 'free' },
    fixedPlacement: true,
  });
  const sk = createSketchCommand({
    id: sketchId,
    name: `${name} Sketch`,
    parentId: doc.activeComponentId,
    planeId,
    activate: false,
  });
  return { sketchId, commands: [plane, sk] };
}

function holeExtraProps(holeType: HoleType, dia: number): Partial<HoleFeature> {
  if (holeType === 'counterbore') {
    return {
      counterboreDiameterMm: Number((dia * 1.8).toFixed(2)),
      counterboreDepthMm: Number((dia * 0.85).toFixed(2)),
    };
  }
  if (holeType === 'countersink') {
    return { countersinkDiameterMm: Number((dia * 1.9).toFixed(2)), countersinkAngleDeg: 90 };
  }
  return {};
}

function holeFallback(
  doc: ProjectDocument,
  name: string,
  id: NodeId,
  ref: ScanMountReferenceChoice,
  dia: number,
  dist: number,
  nextId: IdGenerator,
): Command[] {
  const base = makePlaneSketch(doc, name, ref, nextId);
  const cId = nextId();
  return [
    ...base.commands,
    addSketchEntityCommand(base.sketchId, {
      id: cId,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(base.sketchId, {
      id: nextId(),
      kind: 'circle',
      centerPointId: cId,
      diameterMm: dia,
      construction: false,
    }),
    addFeatureCommand(doc.activeComponentId, {
      id,
      name,
      suppressed: false,
      kind: 'extrude',
      sketchId: base.sketchId,
      profileId: null,
      distanceMm: dist,
      direction: 'symmetric',
      operation: 'new-body',
    }),
  ];
}

/** F5.1 — Emits a native `HoleFeature` on a target solid, or a plane + circle extrude fallback. */
export function buildMountingHoleCommands(
  doc: ProjectDocument,
  p: {
    readonly mountRef: ScanMountReferenceChoice;
    readonly diameterMm: number;
    readonly depthMm: number;
    readonly throughAll: boolean;
    readonly holeType: HoleType;
    readonly targetSolidId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Mount Hole');
  const dia = Math.max(0.5, Number.isFinite(p.diameterMm) ? p.diameterMm : 4.3);
  const depth = Math.max(0.5, Number.isFinite(p.depthMm) ? p.depthMm : 12);
  const commands: Command[] = p.targetSolidId
    ? [
        addFeatureCommand(doc.activeComponentId, {
          id: featureId,
          name,
          suppressed: false,
          kind: 'hole',
          face: { kind: 'face', featureId: p.targetSolidId, role: 'top' },
          targetBodyId: p.targetSolidId,
          facePlane: {
            originMm: p.mountRef.originMm,
            normal: p.mountRef.normal,
            xAxis: p.mountRef.xAxis,
          },
          pointsMm: [{ x: 0, y: 0 }],
          holeType: p.holeType,
          diameterMm: dia,
          depth: p.throughAll ? 'through' : depth,
          ...holeExtraProps(p.holeType, dia),
        }),
      ]
    : holeFallback(doc, name, featureId, p.mountRef, dia, p.throughAll ? 50 : depth, nextId);
  commands.push(
    upsertScanReFeatureCommand({
      id: nextId(),
      kind: 'scan-solid-hole',
      name,
      scanId: p.scanId ?? p.mountRef.id,
      suppressed: false,
      params: {
        featureId,
        mountRefId: p.mountRef.id,
        diameterMm: dia,
        depthMm: depth,
        throughAll: p.throughAll,
        holeType: p.holeType,
      },
    }),
  );
  return { commands, featureId, name };
}

function slotEnts(
  sk: NodeId,
  len: number,
  width: number,
  angleDeg: number,
  nextId: IdGenerator,
): Command[] {
  const r = width * 0.5;
  const h = len * 0.5;
  const rad = ((Number.isFinite(angleDeg) ? angleDeg : 0) * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const pt = (x: number, y: number) => ({
    id: nextId(),
    kind: 'point' as const,
    xMm: x * ca - y * sa,
    yMm: x * sa + y * ca,
    construction: false,
  });
  const [m1, m2, t1, t2, b1, b2] = [
    pt(-h - r, 0),
    pt(h + r, 0),
    pt(-h, r),
    pt(h, r),
    pt(-h, -r),
    pt(h, -r),
  ];
  return [
    ...[m1, m2, t1, t2, b1, b2].map((e) => addSketchEntityCommand(sk, e)),
    addSketchEntityCommand(sk, {
      id: nextId(),
      kind: 'line',
      startPointId: t1.id,
      endPointId: t2.id,
      construction: false,
    }),
    addSketchEntityCommand(sk, {
      id: nextId(),
      kind: 'arc',
      startPointId: b2.id,
      endPointId: t2.id,
      midPointId: m2.id,
      construction: false,
    }),
    addSketchEntityCommand(sk, {
      id: nextId(),
      kind: 'line',
      startPointId: b2.id,
      endPointId: b1.id,
      construction: false,
    }),
    addSketchEntityCommand(sk, {
      id: nextId(),
      kind: 'arc',
      startPointId: t1.id,
      endPointId: b1.id,
      midPointId: m1.id,
      construction: false,
    }),
  ];
}

/** F5.1 — Emits an associative obround mounting slot sketch + cut/extrude feature. */
export function buildMountingSlotCommands(
  doc: ProjectDocument,
  p: {
    readonly mountRef: ScanMountReferenceChoice;
    readonly slotLengthMm: number;
    readonly widthMm: number;
    readonly depthMm: number;
    readonly angleDeg: number;
    readonly targetSolidId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): {
  readonly commands: readonly Command[];
  readonly featureId: NodeId;
  readonly sketchId: NodeId;
  readonly name: string;
} {
  const featureId = nextId();
  const name = nextName(doc, 'Mount Slot');
  const w = Math.max(0.5, Number.isFinite(p.widthMm) ? p.widthMm : 4.3);
  const l = Math.max(0.5, Number.isFinite(p.slotLengthMm) ? p.slotLengthMm : 10);
  const d = Math.max(0.5, Number.isFinite(p.depthMm) ? p.depthMm : 8);
  const rad = ((Number.isFinite(p.angleDeg) ? p.angleDeg : 0) * Math.PI) / 180;
  const n = norm3(p.mountRef.normal);
  const xb = norm3(p.mountRef.xAxis);
  const yb = norm3(cross3(n, xb));
  const xRot = norm3({
    x: xb.x * Math.cos(rad) + yb.x * Math.sin(rad),
    y: xb.y * Math.cos(rad) + yb.y * Math.sin(rad),
    z: xb.z * Math.cos(rad) + yb.z * Math.sin(rad),
  });
  const base = makePlaneSketch(
    doc,
    name,
    { originMm: p.mountRef.originMm, normal: n, xAxis: xRot },
    nextId,
  );
  const feat = p.targetSolidId
    ? {
        id: featureId,
        name,
        suppressed: false,
        kind: 'cut' as const,
        sketchId: base.sketchId,
        profileId: null,
        distanceMm: d,
        direction: 'symmetric' as const,
        targetBodyIds: [p.targetSolidId],
      }
    : {
        id: featureId,
        name,
        suppressed: false,
        kind: 'extrude' as const,
        sketchId: base.sketchId,
        profileId: null,
        distanceMm: d,
        direction: 'symmetric' as const,
        operation: 'new-body' as const,
      };
  return {
    featureId,
    sketchId: base.sketchId,
    name,
    commands: [
      ...base.commands,
      ...slotEnts(base.sketchId, l, w, p.angleDeg, nextId),
      addFeatureCommand(doc.activeComponentId, feat),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-solid-slot',
        name,
        scanId: p.scanId ?? p.mountRef.id,
        suppressed: false,
        params: { featureId, sketchId: base.sketchId, slotLengthMm: l, widthMm: w, depthMm: d },
      }),
    ],
  };
}

function buildBossSketchEntities(
  sketchId: NodeId,
  outer: number,
  pilot: number,
  nextId: IdGenerator,
): Command[] {
  const cId = nextId();
  const entities: Command[] = [
    addSketchEntityCommand(sketchId, {
      id: cId,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: nextId(),
      kind: 'circle',
      centerPointId: cId,
      diameterMm: outer,
      construction: false,
    }),
  ];
  if (pilot > 0) {
    entities.push(
      addSketchEntityCommand(sketchId, {
        id: nextId(),
        kind: 'circle',
        centerPointId: cId,
        diameterMm: pilot,
        construction: false,
      }),
    );
  }
  return entities;
}

/** F5.1 — Emits a cylindrical (or hollow collared) mounting boss from a fitted axis/plane. */
export function buildMountingBossCommands(
  doc: ProjectDocument,
  p: {
    readonly mountRef: ScanMountReferenceChoice;
    readonly outerDiaMm: number;
    readonly pilotHoleDiaMm: number;
    readonly heightMm: number;
    readonly operation: ExtrudeOperation;
    readonly targetSolidId?: NodeId | null;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): {
  readonly commands: readonly Command[];
  readonly featureId: NodeId;
  readonly sketchId: NodeId;
  readonly name: string;
} {
  const featureId = nextId();
  const name = nextName(doc, 'Mount Boss');
  const outer = Math.max(1, Number.isFinite(p.outerDiaMm) ? p.outerDiaMm : 10);
  const pilot =
    Number.isFinite(p.pilotHoleDiaMm) && p.pilotHoleDiaMm > 0 && p.pilotHoleDiaMm < outer
      ? p.pilotHoleDiaMm
      : 0;
  const h = Math.max(0.5, Number.isFinite(p.heightMm) ? p.heightMm : 8);
  const base = makePlaneSketch(doc, name, p.mountRef, nextId);
  const commands: Command[] = [
    ...base.commands,
    ...buildBossSketchEntities(base.sketchId, outer, pilot, nextId),
    addFeatureCommand(doc.activeComponentId, {
      id: featureId,
      name,
      suppressed: false,
      kind: 'extrude',
      sketchId: base.sketchId,
      profileId: null,
      distanceMm: h,
      direction: 'positive',
      operation: p.operation,
      ...(p.operation !== 'new-body' && p.targetSolidId
        ? { targetBodyIds: [p.targetSolidId] }
        : {}),
    }),
    upsertScanReFeatureCommand({
      id: nextId(),
      kind: 'scan-solid-boss',
      name,
      scanId: p.scanId ?? p.mountRef.id,
      suppressed: false,
      params: {
        featureId,
        sketchId: base.sketchId,
        outerDiaMm: outer,
        pilotHoleDiaMm: pilot,
        heightMm: h,
      },
    }),
  ];
  return { commands, featureId, sketchId: base.sketchId, name };
}
