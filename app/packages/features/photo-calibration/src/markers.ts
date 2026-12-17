import { mulberry32, popcount } from './util';

/**
 * 'DICT_3DA_4X4': our own ArUco-style dictionary of 16 markers. Each marker is 6x6 cells: a 1-cell black
 * border around a 4x4 inner bit grid. It is ArUco-STYLE only (same layout idea), NOT byte-compatible with
 * the OpenCV tables. Codes are row-major, MSB first, bit 1 = white cell. Every code and all its rotations
 * are at least 6 bits apart from every other (marker, rotation) word.
 */
export const DICT_NAME = 'DICT_3DA_4X4';

const BITS = 4;
const CODE_MASK = 0xffff;
/** Inner bit errors tolerated when decoding. */
const MAX_BIT_ERRORS = 1;

/** The 16 marker codes (generated once with `generateMarkerCodes(16, 6, 1)` and hardcoded). */
export const MARKER_CODES: readonly number[] = [
  0x00b3, 0x9ce3, 0xfeac, 0x278c, 0x7d38, 0x492e, 0xa87b, 0x9f49, 0xfd47, 0x0a19, 0xe198, 0x636b,
  0xe476, 0xafb6, 0xfa4a, 0x05c1,
];

function codeToBits(code: number): boolean[][] {
  const rows: boolean[][] = [];
  for (let r = 0; r < BITS; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < BITS; c += 1) {
      row.push(((code >> (BITS * BITS - 1 - (r * BITS + c))) & 1) === 1);
    }
    rows.push(row);
  }
  return rows;
}

function bitsToCode(bits: readonly (readonly boolean[])[]): number {
  let code = 0;
  for (let r = 0; r < BITS; r += 1) {
    for (let c = 0; c < BITS; c += 1) {
      code = (code << 1) | (bits[r]?.[c] === true ? 1 : 0);
    }
  }
  return code & CODE_MASK;
}

/** Rotates a 4x4 bit grid 90 degrees clockwise. */
export function rotateBits(bits: readonly (readonly boolean[])[]): boolean[][] {
  const out: boolean[][] = [];
  for (let r = 0; r < BITS; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < BITS; c += 1) {
      row.push(bits[BITS - 1 - c]?.[r] === true);
    }
    out.push(row);
  }
  return out;
}

function rotateCode(code: number): number {
  return bitsToCode(rotateBits(codeToBits(code)));
}

/** The four rotations of a code (index = number of clockwise quarter turns). */
function rotationsOf(code: number): readonly [number, number, number, number] {
  const r1 = rotateCode(code);
  const r2 = rotateCode(r1);
  return [code, r1, r2, rotateCode(r2)];
}

/**
 * Deterministic greedy dictionary generator (seeded). Keeps codes whose four rotations are mutually at
 * least `minDistance` bits apart and at least that far from every rotation of the codes kept so far,
 * and that are neither (nearly) all-black nor all-white.
 */
export function generateMarkerCodes(count: number, minDistance: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const codes: number[] = [];
  const words: number[] = [];
  for (let guard = 0; guard < 60000 && codes.length < count; guard += 1) {
    const code = Math.floor(rng() * 65536);
    const ones = popcount(code);
    if (ones < 5 || ones > 11) {
      continue;
    }
    const rots = rotationsOf(code);
    const selfOk = rots.every((a, i) =>
      rots.every((b, j) => i >= j || popcount(a ^ b) >= minDistance),
    );
    if (selfOk && rots.every((a) => words.every((w) => popcount(a ^ w) >= minDistance))) {
      codes.push(code);
      words.push(...rots);
    }
  }
  return codes;
}

/** Marker count of the dictionary. */
export const MARKER_COUNT = MARKER_CODES.length;

const WORDS: readonly {
  readonly word: number;
  readonly id: number;
  readonly rotation: 0 | 1 | 2 | 3;
}[] = MARKER_CODES.flatMap((code, id) =>
  rotationsOf(code).map((word, i) => ({ word, id, rotation: i as 0 | 1 | 2 | 3 })),
);

/** The 4x4 inner bit grid of marker `id` (rows top to bottom; `true` = white cell). */
export function markerBits(id: number): boolean[][] {
  const code = MARKER_CODES[id];
  if (code === undefined) {
    throw new RangeError(`Unknown marker id ${String(id)}`);
  }
  return codeToBits(code);
}

/**
 * Identifies a sampled 4x4 grid (`true` = white). `rotation` is how many clockwise quarter turns turn the
 * canonical marker into the sampled grid. Tolerates up to 1 wrong bit; otherwise `null`.
 */
export function decodeMarkerBits(
  bits: readonly (readonly boolean[])[],
): { id: number; rotation: 0 | 1 | 2 | 3 } | null {
  const observed = bitsToCode(bits);
  let best: { id: number; rotation: 0 | 1 | 2 | 3 } | null = null;
  let bestDist = MAX_BIT_ERRORS + 1;
  for (const w of WORDS) {
    const d = popcount(observed ^ w.word);
    if (d < bestDist) {
      bestDist = d;
      best = { id: w.id, rotation: w.rotation };
    }
  }
  return best;
}

/** Full 6x6 cell matrix of marker `id`: `true` = black cell (border plus the inner black bits). */
export function markerCellMatrix(id: number): boolean[][] {
  const bits = markerBits(id);
  const n = BITS + 2;
  const out: boolean[][] = [];
  for (let r = 0; r < n; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < n; c += 1) {
      const inner = r >= 1 && r <= BITS && c >= 1 && c <= BITS;
      row.push(inner ? bits[r - 1]?.[c - 1] !== true : true);
    }
    out.push(row);
  }
  return out;
}
