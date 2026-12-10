import type { CamToolpathSegment, Vec3Mm } from '@3da/core';

export type ParsedGcodeToolChange = {
  readonly segmentIndex: number;
  readonly toolNumber: number;
};

export type ParsedCamGcodeResult = {
  readonly segments: readonly CamToolpathSegment[];
  readonly toolChanges: readonly ParsedGcodeToolChange[];
  readonly lineCount: number;
  readonly arcCount: number;
};

type ParserState = {
  motion: 0 | 1 | 2 | 3;
  absolute: boolean;
  unitScale: number;
  feedMmMin: number;
  x: number;
  y: number;
  z: number;
};

function stripGcodeComments(raw: string): string {
  return raw
    .replace(/;.*$/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toUpperCase();
}

function parseWords(line: string): Map<string, number> {
  const words = new Map<string, number>();
  const re = /([A-Z])([+-]?(?:\d+\.?\d*|\.\d+))/g;
  let match: RegExpExecArray | null = re.exec(line);
  while (match !== null) {
    const letter = match[1];
    const num = Number(match[2]);
    if (letter && Number.isFinite(num)) words.set(letter, num);
    match = re.exec(line);
  }
  return words;
}

function parseGCodes(line: string): number[] {
  const codes: number[] = [];
  const re = /G([0-9]+(?:\.[0-9]+)?)/g;
  let match: RegExpExecArray | null = re.exec(line);
  while (match !== null) {
    const val = Number(match[1]);
    if (Number.isFinite(val)) codes.push(val);
    match = re.exec(line);
  }
  return codes;
}

function worldPt(x: number, y: number, z: number, origin: Vec3Mm): Vec3Mm {
  return { x: origin.x + x, y: origin.y + y, z: origin.z + z };
}

function linearizeArc(
  state: ParserState,
  endX: number,
  endY: number,
  endZ: number,
  words: Map<string, number>,
  origin: Vec3Mm,
  out: CamToolpathSegment[],
): void {
  const iOff = (words.get('I') ?? 0) * state.unitScale;
  const jOff = (words.get('J') ?? 0) * state.unitScale;
  const cx = state.x + iOff;
  const cy = state.y + jOff;
  const r = Math.hypot(state.x - cx, state.y - cy);
  if (r < 1e-4) {
    out.push({
      start: worldPt(state.x, state.y, state.z, origin),
      end: worldPt(endX, endY, endZ, origin),
      kind: 'feed',
    });
    return;
  }
  const a0 = Math.atan2(state.y - cy, state.x - cx);
  let a1 = Math.atan2(endY - cy, endX - cx);
  const cw = state.motion === 2;
  if (cw) {
    while (a1 >= a0 - 1e-6) a1 -= Math.PI * 2;
  } else {
    while (a1 <= a0 + 1e-6) a1 += Math.PI * 2;
  }
  const sweep = a1 - a0;
  const steps = Math.max(4, Math.min(72, Math.ceil(Math.abs(sweep) / (Math.PI / 15))));
  let prev = worldPt(state.x, state.y, state.z, origin);
  for (let s = 1; s <= steps; s += 1) {
    const u = s / steps;
    const ang = a0 + sweep * u;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    const pz = state.z + (endZ - state.z) * u;
    const next = worldPt(px, py, pz, origin);
    out.push({ start: prev, end: next, kind: 'feed' });
    prev = next;
  }
}

function applyModalCodes(codes: readonly number[], state: ParserState): void {
  for (const g of codes) {
    if (g === 0 || g === 1 || g === 2 || g === 3) state.motion = g;
    else if (g === 20) state.unitScale = 25.4;
    else if (g === 21) state.unitScale = 1;
    else if (g === 90) state.absolute = true;
    else if (g === 91) state.absolute = false;
  }
}

/** Parses exported G-code text (G0/G1/G2/G3, G20/G21, G90/G91, M6/T#) into world-space segments. */
export function parseCamGcodeToSegments(
  gcodeText: string,
  originMm: Vec3Mm = { x: 0, y: 0, z: 0 },
  initialZMm = 5,
): ParsedCamGcodeResult {
  const lines = gcodeText.split(/\r?\n/);
  const state: ParserState = {
    motion: 0,
    absolute: true,
    unitScale: 1,
    feedMmMin: 600,
    x: 0,
    y: 0,
    z: initialZMm,
  };
  const segments: CamToolpathSegment[] = [];
  const toolChanges: ParsedGcodeToolChange[] = [];
  let arcCount = 0;

  for (const raw of lines) {
    const clean = stripGcodeComments(raw);
    if (!clean) continue;
    const gCodes = parseGCodes(clean);
    applyModalCodes(gCodes, state);
    const words = parseWords(clean);
    const tVal = words.get('T');
    if (tVal !== undefined && (words.get('M') === 6 || clean.includes('M6'))) {
      toolChanges.push({ segmentIndex: segments.length, toolNumber: Math.round(tVal) });
    }
    const fVal = words.get('F');
    if (fVal !== undefined && fVal > 0) state.feedMmMin = fVal * state.unitScale;
    const hasAxis = words.has('X') || words.has('Y') || words.has('Z');
    if (!hasAxis) continue;

    const rawX = words.get('X');
    const rawY = words.get('Y');
    const rawZ = words.get('Z');
    const nx =
      rawX === undefined
        ? state.x
        : state.absolute
          ? rawX * state.unitScale
          : state.x + rawX * state.unitScale;
    const ny =
      rawY === undefined
        ? state.y
        : state.absolute
          ? rawY * state.unitScale
          : state.y + rawY * state.unitScale;
    const nz =
      rawZ === undefined
        ? state.z
        : state.absolute
          ? rawZ * state.unitScale
          : state.z + rawZ * state.unitScale;

    if (state.motion === 2 || state.motion === 3) {
      arcCount += 1;
      linearizeArc(state, nx, ny, nz, words, originMm, segments);
    } else {
      const dx = nx - state.x;
      const dy = ny - state.y;
      const dz = nz - state.z;
      const kind =
        state.motion === 0 ? 'rapid' : Math.hypot(dx, dy) < 1e-4 && dz < -1e-4 ? 'plunge' : 'feed';
      segments.push({
        start: worldPt(state.x, state.y, state.z, originMm),
        end: worldPt(nx, ny, nz, originMm),
        kind,
      });
    }
    state.x = nx;
    state.y = ny;
    state.z = nz;
  }

  return { segments, toolChanges, lineCount: lines.length, arcCount };
}
