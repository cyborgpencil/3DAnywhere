import {
  defaultLayerSettingFor,
  getSketchLayers,
  type MachineExportSettings,
  type NodeId,
  type SketchLayer,
  type SketchLayerIntent,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { planMachineExport } from './sketchPaths';
import type { MachineOutputResult, PlannedCutPath } from './types';

export const DXF_MAX_LAYER_NAME_LEN = 31;

const DXF_INTENT_COLORS: Readonly<Record<SketchLayerIntent, number>> = {
  cut: 1,
  engrave: 30,
  score: 2,
  draw: 6,
  extrude: 7,
};

/** Maps a sketch layer intent to its AutoCAD Color Index (ACI) for DXF R12. */
export function dxfLayerColorForIntent(intent: SketchLayerIntent): number {
  return DXF_INTENT_COLORS[intent];
}

/** Reduces a sketch layer name to `[A-Za-z0-9_-]` at most 31 characters. */
export function sanitizeDxfLayerName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, DXF_MAX_LAYER_NAME_LEN);
  return cleaned || 'LAYER';
}

export type DxfLayerEntry = {
  readonly id: NodeId;
  readonly dxfName: string;
  readonly colorIndex: number;
};

/** Assigns unique DXF layer names (case-insensitive, <= 31 chars) for exported sketch layers. */
export function buildDxfLayerEntries(layers: readonly SketchLayer[]): readonly DxfLayerEntry[] {
  const used = new Set<string>();
  return layers.map((layer) => {
    const base = sanitizeDxfLayerName(layer.name);
    let candidate = base;
    let suffixNum = 2;
    while (used.has(candidate.toLowerCase())) {
      const suffix = `_${String(suffixNum)}`;
      const stem = base.slice(0, Math.max(1, DXF_MAX_LAYER_NAME_LEN - suffix.length));
      candidate = `${stem}${suffix}`;
      suffixNum += 1;
    }
    used.add(candidate.toLowerCase());
    return {
      id: layer.id,
      dxfName: candidate,
      colorIndex: dxfLayerColorForIntent(layer.intent),
    };
  });
}

/** Formats a millimetre coordinate or bulge with 4 decimal places (never `-0.0000`). */
export function fmtDxf(value: number): string {
  const rounded = Math.round(value * 10_000) / 10_000;
  const clean = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return clean.toFixed(4);
}

/** Computes DXF vertex bulge `tan(sweep / 4)` (negative for clockwise arcs). */
export function computeArcBulge(
  startMm: Vec2Mm,
  centerMm: Vec2Mm,
  endMm: Vec2Mm,
  ccw: boolean,
): number {
  const a0 = Math.atan2(startMm.y - centerMm.y, startMm.x - centerMm.x);
  const a1 = Math.atan2(endMm.y - centerMm.y, endMm.x - centerMm.x);
  let sweep = ccw ? a1 - a0 : a0 - a1;
  while (sweep <= 0) sweep += Math.PI * 2;
  while (sweep >= Math.PI * 2) sweep -= Math.PI * 2;
  return Math.tan((ccw ? sweep : -sweep) / 4);
}

function emitCircleEntity(
  lines: string[],
  layerName: string,
  centerMm: Vec2Mm,
  radiusMm: number,
): void {
  lines.push(
    '0',
    'CIRCLE',
    '8',
    layerName,
    '10',
    fmtDxf(centerMm.x),
    '20',
    fmtDxf(centerMm.y),
    '40',
    fmtDxf(radiusMm),
  );
}

type PolyVertex = {
  readonly pt: Vec2Mm;
  readonly bulge?: number | undefined;
};

function collectPolylineVertices(path: PlannedCutPath): PolyVertex[] {
  const vertices: PolyVertex[] = [];
  let cursor = path.startMm;
  for (const seg of path.segments) {
    if (seg.kind === 'line') {
      vertices.push({ pt: cursor });
      cursor = seg.endMm;
    } else if (seg.kind === 'arc') {
      const bulge = computeArcBulge(cursor, seg.centerMm, seg.endMm, seg.ccw);
      vertices.push({ pt: cursor, bulge });
      cursor = seg.endMm;
    }
  }
  const closedOnStart =
    path.closed && Math.hypot(cursor.x - path.startMm.x, cursor.y - path.startMm.y) <= 1e-4;
  if (!closedOnStart) {
    vertices.push({ pt: cursor });
  }
  return vertices;
}

function emitPolylineEntity(lines: string[], layerName: string, path: PlannedCutPath): void {
  const vertices = collectPolylineVertices(path);
  if (vertices.length < 2) return;
  lines.push('0', 'POLYLINE', '8', layerName, '66', '1', '70', path.closed ? '1' : '0');
  for (const v of vertices) {
    lines.push('0', 'VERTEX', '8', layerName, '10', fmtDxf(v.pt.x), '20', fmtDxf(v.pt.y));
    if (v.bulge !== undefined && Math.abs(v.bulge) > 1e-9) {
      lines.push('42', fmtDxf(v.bulge));
    }
  }
  lines.push('0', 'SEQEND', '8', layerName);
}

function appendHeaderAndTables(lines: string[], layerEntries: readonly DxfLayerEntry[]): void {
  lines.push(
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(layerEntries.length),
  );
  for (const entry of layerEntries) {
    lines.push(
      '0',
      'LAYER',
      '2',
      entry.dxfName,
      '70',
      '0',
      '62',
      String(entry.colorIndex),
      '6',
      'CONTINUOUS',
    );
  }
  lines.push('0', 'ENDTAB', '0', 'ENDSEC');
}

/** Formats exported layers and planned paths as ASCII DXF release 12 (`AC1009`) in mm with LF endings. */
export function formatDxfDocument(
  exportedLayers: readonly SketchLayer[],
  paths: readonly PlannedCutPath[],
): string {
  const layerEntries = buildDxfLayerEntries(exportedLayers);
  const layerNameById = new Map<NodeId, string>(layerEntries.map((e) => [e.id, e.dxfName]));
  const lines: string[] = [];
  appendHeaderAndTables(lines, layerEntries);
  lines.push('0', 'SECTION', '2', 'ENTITIES');
  for (const path of paths) {
    const layerName = layerNameById.get(path.layerId) ?? sanitizeDxfLayerName(path.layerName);
    const firstSeg = path.segments[0];
    if (path.kind === 'circle' && firstSeg?.kind === 'circle') {
      emitCircleEntity(lines, layerName, firstSeg.centerMm, firstSeg.radiusMm);
    } else {
      emitPolylineEntity(lines, layerName, path);
    }
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

/** Generates ASCII DXF release 12 output for Laser or Drag knife exports. */
export function generateMachineDxf(
  sketch: SketchNode,
  settings: MachineExportSettings,
): MachineOutputResult {
  const plan = planMachineExport(sketch, settings);
  const exportedLayers = getSketchLayers(sketch).filter((layer) => {
    const layerSetting =
      settings.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, settings.machine);
    return layerSetting.enabled;
  });
  const content = formatDxfDocument(exportedLayers, plan.paths);
  return { content, extension: '.dxf', plan };
}
