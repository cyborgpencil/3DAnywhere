const MD5_S: readonly number[] = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K: Uint32Array = Uint32Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000),
);

function rotLeft(x: number, bits: number): number {
  return ((x << bits) | (x >>> (32 - bits))) >>> 0;
}

function toHexLe32(word: number): string {
  let out = '';
  for (let b = 0; b < 4; b += 1) {
    out += ((word >>> (b * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return out;
}

function padMd5Input(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const mod = data.length % 64;
  const padLen = mod < 56 ? 56 - mod : 120 - mod;
  const padded = new Uint8Array(data.length + padLen + 8);
  padded.set(data, 0);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLen >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
  return padded;
}

function md5RoundStep(
  i: number,
  a: number,
  b: number,
  c: number,
  d: number,
  words: Uint32Array,
): number {
  let f: number;
  let g: number;
  if (i < 16) {
    f = (b & c) | (~b & d);
    g = i;
  } else if (i < 32) {
    f = (d & b) | (~d & c);
    g = (5 * i + 1) % 16;
  } else if (i < 48) {
    f = b ^ c ^ d;
    g = (3 * i + 5) % 16;
  } else {
    f = c ^ (b | ~d);
    g = (7 * i) % 16;
  }
  const sum = (a + (f >>> 0) + (MD5_K[i] ?? 0) + (words[g] ?? 0)) >>> 0;
  return (b + rotLeft(sum, MD5_S[i] ?? 0)) >>> 0;
}

/** Clean-room RFC 1321 MD5 digest returned as 32 lowercase hex characters. */
export function md5Hex(data: Uint8Array): string {
  const padded = padMd5Input(data);
  const view = new DataView(padded.buffer);
  const words = new Uint32Array(16);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let off = 0; off < padded.length; off += 64) {
    for (let j = 0; j < 16; j += 1) words[j] = view.getUint32(off + j * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i += 1) {
      const next = md5RoundStep(i, a, b, c, d, words);
      a = d;
      d = c;
      c = b;
      b = next;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return `${toHexLe32(a0)}${toHexLe32(b0)}${toHexLe32(c0)}${toHexLe32(d0)}`;
}
