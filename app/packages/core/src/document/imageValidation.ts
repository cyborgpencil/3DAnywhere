import {
  DRAW_LAYER_MAX_COUNT,
  SVG_DOCUMENT_MAX_COUNT,
  assertValidDrawLayerNode,
  assertValidSvgDocumentNode,
} from './drawTypes';
import { assertMeshBodyCount, assertValidBodyGeometry } from './meshHelpers';
import { validateDocumentElectronicsData } from './electronicsValidation';
import { validateDocumentMeasureData } from './measureValidation';
import { SCAN_MAX_COUNT, assertValidScanNode, validateDocumentScanReData } from './scanHelpers';
import type {
  ImageMime,
  ImageNode,
  ImagePlacement,
  PlaneSource,
  ProjectDocument,
  Vec3,
} from './types';

export const IMAGE_VALID_MIMES: readonly ImageMime[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const IMAGE_MAX_BYTES = 25 * 1024 * 1024;
export const IMAGE_MAX_PIXELS = 50_000_000;
export const IMAGE_MAX_COUNT = 24;
export const DEFAULT_IMAGE_OPACITY = 0.6;
export const DEFAULT_IMAGE_DPI = 96;
export const DEFAULT_MM_PER_PIXEL = 25.4 / DEFAULT_IMAGE_DPI;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const IMAGE_MIME_SET = new Set<string>(IMAGE_VALID_MIMES);

function isFiniteVec3(value: unknown): value is Vec3 {
  if (typeof value !== 'object' || value === null) return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.x === 'number' &&
    Number.isFinite(rec.x) &&
    typeof rec.y === 'number' &&
    Number.isFinite(rec.y) &&
    typeof rec.z === 'number' &&
    Number.isFinite(rec.z)
  );
}

function isValidFaceSource(face: unknown): boolean {
  if (typeof face !== 'object' || face === null) return false;
  const f = face as Record<string, unknown>;
  return (
    f.kind === 'face' &&
    typeof f.featureId === 'string' &&
    f.featureId.length > 0 &&
    typeof f.role === 'string' &&
    f.role.length > 0
  );
}

function isValidPlaneSource(source: unknown): source is PlaneSource {
  if (typeof source !== 'object' || source === null) return false;
  const s = source as Record<string, unknown>;
  if (s.kind === 'base') {
    return s.plane === 'XY' || s.plane === 'XZ' || s.plane === 'YZ';
  }
  if (s.kind === 'offset') {
    const hasRef =
      (typeof s.referencePlaneId === 'string' && s.referencePlaneId.length > 0) ||
      isValidFaceSource(s.face);
    return hasRef && typeof s.offsetMm === 'number' && Number.isFinite(s.offsetMm);
  }
  if (s.kind === 'angle') {
    const hasRef =
      (typeof s.referencePlaneId === 'string' && s.referencePlaneId.length > 0) ||
      isValidFaceSource(s.face);
    return hasRef && typeof s.angleDeg === 'number' && Number.isFinite(s.angleDeg);
  }
  if (s.kind === 'face') {
    return isValidFaceSource(s);
  }
  return s.kind === 'camera' || s.kind === 'free';
}

function isValidPlacement(placement: unknown): placement is ImagePlacement {
  if (typeof placement !== 'object' || placement === null) return false;
  const p = placement as Record<string, unknown>;
  return (
    isValidPlaneSource(p.planeSource) &&
    isFiniteVec3(p.originMm) &&
    isFiniteVec3(p.normal) &&
    isFiniteVec3(p.xAxis) &&
    typeof p.rotationDeg === 'number' &&
    Number.isFinite(p.rotationDeg) &&
    typeof p.offsetMm === 'number' &&
    Number.isFinite(p.offsetMm) &&
    (p.fixedPlacement === undefined || typeof p.fixedPlacement === 'boolean')
  );
}

/** Validates every field on an ImageNode; throws an Error on corrupt or hostile values. */
export function assertValidImageNode(node: ImageNode): void {
  if (typeof node.id !== 'string' || node.id.length === 0 || FORBIDDEN_KEYS.has(node.id)) {
    throw new Error('Image node has an invalid id.');
  }
  if (typeof node.name !== 'string' || node.name.length === 0) {
    throw new Error('Image node has an invalid name.');
  }
  if (typeof node.fileName !== 'string' || node.fileName.length === 0) {
    throw new Error('Image node has an invalid fileName.');
  }
  if (!IMAGE_MIME_SET.has(node.mime)) {
    throw new Error(`Image node has unsupported mime "${node.mime}".`);
  }
  if (
    typeof node.byteLength !== 'number' ||
    !Number.isInteger(node.byteLength) ||
    node.byteLength <= 0 ||
    node.byteLength > IMAGE_MAX_BYTES
  ) {
    throw new Error('Image node has an invalid byteLength.');
  }
  if (
    typeof node.pixelWidth !== 'number' ||
    typeof node.pixelHeight !== 'number' ||
    !Number.isInteger(node.pixelWidth) ||
    !Number.isInteger(node.pixelHeight) ||
    node.pixelWidth <= 0 ||
    node.pixelHeight <= 0 ||
    node.pixelWidth * node.pixelHeight > IMAGE_MAX_PIXELS
  ) {
    throw new Error('Image node has invalid pixel dimensions.');
  }
  if (
    node.mmPerPixel !== null &&
    (typeof node.mmPerPixel !== 'number' ||
      !Number.isFinite(node.mmPerPixel) ||
      node.mmPerPixel <= 0)
  ) {
    throw new Error('Image node has an invalid mmPerPixel scale.');
  }
  if (
    typeof node.opacity !== 'number' ||
    !Number.isFinite(node.opacity) ||
    node.opacity < 0 ||
    node.opacity > 1
  ) {
    throw new Error('Image node has an invalid opacity.');
  }
  if (typeof node.visible !== 'boolean' || typeof node.locked !== 'boolean') {
    throw new Error('Image node visibility flags must be booleans.');
  }
  if (!isValidPlacement(node.placement)) {
    throw new Error('Image node has an invalid placement.');
  }
}

/** Validates document node map structure and all persisted ImageNodes, ScanNodes, Draw nodes, and mesh bodies. */
export function validateDocumentNodes(doc: ProjectDocument): void {
  let imageCount = 0;
  let scanCount = 0;
  let meshCount = 0;
  let drawLayerCount = 0;
  let svgDocCount = 0;
  for (const [key, node] of Object.entries(doc.nodes)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error('Document nodes contain an invalid key.');
    }
    const raw: unknown = node;
    if (typeof raw !== 'object' || raw === null) {
      throw new Error('Document contains a malformed node.');
    }
    if (node.kind === 'image') {
      imageCount += 1;
      if (imageCount > IMAGE_MAX_COUNT) {
        throw new Error(`Project exceeds the ${String(IMAGE_MAX_COUNT)}-image limit.`);
      }
      assertValidImageNode(node);
    } else if (node.kind === 'scan') {
      scanCount += 1;
      if (scanCount > SCAN_MAX_COUNT) {
        throw new Error(`Project exceeds the ${String(SCAN_MAX_COUNT)}-scan limit.`);
      }
      assertValidScanNode(node);
    } else if (node.kind === 'draw-layer') {
      drawLayerCount += 1;
      if (drawLayerCount > DRAW_LAYER_MAX_COUNT) {
        throw new Error(`Project exceeds the ${String(DRAW_LAYER_MAX_COUNT)}-layer limit.`);
      }
      assertValidDrawLayerNode(node);
    } else if (node.kind === 'svg-document') {
      svgDocCount += 1;
      if (svgDocCount > SVG_DOCUMENT_MAX_COUNT) {
        throw new Error(`Project exceeds the ${String(SVG_DOCUMENT_MAX_COUNT)}-document limit.`);
      }
      assertValidSvgDocumentNode(node);
    } else if (node.kind === 'body') {
      assertValidBodyGeometry(node);
      if (node.geometry === 'mesh') {
        meshCount += 1;
        assertMeshBodyCount(meshCount);
      }
    }
  }
  validateDocumentMeasureData(doc);
  validateDocumentElectronicsData(doc);
  validateDocumentScanReData(doc);
}

/** Physical size in millimetres of a placed reference image (defaults to 96 dpi). */
export function resolveImageSizeMm(
  image: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel'>,
): {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly mmPerPixel: number;
} {
  const mmPerPixel = image.mmPerPixel ?? DEFAULT_MM_PER_PIXEL;
  return {
    widthMm: image.pixelWidth * mmPerPixel,
    heightMm: image.pixelHeight * mmPerPixel,
    mmPerPixel,
  };
}
