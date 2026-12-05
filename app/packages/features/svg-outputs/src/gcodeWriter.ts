import {
  DEFAULT_KNIFE_DOWN_Z_MM,
  DEFAULT_KNIFE_UP_Z_MM,
  DRAG_KNIFE_FEED_MM_PER_MIN,
  type MachineExportSettings,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { GCODE_POSTS } from './gcodePosts';
import { planMachineExport } from './sketchPaths';
import { DEFAULT_CHORD_TOLERANCE_MM, flattenArcMm, flattenCircleMm } from './splineFlatten';
import type {
  GcodePostConfig,
  GcodeWriteResult,
  MachinePathSegment,
  PlannedCutPath,
} from './types';

function fmt(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  const clean = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return String(clean);
}

/** Scales 0..100% laser power to controller spindle S units (e.g. 0..1000 or 0..255). */
export function scaleLaserPower(powerPercent: number, maxPowerS: number): number {
  const clamped = Math.max(0, Math.min(100, powerPercent));
  return Math.round((clamped / 100) * maxPowerS);
}

function emitToolOff(
  lines: string[],
  settings: MachineExportSettings,
  post: GcodePostConfig,
): void {
  if (settings.machine === 'laser') {
    lines.push('M5');
    return;
  }
  if (settings.machine === 'drag-knife') {
    lines.push(`G0 Z${fmt(settings.knifeUpZMm ?? DEFAULT_KNIFE_UP_Z_MM)}`);
    return;
  }
  if (settings.penLiftMode === 'z') {
    lines.push(`G0 Z${fmt(settings.penUpZMm)}`);
  } else {
    lines.push(post.servoCommand(settings.penUpServo));
  }
}

function emitToolOn(
  lines: string[],
  settings: MachineExportSettings,
  post: GcodePostConfig,
  path: PlannedCutPath,
  feed: number,
): void {
  if (settings.machine === 'laser') {
    const sVal = scaleLaserPower(path.layerSetting.powerPercent, post.maxPowerS);
    const cmd = settings.powerMode === 'm4' ? 'M4' : 'M3';
    lines.push(`${cmd} S${String(sVal)}`);
    return;
  }
  if (settings.machine === 'drag-knife') {
    lines.push(`G1 Z${fmt(settings.knifeDownZMm ?? DEFAULT_KNIFE_DOWN_Z_MM)} F${String(feed)}`);
    return;
  }
  if (settings.penLiftMode === 'z') {
    lines.push(`G1 Z${fmt(settings.penDownZMm)} F${String(feed)}`);
  } else {
    lines.push(post.servoCommand(settings.penDownServo));
  }
}

function emitSegment(
  lines: string[],
  seg: MachinePathSegment,
  cursor: Vec2Mm,
  post: GcodePostConfig,
  feedSuffix: string,
): { readonly nextCursor: Vec2Mm; readonly consumedFeed: boolean } {
  if (seg.kind === 'line') {
    lines.push(`G1 X${fmt(seg.endMm.x)} Y${fmt(seg.endMm.y)}${feedSuffix}`);
    return { nextCursor: seg.endMm, consumedFeed: true };
  }
  if (seg.kind === 'arc') {
    if (post.supportsArcs) {
      const code = seg.ccw ? 'G3' : 'G2';
      const i = seg.centerMm.x - cursor.x;
      const j = seg.centerMm.y - cursor.y;
      lines.push(
        `${code} X${fmt(seg.endMm.x)} Y${fmt(seg.endMm.y)} I${fmt(i)} J${fmt(j)}${feedSuffix}`,
      );
      return { nextCursor: seg.endMm, consumedFeed: true };
    }
    const pts = flattenArcMm(
      cursor,
      seg.centerMm,
      seg.radiusMm,
      seg.endMm,
      seg.ccw,
      DEFAULT_CHORD_TOLERANCE_MM,
    );
    let sent = false;
    for (let idx = 1; idx < pts.length; idx += 1) {
      const pt = pts[idx];
      if (!pt) continue;
      lines.push(`G1 X${fmt(pt.x)} Y${fmt(pt.y)}${sent ? '' : feedSuffix}`);
      sent = true;
    }
    return { nextCursor: seg.endMm, consumedFeed: sent };
  }
  const { centerMm, radiusMm } = seg;
  if (post.supportsArcs) {
    const oppositeX = centerMm.x - radiusMm;
    const startX = centerMm.x + radiusMm;
    lines.push(`G3 X${fmt(oppositeX)} Y${fmt(centerMm.y)} I${fmt(-radiusMm)} J0${feedSuffix}`);
    lines.push(`G3 X${fmt(startX)} Y${fmt(centerMm.y)} I${fmt(radiusMm)} J0`);
    return { nextCursor: { x: startX, y: centerMm.y }, consumedFeed: true };
  }
  const pts = flattenCircleMm(centerMm, radiusMm, DEFAULT_CHORD_TOLERANCE_MM);
  let sent = false;
  for (let idx = 1; idx < pts.length; idx += 1) {
    const pt = pts[idx];
    if (!pt) continue;
    lines.push(`G1 X${fmt(pt.x)} Y${fmt(pt.y)}${sent ? '' : feedSuffix}`);
    sent = true;
  }
  return { nextCursor: { x: centerMm.x + radiusMm, y: centerMm.y }, consumedFeed: sent };
}

function emitPassSegments(
  lines: string[],
  path: PlannedCutPath,
  post: GcodePostConfig,
  feed: number,
  emitFeedOnFirst: boolean,
): void {
  let cursor = path.startMm;
  let needFeed = emitFeedOnFirst;
  for (const seg of path.segments) {
    const suffix = needFeed ? ` F${String(feed)}` : '';
    const res = emitSegment(lines, seg, cursor, post, suffix);
    cursor = res.nextCursor;
    if (res.consumedFeed) needFeed = false;
  }
}

function machineLabel(machine: MachineExportSettings['machine']): string {
  if (machine === 'laser') return 'Laser';
  if (machine === 'drag-knife') return 'Drag knife';
  return 'Pen plotter';
}

/** Generates G-code for Laser, Pen plotter, or Drag knife from a sketch and its machine settings. */
export function generateMachineGcode(
  sketch: SketchNode,
  settings: MachineExportSettings,
): GcodeWriteResult {
  const post = GCODE_POSTS[settings.controller];
  const plan = planMachineExport(sketch, settings);
  const lines: string[] = [
    post.formatComment(
      `3DAnywhere · ${sketch.name} · ${machineLabel(settings.machine)} · ${post.label}`,
    ),
    'G21',
    'G90',
  ];
  if (post.includeG17) lines.push('G17');
  emitToolOff(lines, settings, post);

  plan.paths.forEach((path, index) => {
    const feed =
      settings.machine === 'drag-knife'
        ? DRAG_KNIFE_FEED_MM_PER_MIN
        : Math.max(1, Math.round(path.layerSetting.speedMmPerMin));
    const passes = Math.max(1, Math.round(path.layerSetting.passes));
    lines.push(
      post.formatComment(
        `Path ${String(index + 1)} · ${path.layerName} · ${String(passes)}x @ F${String(feed)}`,
      ),
    );
    if (path.closed && settings.machine !== 'drag-knife') {
      lines.push(`G0 X${fmt(path.startMm.x)} Y${fmt(path.startMm.y)}`);
      emitToolOn(lines, settings, post, path, feed);
      for (let pass = 0; pass < passes; pass += 1) {
        emitPassSegments(lines, path, post, feed, pass === 0);
      }
      emitToolOff(lines, settings, post);
    } else {
      for (let pass = 0; pass < passes; pass += 1) {
        lines.push(`G0 X${fmt(path.startMm.x)} Y${fmt(path.startMm.y)}`);
        emitToolOn(lines, settings, post, path, feed);
        emitPassSegments(lines, path, post, feed, true);
        emitToolOff(lines, settings, post);
      }
    }
  });

  lines.push('M2');
  return { gcode: `${lines.join('\n')}\n`, plan };
}
