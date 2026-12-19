import {
  formatCncToolKindLabel,
  getSketchLayers,
  reconcileCncSettings,
  type CamTool,
  type MachineExportSettings,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { computeDepthPasses } from './cncGeometry';
import { planCncToolpaths } from './cncToolpaths';
import type { CncPlan, CncTabSpan, CncToolpathOperation, MachineOutputResult } from './types';

/** Formats a CNC coordinate in millimetres with 3 decimals (normalizing `-0.000`). */
export function fmtNc(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  const clean = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return clean.toFixed(3);
}

class NcModalEmitter {
  readonly lines: string[] = [];
  private modalFeed: number | null = null;
  currentZ = 0;

  push(line: string): void {
    this.lines.push(line);
  }

  private feedWord(feed: number): string {
    const rounded = Math.max(1, Math.round(feed));
    if (this.modalFeed === rounded) return '';
    this.modalFeed = rounded;
    return ` F${String(rounded)}`;
  }

  rapidZ(zMm: number): void {
    this.lines.push(`G0 Z${fmtNc(zMm)}`);
    this.currentZ = zMm;
  }

  rapidXy(pt: Vec2Mm): void {
    this.lines.push(`G0 X${fmtNc(pt.x)} Y${fmtNc(pt.y)}`);
  }

  plungeZ(zMm: number, plungeFeed: number): void {
    this.lines.push(`G1 Z${fmtNc(zMm)}${this.feedWord(plungeFeed)}`);
    this.currentZ = zMm;
  }

  cutXy(pt: Vec2Mm, cutFeed: number): void {
    this.lines.push(`G1 X${fmtNc(pt.x)} Y${fmtNc(pt.y)}${this.feedWord(cutFeed)}`);
  }
}

function splitEdgeSubspans(
  edgeStart: number,
  edgeEnd: number,
  tabs: readonly CncTabSpan[],
): readonly { readonly start: number; readonly end: number; readonly inTab: boolean }[] {
  const breaks = [edgeStart, edgeEnd];
  for (const tab of tabs) {
    if (tab.startDistMm > edgeStart + 1e-6 && tab.startDistMm < edgeEnd - 1e-6) {
      breaks.push(tab.startDistMm);
    }
    if (tab.endDistMm > edgeStart + 1e-6 && tab.endDistMm < edgeEnd - 1e-6) {
      breaks.push(tab.endDistMm);
    }
  }
  breaks.sort((a, b) => a - b);
  const out: { readonly start: number; readonly end: number; readonly inTab: boolean }[] = [];
  for (let i = 0; i + 1 < breaks.length; i += 1) {
    const s0 = breaks[i];
    const s1 = breaks[i + 1];
    if (s0 === undefined || s1 === undefined || s1 - s0 <= 1e-7) continue;
    const mid = (s0 + s1) * 0.5;
    const inTab = tabs.some((t) => mid > t.startDistMm && mid < t.endDistMm);
    out.push({ start: s0, end: s1, inTab });
  }
  return out;
}

function emitClosedRingAtPass(
  em: NcModalEmitter,
  ring: readonly Vec2Mm[],
  passZ: number,
  tabs: readonly CncTabSpan[],
  tabZ: number,
  cutFeed: number,
  plungeFeed: number,
): void {
  const useTabs = tabs.length > 0 && passZ < tabZ - 1e-6;
  if (!useTabs) {
    if (Math.abs(em.currentZ - passZ) > 1e-6) em.plungeZ(passZ, plungeFeed);
    for (let i = 1; i <= ring.length; i += 1) {
      const pt = ring[i % ring.length];
      if (pt) em.cutXy(pt, cutFeed);
    }
    return;
  }

  let acc = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= 1e-9) continue;
    const edgeStart = acc;
    const edgeEnd = acc + len;
    acc = edgeEnd;
    for (const span of splitEdgeSubspans(edgeStart, edgeEnd, tabs)) {
      const targetZ = span.inTab ? tabZ : passZ;
      if (Math.abs(em.currentZ - targetZ) > 1e-6) {
        em.plungeZ(targetZ, plungeFeed);
      }
      const t = (span.end - edgeStart) / len;
      const pt =
        span.end >= edgeEnd - 1e-7 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      em.cutXy(pt, cutFeed);
    }
  }
}

function moveToStart(
  em: NcModalEmitter,
  start: Vec2Mm,
  safeZMm: number,
  firstInTool: boolean,
): void {
  if (firstInTool) {
    em.rapidZ(safeZMm);
    em.rapidXy(start);
    em.rapidZ(1);
  } else {
    em.rapidXy(start);
  }
}

function emitOperationMoves(
  em: NcModalEmitter,
  op: CncToolpathOperation,
  stepDownMm: number,
  tabHeightMm: number,
  cutFeed: number,
  plungeFeed: number,
  safeZMm: number,
  firstInTool: boolean,
): void {
  const passes = computeDepthPasses(op.depthMm, stepDownMm);
  const tabZ = Math.min(0, -(op.depthMm - tabHeightMm));
  let isFirstMove = firstInTool;

  if (!op.closed) {
    const pts = op.rings[0];
    const start = pts?.[0];
    if (!pts || !start || pts.length < 2) return;
    for (const passZ of passes) {
      moveToStart(em, start, safeZMm, isFirstMove);
      isFirstMove = false;
      em.plungeZ(passZ, plungeFeed);
      for (let i = 1; i < pts.length; i += 1) {
        const pt = pts[i];
        if (pt) em.cutXy(pt, cutFeed);
      }
      em.rapidZ(1);
    }
    return;
  }

  if (op.rings.length === 1) {
    const ring = op.rings[0];
    const start = ring?.[0];
    if (!ring || !start || ring.length < 3) return;
    moveToStart(em, start, safeZMm, isFirstMove);
    for (const passZ of passes) {
      emitClosedRingAtPass(em, ring, passZ, op.tabs, tabZ, cutFeed, plungeFeed);
    }
    em.rapidZ(1);
    return;
  }

  for (const passZ of passes) {
    for (const ring of op.rings) {
      const start = ring[0];
      if (!start || ring.length < 3) continue;
      moveToStart(em, start, safeZMm, isFirstMove);
      isFirstMove = false;
      emitClosedRingAtPass(em, ring, passZ, [], tabZ, cutFeed, plungeFeed);
      em.rapidZ(1);
    }
  }
}

/** Generates `.nc` GRBL/Smoothie-compatible CNC G-code for Makera Carvera Air (mm). */
export function generateCncGcode(
  sketch: SketchNode,
  settings: MachineExportSettings,
  projectName?: string,
  camTools?: readonly CamTool[],
): MachineOutputResult {
  const layers = getSketchLayers(sketch);
  const cnc = reconcileCncSettings(settings.cnc, layers);
  const cncPlan: CncPlan = planCncToolpaths(
    sketch,
    { ...settings, machine: 'cnc-router', cnc },
    camTools,
  );
  const em = new NcModalEmitter();
  const projectLabel = (projectName ?? '').trim() || 'Untitled';

  em.push('; 3DAnywhere · Carvera Air');
  em.push(`; Project: ${projectLabel}`);
  em.push(`; Sketch: ${sketch.name}`);
  em.push('G21');
  em.push('G90');
  em.push('G17');
  em.push('G54');

  cncPlan.toolGroups.forEach((group, groupIdx) => {
    if (groupIdx > 0) em.rapidZ(cnc.safeZMm);
    const spec = group.toolSpec;
    const specNote = spec
      ? ` [${formatCncToolKindLabel(spec.kind)} D=${String(spec.diameterMm)}mm${spec.angleDeg !== undefined ? ` A=${String(spec.angleDeg)}deg` : ''}]`
      : '';
    em.push(`; ${group.toolLabel}${specNote}`);
    em.push('M5');
    em.push(`M6 T${String(group.toolNumber)}`);
    em.push(`M3 S${String(cnc.spindleRpm)}`);
    group.operations.forEach((op, opIdx) => {
      emitOperationMoves(
        em,
        op,
        cnc.stepDownMm,
        cnc.tabHeightMm,
        cnc.feedMmPerMin,
        cnc.plungeMmPerMin,
        cnc.safeZMm,
        opIdx === 0,
      );
    });
  });

  em.push('M5');
  em.rapidZ(cnc.safeZMm);
  em.rapidXy({ x: 0, y: 0 });
  em.push('M30');

  return {
    content: `${em.lines.join('\n')}\n`,
    extension: '.nc',
    plan: {
      paths: [],
      travels: [],
      totalPaths: cncPlan.totalPaths,
      activeLayerCount: cncPlan.toolGroups.reduce((n, g) => n + g.operations.length, 0),
      collapsedHoleCount: 0,
      cnc: cncPlan,
    },
  };
}
