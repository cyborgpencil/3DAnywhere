import type { MeasurePhoto } from '../../../features/measure-mode/src/measureTypes';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + (bytes[i] ?? 0)) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function buildZlibStoredStream(raw: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let off = 0; off < raw.length; off += 65535) {
    const end = Math.min(raw.length, off + 65535);
    const len = end - off;
    const hdr = new Uint8Array(5);
    hdr[0] = end >= raw.length ? 1 : 0;
    hdr[1] = len & 0xff;
    hdr[2] = (len >> 8) & 0xff;
    const nlen = ~len & 0xffff;
    hdr[3] = nlen & 0xff;
    hdr[4] = (nlen >> 8) & 0xff;
    blocks.push(hdr, raw.subarray(off, end));
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, adler32(raw));
  blocks.push(adler);
  const total = blocks.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const b of blocks) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Pure-TS uncompressed PNG fallback for headless/jsdom tests without 2D canvas. */
export function encodeUncompressedPng(photo: MeasurePhoto): Uint8Array {
  const { width: w, height: h } = photo;
  const rowLen = 1 + w * 4;
  const raw = new Uint8Array(rowLen * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * rowLen] = 0;
    raw.set(photo.data.subarray(y * w * 4, (y + 1) * w * 4), y * rowLen + 1);
  }
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, w);
  iv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', buildZlibStoredStream(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const full = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const part of parts) {
    full.set(part, off);
    off += part.length;
  }
  return full;
}

/** Encodes a {@link MeasurePhoto} RGBA buffer to PNG bytes (canvas when available, stored PNG fallback). */
export async function photoToPngBytes(photo: MeasurePhoto): Promise<Uint8Array> {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = photo.width;
    canvas.height = photo.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(photo.width, photo.height);
      img.data.set(photo.data);
      ctx.putImageData(img, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png');
      });
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    }
  }
  return encodeUncompressedPng(photo);
}

/** Decodes PNG attachment bytes back into a {@link MeasurePhoto} RGBA buffer. */
export async function decodeBytesToMeasurePhoto(
  bytes: Uint8Array,
  label: string,
  width: number,
  height: number,
): Promise<MeasurePhoto> {
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const bitmap = await createImageBitmap(new Blob([copy], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0);
        const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
        bitmap.close();
        return { width: canvas.width, height: canvas.height, data, label };
      }
      bitmap.close();
    } catch {
      // Fall through to blank fallback below if canvas unavailable.
    }
  }
  return { width, height, data: new Uint8ClampedArray(width * height * 4), label };
}
