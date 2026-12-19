import type { CamOperation, CamStockSetup, CamTool, Vec3Mm } from '@3da/core';
import { CAM_IR_MOVE, type CamToolpathIR } from './toolpathIr';

function fmt(n: number): string {
  if (!Number.isFinite(n)) {
    throw new Error('Non-finite coordinate encountered in G-code post.');
  }
  return n.toFixed(3);
}

function validateFeed(feedMmMin: number): number {
  if (!Number.isFinite(feedMmMin) || feedMmMin <= 0) {
    throw new Error(`Invalid cutting feed rate (${String(feedMmMin)} mm/min); must be > 0.`);
  }
  return Math.round(feedMmMin);
}

function ensureG94(lines: string[], state: { feedMode: 'G93' | 'G94'; prevRate: number }): void {
  if (state.feedMode === 'G94') return;
  lines.push('G94');
  state.feedMode = 'G94';
  state.prevRate = -1;
}

/** Returns safe retract Z height, clearing rotary cylinder/square blank corners when active. */
export function resolveSafeRetractZMm(setup: CamStockSetup, hasRotary: boolean): number {
  if (!hasRotary && setup.stockShape !== 'cylinder') return setup.safeZMm;
  const maxR = (setup.cylinderDiameterMm ?? 60) * 0.5 * (setup.squareRotaryBlank ? Math.SQRT2 : 1);
  return Math.max(setup.safeZMm, Number((maxR + setup.safeZMm).toFixed(3)));
}

const MKR_TOOL_TYPE_MAP: Readonly<Record<string, string>> = {
  flat: 'flat end',
  ball: 'ball nose',
  bull: 'bull nose',
  vbit: 'v-bit',
  engrave: 'engraving',
  drill: 'drill',
  chamfer: 'v-bit',
  tapered: 'tapered ball nose',
  thread: 'thread',
};

/** Formats the `;@MKR|TOOL|...` preview header line with tapered-ball angle and radius support. */
export function formatMkrToolHeader(tool: CamTool, stickLength: number, extra = ''): string {
  const mkrType = MKR_TOOL_TYPE_MAP[tool.kind] ?? 'flat end';
  const safeName = tool.name.replace(/[\r\n|]+/g, ' ').trim();
  const angle =
    tool.kind === 'tapered'
      ? (tool.taperAngleDeg ?? 5.4)
      : (tool.tipAngleDeg ?? (tool.kind === 'drill' ? 118 : tool.kind === 'vbit' ? 60 : 0));
  const cornerRadius =
    tool.cornerRadiusMm ??
    (tool.kind === 'ball'
      ? tool.diameterMm / 2
      : tool.kind === 'tapered'
        ? Math.max(0.05, (tool.tipDiameterMm ?? 0.5) / 2)
        : 0);
  const tipDiameter = tool.tipDiameterMm ?? (tool.kind === 'flat' ? tool.diameterMm : 0);
  return `;@MKR|TOOL|number=${String(tool.toolNumber)}|id=${tool.id}|name=${safeName}|type=${mkrType}|handlediameter=${fmt(tool.diameterMm)}|sticklength=${fmt(stickLength)}|shoulderlength=${fmt(tool.fluteLengthMm)}|flutelength=${fmt(tool.fluteLengthMm)}|diameter=${fmt(tool.diameterMm)}|tipdiameter=${fmt(tipDiameter)}|cornerradius=${fmt(cornerRadius)}|angle=${fmt(angle)}|halfAngle=${fmt(angle / 2)}${extra}`;
}

export const FALLBACK_MKR_TOOL: CamTool = {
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
};

function stripCommentsForCheck(raw: string): string {
  const noParens = raw.replace(/\([^)]*\)/g, ' ');
  const semi = noParens.indexOf(';');
  return (semi >= 0 ? noParens.slice(0, semi) : noParens).toUpperCase();
}

/** Rejects `G20` inch mode and strips unsafe `G28.1` home commands per post safety rules. */
export function sanitizeGcodeLine(raw: string): string | null {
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

/** Appends non-empty lines from custom post/macro G-code blocks. */
export function appendCustomGcodeLines(
  lines: string[],
  blocks: readonly string[] | undefined,
): void {
  if (!blocks || blocks.length === 0) return;
  for (const block of blocks) {
    for (const line of block.split(/\r?\n/)) {
      if (line.trim().length > 0) lines.push(line);
    }
  }
}

/** Emits arc-aware (`G0`/`G1`/`G2`/`G3`/`G4`) G-code lines directly from a `CamToolpathIR`. */
export function appendToolpathIrLines(
  lines: string[],
  ir: CamToolpathIR,
  tool: CamTool,
  origin: Vec3Mm,
  setup?: CamStockSetup,
  operation?: CamOperation,
): void {
  if (
    setup?.machine === 'grbl' &&
    (ir.endADeg !== undefined ||
      operation?.kind === 'rotary-indexed' ||
      operation?.kind === 'rotary-wrap')
  ) {
    throw new Error('GRBL 1.1 dialect does not support A-axis rotary moves (error:20 guard).');
  }
  const state = { feedMode: 'G94' as 'G93' | 'G94', prevRate: -1 };
  let lastA: number | undefined;
  for (let idx = 0; idx < ir.moveCount; idx += 1) {
    const kind = ir.moveKinds[idx] ?? CAM_IR_MOVE.FEED;
    const x = (ir.endXyz[idx * 3] ?? 0) - origin.x;
    const y = (ir.endXyz[idx * 3 + 1] ?? 0) - origin.y;
    const z = (ir.endXyz[idx * 3 + 2] ?? 0) - origin.z;
    const aVal = ir.endADeg?.[idx];
    const aSuffix = aVal !== undefined && aVal !== lastA ? ` A${fmt(aVal)}` : '';

    if (kind === CAM_IR_MOVE.DWELL) {
      const sec = Math.max(0, ir.dwells[idx] ?? 0);
      lines.push(`G4 P${fmt(sec)}`);
      continue;
    }
    if (kind === CAM_IR_MOVE.RAPID) {
      ensureG94(lines, state);
      lines.push(`G0 X${fmt(x)} Y${fmt(y)} Z${fmt(z)}${aSuffix}`);
      lastA = aVal ?? lastA;
      continue;
    }

    ensureG94(lines, state);
    const defaultRate = kind === CAM_IR_MOVE.PLUNGE ? tool.plungeMmMin : tool.feedMmMin;
    const rawRate = ir.feeds[idx];
    const rate = validateFeed(rawRate && rawRate > 0 ? rawRate : defaultRate);
    const feedPart = rate !== state.prevRate ? ` F${String(rate)}` : '';
    state.prevRate = rate;

    if (kind === CAM_IR_MOVE.ARC_CW || kind === CAM_IR_MOVE.ARC_CCW) {
      const iOff = ir.arcCenterIJ[idx * 2] ?? 0;
      const jOff = ir.arcCenterIJ[idx * 2 + 1] ?? 0;
      const gArc = kind === CAM_IR_MOVE.ARC_CW ? 'G2' : 'G3';
      lines.push(`${gArc} X${fmt(x)} Y${fmt(y)} Z${fmt(z)} I${fmt(iOff)} J${fmt(jOff)}${feedPart}`);
    } else {
      lines.push(`G1 X${fmt(x)} Y${fmt(y)} Z${fmt(z)}${aSuffix}${feedPart}`);
    }
    lastA = aVal ?? lastA;
  }
}
