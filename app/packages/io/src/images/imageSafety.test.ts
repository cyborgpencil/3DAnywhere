import { describe, expect, it } from 'vitest';
import { IMAGE_MAX_BYTES, IMAGE_MAX_COUNT } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { imageAttachmentPath, imageExtensionForMime, inspectAndStripImage } from './imageSafety';

function u32be(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function pngChunk(type: string, data: readonly number[]): number[] {
  const t = Array.from(type, (ch) => ch.charCodeAt(0));
  return [...u32be(data.length), ...t, ...data, 0, 0, 0, 0];
}

function makeSyntheticPng(
  width: number,
  height: number,
  extraChunks: readonly number[][] = [],
): Uint8Array {
  const ihdr = [...u32be(width), ...u32be(height), 8, 6, 0, 0, 0];
  const bytes = [
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk('IHDR', ihdr),
    ...extraChunks.flat(),
    ...pngChunk('IDAT', [0x78, 0x9c, 0x63, 0x00, 0x01]),
    ...pngChunk('IEND', []),
  ];
  return new Uint8Array(bytes);
}

function makeSyntheticJpeg(width: number, height: number, withExifGps = false): Uint8Array {
  const exifPayload = withExifGps
    ? [...'Exif\0\0GPS Latitude 37.77'.split('').map((c) => c.charCodeAt(0))]
    : [];
  const exifSeg = withExifGps
    ? [
        0xff,
        0xe1,
        ((exifPayload.length + 2) >> 8) & 0xff,
        (exifPayload.length + 2) & 0xff,
        ...exifPayload,
      ]
    : [];
  const comment = 'Private Camera Comment'.split('').map((c) => c.charCodeAt(0));
  const comSeg = withExifGps
    ? [0xff, 0xfe, ((comment.length + 2) >> 8) & 0xff, (comment.length + 2) & 0xff, ...comment]
    : [];
  const sof0 = [
    0xff,
    0xc0,
    0x00,
    0x0b,
    8,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    1,
    1,
    0x11,
    0,
  ];
  const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0, 0xaa, 0xbb, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...exifSeg, ...comSeg, ...sof0, ...sos]);
}

function makeSyntheticWebp(width: number, height: number, withExif = false): Uint8Array {
  const chunks: number[] = [];
  if (withExif) {
    const vp8xData = [
      0x0c,
      0,
      0,
      0,
      (width - 1) & 0xff,
      ((width - 1) >> 8) & 0xff,
      ((width - 1) >> 16) & 0xff,
      (height - 1) & 0xff,
      ((height - 1) >> 8) & 0xff,
      ((height - 1) >> 16) & 0xff,
    ];
    chunks.push(
      ...'VP8X'.split('').map((c) => c.charCodeAt(0)),
      ...u32le(vp8xData.length),
      ...vp8xData,
    );
    const exifData = 'ExifGPSSecret!'.split('').map((c) => c.charCodeAt(0));
    chunks.push(
      ...'EXIF'.split('').map((c) => c.charCodeAt(0)),
      ...u32le(exifData.length),
      ...exifData,
    );
  }
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  const vp8l = [0x2f, ...u32le(packed), 0, 0, 0];
  chunks.push(...'VP8L'.split('').map((c) => c.charCodeAt(0)), ...u32le(vp8l.length), ...vp8l);
  const riffSize = 4 + chunks.length;
  return new Uint8Array([
    ...'RIFF'.split('').map((c) => c.charCodeAt(0)),
    ...u32le(riffSize),
    ...'WEBP'.split('').map((c) => c.charCodeAt(0)),
    ...chunks,
  ]);
}

describe('imageSafety validation and metadata stripping', () => {
  it('accepts valid PNG, JPEG, and WebP headers and computes attachment paths', () => {
    const png = inspectAndStripImage('bracket.png', makeSyntheticPng(320, 240));
    expect(png.mime).toBe('image/png');
    expect(png.pixelWidth).toBe(320);
    expect(png.pixelHeight).toBe(240);
    expect(imageExtensionForMime(png.mime)).toBe('png');
    expect(imageAttachmentPath('img1', png.mime)).toBe('images/img1.png');

    const jpg = inspectAndStripImage('photo.jpg', makeSyntheticJpeg(640, 480));
    expect(jpg.mime).toBe('image/jpeg');
    expect(jpg.pixelWidth).toBe(640);
    expect(jpg.pixelHeight).toBe(480);

    const webp = inspectAndStripImage('logo.webp', makeSyntheticWebp(128, 64));
    expect(webp.mime).toBe('image/webp');
    expect(webp.pixelWidth).toBe(128);
    expect(webp.pixelHeight).toBe(64);
  });

  it('rejects disguised executables, SVG files, truncated bytes, oversized files, 60 MP images, and > 24 count', () => {
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    expect(() => inspectAndStripImage('evil.png', exeBytes)).toThrow(ImportSafetyError);
    expect(() => inspectAndStripImage('evil.png', exeBytes)).toThrow(/Unsupported image type/i);

    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
    );
    expect(() => inspectAndStripImage('trace.png', svgBytes)).toThrow(/Import SVG/i);

    expect(() => inspectAndStripImage('huge.png', makeSyntheticPng(10_000, 6_000))).toThrow(
      /50 megapixels/i,
    );

    const overBytes = new Uint8Array(IMAGE_MAX_BYTES + 1);
    overBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(() => inspectAndStripImage('oversize.png', overBytes)).toThrow(/25 MiB/i);

    const truncatedPng = makeSyntheticPng(100, 100).subarray(0, 20);
    expect(() => inspectAndStripImage('cut.png', truncatedPng)).toThrow(/could not be read/i);

    expect(() =>
      inspectAndStripImage('25th.png', makeSyntheticPng(10, 10), {
        existingImageCount: IMAGE_MAX_COUNT,
      }),
    ).toThrow(/24 reference images/i);
  });

  it('strips EXIF/GPS/comment metadata from JPEG, PNG, and WebP without corrupting pixel payload', () => {
    const rawJpeg = makeSyntheticJpeg(200, 100, true);
    const strippedJpeg = inspectAndStripImage('gps.jpg', rawJpeg);
    const jpegText = new TextDecoder('latin1').decode(strippedJpeg.bytes);
    expect(jpegText).not.toContain('GPS');
    expect(jpegText).not.toContain('Exif');
    expect(jpegText).not.toContain('Private Camera Comment');
    expect(strippedJpeg.pixelWidth).toBe(200);
    expect(strippedJpeg.pixelHeight).toBe(100);
    // Re-inspecting stripped bytes still parses cleanly.
    expect(inspectAndStripImage('clean.jpg', strippedJpeg.bytes).pixelWidth).toBe(200);

    const metaBytes = 'GPSCoords:40.0,-74.0'.split('').map((c) => c.charCodeAt(0));
    const rawPng = makeSyntheticPng(50, 40, [
      pngChunk('eXIf', metaBytes),
      pngChunk('tEXt', metaBytes),
    ]);
    const strippedPng = inspectAndStripImage('meta.png', rawPng);
    const pngText = new TextDecoder('latin1').decode(strippedPng.bytes);
    expect(pngText).not.toContain('GPSCoords');
    expect(pngText).not.toContain('eXIf');
    expect(pngText).toContain('IHDR');
    expect(pngText).toContain('IEND');

    const rawWebp = makeSyntheticWebp(80, 60, true);
    const strippedWebp = inspectAndStripImage('meta.webp', rawWebp);
    const webpText = new TextDecoder('latin1').decode(strippedWebp.bytes);
    expect(webpText).not.toContain('ExifGPSSecret');
    expect(webpText).not.toContain('EXIF');
    expect(inspectAndStripImage('clean.webp', strippedWebp.bytes).pixelWidth).toBe(80);
  });
});
