import type {
  ElectronicsPcb2D,
  ElectronicsPcb3D,
  ElectronicsProjectData,
  NodeId,
  SketchEntity,
} from '@3da/core';
import { roundMm } from './geometry';
import { applySketchToPcb, type MechanicalSketchSource } from './sketchToPcb';

export type Pcb3dSettingsPatch = Partial<
  Pick<
    ElectronicsPcb3D,
    | 'thicknessMm'
    | 'solderMaskColor'
    | 'silkscreenColor'
    | 'linkedEnclosureBodyIds'
    | 'syncedAt'
    | 'boardOffsetZMm'
    | 'minClearanceMm'
    | 'showCopper'
    | 'showSilkscreen'
    | 'showComponents'
    | 'showInPartMode'
  >
>;

export type LockedPlacementOverride = {
  readonly id: string;
  readonly xMm: number;
  readonly yMm: number;
};

/** Applies an immutable partial update to `electronics.pcb3d`. */
export function updatePcb3dSettings(
  data: ElectronicsProjectData,
  patch: Pcb3dSettingsPatch,
): ElectronicsProjectData {
  return {
    ...data,
    pcb3d: {
      ...data.pcb3d,
      ...patch,
    },
  };
}

/** Stamps `pcb3d.syncedAt` during a Push 2D -> 3D sync. */
export function pushPcb2dTo3d(
  data: ElectronicsProjectData,
  nowMs: number = Date.now(),
): ElectronicsProjectData {
  return updatePcb3dSettings(data, { syncedAt: nowMs });
}

/** Toggles whether an enclosure body ID is linked for clearance & collision checks. */
export function toggleLinkedEnclosureBody(
  data: ElectronicsProjectData,
  bodyId: NodeId,
): ElectronicsProjectData {
  const existing = data.pcb3d.linkedEnclosureBodyIds;
  const next = existing.includes(bodyId)
    ? existing.filter((id) => id !== bodyId)
    : [...existing, bodyId];
  return updatePcb3dSettings(data, { linkedEnclosureBodyIds: next });
}

/**
 * Generates clean 2D mechanical sketch entities (board outline segments + locked mounting-hole circles)
 * from `pcb2d` so the app layer can keep a linked mechanical `SketchNode` in sync on Push 2D -> 3D.
 */
export function buildMechanicalSketchEntitiesFromPcb2d(
  pcb2d: ElectronicsPcb2D,
): Record<NodeId, SketchEntity> {
  const entities: Record<NodeId, SketchEntity> = {};
  const outline = pcb2d.boardOutlineMm;
  const ptIds: NodeId[] = outline.map((_, idx) => `pcb-pt-${String(idx)}`);
  for (let i = 0; i < outline.length; i += 1) {
    const p = outline[i];
    const id = ptIds[i];
    if (!p || !id) continue;
    entities[id] = {
      id,
      kind: 'point',
      xMm: roundMm(p.xMm),
      yMm: roundMm(p.yMm),
      construction: false,
    };
  }
  for (let i = 0; i < outline.length; i += 1) {
    const aId = ptIds[i];
    const bId = ptIds[(i + 1) % outline.length];
    if (!aId || !bId) continue;
    const lineId = `pcb-edge-${String(i)}`;
    entities[lineId] = {
      id: lineId,
      kind: 'line',
      startPointId: aId,
      endPointId: bId,
      construction: false,
    };
  }
  for (const hole of pcb2d.mountingHoles ?? []) {
    if (!hole.locked) continue;
    const cId = `pcb-mh-c-${hole.id}`;
    const circId = `pcb-mh-${hole.id}`;
    entities[cId] = {
      id: cId,
      kind: 'point',
      xMm: roundMm(hole.xMm),
      yMm: roundMm(hole.yMm),
      construction: false,
    };
    entities[circId] = {
      id: circId,
      kind: 'circle',
      centerPointId: cId,
      diameterMm: roundMm(hole.drillMm),
      construction: false,
    };
  }
  return entities;
}

/**
 * Bidirectional 3D -> 2D sync: pulls updated board outline & locked mounting holes from a linked
 * mechanical sketch (when provided) and applies any 3D-nudged XY moves for locked connectors
 * and locked mounting holes back into `pcb2d`.
 */
export function pullPcb3dTo2d(
  data: ElectronicsProjectData,
  args: {
    readonly linkedSketch?: MechanicalSketchSource | null | undefined;
    readonly lockedFootprintOverrides?: readonly LockedPlacementOverride[] | undefined;
    readonly lockedHoleOverrides?: readonly LockedPlacementOverride[] | undefined;
    readonly nowMs?: number | undefined;
  },
): ElectronicsProjectData {
  const applied = args.linkedSketch ? applySketchToPcb(data, args.linkedSketch) : null;
  let next: ElectronicsProjectData = applied ? applied.data : data;
  if (args.lockedFootprintOverrides && args.lockedFootprintOverrides.length > 0) {
    const map = new Map(args.lockedFootprintOverrides.map((ov) => [ov.id, ov]));
    next = {
      ...next,
      pcb2d: {
        ...next.pcb2d,
        footprints: next.pcb2d.footprints.map((fp) => {
          const ov = fp.locked ? map.get(fp.id) : undefined;
          return ov ? { ...fp, xMm: roundMm(ov.xMm), yMm: roundMm(ov.yMm) } : fp;
        }),
      },
    };
  }
  if (args.lockedHoleOverrides && args.lockedHoleOverrides.length > 0) {
    const map = new Map(args.lockedHoleOverrides.map((ov) => [ov.id, ov]));
    next = {
      ...next,
      pcb2d: {
        ...next.pcb2d,
        mountingHoles: (next.pcb2d.mountingHoles ?? []).map((hole) => {
          const ov = hole.locked ? map.get(hole.id) : undefined;
          return ov ? { ...hole, xMm: roundMm(ov.xMm), yMm: roundMm(ov.yMm) } : hole;
        }),
      },
    };
  }
  return updatePcb3dSettings(next, { syncedAt: args.nowMs ?? Date.now() });
}
