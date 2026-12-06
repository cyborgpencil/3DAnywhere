import { IMAGE_MAX_BYTES, IMAGE_MAX_COUNT, IMAGE_MAX_PIXELS, type ImageMime } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

export type InspectedImage = {
  readonly mime: ImageMime;
  readonly ext: 'png' | 'jpg' | 'webp';
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly bytes: Uint8Array;
};

export type InspectImageOptions = {
  readonly existingImageCount?: number | undefined;
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function u16be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function u16le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function u24le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function ascii4(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
}

function looksLikeSvg(fileName: string, bytes: Uint8Array): boolean {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 256)))
    .trimStart();
  if (/^(?:\ufeff)?<(?:svg|\?xml[^>]*>[\s\S]*<svg)\b/i.test(head) || /^<svg\b/i.test(head)) {
    return true;
  }
  return fileName.toLowerCase().endsWith('.svg') && head.startsWith('<');
}

export function sniffImageMime(bytes: Uint8Array): ImageMime | null {
  if (bytes.length >= 8 && PNG_MAGIC.every((b, i) => bytes[i] === b)) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 12 && ascii4(bytes, 0) === 'RIFF' && ascii4(bytes, 8) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export function imageExtensionForMime(mime: ImageMime): 'png' | 'jpg' | 'webp' {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

export function imageAttachmentPath(imageId: string, mime: ImageMime): string {
  return `images/${imageId}.${imageExtensionForMime(mime)}`;
}

function assertDimensions(fileName: string, width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new ImportSafetyError(
      'corrupt',
      `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
    );
  }
  if (width * height > IMAGE_MAX_PIXELS) {
    throw new ImportSafetyError(
      'too-large',
      `"${fileName}" is larger than 50 megapixels (${String(width)}×${String(height)}). Your project is unchanged.`,
    );
  }
}

function concatUint8(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function processPng(fileName: string, bytes: Uint8Array): InspectedImage {
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let width = 0;
  let height = 0;
  let sawIend = false;
  while (offset + 12 <= bytes.length) {
    const len = u32be(bytes, offset);
    const total = 12 + len;
    if (offset + total > bytes.length) {
      throw new ImportSafetyError(
        'corrupt',
        `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
      );
    }
    const type = ascii4(bytes, offset + 4);
    if (type === 'IHDR') {
      if (len < 13) break;
      width = u32be(bytes, offset + 8);
      height = u32be(bytes, offset + 12);
    }
    if (!PNG_STRIP_CHUNKS.has(type)) {
      kept.push(bytes.subarray(offset, offset + total));
    }
    offset += total;
    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend) {
    throw new ImportSafetyError(
      'corrupt',
      `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
    );
  }
  assertDimensions(fileName, width, height);
  return {
    mime: 'image/png',
    ext: 'png',
    pixelWidth: width,
    pixelHeight: height,
    bytes: concatUint8(kept),
  };
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function shouldStripJpegMarker(marker: number): boolean {
  return marker === 0xe1 || (marker >= 0xe3 && marker <= 0xef) || marker === 0xfe;
}

function processJpeg(fileName: string, bytes: Uint8Array): InspectedImage {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let width = 0;
  let height = 0;
  let sawSos = false;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      throw new ImportSafetyError(
        'corrupt',
        `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
      );
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset] ?? 0;
    offset += 1;
    if (marker === 0xd9) {
      kept.push(new Uint8Array([0xff, 0xd9]));
      break;
    }
    if (marker === 0xda) {
      kept.push(new Uint8Array([0xff, marker]), bytes.subarray(offset));
      sawSos = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      kept.push(new Uint8Array([0xff, marker]));
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = u16be(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;
    if (isJpegSofMarker(marker) && segLen >= 7) {
      height = u16be(bytes, offset + 3);
      width = u16be(bytes, offset + 5);
    }
    if (!shouldStripJpegMarker(marker)) {
      kept.push(new Uint8Array([0xff, marker]), bytes.subarray(offset, offset + segLen));
    }
    offset += segLen;
  }
  if (!sawSos) {
    throw new ImportSafetyError(
      'corrupt',
      `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
    );
  }
  assertDimensions(fileName, width, height);
  return {
    mime: 'image/jpeg',
    ext: 'jpg',
    pixelWidth: width,
    pixelHeight: height,
    bytes: concatUint8(kept),
  };
}

function processWebp(fileName: string, bytes: Uint8Array): InspectedImage {
  if (bytes.length < 20) {
    throw new ImportSafetyError(
      'corrupt',
      `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
    );
  }
  const chunks: Uint8Array[] = [];
  let offset = 12;
  let width = 0;
  let height = 0;
  while (offset + 8 <= bytes.length) {
    const fourcc = ascii4(bytes, offset);
    const size = u32le(bytes, offset + 4);
    const padded = size + (size & 1);
    if (offset + 8 + padded > bytes.length) {
      throw new ImportSafetyError(
        'corrupt',
        `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
      );
    }
    const payloadStart = offset + 8;
    if (fourcc === 'VP8X' && size >= 10) {
      width = 1 + u24le(bytes, payloadStart + 4);
      height = 1 + u24le(bytes, payloadStart + 7);
      const copy = bytes.slice(offset, offset + 8 + padded);
      // Clear EXIF (0x08) and XMP (0x04) feature flags when those metadata chunks are stripped.
      copy[8] = (copy[8] ?? 0) & ~(0x08 | 0x04);
      chunks.push(copy);
    } else if (fourcc === 'VP8 ' && size >= 10) {
      if (
        bytes[payloadStart + 3] === 0x9d &&
        bytes[payloadStart + 4] === 0x01 &&
        bytes[payloadStart + 5] === 0x2a
      ) {
        width = width || u16le(bytes, payloadStart + 6) & 0x3fff;
        height = height || u16le(bytes, payloadStart + 8) & 0x3fff;
      }
      chunks.push(bytes.subarray(offset, offset + 8 + padded));
    } else if (fourcc === 'VP8L' && size >= 5 && bytes[payloadStart] === 0x2f) {
      const packed = u32le(bytes, payloadStart + 1);
      width = width || (packed & 0x3fff) + 1;
      height = height || ((packed >> 14) & 0x3fff) + 1;
      chunks.push(bytes.subarray(offset, offset + 8 + padded));
    } else if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      chunks.push(bytes.subarray(offset, offset + 8 + padded));
    }
    offset += 8 + padded;
  }
  assertDimensions(fileName, width, height);
  const header = bytes.slice(0, 12);
  let bodyLen = 4;
  for (const chunk of chunks) bodyLen += chunk.byteLength;
  header[4] = bodyLen & 0xff;
  header[5] = (bodyLen >> 8) & 0xff;
  header[6] = (bodyLen >> 16) & 0xff;
  header[7] = (bodyLen >> 24) & 0xff;
  return {
    mime: 'image/webp',
    ext: 'webp',
    pixelWidth: width,
    pixelHeight: height,
    bytes: concatUint8([header, ...chunks]),
  };
}

/**
 * Validates raw image bytes against PNG/JPEG/WebP magic headers and size/pixel/count caps,
 * and returns metadata-stripped image bytes plus parsed pixel dimensions.
 */
export function inspectAndStripImage(
  fileName: string,
  bytes: Uint8Array,
  options?: InspectImageOptions,
): InspectedImage {
  if (bytes.byteLength === 0) {
    throw new ImportSafetyError(
      'corrupt',
      `"${fileName}" could not be read as a valid PNG, JPEG, or WebP image.`,
    );
  }
  if ((options?.existingImageCount ?? 0) >= IMAGE_MAX_COUNT) {
    throw new ImportSafetyError(
      'too-large',
      `Projects can hold at most ${String(IMAGE_MAX_COUNT)} reference images. Your project is unchanged.`,
    );
  }
  if (bytes.byteLength > IMAGE_MAX_BYTES) {
    throw new ImportSafetyError(
      'too-large',
      `"${fileName}" is larger than 25 MiB. Your project is unchanged.`,
    );
  }
  if (looksLikeSvg(fileName, bytes)) {
    throw new ImportSafetyError(
      'unsupported',
      'SVG uses Files › Import SVG… (not a reference image).',
    );
  }
  const mime = sniffImageMime(bytes);
  if (mime === null) {
    throw new ImportSafetyError(
      'unsupported',
      `Unsupported image type for "${fileName}". Only PNG, JPEG, and WebP are allowed.`,
    );
  }
  if (mime === 'image/png') return processPng(fileName, bytes);
  if (mime === 'image/jpeg') return processJpeg(fileName, bytes);
  return processWebp(fileName, bytes);
}
