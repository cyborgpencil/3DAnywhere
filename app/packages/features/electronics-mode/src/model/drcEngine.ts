import type {
  ElectronicsDrcPresetId,
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbTraceSegment,
} from '@3da/core';
import { DRC_PRESETS, type DrcRuleSet } from './drcPresets';
import { distanceToSegmentMm, roundMm } from './geometry';
import { computeRatsnest, computeWorldPads, type WorldPad } from './ratsnest';

export type DrcRuleCode =
  | 'CLEARANCE_TRACE'
  | 'CLEARANCE_PAD'
  | 'CLEARANCE_EDGE'
  | 'MIN_TRACE_WIDTH'
  | 'MIN_DRILL'
  | 'MIN_ANNULAR_RING'
  | 'UNROUTED_AIRWIRE'
  | 'SILKSCREEN_OVER_PAD'
  | 'COURTYARD_OVERLAP'
  | 'KEEPOUT_VIOLATION'
  | 'CNC_LAYER_COUNT'
  | 'CNC_FINE_PITCH_SMD'
  | 'CNC_NON_RIVETED_VIA'
  | 'CNC_TEARDROP_OFF';

export type DrcFinding = {
  readonly id: string;
  readonly severity: 'error' | 'warning';
  readonly code: DrcRuleCode;
  readonly message: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly netId?: string | undefined;
  readonly footprintId?: string | undefined;
  readonly layer?: PcbCopperLayer | undefined;
};

export type DrcReport = {
  readonly presetId: ElectronicsDrcPresetId;
  readonly presetLabel: string;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly findings: readonly DrcFinding[];
};

function pointInPoly(px: number, py: number, poly: readonly ElectronicsPointMm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const hit =
      pi.yMm > py !== pj.yMm > py &&
      px < ((pj.xMm - pi.xMm) * (py - pi.yMm)) / (pj.yMm - pi.yMm + 1e-12) + pi.xMm;
    if (hit) inside = !inside;
  }
  return inside;
}

function minDistToPolygonEdges(
  px: number,
  py: number,
  poly: readonly ElectronicsPointMm[],
): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    const d = distanceToSegmentMm(px, py, { x1Mm: a.xMm, y1Mm: a.yMm, x2Mm: b.xMm, y2Mm: b.yMm });
    if (d < best) best = d;
  }
  return best;
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}

export function segmentsProperlyIntersect(
  a: { readonly x1Mm: number; readonly y1Mm: number; readonly x2Mm: number; readonly y2Mm: number },
  b: { readonly x1Mm: number; readonly y1Mm: number; readonly x2Mm: number; readonly y2Mm: number },
): boolean {
  return (
    ccw(a.x1Mm, a.y1Mm, b.x1Mm, b.y1Mm, b.x2Mm, b.y2Mm) !==
      ccw(a.x2Mm, a.y2Mm, b.x1Mm, b.y1Mm, b.x2Mm, b.y2Mm) &&
    ccw(a.x1Mm, a.y1Mm, a.x2Mm, a.y2Mm, b.x1Mm, b.y1Mm) !==
      ccw(a.x1Mm, a.y1Mm, a.x2Mm, a.y2Mm, b.x2Mm, b.y2Mm)
  );
}

function segmentToSegmentDistMm(a: PcbTraceSegment, b: PcbTraceSegment): number {
  if (segmentsProperlyIntersect(a, b)) return 0;
  const d1 = distanceToSegmentMm(a.x1Mm, a.y1Mm, b);
  const d2 = distanceToSegmentMm(a.x2Mm, a.y2Mm, b);
  const d3 = distanceToSegmentMm(b.x1Mm, b.y1Mm, a);
  const d4 = distanceToSegmentMm(b.x2Mm, b.y2Mm, a);
  return Math.min(d1, d2, d3, d4);
}

function checkTracesAndClearance(
  data: ElectronicsProjectData,
  rules: DrcRuleSet,
  out: DrcFinding[],
): void {
  const traces = data.pcb2d.traces;
  for (let i = 0; i < traces.length; i += 1) {
    const a = traces[i];
    if (!a) continue;
    const midX = roundMm((a.x1Mm + a.x2Mm) / 2);
    const midY = roundMm((a.y1Mm + a.y2Mm) / 2);
    if (a.widthMm < rules.minTraceWidthMm - 1e-6) {
      out.push({
        id: `drc-tw-${a.id}`,
        severity: 'error',
        code: 'MIN_TRACE_WIDTH',
        message: `Trace width ${a.widthMm.toFixed(2)} mm < ${rules.minTraceWidthMm.toFixed(2)} mm min (${rules.shortLabel}).`,
        xMm: midX,
        yMm: midY,
        netId: a.netId,
        layer: a.layer,
      });
    }
    for (let j = i + 1; j < traces.length; j += 1) {
      const b = traces[j];
      if (!b || a.layer !== b.layer || a.netId === b.netId) continue;
      const gap = segmentToSegmentDistMm(a, b) - (a.widthMm + b.widthMm) / 2;
      if (gap < rules.minClearanceMm - 1e-6) {
        out.push({
          id: `drc-ct-${a.id}-${b.id}`,
          severity: 'error',
          code: 'CLEARANCE_TRACE',
          message: `Trace-to-trace clearance ${Math.max(0, gap).toFixed(2)} mm < ${rules.minClearanceMm.toFixed(2)} mm.`,
          xMm: midX,
          yMm: midY,
          netId: a.netId,
          layer: a.layer,
        });
      }
    }
  }
}

function checkViasAndDrills(
  data: ElectronicsProjectData,
  pads: readonly WorldPad[],
  rules: DrcRuleSet,
  out: DrcFinding[],
): void {
  for (const v of data.pcb2d.vias) {
    if (v.drillMm < rules.minDrillMm - 1e-6) {
      out.push({
        id: `drc-drill-${v.id}`,
        severity: 'error',
        code: 'MIN_DRILL',
        message: `Via drill ${v.drillMm.toFixed(2)} mm < ${rules.minDrillMm.toFixed(2)} mm min.`,
        xMm: v.xMm,
        yMm: v.yMm,
        netId: v.netId,
      });
    }
    const ring = (v.diameterMm - v.drillMm) / 2;
    if (ring < rules.minAnnularRingMm - 1e-6) {
      out.push({
        id: `drc-ring-${v.id}`,
        severity: 'error',
        code: 'MIN_ANNULAR_RING',
        message: `Via annular ring ${ring.toFixed(2)} mm < ${rules.minAnnularRingMm.toFixed(2)} mm min.`,
        xMm: v.xMm,
        yMm: v.yMm,
        netId: v.netId,
      });
    }
    if (rules.warnNonRivetedVias) {
      out.push({
        id: `drc-rivet-${v.id}`,
        severity: 'warning',
        code: 'CNC_NON_RIVETED_VIA',
        message: `CNC milled via requires manual wire or rivet (${v.drillMm.toFixed(2)} mm drill).`,
        xMm: v.xMm,
        yMm: v.yMm,
        netId: v.netId,
      });
    }
  }
  for (const p of pads) {
    if (p.kind !== 'tht' || p.drillMm === undefined) continue;
    if (p.drillMm < rules.minDrillMm - 1e-6) {
      out.push({
        id: `drc-pdrill-${p.id}`,
        severity: 'error',
        code: 'MIN_DRILL',
        message: `Pad ${p.refDes}.${p.padNumber} drill ${p.drillMm.toFixed(2)} mm < ${rules.minDrillMm.toFixed(2)} mm.`,
        xMm: p.xMm,
        yMm: p.yMm,
        footprintId: p.footprintId,
      });
    }
  }
}

function checkPadClearanceAndPitch(
  pads: readonly WorldPad[],
  rules: DrcRuleSet,
  out: DrcFinding[],
): void {
  const checkedFine = new Set<string>();
  for (let i = 0; i < pads.length; i += 1) {
    const a = pads[i];
    if (!a || a.kind === 'npth') continue;
    for (let j = i + 1; j < pads.length; j += 1) {
      const b = pads[j];
      if (!b || b.kind === 'npth') continue;
      const sameLayer = a.kind === 'tht' || b.kind === 'tht' || a.side === b.side;
      if (!sameLayer) continue;
      if (a.footprintId === b.footprintId) {
        if (rules.warnFinePitchSmdMm !== null && a.kind === 'smd' && b.kind === 'smd') {
          const pitch = Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm);
          if (pitch < rules.warnFinePitchSmdMm - 1e-6 && !checkedFine.has(a.footprintId)) {
            checkedFine.add(a.footprintId);
            out.push({
              id: `drc-pitch-${a.footprintId}`,
              severity: 'warning',
              code: 'CNC_FINE_PITCH_SMD',
              message: `${a.refDes} fine-pitch SMD (${pitch.toFixed(2)} mm < ${rules.warnFinePitchSmdMm.toFixed(2)} mm CNC guide).`,
              xMm: a.xMm,
              yMm: a.yMm,
              footprintId: a.footprintId,
              layer: a.side,
            });
          }
        }
        continue;
      }
      if (a.netId !== null && a.netId === b.netId) continue;
      const dx = Math.max(0, Math.abs(a.xMm - b.xMm) - (a.wMm + b.wMm) / 2);
      const dy = Math.max(0, Math.abs(a.yMm - b.yMm) - (a.hMm + b.hMm) / 2);
      const gap = Math.hypot(dx, dy);
      if (gap < rules.minClearanceMm - 1e-6) {
        out.push({
          id: `drc-cp-${a.id}-${b.id}`,
          severity: 'error',
          code: 'CLEARANCE_PAD',
          message: `Pad clearance ${a.refDes}.${a.padNumber} ↔ ${b.refDes}.${b.padNumber} (${gap.toFixed(2)} mm < ${rules.minClearanceMm.toFixed(2)} mm).`,
          xMm: roundMm((a.xMm + b.xMm) / 2),
          yMm: roundMm((a.yMm + b.yMm) / 2),
          footprintId: a.footprintId,
          layer: a.side,
        });
      }
    }
  }
}

function checkKeepoutViolations(data: ElectronicsProjectData, out: DrcFinding[]): void {
  for (const ko of data.pcb2d.keepouts ?? []) {
    if (ko.kind === 'copper' || ko.kind === 'via') {
      for (const v of data.pcb2d.vias) {
        if (pointInPoly(v.xMm, v.yMm, ko.pointsMm)) {
          out.push({
            id: `drc-ko-via-${ko.id}-${v.id}`,
            severity: 'error',
            code: 'KEEPOUT_VIOLATION',
            message: `Via inside keepout "${ko.name}".`,
            xMm: v.xMm,
            yMm: v.yMm,
            netId: v.netId,
          });
        }
      }
    }
    if (ko.kind === 'copper') {
      for (const tr of data.pcb2d.traces) {
        if (ko.layer !== 'all' && ko.layer !== tr.layer) continue;
        const mx = (tr.x1Mm + tr.x2Mm) / 2;
        const my = (tr.y1Mm + tr.y2Mm) / 2;
        if (
          pointInPoly(tr.x1Mm, tr.y1Mm, ko.pointsMm) ||
          pointInPoly(tr.x2Mm, tr.y2Mm, ko.pointsMm) ||
          pointInPoly(mx, my, ko.pointsMm)
        ) {
          out.push({
            id: `drc-ko-tr-${ko.id}-${tr.id}`,
            severity: 'error',
            code: 'KEEPOUT_VIOLATION',
            message: `Trace inside keepout "${ko.name}".`,
            xMm: roundMm(mx),
            yMm: roundMm(my),
            netId: tr.netId,
            layer: tr.layer,
          });
        }
      }
    }
  }
}

function checkEdgeAndKeepouts(
  data: ElectronicsProjectData,
  pads: readonly WorldPad[],
  rules: DrcRuleSet,
  out: DrcFinding[],
): void {
  const outline = data.pcb2d.boardOutlineMm;
  if (outline.length >= 3) {
    for (const tr of data.pcb2d.traces) {
      const d1 = minDistToPolygonEdges(tr.x1Mm, tr.y1Mm, outline) - tr.widthMm / 2;
      const d2 = minDistToPolygonEdges(tr.x2Mm, tr.y2Mm, outline) - tr.widthMm / 2;
      const edgeGap = Math.min(d1, d2);
      if (edgeGap < rules.minEdgeClearanceMm - 1e-6) {
        out.push({
          id: `drc-edge-tr-${tr.id}`,
          severity: 'error',
          code: 'CLEARANCE_EDGE',
          message: `Trace edge clearance ${Math.max(0, edgeGap).toFixed(2)} mm < ${rules.minEdgeClearanceMm.toFixed(2)} mm.`,
          xMm: tr.x1Mm,
          yMm: tr.y1Mm,
          netId: tr.netId,
          layer: tr.layer,
        });
      }
    }
    for (const p of pads) {
      const edgeGap = minDistToPolygonEdges(p.xMm, p.yMm, outline) - Math.max(p.wMm, p.hMm) / 2;
      if (edgeGap < rules.minEdgeClearanceMm - 1e-6) {
        out.push({
          id: `drc-edge-pad-${p.id}`,
          severity: 'error',
          code: 'CLEARANCE_EDGE',
          message: `Pad ${p.refDes}.${p.padNumber} edge clearance ${Math.max(0, edgeGap).toFixed(2)} mm < ${rules.minEdgeClearanceMm.toFixed(2)} mm.`,
          xMm: p.xMm,
          yMm: p.yMm,
          footprintId: p.footprintId,
          layer: p.side,
        });
      }
    }
  }
  checkKeepoutViolations(data, out);
}

function checkCourtyardsAndSilk(
  data: ElectronicsProjectData,
  pads: readonly WorldPad[],
  out: DrcFinding[],
): void {
  const boxes = data.pcb2d.footprints.map((fp) => {
    const fpPads = pads.filter((p) => p.footprintId === fp.id);
    const minX =
      fpPads.length > 0 ? Math.min(...fpPads.map((p) => p.xMm - p.wMm / 2)) - 0.5 : fp.xMm - 2;
    const maxX =
      fpPads.length > 0 ? Math.max(...fpPads.map((p) => p.xMm + p.wMm / 2)) + 0.5 : fp.xMm + 2;
    const minY =
      fpPads.length > 0 ? Math.min(...fpPads.map((p) => p.yMm - p.hMm / 2)) - 0.5 : fp.yMm - 1.5;
    const maxY =
      fpPads.length > 0 ? Math.max(...fpPads.map((p) => p.yMm + p.hMm / 2)) + 0.5 : fp.yMm + 1.5;
    return { fp, minX, maxX, minY, maxY };
  });
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i];
    if (!a) continue;
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j];
      if (!b || a.fp.side !== b.fp.side) continue;
      if (a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY) {
        out.push({
          id: `drc-cy-${a.fp.id}-${b.fp.id}`,
          severity: 'error',
          code: 'COURTYARD_OVERLAP',
          message: `Courtyard overlap between ${a.fp.refDes} and ${b.fp.refDes}.`,
          xMm: roundMm((a.fp.xMm + b.fp.xMm) / 2),
          yMm: roundMm((a.fp.yMm + b.fp.yMm) / 2),
          footprintId: a.fp.id,
          layer: a.fp.side,
        });
      }
    }
    if (data.pcb2d.silkscreenVisible !== false) {
      const sx1 = (a.minX + a.maxX) / 2 - a.fp.refDes.length * 0.65;
      const sx2 = (a.minX + a.maxX) / 2 + a.fp.refDes.length * 0.65;
      const sy1 = a.minY - 2.3;
      const sy2 = a.minY - 0.4;
      for (const p of pads) {
        if (p.side !== a.fp.side && p.kind !== 'tht') continue;
        if (
          sx1 < p.xMm + p.wMm / 2 &&
          sx2 > p.xMm - p.wMm / 2 &&
          sy1 < p.yMm + p.hMm / 2 &&
          sy2 > p.yMm - p.hMm / 2
        ) {
          out.push({
            id: `drc-silk-${a.fp.id}-${p.id}`,
            severity: 'warning',
            code: 'SILKSCREEN_OVER_PAD',
            message: `Silkscreen "${a.fp.refDes}" overlaps pad ${p.refDes}.${p.padNumber}.`,
            xMm: p.xMm,
            yMm: p.yMm,
            footprintId: a.fp.id,
            layer: a.fp.side,
          });
        }
      }
    }
  }
}

/** Runs the full clickable PCB Design Rule Check against the active built-in preset. */
export function runPcbDrc(data: ElectronicsProjectData): DrcReport {
  const rules = DRC_PRESETS[data.pcb2d.drcPreset];
  const pads = computeWorldPads(data);
  const findings: DrcFinding[] = [];

  if (data.pcb2d.layerCount > rules.maxLayers) {
    findings.push({
      id: 'drc-cnc-layers',
      severity: 'error',
      code: 'CNC_LAYER_COUNT',
      message: `${rules.shortLabel} supports up to ${String(rules.maxLayers)} layers (board is ${String(data.pcb2d.layerCount)}-layer).`,
      xMm: 10,
      yMm: 10,
    });
  }
  if (rules.teardropsRecommended && data.pcb2d.teardropsEnabled !== true) {
    findings.push({
      id: 'drc-cnc-teardrop',
      severity: 'warning',
      code: 'CNC_TEARDROP_OFF',
      message: `${rules.shortLabel} recommends teardrop pads enabled for drill reliability.`,
      xMm: 10,
      yMm: 14,
    });
  }
  checkTracesAndClearance(data, rules, findings);
  checkViasAndDrills(data, pads, rules, findings);
  checkPadClearanceAndPitch(pads, rules, findings);
  checkEdgeAndKeepouts(data, pads, rules, findings);
  checkCourtyardsAndSilk(data, pads, findings);

  const rats = computeRatsnest(data, pads);
  for (const wire of rats.airwires) {
    findings.push({
      id: `drc-air-${wire.id}`,
      severity: 'error',
      code: 'UNROUTED_AIRWIRE',
      message: `Unrouted airwire on net ${wire.netName} (${wire.fromPadId} → ${wire.toPadId}).`,
      xMm: roundMm((wire.x1Mm + wire.x2Mm) / 2),
      yMm: roundMm((wire.y1Mm + wire.y2Mm) / 2),
      netId: wire.netId,
    });
  }
  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.length - errorCount;
  return {
    presetId: rules.id,
    presetLabel: rules.label,
    errorCount,
    warningCount,
    findings,
  };
}
