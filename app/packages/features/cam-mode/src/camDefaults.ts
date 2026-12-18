import type {
  CamOperation,
  CamProjectData,
  CamStockBox,
  CamStockSetup,
  CamTool,
  ProjectDocument,
  Vec3Mm,
} from '@3da/core';
import { resolveWcsOriginPoint } from './wcsOrigins';

export type Bounds3D = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
};

export type IndexedMeshData = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export const DEFAULT_CAM_SETUP: CamStockSetup = {
  mode: 'bbox-margin',
  marginXyMm: 2,
  marginZTopMm: 1,
  marginZBottomMm: 0,
  wcsOrigin: 'stock-top-center',
  wcsCode: 'G54',
  machine: 'carvera-air',
  safeZMm: 5,
};

export const DEFAULT_CAM_TOOLS: readonly CamTool[] = [
  {
    id: 'tool-flat-6',
    name: '6 mm 2-Flute Flat',
    kind: 'flat',
    toolNumber: 1,
    diameterMm: 6,
    fluteLengthMm: 18,
    flutes: 2,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 6 },
    group: 'Roughing',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 900,
    plungeMmMin: 300,
  },
  {
    id: 'tool-ball-3',
    name: '3 mm Ball Nose',
    kind: 'ball',
    toolNumber: 2,
    diameterMm: 3,
    fluteLengthMm: 12,
    flutes: 2,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Finishing',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 600,
    plungeMmMin: 200,
  },
  {
    id: 'tool-vbit-3',
    name: '3 mm 60° V-Bit',
    kind: 'vbit',
    toolNumber: 3,
    diameterMm: 3,
    tipAngleDeg: 60,
    fluteLengthMm: 10,
    flutes: 2,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Engraving',
    enabled: true,
    spindleRpm: 14000,
    feedMmMin: 500,
    plungeMmMin: 180,
  },
  {
    id: 'tool-drill-3',
    name: '3 mm Carbide Drill',
    kind: 'drill',
    toolNumber: 4,
    diameterMm: 3,
    tipAngleDeg: 118,
    fluteLengthMm: 20,
    flutes: 2,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Drilling',
    enabled: true,
    spindleRpm: 8000,
    feedMmMin: 250,
    plungeMmMin: 150,
  },
  {
    id: 'tool-thread-m6',
    name: '6 mm Single-Point Thread Mill',
    kind: 'thread',
    toolNumber: 5,
    diameterMm: 6,
    tipAngleDeg: 60,
    fluteLengthMm: 16,
    flutes: 3,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 6 },
    group: 'Drilling',
    enabled: true,
    spindleRpm: 10000,
    feedMmMin: 350,
    plungeMmMin: 150,
  },
  {
    id: 'tool-flat-3175',
    name: '3.175 mm 1-Flute Spiral',
    kind: 'flat',
    toolNumber: 11,
    diameterMm: 3.175,
    fluteLengthMm: 25,
    flutes: 1,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Roughing',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 800,
    plungeMmMin: 250,
  },
  {
    id: 'tool-vbit-30-02',
    name: '30° 0.2 mm V-Bit',
    kind: 'vbit',
    toolNumber: 12,
    diameterMm: 3.175,
    tipDiameterMm: 0.2,
    tipAngleDeg: 30,
    fluteLengthMm: 10,
    flutes: 1,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Engraving',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 300,
    plungeMmMin: 120,
  },
  {
    id: 'tool-corn-08',
    name: '0.8 mm Corn Bit',
    kind: 'flat',
    toolNumber: 13,
    diameterMm: 0.8,
    fluteLengthMm: 5,
    flutes: 4,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: 3.175 },
    group: 'Finishing',
    enabled: true,
    spindleRpm: 12000,
    feedMmMin: 320,
    plungeMmMin: 120,
  },
];

export const DEFAULT_FINISHING_OP: CamOperation = {
  id: 'op-finishing-1',
  name: '3D Parallel Finishing',
  suppressed: false,
  kind: 'parallel-finishing',
  toolId: 'tool-ball-3',
  targetBodyIds: [],
  stepoverMm: 0.8,
  stepdownMm: 1.5,
  stockToLeaveMm: 0,
  climb: true,
  rampLeadIn: false,
  angleDeg: 0,
};

function mergeCamToolsWithDefaults(saved: readonly CamTool[]): readonly CamTool[] {
  if (saved.length === 0) return DEFAULT_CAM_TOOLS;
  const byId = new Map(saved.map((t) => [t.id, t] as const));
  const byNum = new Map(saved.map((t) => [t.toolNumber, t] as const));
  const usedIds = new Set<string>();
  const merged: CamTool[] = [];
  for (const def of DEFAULT_CAM_TOOLS) {
    const override = byId.get(def.id) ?? byNum.get(def.toolNumber);
    if (override) {
      usedIds.add(override.id);
      merged.push(override);
    } else {
      merged.push(def);
    }
  }
  for (const extra of saved) {
    if (!usedIds.has(extra.id)) merged.push(extra);
  }
  return merged;
}

/** Returns stored CAM data or initialized Carvera Air defaults. */
export function resolveCamProject(doc: ProjectDocument): CamProjectData {
  if (!doc.cam) {
    return {
      setup: DEFAULT_CAM_SETUP,
      tools: DEFAULT_CAM_TOOLS,
      operations: [DEFAULT_FINISHING_OP],
    };
  }
  return {
    setup: doc.cam.setup,
    tools: mergeCamToolsWithDefaults(doc.cam.tools),
    operations: doc.cam.operations.length > 0 ? doc.cam.operations : [DEFAULT_FINISHING_OP],
  };
}

/** Computes world bounding box across solid body meshes, or a 20x20x10 fallback when empty. */
export function computeBodiesBoundsMm(meshes: readonly IndexedMeshData[]): Bounds3D {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const mesh of meshes) {
    const pos = mesh.positions;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const x = pos[i] ?? 0;
      const y = pos[i + 1] ?? 0;
      const z = pos[i + 2] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) {
    return { min: { x: -10, y: -10, z: 0 }, max: { x: 10, y: 10, z: 10 } };
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

/** Resolves stock bounding box + WCS origin from part bounds and setup settings. */
export function computeStockBox(bounds: Bounds3D, setup: CamStockSetup): CamStockBox {
  if (setup.stockShape === 'cylinder') {
    const hx = Math.max(10, (setup.cylinderLengthMm ?? 140) * 0.5);
    const hr = Math.max(5, (setup.cylinderDiameterMm ?? 60) * 0.5);
    return {
      min: { x: -hx, y: -hr, z: -hr },
      max: { x: hx, y: hr, z: hr },
      wcsOriginMm: { x: 0, y: 0, z: 0 },
    };
  }
  let min: Vec3Mm;
  let max: Vec3Mm;
  if (setup.mode === 'fixed' && setup.fixedSizeMm) {
    const cx = (bounds.min.x + bounds.max.x) / 2;
    const cy = (bounds.min.y + bounds.max.y) / 2;
    const sx = setup.fixedSizeMm.x / 2;
    const sy = setup.fixedSizeMm.y / 2;
    min = { x: cx - sx, y: cy - sy, z: bounds.min.z };
    max = { x: cx + sx, y: cy + sy, z: bounds.min.z + setup.fixedSizeMm.z };
  } else {
    min = {
      x: bounds.min.x - setup.marginXyMm,
      y: bounds.min.y - setup.marginXyMm,
      z: bounds.min.z - setup.marginZBottomMm,
    };
    max = {
      x: bounds.max.x + setup.marginXyMm,
      y: bounds.max.y + setup.marginXyMm,
      z: bounds.max.z + setup.marginZTopMm,
    };
  }
  const wcsOriginMm = resolveWcsOriginPoint(min, max, setup.wcsOrigin);
  return { min, max, wcsOriginMm };
}

export type CamDrillHole = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly diameterMm: number;
  readonly depthMm: number;
};

/** Extracts hole coordinates and depths from HoleFeature entries in the active component. */
export function detectPartHoles(doc: ProjectDocument, stockHeightMm = 10): CamDrillHole[] {
  const out: CamDrillHole[] = [];
  const comp = doc.nodes[doc.activeComponentId];
  if (!comp || comp.kind !== 'component') return out;
  let seq = 1;
  for (const feat of comp.features) {
    if (feat.suppressed || feat.kind !== 'hole') continue;
    const depthMm = feat.depth === 'through' ? stockHeightMm : Math.max(1, feat.depth);
    for (const pt of feat.pointsMm) {
      out.push({
        id: `hole-${String(seq)}`,
        x: pt.x,
        y: pt.y,
        diameterMm: feat.diameterMm,
        depthMm,
      });
      seq += 1;
    }
  }
  return out;
}
