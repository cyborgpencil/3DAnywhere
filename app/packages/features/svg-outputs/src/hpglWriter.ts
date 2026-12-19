import {
  isMachineDxfFormat,
  type CamTool,
  type MachineExportSettings,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { generateCncGcode } from './cncGcode';
import { generateMachineDxf } from './dxfWriter';
import { generateMachineGcode } from './gcodeWriter';
import { planMachineExport } from './sketchPaths';
import type { MachineOutputResult, PlannedCutPath } from './types';

export const HPGL_UNITS_PER_MM = 40;

/** Converts millimetres to integer HPGL plotter units (40 units/mm = 0.025 mm). */
export function mmToHpglUnit(mm: number): number {
  const rounded = Math.round(mm * HPGL_UNITS_PER_MM);
  return Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
}

function extractPolylinePoints(path: PlannedCutPath): Vec2Mm[] {
  const pts: Vec2Mm[] = [path.startMm];
  for (const seg of path.segments) {
    if (seg.kind === 'line') pts.push(seg.endMm);
  }
  return pts;
}

/** Formats polylines as HPGL commands (`IN;SP1;` ... `PU x,y;` / `PD ...;` ... `PU;SP0;`). */
export function formatHpglPaths(
  paths: readonly { readonly pointsMm: readonly Vec2Mm[]; readonly passes?: number }[],
): string {
  const lines: string[] = ['IN;SP1;'];
  for (const path of paths) {
    const first = path.pointsMm[0];
    if (!first || path.pointsMm.length < 2) continue;
    const passes = Math.max(1, Math.round(path.passes ?? 1));
    const startX = mmToHpglUnit(first.x);
    const startY = mmToHpglUnit(first.y);
    const pdCoords = path.pointsMm
      .slice(1)
      .map((pt) => `${String(mmToHpglUnit(pt.x))},${String(mmToHpglUnit(pt.y))}`)
      .join(',');
    for (let pass = 0; pass < passes; pass += 1) {
      lines.push(`PU ${String(startX)},${String(startY)};`);
      lines.push(`PD ${pdCoords};`);
    }
  }
  lines.push('PU;SP0;');
  return lines.join('\n');
}

/** Generates HPGL `.plt` output for a drag-knife export plan. */
export function generateDragKnifeHpgl(
  sketch: SketchNode,
  settings: MachineExportSettings,
): MachineOutputResult {
  const plan = planMachineExport(sketch, settings);
  const content = formatHpglPaths(
    plan.paths.map((path) => ({
      pointsMm: extractPolylinePoints(path),
      passes: path.layerSetting.passes,
    })),
  );
  return { content, extension: '.plt', plan };
}

/** Generates the active machine's output file content (`.nc`, `.dxf`, `.plt`, or `.gcode`). */
export function generateMachineOutput(
  sketch: SketchNode,
  settings: MachineExportSettings,
  projectName?: string,
  camTools?: readonly CamTool[],
): MachineOutputResult {
  if (settings.machine === 'cnc-router') {
    return generateCncGcode(sketch, settings, projectName, camTools);
  }
  if (isMachineDxfFormat(settings)) {
    return generateMachineDxf(sketch, settings);
  }
  if (settings.machine === 'drag-knife' && (settings.knifeFormat ?? 'gcode') === 'hpgl') {
    return generateDragKnifeHpgl(sketch, settings);
  }
  const gcodeRes = generateMachineGcode(sketch, settings);
  return { content: gcodeRes.gcode, extension: '.gcode', plan: gcodeRes.plan };
}
