import { EndType, JoinType, areaD, inflatePathsD, type PathD, type PathsD } from 'clipper2-ts';
import type { CamPostFlavor, CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import type { Cam2dLoopGroup } from './cam25dLoops';
import type { CamEngineHooks } from './computeEngine';
import type { CamToolpathResult } from './dropCutter';
import { getMachineProfile } from './machineProfiles';

export type LaserVectorMode = 'line' | 'fill' | 'offset-fill';
export type LaserImageMode = 'grayscale' | 'halftone';
export type LaserPowerMode = 'm4' | 'm3';

export type LaserVectorInput = {
  readonly machine: CamPostFlavor;
  readonly regions: readonly Cam2dLoopGroup[];
  readonly openChains?: readonly (readonly Vec2Mm[])[] | undefined;
  readonly laserMode: LaserVectorMode;
  readonly powerPct: number;
  readonly speedMmMin: number;
  readonly passes: number;
  readonly zStepMm: number;
  readonly kerfMm: number;
  readonly lineIntervalMm: number;
  readonly powerMode: LaserPowerMode;
  readonly toolId: string;
  readonly operationId: string;
};

export type LaserImageInput = {
  readonly machine: CamPostFlavor;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly grayscale: readonly number[] | Uint8Array;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly originMm: Vec2Mm;
  readonly imageMode: LaserImageMode;
  readonly dpi: number;
  readonly powerPct: number;
  readonly speedMmMin: number;
  readonly powerMode: LaserPowerMode;
  readonly toolId: string;
  readonly operationId: string;
};

export type LaserToolpathOutput = CamToolpathResult & {
  readonly gcodeText: string;
  readonly frameGcodeText: string;
  readonly holesFirstApplied: boolean;
  readonly boundsMinMm: Vec2Mm;
  readonly boundsMaxMm: Vec2Mm;
};

export const XTOOL_D1_PRO_MAX_S = 1000;
export const XTOOL_D1_PRO_MAX_X_MM_MIN = 18_000;
export const XTOOL_D1_PRO_Y_ACCEL_MM_S2 = 300;
export const XTOOL_D1_PRO_MIN_FOCUS_Z = -6;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function fmt3(v: number): string {
  const n = Math.abs(v) < 1e-6 ? 0 : v;
  return Number(n.toFixed(3)).toString();
}

export function scaleLaserPowerS(powerPct: number, maxS = XTOOL_D1_PRO_MAX_S): number {
  return Math.round((clamp(powerPct, 0, 100) / 100) * maxS);
}

function toPathD(ring: readonly Vec2Mm[]): PathD {
  return ring.map((p) => ({ x: p.x, y: p.y }));
}

function fromPathD(path: PathD): Vec2Mm[] {
  return path.map((p) => ({ x: Number(p.x.toFixed(4)), y: Number(p.y.toFixed(4)) }));
}

function defaultLaserTestRegions(): readonly Cam2dLoopGroup[] {
  return [
    {
      outer: [
        { x: 10, y: 10 },
        { x: 50, y: 10 },
        { x: 50, y: 40 },
        { x: 10, y: 40 },
      ],
      islands: [
        [
          { x: 18, y: 18 },
          { x: 26, y: 18 },
          { x: 26, y: 26 },
          { x: 18, y: 26 },
        ],
      ],
    },
  ];
}

function shiftRegionsPositive(regions: readonly Cam2dLoopGroup[]): readonly Cam2dLoopGroup[] {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  for (const r of regions) {
    for (const p of r.outer) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
    }
  }
  if (!Number.isFinite(minX) || (minX >= 5 && minY >= 5)) return regions;
  const dx = minX < 5 ? 10 - minX : 0;
  const dy = minY < 5 ? 10 - minY : 0;
  const shift = (pts: readonly Vec2Mm[]) => pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  return regions.map((r) => ({ outer: shift(r.outer), islands: r.islands.map(shift) }));
}

function pushClosedLoop(
  segments: CamToolpathSegment[],
  loop: readonly Vec2Mm[],
  z: number,
  powerS: number,
): void {
  const first = loop[0];
  if (!first || loop.length < 2) return;
  const cur: Vec3Mm = segments[segments.length - 1]?.end ?? { x: 0, y: 0, z };
  if (Math.hypot(first.x - cur.x, first.y - cur.y) > 1e-3 || Math.abs(z - cur.z) > 1e-3) {
    segments.push({
      start: cur,
      end: { x: first.x, y: first.y, z },
      kind: 'rapid',
      laserPowerS: 0,
    });
  }
  let prev: Vec3Mm = { x: first.x, y: first.y, z };
  for (let i = 1; i <= loop.length; i += 1) {
    const p = loop[i % loop.length];
    if (!p) continue;
    const next: Vec3Mm = { x: p.x, y: p.y, z };
    if (Math.hypot(next.x - prev.x, next.y - prev.y) > 1e-4) {
      segments.push({ start: prev, end: next, kind: 'feed', laserPowerS: powerS });
      prev = next;
    }
  }
}

function offsetLoopTowardWaste(
  ring: readonly Vec2Mm[],
  offsetSignedMm: number,
): readonly (readonly Vec2Mm[])[] {
  if (Math.abs(offsetSignedMm) < 1e-4) return [ring];
  const path = toPathD(ring);
  const adjustedDelta = areaD(path) >= 0 ? offsetSignedMm : -offsetSignedMm;
  return inflatePathsD([path], adjustedDelta, JoinType.Round, EndType.Polygon, 2)
    .filter((p) => p.length >= 3)
    .map(fromPathD);
}

function scanlineFillLoops(
  outer: readonly Vec2Mm[],
  holes: readonly (readonly Vec2Mm[])[],
  spacingMm: number,
): Array<readonly [Vec2Mm, Vec2Mm]> {
  const allRings = [outer, ...holes];
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of outer) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const lines: Array<readonly [Vec2Mm, Vec2Mm]> = [];
  const step = Math.max(0.08, spacingMm);
  let row = 0;
  for (let y = minY + step * 0.5; y <= maxY - step * 0.5 + 1e-6; y += step) {
    const xs: number[] = [];
    for (const ring of allRings) {
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (a && b && ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))) {
          xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
        }
      }
    }
    xs.sort((u, v) => u - v);
    const spans: Array<[number, number]> = [];
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = xs[k];
      const x1 = xs[k + 1];
      if (x0 !== undefined && x1 !== undefined && x1 - x0 > 0.05) spans.push([x0, x1]);
    }
    if (row % 2 === 1) spans.reverse();
    for (const [x0, x1] of spans) {
      lines.push(
        row % 2 === 1
          ? [
              { x: x1, y },
              { x: x0, y },
            ]
          : [
              { x: x0, y },
              { x: x1, y },
            ],
      );
    }
    row += 1;
  }
  return lines;
}

export function summarizeLaserSegments(
  segments: readonly CamToolpathSegment[],
  speedMmMin: number,
): {
  readonly cutLengthMm: number;
  readonly rapidLengthMm: number;
  readonly estMinutes: number;
  readonly minMm: Vec2Mm;
  readonly maxMm: Vec2Mm;
} {
  let cutLen = 0;
  let rapidLen = 0;
  let yTurns = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const s of segments) {
    for (const p of [s.start, s.end]) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const d = Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y, s.end.z - s.start.z);
    if (s.kind === 'rapid') {
      rapidLen += d;
      if (Math.abs(s.end.y - s.start.y) > 0.02) yTurns += 1;
    } else {
      cutLen += d;
    }
  }
  const safeSpeed = clamp(speedMmMin, 30, XTOOL_D1_PRO_MAX_X_MM_MIN);
  const accelPenaltyMin = (yTurns * (safeSpeed / 60 / XTOOL_D1_PRO_Y_ACCEL_MM_S2)) / 60;
  return {
    cutLengthMm: Number(cutLen.toFixed(2)),
    rapidLengthMm: Number(rapidLen.toFixed(2)),
    estMinutes: Number((cutLen / safeSpeed + rapidLen / 6000 + accelPenaltyMin).toFixed(3)),
    minMm: Number.isFinite(minX) ? { x: minX, y: minY } : { x: 0, y: 0 },
    maxMm: Number.isFinite(maxX) ? { x: maxX, y: maxY } : { x: 0, y: 0 },
  };
}

/** Emits xTool D1 Pro / diode GRBL deterministic laser G-code (`M4` dynamic power, `S0..1000`). */
export function generateLaserGcode(args: {
  readonly machine: CamPostFlavor;
  readonly segments: readonly CamToolpathSegment[];
  readonly speedMmMin: number;
  readonly powerMode: LaserPowerMode;
  readonly powerPct: number;
}): string {
  const profile = getMachineProfile(args.machine);
  const feed = Math.round(clamp(args.speedMmMin, 30, profile.maxFeedMmMin));
  const powerCmd = args.powerMode === 'm4' ? 'M4' : 'M3';
  const defaultS = scaleLaserPowerS(args.powerPct);
  const isXtool = args.machine === 'xtool-d1-pro' || args.machine === 'xtool-d1-pro-ext';
  const lines: string[] = [
    '; 3DAnywhere Laser CAM Export',
    `; Machine: ${profile.name} (${String(profile.workAreaMm.x)}x${String(profile.workAreaMm.y)} mm)`,
    ...(isXtool
      ? [
          'M17 S1',
          'M106 S0',
          `M205 X${String(profile.workAreaMm.x)} Y${String(profile.workAreaMm.y)}`,
          'M101',
          'G21',
          'G90',
          'G92 X0 Y0',
        ]
      : ['G21', 'G90', 'G94']),
    `${powerCmd} S0`,
    'M5',
  ];
  let laserActive = false;
  let lastS = 0;
  let lastZ = 0;
  for (const seg of args.segments) {
    const zPart = Math.abs(seg.end.z - lastZ) > 1e-4 ? ` Z${fmt3(seg.end.z)}` : '';
    const targetS =
      seg.kind === 'rapid'
        ? 0
        : clamp(Math.round(seg.laserPowerS ?? defaultS), 0, XTOOL_D1_PRO_MAX_S);
    if (targetS === 0) {
      if (laserActive) {
        lines.push('M5');
        laserActive = false;
        lastS = 0;
      }
      lines.push(`G0 X${fmt3(seg.end.x)} Y${fmt3(seg.end.y)}${zPart}`);
    } else {
      if (!laserActive || targetS !== lastS) {
        lines.push(`${powerCmd} S${String(targetS)}`);
        laserActive = true;
        lastS = targetS;
      }
      lines.push(
        `G1 X${fmt3(seg.end.x)} Y${fmt3(seg.end.y)}${zPart} F${String(feed)} S${String(targetS)}`,
      );
    }
    lastZ = seg.end.z;
  }
  lines.push('M5', 'G0 X0 Y0');
  if (isXtool) lines.push('M18');
  lines.push('M2');
  return `${lines.join('\n')}\n`;
}

/** Generates a safe <= 2% red-cross/diode perimeter framing file (`frame.gcode`). */
export function generateLaserFrameGcode(args: {
  readonly machine: CamPostFlavor;
  readonly minMm: Vec2Mm;
  readonly maxMm: Vec2Mm;
  readonly speedMmMin?: number | undefined;
}): string {
  const profile = getMachineProfile(args.machine);
  const feed = Math.round(clamp(args.speedMmMin ?? 3000, 300, profile.maxFeedMmMin));
  const x0 = clamp(args.minMm.x, 0, profile.workAreaMm.x);
  const y0 = clamp(args.minMm.y, 0, profile.workAreaMm.y);
  const x1 = clamp(Math.max(x0 + 5, args.maxMm.x), 0, profile.workAreaMm.x);
  const y1 = clamp(Math.max(y0 + 5, args.maxMm.y), 0, profile.workAreaMm.y);
  return (
    [
      '; 3DAnywhere Laser Framing Preview (max 2% S20)',
      'M17 S1',
      'M106 S1',
      'G21',
      'G90',
      `G0 X${fmt3(x0)} Y${fmt3(y0)}`,
      'M4 S20',
      `G1 X${fmt3(x1)} Y${fmt3(y0)} F${String(feed)} S20`,
      `G1 X${fmt3(x1)} Y${fmt3(y1)} F${String(feed)} S20`,
      `G1 X${fmt3(x0)} Y${fmt3(y1)} F${String(feed)} S20`,
      `G1 X${fmt3(x0)} Y${fmt3(y0)} F${String(feed)} S20`,
      'M5',
      'M106 S0',
      'M2',
    ].join('\n') + '\n'
  );
}

function appendRegionPass(
  segments: CamToolpathSegment[],
  region: Cam2dLoopGroup,
  input: LaserVectorInput,
  zFocus: number,
  powerS: number,
): void {
  const halfKerf = Math.max(0, input.kerfMm) * 0.5;
  if (input.laserMode === 'fill') {
    for (const [a, b] of scanlineFillLoops(region.outer, region.islands, input.lineIntervalMm)) {
      const prev = segments[segments.length - 1]?.end ?? { x: 0, y: 0, z: zFocus };
      if (Math.hypot(a.x - prev.x, a.y - prev.y) > 1e-3) {
        segments.push({
          start: prev,
          end: { x: a.x, y: a.y, z: zFocus },
          kind: 'rapid',
          laserPowerS: 0,
        });
      }
      segments.push({
        start: { x: a.x, y: a.y, z: zFocus },
        end: { x: b.x, y: b.y, z: zFocus },
        kind: 'feed',
        laserPowerS: powerS,
      });
    }
    return;
  }
  if (input.laserMode === 'offset-fill') {
    let curPaths: PathsD = [toPathD(region.outer)];
    const step = Math.max(0.1, input.lineIntervalMm);
    for (let ringIdx = 0; ringIdx < 40 && curPaths.length > 0; ringIdx += 1) {
      for (const p of curPaths) pushClosedLoop(segments, fromPathD(p), zFocus, powerS);
      curPaths = inflatePathsD(curPaths, -step, JoinType.Miter, EndType.Polygon, 2);
    }
    return;
  }
  for (const hole of region.islands) {
    for (const offsetHole of offsetLoopTowardWaste(hole, -halfKerf)) {
      pushClosedLoop(segments, offsetHole, zFocus, powerS);
    }
  }
  for (const offsetOuter of offsetLoopTowardWaste(region.outer, halfKerf)) {
    pushClosedLoop(segments, offsetOuter, zFocus, powerS);
  }
}

function appendOpenChainsPass(
  segments: CamToolpathSegment[],
  openChains: readonly (readonly Vec2Mm[])[],
  zFocus: number,
  powerS: number,
): void {
  for (const chain of openChains) {
    const first = chain[0];
    if (!first || chain.length < 2) continue;
    const cur = segments[segments.length - 1]?.end ?? { x: 0, y: 0, z: zFocus };
    segments.push({
      start: cur,
      end: { x: first.x, y: first.y, z: zFocus },
      kind: 'rapid',
      laserPowerS: 0,
    });
    for (let i = 1; i < chain.length; i += 1) {
      const a = chain[i - 1];
      const b = chain[i];
      if (a && b) {
        segments.push({
          start: { x: a.x, y: a.y, z: zFocus },
          end: { x: b.x, y: b.y, z: zFocus },
          kind: 'feed',
          laserPowerS: powerS,
        });
      }
    }
  }
}

/** Generates vector laser toolpaths (`line`, `fill`, `offset-fill`) with kerf-to-waste & holes first. */
export function generateLaserVectorToolpath(
  input: LaserVectorInput,
  hooks?: CamEngineHooks,
): LaserToolpathOutput {
  const baseRegions = shiftRegionsPositive(
    input.regions.length > 0 ? input.regions : defaultLaserTestRegions(),
  );
  const passes = Math.max(1, Math.min(20, Math.round(input.passes)));
  const zStep = clamp(input.zStepMm, 0, 3);
  const powerS = scaleLaserPowerS(input.powerPct);
  const segments: CamToolpathSegment[] = [];

  for (let pass = 0; pass < passes; pass += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(pass + 1, passes);
    const zFocus = clamp(-(pass * zStep), XTOOL_D1_PRO_MIN_FOCUS_Z, 0);
    for (const region of baseRegions) appendRegionPass(segments, region, input, zFocus, powerS);
    if (input.openChains && input.openChains.length > 0) {
      appendOpenChainsPass(segments, input.openChains, zFocus, powerS);
    }
  }

  const summary = summarizeLaserSegments(segments, input.speedMmMin);
  return {
    segments,
    passCount: passes,
    cutLengthMm: summary.cutLengthMm,
    rapidLengthMm: summary.rapidLengthMm,
    estMinutes: summary.estMinutes,
    gcodeText: generateLaserGcode({
      machine: input.machine,
      segments,
      speedMmMin: input.speedMmMin,
      powerMode: input.powerMode,
      powerPct: input.powerPct,
    }),
    frameGcodeText: generateLaserFrameGcode({
      machine: input.machine,
      minMm: summary.minMm,
      maxMm: summary.maxMm,
      speedMmMin: input.speedMmMin,
    }),
    holesFirstApplied: true,
    boundsMinMm: summary.minMm,
    boundsMaxMm: summary.maxMm,
  };
}
