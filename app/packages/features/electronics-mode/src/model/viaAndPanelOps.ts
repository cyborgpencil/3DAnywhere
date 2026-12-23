import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbPanelizationConfig,
  PcbVia,
  PcbViaKind,
} from '@3da/core';
import { roundMm } from './geometry';
import { computeWorldPads } from './ratsnest';

export type PanelBoardInstance = {
  readonly col: number;
  readonly row: number;
  readonly offsetXMm: number;
  readonly offsetYMm: number;
};

export type PanelizationLayout = {
  readonly panelWidthMm: number;
  readonly panelHeightMm: number;
  readonly originXMm: number;
  readonly originYMm: number;
  readonly instances: readonly PanelBoardInstance[];
  readonly vScoreLines: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[];
  readonly mouseBites: readonly ElectronicsPointMm[];
  readonly fiducials: readonly ElectronicsPointMm[];
};

function resolveViaSpan(
  viaKind: PcbViaKind,
  layerCount: 1 | 2 | 4,
): { startLayer: PcbCopperLayer; endLayer: PcbCopperLayer } | { error: string } {
  if (viaKind === 'buried') {
    if (layerCount < 4) return { error: 'Buried vias require a 4-layer PCB stackup.' };
    return { startLayer: 'in1', endLayer: 'in2' };
  }
  if (viaKind === 'blind') {
    if (layerCount < 4) return { error: 'Blind vias require a 4-layer PCB stackup.' };
    return { startLayer: 'top', endLayer: 'in1' };
  }
  if (viaKind === 'micro') {
    return { startLayer: 'top', endLayer: layerCount === 4 ? 'in1' : 'bottom' };
  }
  return { startLayer: 'top', endLayer: 'bottom' };
}

/** Places a typed via (through, blind, buried, or micro) with stackup validation. */
export function placeTypedVia(
  data: ElectronicsProjectData,
  opts: {
    readonly netId: string;
    readonly xMm: number;
    readonly yMm: number;
    readonly viaKind: PcbViaKind;
    readonly drillMm?: number | undefined;
    readonly diameterMm?: number | undefined;
  },
): { readonly data: ElectronicsProjectData; readonly error?: string | undefined } {
  if (data.pcb2d.layerCount < 2) {
    return { data, error: 'Vias require at least a 2-layer PCB stackup.' };
  }
  const span = resolveViaSpan(opts.viaKind, data.pcb2d.layerCount);
  if ('error' in span) return { data, error: span.error };
  const isMicro = opts.viaKind === 'micro';
  const via: PcbVia = {
    id: `via-${opts.viaKind}-${Date.now().toString(36)}-${String(data.pcb2d.vias.length)}`,
    netId: opts.netId,
    xMm: roundMm(opts.xMm),
    yMm: roundMm(opts.yMm),
    drillMm: opts.drillMm ?? (isMicro ? 0.15 : 0.3),
    diameterMm: opts.diameterMm ?? (isMicro ? 0.3 : 0.6),
    viaKind: opts.viaKind,
    startLayer: span.startLayer,
    endLayer: span.endLayer,
  };
  return { data: { ...data, pcb2d: { ...data.pcb2d, vias: [...data.pcb2d.vias, via] } } };
}

function boardRect(data: ElectronicsProjectData) {
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function isClearOfPadsAndVias(
  xMm: number,
  yMm: number,
  clearanceMm: number,
  pads: readonly {
    readonly xMm: number;
    readonly yMm: number;
    readonly wMm: number;
    readonly hMm: number;
  }[],
  vias: readonly PcbVia[],
): boolean {
  for (const p of pads) {
    if (
      Math.abs(xMm - p.xMm) < p.wMm / 2 + clearanceMm &&
      Math.abs(yMm - p.yMm) < p.hMm / 2 + clearanceMm
    ) {
      return false;
    }
  }
  for (const v of vias) {
    if (Math.hypot(xMm - v.xMm, yMm - v.yMm) < v.diameterMm / 2 + clearanceMm) return false;
  }
  return true;
}

/** Generates a regular grid of stitching vias connected to `netId` clear of pads & existing vias. */
export function generateViaStitching(
  data: ElectronicsProjectData,
  opts: {
    readonly netId: string;
    readonly spacingMm: number;
    readonly edgeMarginMm?: number | undefined;
    readonly drillMm?: number | undefined;
    readonly diameterMm?: number | undefined;
  },
): { readonly data: ElectronicsProjectData; readonly addedCount: number } {
  if (data.pcb2d.layerCount < 2) return { data, addedCount: 0 };
  const spacing = Math.max(3, opts.spacingMm);
  const margin = Math.max(1.5, opts.edgeMarginMm ?? 3);
  const drillMm = opts.drillMm ?? 0.3;
  const diameterMm = opts.diameterMm ?? 0.6;
  const b = boardRect(data);
  const pads = computeWorldPads(data);
  const added: PcbVia[] = [];
  for (let y = b.minY + margin; y <= b.maxY - margin; y += spacing) {
    for (let x = b.minX + margin; x <= b.maxX - margin; x += spacing) {
      if (!isClearOfPadsAndVias(x, y, diameterMm + 0.5, pads, [...data.pcb2d.vias, ...added])) {
        continue;
      }
      added.push({
        id: `vst-${String(data.pcb2d.vias.length + added.length)}`,
        netId: opts.netId,
        xMm: roundMm(x),
        yMm: roundMm(y),
        drillMm,
        diameterMm,
        viaKind: 'through',
        startLayer: 'top',
        endLayer: 'bottom',
      });
    }
  }
  return {
    data: { ...data, pcb2d: { ...data.pcb2d, vias: [...data.pcb2d.vias, ...added] } },
    addedCount: added.length,
  };
}

/** Generates paired guarding/shielding vias flanking traces belonging to `targetNetId`. */
export function generateViaShielding(
  data: ElectronicsProjectData,
  opts: {
    readonly targetNetId: string;
    readonly shieldNetId: string;
    readonly spacingMm: number;
    readonly offsetMm?: number | undefined;
  },
): { readonly data: ElectronicsProjectData; readonly addedCount: number } {
  if (data.pcb2d.layerCount < 2) return { data, addedCount: 0 };
  const spacing = Math.max(2.5, opts.spacingMm);
  const offset = Math.max(1.0, opts.offsetMm ?? 1.6);
  const b = boardRect(data);
  const pads = computeWorldPads(data);
  const added: PcbVia[] = [];
  for (const tr of data.pcb2d.traces) {
    if (tr.netId !== opts.targetNetId) continue;
    const len = Math.hypot(tr.x2Mm - tr.x1Mm, tr.y2Mm - tr.y1Mm);
    if (len < 1) continue;
    const ux = (tr.x2Mm - tr.x1Mm) / len;
    const uy = (tr.y2Mm - tr.y1Mm) / len;
    const nx = -uy;
    const ny = ux;
    const steps = Math.max(1, Math.floor(len / spacing));
    for (let i = 0; i <= steps; i += 1) {
      const t = (i / steps) * len;
      for (const side of [-1, 1] as const) {
        const vx = roundMm(tr.x1Mm + ux * t + nx * offset * side);
        const vy = roundMm(tr.y1Mm + uy * t + ny * offset * side);
        if (vx < b.minX + 1 || vx > b.maxX - 1 || vy < b.minY + 1 || vy > b.maxY - 1) continue;
        if (!isClearOfPadsAndVias(vx, vy, 0.9, pads, [...data.pcb2d.vias, ...added])) continue;
        added.push({
          id: `vsh-${String(data.pcb2d.vias.length + added.length)}`,
          netId: opts.shieldNetId,
          xMm: vx,
          yMm: vy,
          drillMm: 0.3,
          diameterMm: 0.6,
          viaKind: 'through',
          startLayer: 'top',
          endLayer: 'bottom',
        });
      }
    }
  }
  return {
    data: { ...data, pcb2d: { ...data.pcb2d, vias: [...data.pcb2d.vias, ...added] } },
    addedCount: added.length,
  };
}

/** Updates panelization settings on `pcb2d.panelization`. */
export function setPanelizationConfig(
  data: ElectronicsProjectData,
  config: PcbPanelizationConfig,
): ElectronicsProjectData {
  return { ...data, pcb2d: { ...data.pcb2d, panelization: config } };
}

/** Computes panel outer dimensions, board instance offsets, breakaway markers, and fiducials. */
export function computePanelizationLayout(data: ElectronicsProjectData): PanelizationLayout | null {
  const cfg = data.pcb2d.panelization;
  if (!cfg || !cfg.enabled) return null;
  const b = boardRect(data);
  const bw = Math.max(5, b.maxX - b.minX);
  const bh = Math.max(5, b.maxY - b.minY);
  const panelWidthMm = roundMm(cfg.cols * bw + (cfg.cols - 1) * cfg.gapMm + cfg.railWidthMm * 2);
  const panelHeightMm = roundMm(cfg.rows * bh + (cfg.rows - 1) * cfg.gapMm + cfg.railWidthMm * 2);
  const originXMm = roundMm(b.minX - cfg.railWidthMm);
  const originYMm = roundMm(b.minY - cfg.railWidthMm);
  const instances: PanelBoardInstance[] = [];
  const mouseBites: ElectronicsPointMm[] = [];
  const vScoreLines: { x1Mm: number; y1Mm: number; x2Mm: number; y2Mm: number }[] = [];
  for (let r = 0; r < cfg.rows; r += 1) {
    for (let c = 0; c < cfg.cols; c += 1) {
      const ox = roundMm(c * (bw + cfg.gapMm));
      const oy = roundMm(r * (bh + cfg.gapMm));
      instances.push({ col: c, row: r, offsetXMm: ox, offsetYMm: oy });
      if (cfg.breakawayKind === 'mouse-bites' && c < cfg.cols - 1) {
        const bx = roundMm(b.minX + ox + bw + cfg.gapMm / 2);
        mouseBites.push(
          { xMm: bx, yMm: roundMm(b.minY + oy + bh * 0.35) },
          { xMm: bx, yMm: roundMm(b.minY + oy + bh * 0.65) },
        );
      }
    }
  }
  if (cfg.breakawayKind === 'v-score') {
    for (let c = 1; c < cfg.cols; c += 1) {
      const x = roundMm(b.minX + c * bw + (c - 0.5) * cfg.gapMm);
      vScoreLines.push({
        x1Mm: x,
        y1Mm: originYMm,
        x2Mm: x,
        y2Mm: roundMm(originYMm + panelHeightMm),
      });
    }
    for (let r = 1; r < cfg.rows; r += 1) {
      const y = roundMm(b.minY + r * bh + (r - 0.5) * cfg.gapMm);
      vScoreLines.push({
        x1Mm: originXMm,
        y1Mm: y,
        x2Mm: roundMm(originXMm + panelWidthMm),
        y2Mm: y,
      });
    }
  }
  const fOff = Math.max(1.5, cfg.railWidthMm / 2);
  const fiducials: ElectronicsPointMm[] = cfg.fiducials
    ? [
        { xMm: roundMm(originXMm + fOff), yMm: roundMm(originYMm + fOff) },
        { xMm: roundMm(originXMm + panelWidthMm - fOff), yMm: roundMm(originYMm + fOff) },
        { xMm: roundMm(originXMm + fOff), yMm: roundMm(originYMm + panelHeightMm - fOff) },
      ]
    : [];
  return {
    panelWidthMm,
    panelHeightMm,
    originXMm,
    originYMm,
    instances,
    vScoreLines,
    mouseBites,
    fiducials,
  };
}
