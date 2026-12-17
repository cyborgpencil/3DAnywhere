import { describe, expect, it } from 'vitest';
import {
  DICT_NAME,
  MARKER_CODES,
  MARKER_COUNT,
  decodeMarkerBits,
  generateMarkerCodes,
  markerBits,
  markerCellMatrix,
  rotateBits,
} from './markers';
import { popcount } from './util';

function flat(bits: readonly (readonly boolean[])[]): number {
  return bits.flat().reduce((acc, b) => (acc << 1) | (b ? 1 : 0), 0);
}

function allWords(): { id: number; rot: number; word: number }[] {
  const out: { id: number; rot: number; word: number }[] = [];
  for (let id = 0; id < MARKER_COUNT; id += 1) {
    let bits = markerBits(id);
    for (let rot = 0; rot < 4; rot += 1) {
      out.push({ id, rot, word: flat(bits) });
      bits = rotateBits(bits);
    }
  }
  return out;
}

describe('marker dictionary', () => {
  it('has 16 markers and is re-derivable from the generator', () => {
    expect(DICT_NAME).toBe('DICT_3DA_4X4');
    expect(MARKER_CODES).toHaveLength(16);
    expect(generateMarkerCodes(16, 6, 1)).toEqual([...MARKER_CODES]);
  });

  it('keeps all rotations distinct and at least 4 bits apart across ids', () => {
    const words = allWords();
    for (const a of words) {
      for (const b of words) {
        if (a.id === b.id && a.rot === b.rot) {
          continue;
        }
        const d = popcount(a.word ^ b.word);
        expect(d).toBeGreaterThan(0);
        if (a.id !== b.id) {
          expect(d).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  it('never uses an all-black or all-white inner grid', () => {
    for (const w of allWords()) {
      expect(w.word).not.toBe(0);
      expect(w.word).not.toBe(0xffff);
    }
  });

  it('builds a 6x6 cell matrix with a black border', () => {
    const m = markerCellMatrix(3);
    expect(m).toHaveLength(6);
    for (let i = 0; i < 6; i += 1) {
      expect(m[0]?.[i]).toBe(true);
      expect(m[5]?.[i]).toBe(true);
      expect(m[i]?.[0]).toBe(true);
      expect(m[i]?.[5]).toBe(true);
    }
    const bits = markerBits(3);
    expect(m[2]?.[3]).toBe(bits[1]?.[2] !== true);
  });
});

describe('decodeMarkerBits', () => {
  it('decodes all 4 rotations of all 16 ids', () => {
    for (let id = 0; id < MARKER_COUNT; id += 1) {
      let bits = markerBits(id);
      for (let rot = 0; rot < 4; rot += 1) {
        expect(decodeMarkerBits(bits)).toEqual({ id, rotation: rot });
        bits = rotateBits(bits);
      }
    }
  });

  it('tolerates 1 flipped bit', () => {
    for (let id = 0; id < MARKER_COUNT; id += 1) {
      for (let bit = 0; bit < 16; bit += 1) {
        const bits = markerBits(id).map((row) => [...row]);
        const row = bits[bit >> 2];
        if (row !== undefined) {
          row[bit & 3] = row[bit & 3] !== true;
        }
        expect(decodeMarkerBits(bits)?.id).toBe(id);
      }
    }
  });

  it('never decodes a wrong id from 2 flipped bits', () => {
    for (let id = 0; id < MARKER_COUNT; id += 1) {
      for (let a = 0; a < 16; a += 1) {
        for (let b = a + 1; b < 16; b += 1) {
          const bits = markerBits(id).map((row) => [...row]);
          for (const k of [a, b]) {
            const row = bits[k >> 2];
            if (row !== undefined) {
              row[k & 3] = row[k & 3] !== true;
            }
          }
          const got = decodeMarkerBits(bits);
          expect(got === null || got.id === id).toBe(true);
        }
      }
    }
  });

  it('rejects an all-white grid', () => {
    const white = [0, 1, 2, 3].map(() => [true, true, true, true]);
    expect(decodeMarkerBits(white)).toBeNull();
  });
});
