import type {
  CamPostFlavor,
  CamStockBox,
  CamStockSetup,
  CamTool,
  ElectronicsProjectData,
  Vec2Mm,
} from '@3da/core';
import { computeAllCopperPours } from './copperPourEngine';
import { roundMm } from './geometry';
import { computeWorldPads, type WorldPad } from './ratsnest';

export type PcbCamProfileId = 'carvera-air' | 'cncest-3040';

export type PcbCamProfileSpec = {
  readonly id: PcbCamProfileId;
  readonly label: string;
  readonly machine: CamPostFlavor;
  readonly workAreaMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly spindleRpm: number;
  readonly isolationFeedMmMin: number;
  readonly defaultIsolationDepthMm: number;
  readonly defaultPasses: number;
};

export const PCB_CAM_PROFILES: Readonly<Record<PcbCamProfileId, PcbCamProfileSpec>> = {
  'carvera-air': {
    id: 'carvera-air',
    label: 'Carvera Air (3-Axis)',
    machine: 'carvera-air',
    workAreaMm: { x: 300, y: 200, z: 130 },
    spindleRpm: 12000,
    isolationFeedMmMin: 350,
    defaultIsolationDepthMm: 0.08,
    defaultPasses: 2,
  },
  'cncest-3040': {
    id: 'cncest-3040',
    label: 'CNCEST 3040 (GRBL 1.1)',
    machine: 'grbl',
    workAreaMm: { x: 300, y: 400, z: 60 },
    spindleRpm: 10000,
    isolationFeedMmMin: 250,
    defaultIsolationDepthMm: 0.1,
    defaultPasses: 2,
  },
};

export type PcbCamDrillItem = {
  readonly id: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly diameterMm: number;
  readonly kind: 'pth' | 'npth' | 'dowel';
};

export type PcbCamLoopGroup = {
  readonly outer: readonly Vec2Mm[];
  readonly islands: readonly (readonly Vec2Mm[])[];
};

export type PcbCamHandoffSpec = {
  readonly profile: PcbCamProfileSpec;
  readonly side: 'top' | 'bottom';
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly isolationTool: CamTool;
  readonly drillTool: CamTool;
  readonly cutoutTool: CamTool;
  readonly cutDepthMm: number;
  readonly isolationPasses: number;
  readonly traceWidthMm: number;
  readonly isolationLoops: {
    readonly regions: readonly PcbCamLoopGroup[];
    readonly openChains: readonly (readonly Vec2Mm[])[];
  };
  readonly cutoutLoops: readonly (readonly Vec2Mm[])[];
  readonly drillHoles: readonly PcbCamDrillItem[];
  readonly summary: {
    readonly traceCount: number;
    readonly padCount: number;
    readonly drillCount: number;
    readonly dowelCount: number;
  };
};

function padToRect(cx: number, cy: number, w: number, h: number): Vec2Mm[] {
  const hw = w / 2;
  const hh = h / 2;
  return [
    { x: roundMm(cx - hw), y: roundMm(cy - hh) },
    { x: roundMm(cx + hw), y: roundMm(cy - hh) },
    { x: roundMm(cx + hw), y: roundMm(cy + hh) },
    { x: roundMm(cx - hw), y: roundMm(cy + hh) },
  ];
}

function buildPcbCamTools(profile: PcbCamProfileSpec) {
  const isolationTool: CamTool = {
    id: 'pcb-vbit-30',
    name: 'PCB 30 deg V-Bit',
    kind: 'vbit',
    toolNumber: 1,
    diameterMm: 3.175,
    tipAngleDeg: 30,
    tipDiameterMm: 0.1,
    fluteLengthMm: 10,
    flutes: 1,
    spindleRpm: profile.spindleRpm,
    feedMmMin: profile.isolationFeedMmMin,
    plungeMmMin: 120,
  };
  const drillTool: CamTool = {
    id: 'pcb-drill-08',
    name: 'PCB 0.8mm Carbide Drill',
    kind: 'drill',
    toolNumber: 2,
    diameterMm: 0.8,
    tipAngleDeg: 118,
    fluteLengthMm: 8,
    flutes: 2,
    spindleRpm: Math.min(10000, profile.spindleRpm),
    feedMmMin: 200,
    plungeMmMin: 100,
  };
  const cutoutTool: CamTool = {
    id: 'pcb-endmill-15',
    name: 'PCB 1.5mm Corn Endmill',
    kind: 'flat',
    toolNumber: 3,
    diameterMm: 1.5,
    fluteLengthMm: 8,
    flutes: 2,
    spindleRpm: profile.spindleRpm,
    feedMmMin: 300,
    plungeMmMin: 120,
  };
  return { isolationTool, drillTool, cutoutTool };
}

function collectCamDrills(
  data: ElectronicsProjectData,
  allPads: readonly WorldPad[],
  tx: (x: number) => number,
): PcbCamDrillItem[] {
  return [
    ...allPads
      .filter((p) => (p.kind === 'tht' || p.kind === 'npth') && (p.drillMm ?? 0) > 0)
      .map((p) => ({
        id: `pad-${p.id}`,
        xMm: tx(p.xMm),
        yMm: roundMm(p.yMm),
        diameterMm: p.drillMm ?? 0.8,
        kind: p.kind === 'tht' ? ('pth' as const) : ('npth' as const),
      })),
    ...data.pcb2d.vias.map((v) => ({
      id: `via-${v.id}`,
      xMm: tx(v.xMm),
      yMm: roundMm(v.yMm),
      diameterMm: v.drillMm,
      kind: 'pth' as const,
    })),
    ...(data.pcb2d.mountingHoles ?? []).map((h) => ({
      id: `mh-${h.id}`,
      xMm: tx(h.xMm),
      yMm: roundMm(h.yMm),
      diameterMm: h.drillMm,
      kind: h.plated ? ('pth' as const) : ('npth' as const),
    })),
    ...(data.pcb2d.flipDowels ?? []).map((d) => ({
      id: `fd-${d.id}`,
      xMm: tx(d.xMm),
      yMm: roundMm(d.yMm),
      diameterMm: d.drillMm,
      kind: 'dowel' as const,
    })),
  ];
}

function buildCamStockAndSetup(
  data: ElectronicsProjectData,
  profile: PcbCamProfileSpec,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const min = { x: roundMm(bounds.minX - 3), y: roundMm(bounds.minY - 3), z: 0 };
  const max = {
    x: roundMm(bounds.maxX + 3),
    y: roundMm(bounds.maxY + 3),
    z: data.pcb3d.thicknessMm,
  };
  const stock: CamStockBox = {
    min,
    max,
    wcsOriginMm: { x: min.x, y: min.y, z: max.z },
  };
  const setup: CamStockSetup = {
    mode: 'fixed',
    marginXyMm: 3,
    marginZTopMm: 0,
    marginZBottomMm: 0,
    fixedSizeMm: {
      x: roundMm(max.x - min.x),
      y: roundMm(max.y - min.y),
      z: roundMm(max.z - min.z),
    },
    wcsOrigin: 'stock-top-front-left',
    wcsCode: 'G54',
    machine: profile.machine,
    safeZMm: 5,
  };
  return { stock, setup };
}

/**
 * Translates 2D PCB copper geometry, drill holes (incl. flip dowels), and board outline
 * into a pure specification consumed by `camPcbIsolation.ts` (`generatePcbIsolation25d`).
 */
export function buildPcbCamHandoffSpec(
  data: ElectronicsProjectData,
  opts: {
    readonly profileId: PcbCamProfileId;
    readonly side: 'top' | 'bottom';
    readonly cutDepthMm?: number | undefined;
    readonly isolationPasses?: number | undefined;
  },
): PcbCamHandoffSpec {
  const profile = PCB_CAM_PROFILES[opts.profileId];
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const midX = (minX + maxX) / 2;
  const tx = (x: number) => (opts.side === 'bottom' ? roundMm(midX * 2 - x) : roundMm(x));

  const allPads = computeWorldPads(data);
  const pads = allPads.filter(
    (p) => p.kind === 'tht' || (p.kind === 'smd' && p.side === opts.side),
  );
  const pours = computeAllCopperPours(data, allPads).filter((p) => p.layer === opts.side);
  const traces = data.pcb2d.traces.filter((t) => t.layer === opts.side);

  const regions: PcbCamLoopGroup[] = [
    ...pads.map((pad) => ({
      outer: padToRect(tx(pad.xMm), pad.yMm, pad.wMm, pad.hMm),
      islands: [],
    })),
    ...data.pcb2d.vias.map((via) => ({
      outer: padToRect(tx(via.xMm), via.yMm, via.diameterMm, via.diameterMm),
      islands: [],
    })),
    ...pours.flatMap((pour) =>
      pour.polygonsMm
        .filter((poly) => poly.length >= 3)
        .map((poly) => ({
          outer: poly.map((pt) => ({ x: tx(pt.xMm), y: roundMm(pt.yMm) })),
          islands: [],
        })),
    ),
  ];
  const openChains: Vec2Mm[][] = traces.map((t) => [
    { x: tx(t.x1Mm), y: roundMm(t.y1Mm) },
    { x: tx(t.x2Mm), y: roundMm(t.y2Mm) },
  ]);
  const drillHoles = collectCamDrills(data, allPads, tx);
  const { stock, setup } = buildCamStockAndSetup(data, profile, { minX, maxX, minY, maxY });
  const tools = buildPcbCamTools(profile);
  const cutoutLoops: Vec2Mm[][] = [
    pts.map((p) => ({ x: tx(p.xMm), y: roundMm(p.yMm) })),
    ...(data.pcb2d.cutouts ?? []).map((c) =>
      c.pointsMm.map((p) => ({ x: tx(p.xMm), y: roundMm(p.yMm) })),
    ),
  ];
  const avgTraceW =
    traces.length > 0 ? traces.reduce((s, t) => s + t.widthMm, 0) / traces.length : 0.4;

  return {
    profile,
    side: opts.side,
    setup,
    stock,
    ...tools,
    cutDepthMm: opts.cutDepthMm ?? profile.defaultIsolationDepthMm,
    isolationPasses: opts.isolationPasses ?? profile.defaultPasses,
    traceWidthMm: roundMm(avgTraceW),
    isolationLoops: { regions, openChains },
    cutoutLoops,
    drillHoles,
    summary: {
      traceCount: traces.length,
      padCount: pads.length,
      drillCount: drillHoles.length,
      dowelCount: (data.pcb2d.flipDowels ?? []).length,
    },
  };
}
