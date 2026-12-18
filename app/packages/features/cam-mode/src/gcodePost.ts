import type {
  CamOperation,
  CamStockBox,
  CamStockSetup,
  CamTool,
  CamToolpathSegment,
  Vec3Mm,
} from '@3da/core';
import type { CamDrillCycle } from './drilling';
import { appendToolpathIrLines } from './gcodeIrPost';
import type { CamToolpathIR } from './toolpathIr';

export const CARVERA_AIR_MAX_RPM = 13_000;

export const CAM_POST_DIALECTS = {
  'carvera-air': 'carvera-air@1',
  grbl: 'grbl@1.1',
  smoothie: 'smoothie@1',
  linuxcnc: 'linuxcnc@2',
  'xtool-d1-pro': 'xtool-d1-pro@1',
  'xtool-d1-pro-ext': 'xtool-d1-pro-ext@1',
  'diode-laser-grbl': 'diode-laser-grbl@1.1',
} as const;

export type CamPostDialectVersion = (typeof CAM_POST_DIALECTS)[keyof typeof CAM_POST_DIALECTS];

export type MultiOpGcodeEntry = {
  readonly operation: CamOperation;
  readonly tool: CamTool;
  readonly segments: readonly CamToolpathSegment[];
  readonly ir?: CamToolpathIR | undefined;
  readonly drillCycles?: readonly CamDrillCycle[] | undefined;
  readonly customBlocks?: readonly string[] | undefined;
};

export type MultiOpGcodeInput = {
  readonly projectName?: string | undefined;
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly operations: readonly MultiOpGcodeEntry[];
  readonly units?: 'mm' | 'in' | undefined;
  readonly maxSpindleRpm?: number | undefined;
};

export type GenerateGcodeInput = {
  readonly setup: CamStockSetup;
  readonly tool: CamTool;
  readonly operation: CamOperation;
  readonly stock: CamStockBox;
  readonly segments: readonly CamToolpathSegment[];
  readonly ir?: CamToolpathIR | undefined;
  readonly drillCycles?: readonly CamDrillCycle[] | undefined;
  readonly units?: 'mm' | 'in' | undefined;
  readonly customBlocks?: readonly string[] | undefined;
  readonly maxSpindleRpm?: number | undefined;
};

const MKR_TOOL_TYPE: Readonly<Record<string, string>> = {
  flat: 'flat end',
  ball: 'ball nose',
  vbit: 'v-bit',
  drill: 'drill',
  bull: 'bull nose',
  engrave: 'engraving',
  tapered: 'tapered ball nose',
  thread: 'thread',
  chamfer: 'v-bit',
};

const WCS_INDEX: Readonly<Record<string, number>> = {
  G54: 0,
  G55: 1,
  G56: 2,
  G57: 3,
  G58: 4,
  G59: 5,
  'G59.1': 6,
  'G59.2': 7,
  'G59.3': 8,
};

const ORIGIN_TYPE_NAME: Readonly<Record<string, string>> = {
  'stock-top-front-left': 'topFrontLeft',
  'stock-top-center': 'topCenter',
  'part-origin': 'partOrigin',
};

function fmt(n: number): string {
  if (!Number.isFinite(n)) {
    throw new Error('Non-finite coordinate encountered in G-code post.');
  }
  return n.toFixed(3);
}

function wcsPt(pt: Vec3Mm, origin: Vec3Mm): Vec3Mm {
  return { x: pt.x - origin.x, y: pt.y - origin.y, z: pt.z - origin.z };
}

function validateFeed(feedMmMin: number): number {
  if (!Number.isFinite(feedMmMin) || feedMmMin <= 0) {
    throw new Error(`Invalid cutting feed rate (${String(feedMmMin)} mm/min); must be > 0.`);
  }
  return Math.round(feedMmMin);
}

function stripCommentsForCheck(raw: string): string {
  const noParens = raw.replace(/\([^)]*\)/g, ' ');
  const semi = noParens.indexOf(';');
  return (semi >= 0 ? noParens.slice(0, semi) : noParens).toUpperCase();
}

function sanitizeLine(raw: string): string | null {
  const codeOnly = stripCommentsForCheck(raw);
  if (/\bG0*20\b/.test(codeOnly)) {
    throw new Error('G20 inch mode is not allowed; CAM post enforces millimetres (G21).');
  }
  if (!/\bG28\.1\b/i.test(raw)) return raw;
  const cleaned = raw
    .replace(/\bG28\.1\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function buildMkrPreviewHeaders(setup: CamStockSetup, tool: CamTool, stock: CamStockBox): string[] {
  const mkrType = MKR_TOOL_TYPE[tool.kind] ?? 'flat end';
  const safeName = tool.name.replace(/[\r\n|]+/g, ' ').trim();
  const angle = tool.tipAngleDeg ?? (tool.kind === 'drill' ? 118 : tool.kind === 'vbit' ? 60 : 0);
  const cornerRadius = tool.cornerRadiusMm ?? (tool.kind === 'ball' ? tool.diameterMm / 2 : 0);
  const tipDiameter = tool.tipDiameterMm ?? (tool.kind === 'flat' ? tool.diameterMm : 0);
  const stickLength = Math.max(tool.fluteLengthMm + 6, 20);
  const dx = Math.max(0, stock.max.x - stock.min.x);
  const dy = Math.max(0, stock.max.y - stock.min.y);
  const dz = Math.max(0, stock.max.z - stock.min.z);
  const cx = (stock.min.x + stock.max.x) / 2;
  const cy = (stock.min.y + stock.max.y) / 2;
  const cz = (stock.min.z + stock.max.z) / 2;
  const ox = stock.wcsOriginMm.x - cx;
  const oy = stock.wcsOriginMm.y - cy;
  const oz = stock.wcsOriginMm.z - cz;
  const wcsId = WCS_INDEX[setup.wcsCode] ?? 0;
  const originType = ORIGIN_TYPE_NAME[setup.wcsOrigin] ?? 'topCenter';
  const stockLine =
    setup.stockShape === 'cylinder'
      ? `;@MKR|STOCK|id=cylinder|length=${fmt(setup.cylinderLengthMm ?? dx)}|width=0.000|height=0.000|diameter=${fmt(setup.cylinderDiameterMm ?? dy)}`
      : `;@MKR|STOCK|id=cuboid|length=${fmt(dx)}|width=${fmt(dy)}|height=${fmt(dz)}|diameter=0.000`;
  return [
    `;@MKR|TOOL|number=${String(tool.toolNumber)}|id=${tool.id}|name=${safeName}|type=${mkrType}|handlediameter=${fmt(tool.diameterMm)}|sticklength=${fmt(stickLength)}|shoulderlength=${fmt(tool.fluteLengthMm)}|flutelength=${fmt(tool.fluteLengthMm)}|diameter=${fmt(tool.diameterMm)}|tipdiameter=${fmt(tipDiameter)}|cornerradius=${fmt(cornerRadius)}|angle=${fmt(angle)}|halfAngle=${fmt(angle / 2)}`,
    stockLine,
    `;@MKR|ORIGIN|id=${String(wcsId)}|type_name=${originType}|x=${fmt(ox)}|y=${fmt(oy)}|z=${fmt(oz)}`,
  ];
}

function resolveSpindleRpm(
  setup: CamStockSetup,
  tool: CamTool,
  maxOverride?: number,
): { readonly rpm: number; readonly clamped: boolean; readonly maxRpm: number } {
  const raw = Math.max(0, Math.round(tool.spindleRpm));
  const maxRpm =
    maxOverride ??
    (setup.machine === 'carvera-air' ? CARVERA_AIR_MAX_RPM : Number.MAX_SAFE_INTEGER);
  if (raw > maxRpm) {
    return { rpm: maxRpm, clamped: true, maxRpm };
  }
  return { rpm: raw, clamped: false, maxRpm };
}

function buildHeader(
  setup: CamStockSetup,
  tool: CamTool,
  operation: CamOperation,
  stock: CamStockBox,
  maxSpindleRpm?: number,
): string[] {
  const toolLine =
    setup.machine === 'grbl'
      ? `(Tool T${String(tool.toolNumber)} - no auto tool changer)`
      : setup.machine === 'linuxcnc'
        ? `T${String(tool.toolNumber)} M6 G43 H${String(tool.toolNumber)}`
        : `T${String(tool.toolNumber)} M6`;
  const spindle = resolveSpindleRpm(setup, tool, maxSpindleRpm);
  const lines = [
    '%',
    `(3DAnywhere CAM - ${operation.name})`,
    `(Post: ${setup.machine} | Tool: T${String(tool.toolNumber)} ${tool.name})`,
  ];
  if (setup.machine === 'carvera-air') {
    lines.push(...buildMkrPreviewHeaders(setup, tool, stock));
  }
  lines.push('G21 G90 G17 G94');
  if (setup.machine === 'linuxcnc') {
    lines.push('G64 P0.05');
  }
  lines.push(setup.wcsCode, toolLine);
  if (spindle.clamped) {
    lines.push(`(Spindle RPM clamped to ${String(spindle.maxRpm)})`);
  }
  lines.push(`M3 S${String(spindle.rpm)}`);
  return lines;
}

function appendExpandedSingleDrill(
  lines: string[],
  c: CamDrillCycle,
  origin: Vec3Mm,
  defaultSafeZ: number,
): void {
  const x = fmt(c.xMm - origin.x);
  const y = fmt(c.yMm - origin.y);
  const zBottom = c.zBottomMm - origin.z;
  const r = c.retractZMm - origin.z;
  const safeZ = c.safeZMm !== undefined ? c.safeZMm - origin.z : Math.max(r + 1, defaultSafeZ);
  const feed = validateFeed(c.feedMmMin);

  lines.push(`G0 Z${fmt(safeZ)}`, `G0 X${x} Y${y}`, `G0 Z${fmt(r)}`);
  if (c.cycle === 'G83' || c.cycle === 'G73') {
    const peck = Math.max(0.1, c.peckMm);
    const chipBreak = Math.max(0.2, c.chipBreakRetractMm ?? 1.0);
    let curZ = r;
    let first = true;
    while (curZ > zBottom + 1e-4) {
      const nextZ = Math.max(zBottom, curZ - peck);
      if (!first && c.cycle === 'G83') {
        lines.push(`G0 Z${fmt(Math.min(r, curZ + 0.5))}`);
      }
      lines.push(`G1 Z${fmt(nextZ)} F${String(feed)}`);
      if (nextZ <= zBottom + 1e-4) {
        if (c.dwellSec && c.dwellSec > 0) lines.push(`G4 P${fmt(c.dwellSec)}`);
        lines.push(`G0 Z${fmt(r)}`);
        break;
      }
      const retractTarget = c.cycle === 'G73' ? Math.min(r, nextZ + chipBreak) : r;
      lines.push(`G0 Z${fmt(retractTarget)}`);
      curZ = nextZ;
      first = false;
    }
  } else {
    lines.push(`G1 Z${fmt(zBottom)} F${String(feed)}`);
    if (c.cycle === 'G82' && c.dwellSec && c.dwellSec > 0) {
      lines.push(`G4 P${fmt(c.dwellSec)}`);
    }
    lines.push(`G0 Z${fmt(r)}`);
  }
  lines.push(`G0 Z${fmt(safeZ)}`);
}

function appendLinuxCncDrillLines(
  lines: string[],
  cycles: readonly CamDrillCycle[],
  origin: Vec3Mm,
): void {
  let active = false;
  let activeCycle: CamDrillCycle['cycle'] | null = null;
  for (const c of cycles) {
    const x = fmt(c.xMm - origin.x);
    const y = fmt(c.yMm - origin.y);
    const z = fmt(c.zBottomMm - origin.z);
    const r = fmt(c.retractZMm - origin.z);
    const feed = validateFeed(c.feedMmMin);
    if (!active || activeCycle !== c.cycle) {
      if (active) lines.push('G80');
      const q = c.cycle === 'G83' || c.cycle === 'G73' ? ` Q${fmt(Math.max(0.1, c.peckMm))}` : '';
      const p = c.cycle === 'G82' && c.dwellSec && c.dwellSec > 0 ? ` P${fmt(c.dwellSec)}` : '';
      lines.push(`G98 ${c.cycle} X${x} Y${y} Z${z} R${r}${q}${p} F${String(feed)}`);
      active = true;
      activeCycle = c.cycle;
    } else {
      lines.push(`X${x} Y${y}`);
    }
  }
  if (active) lines.push('G80');
}

function hasRotaryMotion(
  operation: CamOperation,
  segments: readonly CamToolpathSegment[],
): boolean {
  if (operation.kind === 'rotary-indexed' || operation.kind === 'rotary-wrap') return true;
  return segments.some((s) => s.aDeg !== undefined);
}

function ensureFeedMode(
  lines: string[],
  target: 'G93' | 'G94',
  state: { feedMode: 'G93' | 'G94'; prevRate: number },
): void {
  if (state.feedMode === target) return;
  lines.push(target);
  state.feedMode = target;
  state.prevRate = -1;
}

function appendSegmentLines(
  lines: string[],
  segments: readonly CamToolpathSegment[],
  tool: CamTool,
  origin: Vec3Mm,
  setup?: CamStockSetup,
  operation?: CamOperation,
): void {
  if (
    setup?.machine === 'grbl' &&
    ((operation && hasRotaryMotion(operation, segments)) ||
      segments.some((s) => s.aDeg !== undefined))
  ) {
    throw new Error('GRBL 1.1 dialect does not support A-axis rotary moves (error:20 guard).');
  }
  const state = { feedMode: 'G94' as 'G93' | 'G94', prevRate: -1 };
  let lastEnd: Vec3Mm | null = null;
  let lastA: number | undefined;
  for (const seg of segments) {
    const start = seg.aDeg !== undefined ? seg.start : wcsPt(seg.start, origin);
    const end = seg.aDeg !== undefined ? seg.end : wcsPt(seg.end, origin);
    const aSuffix = seg.aDeg !== undefined && seg.aDeg !== lastA ? ` A${fmt(seg.aDeg)}` : '';
    if (
      !lastEnd ||
      Math.hypot(start.x - lastEnd.x, start.y - lastEnd.y, start.z - lastEnd.z) > 1e-4
    ) {
      ensureFeedMode(lines, 'G94', state);
      lines.push(`G0 X${fmt(start.x)} Y${fmt(start.y)} Z${fmt(start.z)}${aSuffix}`);
      lastA = seg.aDeg ?? lastA;
    }
    if (seg.kind === 'rapid') {
      ensureFeedMode(lines, 'G94', state);
      lines.push(`G0 X${fmt(end.x)} Y${fmt(end.y)} Z${fmt(end.z)}${aSuffix}`);
    } else if (seg.feedMode === 'G93') {
      ensureFeedMode(lines, 'G93', state);
      const invRate = Number((seg.inverseTimeFeed ?? 10).toFixed(2));
      if (!Number.isFinite(invRate) || invRate <= 0) {
        throw new Error('Invalid G93 inverse-time feed rate.');
      }
      const feedPart = invRate !== state.prevRate ? ` F${invRate.toFixed(2)}` : '';
      state.prevRate = invRate;
      lines.push(`G1 X${fmt(end.x)} Y${fmt(end.y)} Z${fmt(end.z)}${aSuffix}${feedPart}`);
    } else {
      ensureFeedMode(lines, 'G94', state);
      const rate = validateFeed(seg.kind === 'plunge' ? tool.plungeMmMin : tool.feedMmMin);
      const feedPart = rate !== state.prevRate ? ` F${String(rate)}` : '';
      state.prevRate = rate;
      lines.push(`G1 X${fmt(end.x)} Y${fmt(end.y)} Z${fmt(end.z)}${aSuffix}${feedPart}`);
    }
    lastEnd = end;
    lastA = seg.aDeg ?? lastA;
  }
  ensureFeedMode(lines, 'G94', state);
  if (
    operation?.rotaryShrinkA &&
    setup?.machine === 'carvera-air' &&
    hasRotaryMotion(operation, segments)
  ) {
    lines.push('G92.4 A0 S0');
  }
}

function appendOpBodyMoves(
  rawLines: string[],
  args: {
    readonly setup: CamStockSetup;
    readonly tool: CamTool;
    readonly operation: CamOperation;
    readonly stock: CamStockBox;
    readonly segments: readonly CamToolpathSegment[];
    readonly ir?: CamToolpathIR | undefined;
    readonly drillCycles?: readonly CamDrillCycle[] | undefined;
  },
): void {
  const { setup, tool, operation, stock, segments, ir, drillCycles } = args;
  if (drillCycles && drillCycles.length > 0) {
    if (setup.machine === 'linuxcnc')
      appendLinuxCncDrillLines(rawLines, drillCycles, stock.wcsOriginMm);
    else
      for (const c of drillCycles)
        appendExpandedSingleDrill(rawLines, c, stock.wcsOriginMm, setup.safeZMm);
    return;
  }
  if (ir && ir.moveCount > 0) {
    appendToolpathIrLines(rawLines, ir, tool, stock.wcsOriginMm, setup, operation);
    return;
  }
  if (segments.length > 0)
    appendSegmentLines(rawLines, segments, tool, stock.wcsOriginMm, setup, operation);
}

function finalizeSanitizedProgram(rawLines: readonly string[]): string {
  const sanitized: string[] = [];
  for (const line of rawLines) {
    const clean = sanitizeLine(line);
    if (clean !== null) sanitized.push(clean);
  }
  return `${sanitized.join('\n')}\n`;
}

/** Deterministic `.nc` G-code post-processor (`carvera-air`, `grbl`, `linuxcnc`) with safety sanitization. */
export function generateCamGcode(input: GenerateGcodeInput): string {
  if (input.units === 'in')
    throw new Error('G20 inch mode is not allowed; CAM post enforces millimetres (G21).');
  const { setup, tool, operation, stock } = input;
  const rawLines = buildHeader(setup, tool, operation, stock, input.maxSpindleRpm);
  appendCustomLines(rawLines, input.customBlocks);
  appendOpBodyMoves(rawLines, input);
  rawLines.push(`G0 Z${fmt(setup.safeZMm)}`, 'M5', 'M30', '%');
  return finalizeSanitizedProgram(rawLines);
}

function buildMultiOpMkrToolHeader(tool: CamTool): string {
  const mkrType = MKR_TOOL_TYPE[tool.kind] ?? 'flat end';
  const safeName = tool.name.replace(/[\r\n|]+/g, ' ').trim();
  const angle = tool.tipAngleDeg ?? (tool.kind === 'drill' ? 118 : tool.kind === 'vbit' ? 60 : 0);
  const cornerRadius = tool.cornerRadiusMm ?? (tool.kind === 'ball' ? tool.diameterMm / 2 : 0);
  const tipDiameter = tool.tipDiameterMm ?? (tool.kind === 'flat' ? tool.diameterMm : 0);
  const stickLength = tool.stickOutMm ?? Math.max(tool.fluteLengthMm + 6, 20);
  const taper = tool.taperAngleDeg ?? 0;
  const collet = tool.holder?.colletMm ?? tool.shankDiameterMm ?? tool.diameterMm;
  return `;@MKR|TOOL|number=${String(tool.toolNumber)}|id=${tool.id}|name=${safeName}|type=${mkrType}|handlediameter=${fmt(tool.diameterMm)}|sticklength=${fmt(stickLength)}|shoulderlength=${fmt(tool.fluteLengthMm)}|flutelength=${fmt(tool.fluteLengthMm)}|diameter=${fmt(tool.diameterMm)}|tipdiameter=${fmt(tipDiameter)}|cornerradius=${fmt(cornerRadius)}|angle=${fmt(angle)}|halfAngle=${fmt(angle / 2)}|taper=${fmt(taper)}|collet=${fmt(collet)}`;
}

function appendToolChangeAndModal(
  lines: string[],
  setup: CamStockSetup,
  tool: CamTool,
  maxSpindleRpm?: number,
): number {
  if (setup.machine === 'grbl') {
    lines.push(`(Tool T${String(tool.toolNumber)} ${tool.name} - manual change)`, 'M0');
  } else if (setup.machine === 'linuxcnc') {
    lines.push(`T${String(tool.toolNumber)} M6 G43 H${String(tool.toolNumber)}`);
  } else {
    lines.push(`T${String(tool.toolNumber)} M6`);
  }
  lines.push('G21 G90 G17 G94');
  if (setup.machine === 'linuxcnc') lines.push('G64 P0.05');
  lines.push(setup.wcsCode);
  const spindle = resolveSpindleRpm(setup, tool, maxSpindleRpm);
  if (spindle.clamped) {
    lines.push(`(Spindle RPM clamped to ${String(spindle.maxRpm)})`);
  }
  lines.push(`M3 S${String(spindle.rpm)}`);
  return spindle.rpm;
}

function appendCustomLines(lines: string[], blocks: readonly string[] | undefined): void {
  if (!blocks || blocks.length === 0) return;
  for (const block of blocks) {
    for (const line of block.split(/\r?\n/)) {
      if (line.trim().length > 0) lines.push(line);
    }
  }
}

function buildMultiOpHeader(
  input: MultiOpGcodeInput,
  active: readonly MultiOpGcodeEntry[],
): string[] {
  const dialectLabel =
    input.setup.machine === 'grbl'
      ? CAM_POST_DIALECTS.grbl
      : input.setup.machine === 'carvera-air'
        ? CAM_POST_DIALECTS['carvera-air']
        : input.setup.machine;
  const lines: string[] = [
    '%',
    `(3DAnywhere CAM - ${input.projectName ?? 'Multi-Op Program'})`,
    `(Post: ${dialectLabel} | Ops: ${String(active.length)})`,
  ];
  const seenTools = new Map<number, CamTool>();
  for (const entry of active) {
    if (!seenTools.has(entry.tool.toolNumber)) seenTools.set(entry.tool.toolNumber, entry.tool);
  }
  if (input.setup.machine === 'carvera-air') {
    for (const tool of seenTools.values()) lines.push(buildMultiOpMkrToolHeader(tool));
    const stockHeaders = buildMkrPreviewHeaders(
      input.setup,
      active[0]?.tool ?? {
        id: 't1',
        name: 'Default',
        kind: 'flat',
        toolNumber: 1,
        diameterMm: 3.175,
        fluteLengthMm: 12,
        flutes: 2,
        spindleRpm: 12000,
        feedMmMin: 600,
        plungeMmMin: 200,
      },
      input.stock,
    );
    for (const h of stockHeaders.slice(1)) lines.push(h);
  }
  lines.push('G21 G90 G17 G94', input.setup.wcsCode);
  return lines;
}

/** Deterministic multi-op `.nc` post-processor with `M6` modal restatement and `;@MKR` metadata. */
export function generateMultiOpCamGcode(input: MultiOpGcodeInput): string {
  if (input.units === 'in') {
    throw new Error('G20 inch mode is not allowed; CAM post enforces millimetres (G21).');
  }
  const active = input.operations.filter((entry) => !entry.operation.suppressed);
  const rawLines = buildMultiOpHeader(input, active);

  let lastToolNum: number | null = null;
  let lastRpm = -1;
  for (const entry of active) {
    const { operation, tool } = entry;
    rawLines.push(`(Op: ${operation.name} | T${String(tool.toolNumber)} ${tool.name})`);
    if (lastToolNum !== tool.toolNumber) {
      lastRpm = appendToolChangeAndModal(rawLines, input.setup, tool, input.maxSpindleRpm);
      lastToolNum = tool.toolNumber;
    } else {
      const spindle = resolveSpindleRpm(input.setup, tool, input.maxSpindleRpm);
      if (spindle.rpm !== lastRpm) {
        if (spindle.clamped) rawLines.push(`(Spindle RPM clamped to ${String(spindle.maxRpm)})`);
        rawLines.push(`M3 S${String(spindle.rpm)}`);
        lastRpm = spindle.rpm;
      }
    }
    const customBlocks =
      entry.customBlocks ?? (operation.customGcode ? [operation.customGcode] : undefined);
    appendCustomLines(rawLines, customBlocks);
    appendOpBodyMoves(rawLines, { setup: input.setup, stock: input.stock, ...entry });
    rawLines.push(`G0 Z${fmt(input.setup.safeZMm)}`);
  }

  rawLines.push('M5', 'M30', '%');
  return finalizeSanitizedProgram(rawLines);
}
