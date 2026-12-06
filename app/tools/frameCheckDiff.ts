import { deflateSync, inflateSync } from 'node:zlib';

export type RgbaImage = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
};

export type FrameRegionId =
  'top' | 'left-rail' | 'right-rail' | 'bottom-tabs' | 'view-cube' | 'dialogs' | 'sliders-and-tabs';

export type FrameRegionBox = {
  readonly id: FrameRegionId;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type RegionDiffStat = {
  readonly id: FrameRegionId;
  readonly label: string;
  readonly totalPixels: number;
  readonly changedPixels: number;
  readonly changedRatio: number;
  readonly status: 'match' | 'deviation';
};

export type ImageDiffOptions = {
  readonly channelTolerance?: number | undefined;
  readonly maxDiffRatio?: number | undefined;
  readonly regionMaxDiffRatio?: number | undefined;
  readonly regions?: readonly FrameRegionBox[] | undefined;
};

export type ImageDiffResult = {
  readonly sizeMismatch: {
    readonly frame: { readonly width: number; readonly height: number };
    readonly built: { readonly width: number; readonly height: number };
  } | null;
  readonly totalPixels: number;
  readonly changedPixels: number;
  readonly changedRatio: number;
  readonly matches: boolean;
  readonly diffImage: RgbaImage;
  readonly regions: readonly RegionDiffStat[];
};

export const DESKTOP_FRAME_REGIONS: readonly FrameRegionBox[] = [
  { id: 'top', label: 'Top: hint / status pill', x: 240, y: 0, width: 800, height: 64 },
  { id: 'left-rail', label: 'Left rail', x: 0, y: 56, width: 112, height: 590 },
  { id: 'right-rail', label: 'Right rail', x: 1168, y: 56, width: 112, height: 590 },
  { id: 'bottom-tabs', label: 'Bottom tabs', x: 0, y: 650, width: 960, height: 70 },
  { id: 'view-cube', label: 'View cube and fan', x: 960, y: 450, width: 320, height: 270 },
  { id: 'dialogs', label: 'Dialogs', x: 112, y: 56, width: 360, height: 340 },
  {
    id: 'sliders-and-tabs',
    label: 'Sliders and pull tabs',
    x: 1080,
    y: 260,
    width: 100,
    height: 240,
  },
];

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function unfilterScanline(
  filterType: number,
  raw: Uint8Array,
  rowStart: number,
  prevRow: Uint8Array | null,
  outRow: Uint8Array,
  bpp: number,
): void {
  for (let i = 0; i < outRow.length; i += 1) {
    const x = raw[rowStart + i] ?? 0;
    const a = i >= bpp ? (outRow[i - bpp] ?? 0) : 0;
    const b = prevRow ? (prevRow[i] ?? 0) : 0;
    const c = prevRow && i >= bpp ? (prevRow[i - bpp] ?? 0) : 0;
    let val = x;
    if (filterType === 1) val = x + a;
    else if (filterType === 2) val = x + b;
    else if (filterType === 3) val = x + Math.floor((a + b) / 2);
    else if (filterType === 4) val = x + paethPredictor(a, b, c);
    else if (filterType !== 0) {
      throw new Error(`Unsupported PNG filter type ${String(filterType)}`);
    }
    outRow[i] = val & 0xff;
  }
}

function parsePngChunks(bytes: Uint8Array): {
  width: number;
  height: number;
  colorType: number;
  idat: Uint8Array;
} {
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error('Invalid PNG signature');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idatParts: Uint8Array[] = [];
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) throw new Error('Truncated PNG chunk');
    if (type === 'IHDR') {
      width = readUint32BE(bytes, dataStart);
      height = readUint32BE(bytes, dataStart + 4);
      const bitDepth = bytes[dataStart + 8] ?? 0;
      colorType = bytes[dataStart + 9] ?? 0;
      const interlace = bytes[dataStart + 12] ?? 0;
      if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(
          `Unsupported PNG format depth=${String(bitDepth)} type=${String(colorType)}`,
        );
      }
    } else if (type === 'IDAT') {
      idatParts.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  if (width <= 0 || height <= 0 || idatParts.length === 0) {
    throw new Error('Malformed PNG: missing IHDR or IDAT');
  }
  const totalIdat = idatParts.reduce((sum, part) => sum + part.length, 0);
  const idat = new Uint8Array(totalIdat);
  let cursor = 0;
  for (const part of idatParts) {
    idat.set(part, cursor);
    cursor += part.length;
  }
  return { width, height, colorType, idat };
}

/** Decodes an 8-bit RGB or RGBA non-interlaced PNG buffer into RGBA pixels. */
export function decodePng(pngBytes: Uint8Array): RgbaImage {
  const { width, height, colorType, idat } = parsePngChunks(pngBytes);
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = new Uint8Array(inflateSync(idat));
  const rgba = new Uint8Array(width * height * 4);
  let prevRow: Uint8Array | null = null;
  for (let y = 0; y < height; y += 1) {
    const rowHeaderOffset = y * (stride + 1);
    const filterType = raw[rowHeaderOffset] ?? 0;
    const curRow = new Uint8Array(stride);
    unfilterScanline(filterType, raw, rowHeaderOffset + 1, prevRow, curRow, bpp);
    for (let x = 0; x < width; x += 1) {
      const src = x * bpp;
      const dst = (y * width + x) * 4;
      rgba[dst] = curRow[src] ?? 0;
      rgba[dst + 1] = curRow[src + 1] ?? 0;
      rgba[dst + 2] = curRow[src + 2] ?? 0;
      rgba[dst + 3] = bpp === 4 ? (curRow[src + 3] ?? 255) : 255;
    }
    prevRow = curRow;
  }
  return { width, height, data: rgba };
}

function makePngChunk(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, payload.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  view.setUint32(8 + payload.length, crc32(out.subarray(4, 8 + payload.length)), false);
  return out;
}

/** Encodes an RGBA image buffer as an 8-bit RGBA PNG. */
export function encodePng(image: RgbaImage): Uint8Array {
  const stride = image.width * 4;
  const raw = new Uint8Array(image.height * (stride + 1));
  for (let y = 0; y < image.height; y += 1) {
    const rawStart = y * (stride + 1);
    raw[rawStart] = 0; // filter None
    const srcStart = y * stride;
    raw.set(image.data.subarray(srcStart, srcStart + stride), rawStart + 1);
  }
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, image.width, false);
  ihdrView.setUint32(4, image.height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    new Uint8Array(PNG_SIGNATURE),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', new Uint8Array(deflateSync(raw))),
    makePngChunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function computeRegionStats(
  changedMask: Uint8Array,
  width: number,
  height: number,
  regions: readonly FrameRegionBox[],
  regionMaxDiffRatio: number,
): RegionDiffStat[] {
  return regions.map((region) => {
    const x0 = Math.max(0, Math.min(width, region.x));
    const y0 = Math.max(0, Math.min(height, region.y));
    const x1 = Math.max(x0, Math.min(width, region.x + region.width));
    const y1 = Math.max(y0, Math.min(height, region.y + region.height));
    let totalPixels = 0;
    let changedPixels = 0;
    for (let y = y0; y < y1; y += 1) {
      const rowOff = y * width;
      for (let x = x0; x < x1; x += 1) {
        totalPixels += 1;
        if ((changedMask[rowOff + x] ?? 0) === 1) changedPixels += 1;
      }
    }
    const changedRatio = totalPixels > 0 ? changedPixels / totalPixels : 0;
    return {
      id: region.id,
      label: region.label,
      totalPixels,
      changedPixels,
      changedRatio,
      status: changedRatio <= regionMaxDiffRatio ? 'match' : 'deviation',
    };
  });
}

/** Compares a design frame RGBA image against a built-app RGBA image by pixel and region. */
export function diffRgbaImages(
  frame: RgbaImage,
  built: RgbaImage,
  options: ImageDiffOptions = {},
): ImageDiffResult {
  const channelTolerance = options.channelTolerance ?? 12;
  const maxDiffRatio = options.maxDiffRatio ?? 0.05;
  const regionMaxDiffRatio = options.regionMaxDiffRatio ?? maxDiffRatio;
  const regions = options.regions ?? DESKTOP_FRAME_REGIONS;

  if (frame.width !== built.width || frame.height !== built.height) {
    return {
      sizeMismatch: {
        frame: { width: frame.width, height: frame.height },
        built: { width: built.width, height: built.height },
      },
      totalPixels: frame.width * frame.height,
      changedPixels: frame.width * frame.height,
      changedRatio: 1,
      matches: false,
      diffImage: { width: frame.width, height: frame.height, data: new Uint8Array(frame.data) },
      regions: [],
    };
  }

  const totalPixels = frame.width * frame.height;
  const changedMask = new Uint8Array(totalPixels);
  const diffData = new Uint8Array(totalPixels * 4);
  let changedPixels = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const px = i * 4;
    const dr = Math.abs((frame.data[px] ?? 0) - (built.data[px] ?? 0));
    const dg = Math.abs((frame.data[px + 1] ?? 0) - (built.data[px + 1] ?? 0));
    const db = Math.abs((frame.data[px + 2] ?? 0) - (built.data[px + 2] ?? 0));
    const da = Math.abs((frame.data[px + 3] ?? 0) - (built.data[px + 3] ?? 0));
    if (Math.max(dr, dg, db, da) > channelTolerance) {
      changedPixels += 1;
      changedMask[i] = 1;
      diffData[px] = 255;
      diffData[px + 1] = 59;
      diffData[px + 2] = 130;
      diffData[px + 3] = 255;
    } else {
      diffData[px] = Math.round((built.data[px] ?? 0) * 0.25);
      diffData[px + 1] = Math.round((built.data[px + 1] ?? 0) * 0.25);
      diffData[px + 2] = Math.round((built.data[px + 2] ?? 0) * 0.25);
      diffData[px + 3] = 255;
    }
  }

  const changedRatio = totalPixels > 0 ? changedPixels / totalPixels : 0;
  return {
    sizeMismatch: null,
    totalPixels,
    changedPixels,
    changedRatio,
    matches: changedRatio <= maxDiffRatio,
    diffImage: { width: frame.width, height: frame.height, data: diffData },
    regions: computeRegionStats(
      changedMask,
      frame.width,
      frame.height,
      regions,
      regionMaxDiffRatio,
    ),
  };
}

function blitImage(target: RgbaImage, source: RgbaImage, offsetX: number): void {
  const srcStride = source.width * 4;
  const dstStride = target.width * 4;
  for (let y = 0; y < source.height; y += 1) {
    const srcStart = y * srcStride;
    const dstStart = y * dstStride + offsetX * 4;
    target.data.set(source.data.subarray(srcStart, srcStart + srcStride), dstStart);
  }
}

/** Places frame, built, and diff RGBA images horizontally side by side. */
export function composeSideBySideRgba(
  frame: RgbaImage,
  built: RgbaImage,
  diff: RgbaImage,
): RgbaImage {
  const width = frame.width + built.width + diff.width;
  const height = Math.max(frame.height, built.height, diff.height);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 27;
    data[i + 1] = 30;
    data[i + 2] = 33;
    data[i + 3] = 255;
  }
  const combined: RgbaImage = { width, height, data };
  blitImage(combined, frame, 0);
  blitImage(combined, built, frame.width);
  blitImage(combined, diff, frame.width + built.width);
  return combined;
}

/** Formats a Markdown checklist report referencing frame names only (no local paths). */
export function formatFrameCheckReport(args: {
  readonly frameName: string;
  readonly is3d?: boolean | undefined;
  readonly diff: ImageDiffResult;
}): string {
  const pct = (args.diff.changedRatio * 100).toFixed(2);
  const lines = [
    `## Frame check: ${args.frameName}`,
    '',
    args.diff.sizeMismatch
      ? `- Status: size mismatch (frame ${String(args.diff.sizeMismatch.frame.width)}x${String(args.diff.sizeMismatch.frame.height)} vs built ${String(args.diff.sizeMismatch.built.width)}x${String(args.diff.sizeMismatch.built.height)})`
      : `- Overall changed pixels: ${String(args.diff.changedPixels)} / ${String(args.diff.totalPixels)} (${pct}%)`,
  ];
  if (args.is3d) {
    lines.push(
      '- 3D note: the WebGL canvas is software-rendered in headless Chromium; compare 3D look and chrome layout rather than raw 3D pixel equality.',
    );
  }
  lines.push(
    '',
    '### Region checklist',
    ...args.diff.regions.map(
      (r) =>
        `- [${r.status === 'match' ? 'x' : ' '}] ${r.label}: ${r.status} (${(r.changedRatio * 100).toFixed(2)}% changed)`,
    ),
    '',
    '### UI consistency checklist (DESIGN.md §4)',
    '- [ ] Hover states, 400 ms shortcut/reason tooltips, 2 px turquoise focus ring, >= 24 x 24 px targets, >= 11 px labels verified in built run',
    '',
    `Artifacts: \`${args.frameName}-side-by-side.png\`, \`${args.frameName}-frame.png\`, \`${args.frameName}-built.png\``,
    '',
  );
  return lines.join('\n');
}
