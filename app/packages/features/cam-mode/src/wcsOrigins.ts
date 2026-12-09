import type {
  CamSetupRecord,
  CamStockBox,
  CamStockSetup,
  CamWcsCode,
  CamWcsOrigin,
  Vec3Mm,
} from '@3da/core';
import { SMW_PLATE_DIMENSIONS_MM } from './fixtures';

export const CAM_WCS_CODES: readonly CamWcsCode[] = [
  'G54',
  'G55',
  'G56',
  'G57',
  'G58',
  'G59',
  'G59.1',
  'G59.2',
  'G59.3',
];

export type CamWcsControlPointOption = {
  readonly id: CamWcsOrigin;
  readonly shortLabel: string;
  readonly label: string;
  readonly plane: 'top' | 'bottom' | 'other';
};

export const CAM_10_POINT_ORIGINS: readonly CamWcsControlPointOption[] = [
  { id: 'stock-top-front-left', shortLabel: 'T-FL', label: 'Top Front-Left', plane: 'top' },
  { id: 'stock-top-front-right', shortLabel: 'T-FR', label: 'Top Front-Right', plane: 'top' },
  { id: 'stock-top-back-left', shortLabel: 'T-BL', label: 'Top Back-Left', plane: 'top' },
  { id: 'stock-top-back-right', shortLabel: 'T-BR', label: 'Top Back-Right', plane: 'top' },
  { id: 'stock-top-center', shortLabel: 'T-Ctr', label: 'Top Center', plane: 'top' },
  {
    id: 'stock-bottom-front-left',
    shortLabel: 'B-FL',
    label: 'Bottom Front-Left',
    plane: 'bottom',
  },
  {
    id: 'stock-bottom-front-right',
    shortLabel: 'B-FR',
    label: 'Bottom Front-Right',
    plane: 'bottom',
  },
  {
    id: 'stock-bottom-back-left',
    shortLabel: 'B-BL',
    label: 'Bottom Back-Left',
    plane: 'bottom',
  },
  {
    id: 'stock-bottom-back-right',
    shortLabel: 'B-BR',
    label: 'Bottom Back-Right',
    plane: 'bottom',
  },
  { id: 'stock-bottom-center', shortLabel: 'B-Ctr', label: 'Bottom Center', plane: 'bottom' },
];

export const CAM_EXTRA_ORIGINS: readonly CamWcsControlPointOption[] = [
  { id: 'part-origin', shortLabel: 'Part', label: 'Part Origin (0,0,0)', plane: 'other' },
  { id: 'smw-anchor-1', shortLabel: 'SMW-1', label: 'SMW Anchor 1 (L-Bracket)', plane: 'other' },
  { id: 'smw-anchor-2', shortLabel: 'SMW-2', label: 'SMW Anchor 2 (Plate Center)', plane: 'other' },
];

/** Resolves any of the 10 stock control points, part origin, or SMW anchors to world mm. */
export function resolveWcsOriginPoint(min: Vec3Mm, max: Vec3Mm, mode: CamWcsOrigin): Vec3Mm {
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  switch (mode) {
    case 'stock-top-front-left':
      return { x: min.x, y: min.y, z: max.z };
    case 'stock-top-front-right':
      return { x: max.x, y: min.y, z: max.z };
    case 'stock-top-back-left':
      return { x: min.x, y: max.y, z: max.z };
    case 'stock-top-back-right':
      return { x: max.x, y: max.y, z: max.z };
    case 'stock-top-center':
      return { x: cx, y: cy, z: max.z };
    case 'stock-bottom-front-left':
      return { x: min.x, y: min.y, z: min.z };
    case 'stock-bottom-front-right':
      return { x: max.x, y: min.y, z: min.z };
    case 'stock-bottom-back-left':
      return { x: min.x, y: max.y, z: min.z };
    case 'stock-bottom-back-right':
      return { x: max.x, y: max.y, z: min.z };
    case 'stock-bottom-center':
      return { x: cx, y: cy, z: min.z };
    case 'smw-anchor-1':
      return {
        x: cx - SMW_PLATE_DIMENSIONS_MM.widthX / 2,
        y: cy - SMW_PLATE_DIMENSIONS_MM.depthY / 2,
        z: min.z,
      };
    case 'smw-anchor-2':
      return { x: cx, y: cy, z: min.z };
    case 'part-origin':
      return { x: 0, y: 0, z: 0 };
  }
}

const FLIP_ORIGIN_MAP: Readonly<Partial<Record<CamWcsOrigin, CamWcsOrigin>>> = {
  'stock-top-center': 'stock-bottom-center',
  'stock-top-front-left': 'stock-bottom-front-left',
  'stock-top-front-right': 'stock-bottom-front-right',
  'stock-top-back-left': 'stock-bottom-back-left',
  'stock-top-back-right': 'stock-bottom-back-right',
  'stock-bottom-center': 'stock-top-center',
  'stock-bottom-front-left': 'stock-top-front-left',
  'stock-bottom-front-right': 'stock-top-front-right',
  'stock-bottom-back-left': 'stock-top-back-left',
  'stock-bottom-back-right': 'stock-top-back-right',
};

/** Picks the next available WCS code after `current`. */
export function nextWcsCode(current: CamWcsCode): CamWcsCode {
  const idx = CAM_WCS_CODES.indexOf(current);
  if (idx < 0 || idx + 1 >= CAM_WCS_CODES.length) return 'G55';
  return CAM_WCS_CODES[idx + 1] ?? 'G55';
}

/** Creates a flipped back-side Setup record (180 deg around X or Y) with mirrored Z datum. */
export function createFlipSetupRecord(
  baseSetup: CamStockSetup,
  axis: 'x' | 'y',
  wcsCode: CamWcsCode = nextWcsCode(baseSetup.wcsCode),
): CamSetupRecord {
  const flippedOrigin = FLIP_ORIGIN_MAP[baseSetup.wcsOrigin] ?? 'stock-bottom-center';
  return {
    id: `setup-flip-${axis}-${wcsCode.toLowerCase().replace('.', '_')}`,
    name: `Flip ${axis.toUpperCase()} (${wcsCode})`,
    flipped: true,
    flipAxis: axis,
    fixturePreset: 'hobby-mod-vise',
    operationIds: [],
    setup: {
      ...baseSetup,
      wcsCode,
      wcsOrigin: flippedOrigin,
    },
  };
}

/** Transforms a 3D point by 180 deg flip around stock center on X or Y axis. */
export function flipPointForSetup(pt: Vec3Mm, stock: CamStockBox, axis: 'x' | 'y'): Vec3Mm {
  const cx = (stock.min.x + stock.max.x) / 2;
  const cy = (stock.min.y + stock.max.y) / 2;
  const cz = (stock.min.z + stock.max.z) / 2;
  if (axis === 'x') {
    return { x: pt.x, y: 2 * cy - pt.y, z: 2 * cz - pt.z };
  }
  return { x: 2 * cx - pt.x, y: pt.y, z: 2 * cz - pt.z };
}
