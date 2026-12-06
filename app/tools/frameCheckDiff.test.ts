import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  composeSideBySideRgba,
  decodePng,
  DESKTOP_FRAME_REGIONS,
  diffRgbaImages,
  encodePng,
  formatFrameCheckReport,
  type RgbaImage,
} from './frameCheckDiff.ts';

function solidImage(width: number, height: number, r = 27, g = 30, b = 33, a = 255): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width, height, data };
}

function setPixel(img: RgbaImage, x: number, y: number, r: number, g: number, b: number, a = 255) {
  const idx = (y * img.width + x) * 4;
  img.data[idx] = r;
  img.data[idx + 1] = g;
  img.data[idx + 2] = b;
  img.data[idx + 3] = a;
}

function makeRawPng(
  width: number,
  height: number,
  colorType: 2 | 6,
  rowsWithFilter: Uint8Array,
): Uint8Array {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Uint8Array): number => {
    let c = 0xffffffff;
    for (const byte of buf) {
      c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, payload: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + payload.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, payload.length, false);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    dv.setUint32(8 + payload.length, crc32(out.subarray(4, 8 + payload.length)), false);
    return out;
  };

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;

  const idat = deflateSync(rowsWithFilter);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = chunk('IHDR', ihdr);
  const c2 = chunk('IDAT', idat);
  const c3 = chunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

describe('frameCheckDiff', () => {
  it('returns zero diff for identical images and marks every region matched', () => {
    const frame = solidImage(1280, 720);
    const built = solidImage(1280, 720);
    const result = diffRgbaImages(frame, built);

    expect(result.sizeMismatch).toBeNull();
    expect(result.totalPixels).toBe(1280 * 720);
    expect(result.changedPixels).toBe(0);
    expect(result.changedRatio).toBe(0);
    expect(result.matches).toBe(true);
    expect(result.regions).toHaveLength(DESKTOP_FRAME_REGIONS.length);
    expect(result.regions.every((r) => r.status === 'match' && r.changedPixels === 0)).toBe(true);
  });

  it('detects a single-pixel change and highlights it on the diff overlay', () => {
    const frame = solidImage(10, 10, 20, 20, 20);
    const built = solidImage(10, 10, 20, 20, 20);
    setPixel(built, 4, 5, 250, 250, 250);

    const result = diffRgbaImages(frame, built, {
      maxDiffRatio: 0,
      regions: [{ id: 'left-rail', label: 'Left rail', x: 0, y: 0, width: 5, height: 10 }],
      regionMaxDiffRatio: 0,
    });

    expect(result.changedPixels).toBe(1);
    expect(result.changedRatio).toBeCloseTo(0.01);
    expect(result.matches).toBe(false);
    expect(result.regions[0]).toMatchObject({
      id: 'left-rail',
      changedPixels: 1,
      status: 'deviation',
    });

    const changedIdx = (5 * 10 + 4) * 4;
    expect([...result.diffImage.data.slice(changedIdx, changedIdx + 4)]).toEqual([
      255, 59, 130, 255,
    ]);
    const quietIdx = 0;
    expect(result.diffImage.data[quietIdx]).toBe(5);
  });

  it('respects per-channel tolerance', () => {
    const frame = solidImage(4, 4, 100, 100, 100);
    const built = solidImage(4, 4, 108, 100, 92);

    const within = diffRgbaImages(frame, built, { channelTolerance: 10 });
    expect(within.changedPixels).toBe(0);
    expect(within.matches).toBe(true);

    const stricter = diffRgbaImages(frame, built, { channelTolerance: 5 });
    expect(stricter.changedPixels).toBe(16);
    expect(stricter.matches).toBe(false);
  });

  it('reports dimension mismatches cleanly without throwing', () => {
    const frame = solidImage(1280, 720);
    const built = solidImage(800, 600);

    const result = diffRgbaImages(frame, built);
    expect(result.sizeMismatch).toEqual({
      frame: { width: 1280, height: 720 },
      built: { width: 800, height: 600 },
    });
    expect(result.changedRatio).toBe(1);
    expect(result.matches).toBe(false);
    expect(result.regions).toEqual([]);
  });

  it('composes frame, built, and diff side by side at 3x width', () => {
    const frame = solidImage(2, 2, 10, 0, 0);
    const built = solidImage(2, 2, 0, 20, 0);
    const diff = solidImage(2, 2, 0, 0, 30);

    const combined = composeSideBySideRgba(frame, built, diff);
    expect(combined.width).toBe(6);
    expect(combined.height).toBe(2);
    expect([...combined.data.slice(0, 4)]).toEqual([10, 0, 0, 255]);
    expect([...combined.data.slice(2 * 4, 3 * 4)]).toEqual([0, 20, 0, 255]);
    expect([...combined.data.slice(4 * 4, 5 * 4)]).toEqual([0, 0, 30, 255]);
  });

  it('round-trips PNG encode/decode and decodes RGB + filtered scanlines', () => {
    const img = solidImage(3, 2, 46, 196, 198, 255);
    setPixel(img, 1, 1, 255, 138, 61, 255);

    const decoded = decodePng(encodePng(img));
    expect(decoded.width).toBe(3);
    expect(decoded.height).toBe(2);
    expect(decoded.data).toEqual(img.data);

    // 2x2 RGB PNG using filter type 1 (Sub) on row 0 and filter type 2 (Up) on row 1.
    const rgbFiltered = new Uint8Array([
      1,
      10,
      20,
      30,
      5,
      5,
      5, // row 0: px0=(10,20,30), px1=(15,25,35)
      2,
      0,
      0,
      0,
      1,
      2,
      3, // row 1: px0=(10,20,30), px1=(16,27,38)
    ]);
    const decodedRgb = decodePng(makeRawPng(2, 2, 2, rgbFiltered));
    expect(decodedRgb.width).toBe(2);
    expect(decodedRgb.height).toBe(2);
    expect([...decodedRgb.data]).toEqual([
      10, 20, 30, 255, 15, 25, 35, 255, 10, 20, 30, 255, 16, 27, 38, 255,
    ]);
  });

  it('formats a report with region checklist, 3D note when set, and no local paths', () => {
    const frame = solidImage(1280, 720);
    const built = solidImage(1280, 720);
    const diff = diffRgbaImages(frame, built);
    const report = formatFrameCheckReport({
      frameName: 'offset-03-linked-after-change',
      is3d: true,
      diff,
    });

    expect(report).toContain('offset-03-linked-after-change');
    expect(report).toContain('software-rendered');
    expect(report).toContain('Top: hint / status pill');
    expect(report).toContain('UI consistency checklist');
    expect(report).not.toMatch(/[A-Za-z]:\\|\/Users\/|\/home\//);
  });
});
