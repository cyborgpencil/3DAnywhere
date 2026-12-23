import type {
  ElectronicsProjectData,
  Pcb3dOverlayClash,
  Pcb3dOverlayComponent,
  Pcb3dOverlaySpec,
  PcbFootprintInstance,
} from '@3da/core';
import { getLibraryPart } from '../library';
import { getFootprintMesh } from '../library/footprintMeshRegistry';
import type { Part3DPrimitive } from '../library/libraryTypes';
import { computeAllCopperPours } from './copperPourEngine';
import { roundMm } from './geometry';
import type { Pcb3dClearanceReport } from './pcb3dClearance';
import { computeWorldPads } from './ratsnest';

export type SolderMaskPreset = {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
};

export const PCB_SOLDER_MASK_PRESETS: readonly SolderMaskPreset[] = [
  { id: 'green', label: 'Green', hex: '#1f6f43' },
  { id: 'black', label: 'Black', hex: '#1d2126' },
  { id: 'blue', label: 'Blue', hex: '#1e4f8a' },
  { id: 'red', label: 'Red', hex: '#8f2424' },
  { id: 'white', label: 'White', hex: '#e6eaee' },
  { id: 'purple', label: 'Purple', hex: '#4b2c7a' },
];

export const DEFAULT_UNMAPPED_3D_BODY: Part3DPrimitive = {
  shape: 'box',
  wMm: 4,
  dMm: 3,
  hMm: 2,
  colorHex: '#7b8794',
};

export type Pcb3dComponentBounds = {
  readonly id: string;
  readonly partId: string;
  readonly refDes: string;
  readonly shape: Part3DPrimitive['shape'];
  readonly side: 'top' | 'bottom';
  readonly xMm: number;
  readonly yMm: number;
  readonly zBaseMm: number;
  readonly wMm: number;
  readonly dMm: number;
  readonly hMm: number;
  readonly rotationDeg: PcbFootprintInstance['rotationDeg'];
  readonly colorHex: string;
  readonly minMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly maxMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly centerMm: { readonly x: number; readonly y: number; readonly z: number };
};

function resolvePrimitiveForFootprint(
  data: ElectronicsProjectData,
  fp: PcbFootprintInstance,
): { readonly prim: Part3DPrimitive; readonly modelId: string | undefined } {
  if (fp.customModel3d) {
    return {
      prim: {
        shape: 'box',
        wMm: fp.customModel3d.boundsMm.wMm * fp.customModel3d.scale,
        dMm: fp.customModel3d.boundsMm.dMm * fp.customModel3d.scale,
        hMm: fp.customModel3d.boundsMm.hMm * fp.customModel3d.scale,
        colorHex: fp.customModel3d.colorHex ?? '#52606d',
      },
      modelId: fp.customModel3d.modelId,
    };
  }
  for (const sheet of data.sheets) {
    const part = sheet.parts.find((p) => p.id === fp.partId);
    if (!part) continue;
    const lib = getLibraryPart(part.libraryPartId, data.customLibrary);
    if (!lib) return { prim: DEFAULT_UNMAPPED_3D_BODY, modelId: undefined };
    if (lib.model3d) {
      return {
        prim: {
          shape: 'box',
          wMm: lib.model3d.boundsMm.wMm * lib.model3d.scale,
          dMm: lib.model3d.boundsMm.dMm * lib.model3d.scale,
          hMm: lib.model3d.boundsMm.hMm * lib.model3d.scale,
          colorHex: lib.model3d.colorHex ?? lib.primitive3d.colorHex,
        },
        modelId: lib.model3d.modelId,
      };
    }
    if (part.packageVariant && lib.packageVariants) {
      const variant = lib.packageVariants.find((v) => v.id === part.packageVariant);
      if (variant) return { prim: variant.primitive3d, modelId: undefined };
    }
    return { prim: lib.primitive3d, modelId: undefined };
  }
  return { prim: DEFAULT_UNMAPPED_3D_BODY, modelId: undefined };
}

/** Computes world-space 3D bounding boxes for every populated PCB footprint. */
export function buildPcb3dComponents(
  data: ElectronicsProjectData,
): readonly Pcb3dComponentBounds[] {
  const zOffset = data.pcb3d.boardOffsetZMm ?? 0;
  const thickness = data.pcb3d.thicknessMm;
  return data.pcb2d.footprints.map((fp) => {
    const { prim } = resolvePrimitiveForFootprint(data, fp);
    const rotated = fp.rotationDeg === 90 || fp.rotationDeg === 270;
    const worldW = rotated ? prim.dMm : prim.wMm;
    const worldD = rotated ? prim.wMm : prim.dMm;
    const zBase = fp.side === 'top' ? zOffset + thickness : zOffset - prim.hMm;
    const zTop = zBase + prim.hMm;
    return {
      id: fp.id,
      partId: fp.partId,
      refDes: fp.refDes,
      shape: prim.shape,
      side: fp.side,
      xMm: fp.xMm,
      yMm: fp.yMm,
      zBaseMm: roundMm(zBase),
      wMm: roundMm(prim.wMm),
      dMm: roundMm(prim.dMm),
      hMm: roundMm(prim.hMm),
      rotationDeg: fp.rotationDeg,
      colorHex: prim.colorHex,
      minMm: {
        x: roundMm(fp.xMm - worldW / 2),
        y: roundMm(fp.yMm - worldD / 2),
        z: roundMm(zBase),
      },
      maxMm: {
        x: roundMm(fp.xMm + worldW / 2),
        y: roundMm(fp.yMm + worldD / 2),
        z: roundMm(zTop),
      },
      centerMm: {
        x: roundMm(fp.xMm),
        y: roundMm(fp.yMm),
        z: roundMm(zBase + prim.hMm / 2),
      },
    };
  });
}

/** Computes world-space axis-aligned slab bounds for the FR-4 board substrate. */
export function computeBoardBounds3d(data: ElectronicsProjectData): {
  readonly minMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly maxMm: { readonly x: number; readonly y: number; readonly z: number };
} {
  const outline = data.pcb2d.boardOutlineMm;
  const xs = outline.length > 0 ? outline.map((p) => p.xMm) : [0, 60];
  const ys = outline.length > 0 ? outline.map((p) => p.yMm) : [0, 40];
  const zOffset = data.pcb3d.boardOffsetZMm ?? 0;
  return {
    minMm: { x: Math.min(...xs), y: Math.min(...ys), z: zOffset },
    maxMm: { x: Math.max(...xs), y: Math.max(...ys), z: zOffset + data.pcb3d.thicknessMm },
  };
}

function buildOverlayHoles(data: ElectronicsProjectData) {
  return [
    ...(data.pcb2d.cutouts ?? []).map((c) => ({ id: c.id, pointsMm: c.pointsMm })),
    ...(data.pcb2d.mountingHoles ?? []).map((h) => {
      const r = h.drillMm / 2;
      const pts = Array.from({ length: 12 }, (_, idx) => {
        const a = (idx / 12) * Math.PI * 2;
        return { xMm: roundMm(h.xMm + Math.cos(a) * r), yMm: roundMm(h.yMm + Math.sin(a) * r) };
      });
      return { id: h.id, pointsMm: pts };
    }),
  ];
}

function buildOverlayComponents(
  data: ElectronicsProjectData,
  components: readonly Pcb3dComponentBounds[],
  report: Pcb3dClearanceReport | null,
  focusRefDes: string | null,
): Pcb3dOverlayComponent[] {
  const severityByRef = new Map<string, 'clash' | 'warning'>();
  for (const f of report?.findings ?? []) {
    const prev = severityByRef.get(f.refDes);
    if (f.severity === 'clash' || !prev) severityByRef.set(f.refDes, f.severity);
  }
  return components.map((c) => {
    const fp = data.pcb2d.footprints.find((f) => f.id === c.id);
    const modelId = fp ? resolvePrimitiveForFootprint(data, fp).modelId : undefined;
    const customMesh = modelId ? getFootprintMesh(modelId) : undefined;
    return {
      id: c.id,
      partId: c.partId,
      refDes: c.refDes,
      shape: c.shape,
      side: c.side,
      xMm: c.xMm,
      yMm: c.yMm,
      zBaseMm: c.zBaseMm,
      wMm: c.wMm,
      dMm: c.dMm,
      hMm: c.hMm,
      rotationDeg: c.rotationDeg,
      colorHex: c.colorHex,
      clashState: severityByRef.get(c.refDes),
      focused: focusRefDes !== null && c.refDes === focusRefDes,
      ...(customMesh ? { customMesh } : {}),
    };
  });
}

/** Builds the shared `Pcb3dOverlaySpec` consumed by `@3da/render`'s retained `pcb3dLayer`. */
export function buildPcb3dOverlaySpec(
  data: ElectronicsProjectData,
  report: Pcb3dClearanceReport | null,
  focusRefDes: string | null = null,
): Pcb3dOverlaySpec {
  const pads = computeWorldPads(data);
  const pours = computeAllCopperPours(data, pads);
  const components = buildPcb3dComponents(data);
  const overlayComponents = buildOverlayComponents(data, components, report, focusRefDes);
  const holes = buildOverlayHoles(data);
  const clashes: Pcb3dOverlayClash[] = (report?.findings ?? []).map((f) => ({
    id: f.id,
    refDes: f.refDes,
    severity: f.severity,
    boxMinMm: f.boxMinMm,
    boxMaxMm: f.boxMaxMm,
    worldPointMm: f.worldPointMm,
    message: f.message,
  }));
  return {
    boardOutlineMm: data.pcb2d.boardOutlineMm,
    holes,
    boardOffsetZMm: data.pcb3d.boardOffsetZMm ?? 0,
    thicknessMm: data.pcb3d.thicknessMm,
    solderMaskColor: data.pcb3d.solderMaskColor,
    silkscreenColor: data.pcb3d.silkscreenColor,
    showCopper: data.pcb3d.showCopper !== false,
    showSilkscreen: data.pcb3d.showSilkscreen !== false,
    showComponents: data.pcb3d.showComponents !== false,
    traces: data.pcb2d.traces.map((t) => ({
      id: t.id,
      layer: t.layer,
      widthMm: t.widthMm,
      x1Mm: t.x1Mm,
      y1Mm: t.y1Mm,
      x2Mm: t.x2Mm,
      y2Mm: t.y2Mm,
    })),
    pads: pads.map((p) => ({
      id: p.id,
      side: p.side,
      xMm: p.xMm,
      yMm: p.yMm,
      wMm: p.wMm,
      hMm: p.hMm,
      kind: p.kind,
      drillMm: p.drillMm,
    })),
    vias: data.pcb2d.vias.map((v) => ({
      id: v.id,
      xMm: v.xMm,
      yMm: v.yMm,
      drillMm: v.drillMm,
      diameterMm: v.diameterMm,
    })),
    pours: pours.map((p) => ({ id: p.pourId, layer: p.layer, polygonsMm: p.polygonsMm })),
    components: overlayComponents,
    silkRects: components.map((c) => ({
      id: `silk-${c.id}`,
      side: c.side,
      xMm: c.xMm,
      yMm: c.yMm,
      wMm: roundMm(c.maxMm.x - c.minMm.x + 0.6),
      dMm: roundMm(c.maxMm.y - c.minMm.y + 0.6),
    })),
    clashes,
  };
}
