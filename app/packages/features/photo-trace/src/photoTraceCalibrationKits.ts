import type { FiducialLayout, Point2 } from '../../photo-calibration/src/index';
import type { PhotoTraceCalibrationKit, PhotoTraceCalibrationKitKind } from './photoTraceTypes';

export const PHOTO_TRACE_KITS_STORAGE_KEY = '3da.photoTrace.calibrationKits.v1';

export const BUILT_IN_CALIBRATION_KITS: readonly PhotoTraceCalibrationKit[] = [
  {
    id: 'builtin-caliper-bar-150',
    name: '3D-Printed 150 mm Caliper Bar',
    kind: 'scale-bar',
    builtIn: true,
    caliperVerified: true,
    barLengthMm: 150,
    barWidthMm: 28,
    barThicknessMm: 4,
    widthMm: 150,
    heightMm: 28,
    markerSizeMm: 20,
    marginMm: 4,
    tileThicknessMm: 4,
    gridCols: 2,
    gridRows: 1,
    markerIds: [0, 1],
  },
  {
    id: 'builtin-corner-tiles-240',
    name: '4× Corner Fiducial Tiles (240 × 180 mm)',
    kind: 'corner-tiles',
    builtIn: true,
    caliperVerified: false,
    barLengthMm: 150,
    barWidthMm: 28,
    barThicknessMm: 4,
    widthMm: 240,
    heightMm: 180,
    markerSizeMm: 30,
    marginMm: 15,
    tileThicknessMm: 3,
    gridCols: 2,
    gridRows: 2,
    markerIds: [0, 1, 2, 3],
  },
  {
    id: 'builtin-stitch-mat-360',
    name: '2-Shot Stitch Mat (360 × 200 mm, 6 tags)',
    kind: 'multi-shot-grid',
    builtIn: true,
    caliperVerified: true,
    barLengthMm: 180,
    barWidthMm: 28,
    barThicknessMm: 4,
    widthMm: 360,
    heightMm: 200,
    markerSizeMm: 30,
    marginMm: 12,
    tileThicknessMm: 3,
    gridCols: 3,
    gridRows: 2,
    markerIds: [0, 1, 2, 3, 4, 5],
  },
];

let memoryKits: PhotoTraceCalibrationKit[] = [];

function clampPositive(value: number, fallback: number, min = 1, max = 2000): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value * 100) / 100));
}

function defaultIdsForKind(
  kind: PhotoTraceCalibrationKitKind,
  cols: number,
  rows: number,
): number[] {
  const count = kind === 'scale-bar' ? 2 : kind === 'corner-tiles' ? 4 : cols * rows;
  return Array.from({ length: Math.min(16, Math.max(2, count)) }, (_, i) => i);
}

export function normalizeCalibrationKit(
  raw: Partial<PhotoTraceCalibrationKit> & {
    readonly name: string;
    readonly kind: PhotoTraceCalibrationKitKind;
  },
  indexSeed = 1,
): PhotoTraceCalibrationKit {
  const kind = raw.kind;
  const gridCols =
    kind === 'multi-shot-grid' ? Math.max(2, Math.min(4, Math.round(raw.gridCols ?? 3))) : 2;
  const gridRows =
    kind === 'multi-shot-grid'
      ? Math.max(1, Math.min(4, Math.round(raw.gridRows ?? 2)))
      : kind === 'scale-bar'
        ? 1
        : 2;
  const markerSizeMm = clampPositive(
    raw.markerSizeMm ?? (kind === 'scale-bar' ? 20 : 30),
    24,
    12,
    80,
  );
  const marginMm = clampPositive(raw.marginMm ?? (kind === 'scale-bar' ? 4 : 12), 12, 2, 60);
  const barLengthMm = clampPositive(raw.barLengthMm ?? 150, 150, 30, 500);
  const barWidthMm = clampPositive(
    raw.barWidthMm ?? Math.max(26, markerSizeMm + 8),
    28,
    markerSizeMm + 4,
    120,
  );
  const barThicknessMm = clampPositive(raw.barThicknessMm ?? 4, 4, 1.5, 20);
  const widthMm = clampPositive(
    raw.widthMm ?? (kind === 'scale-bar' ? barLengthMm : 240),
    240,
    markerSizeMm * 2 + marginMm * 2 + 10,
    2000,
  );
  const heightMm = clampPositive(
    raw.heightMm ?? (kind === 'scale-bar' ? barWidthMm : 180),
    180,
    kind === 'scale-bar' ? barWidthMm : markerSizeMm * 2 + marginMm * 2 + 10,
    2000,
  );
  const tileThicknessMm = clampPositive(raw.tileThicknessMm ?? 3, 3, 1.2, 20);
  const ids = raw.markerIds?.length
    ? raw.markerIds.filter((id) => Number.isInteger(id) && id >= 0 && id < 16)
    : defaultIdsForKind(kind, gridCols, gridRows);
  return {
    id:
      raw.id && raw.id.trim().length > 0
        ? raw.id.trim()
        : `custom-kit-${String(Date.now())}-${String(indexSeed)}`,
    name: raw.name.trim() || 'Custom Calibration Kit',
    kind,
    builtIn: Boolean(raw.builtIn),
    caliperVerified: raw.caliperVerified ?? kind === 'scale-bar',
    barLengthMm,
    barWidthMm,
    barThicknessMm,
    widthMm,
    heightMm,
    markerSizeMm,
    marginMm,
    tileThicknessMm,
    gridCols,
    gridRows,
    markerIds: ids.length >= 2 ? ids : defaultIdsForKind(kind, gridCols, gridRows),
  };
}

function readStoredCustomKits(): PhotoTraceCalibrationKit[] {
  try {
    if (typeof localStorage === 'undefined') return memoryKits;
    const raw = localStorage.getItem(PHOTO_TRACE_KITS_STORAGE_KEY);
    if (!raw) return memoryKits;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return memoryKits;
    return parsed
      .filter(
        (
          entry,
        ): entry is Partial<PhotoTraceCalibrationKit> & {
          name: string;
          kind: PhotoTraceCalibrationKitKind;
        } =>
          Boolean(
            entry &&
            typeof entry === 'object' &&
            typeof (entry as { name?: unknown }).name === 'string' &&
            typeof (entry as { kind?: unknown }).kind === 'string',
          ),
      )
      .map((entry, idx) => normalizeCalibrationKit({ ...entry, builtIn: false }, idx));
  } catch {
    return memoryKits;
  }
}

function writeStoredCustomKits(custom: readonly PhotoTraceCalibrationKit[]): void {
  memoryKits = [...custom];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PHOTO_TRACE_KITS_STORAGE_KEY, JSON.stringify(custom));
    }
  } catch {
    // Keep in-memory copy when Web Storage quota/private mode throws.
  }
}

export function loadCalibrationKits(): PhotoTraceCalibrationKit[] {
  return [...BUILT_IN_CALIBRATION_KITS, ...readStoredCustomKits()];
}

export function saveCalibrationKit(
  input: Partial<PhotoTraceCalibrationKit> & {
    readonly name: string;
    readonly kind: PhotoTraceCalibrationKitKind;
  },
): {
  readonly saved: PhotoTraceCalibrationKit;
  readonly kits: readonly PhotoTraceCalibrationKit[];
} {
  const existing = readStoredCustomKits();
  const saved = normalizeCalibrationKit({ ...input, builtIn: false }, existing.length + 1);
  const idx = existing.findIndex((k) => k.id === saved.id);
  const next = idx >= 0 ? existing.map((k, i) => (i === idx ? saved : k)) : [...existing, saved];
  writeStoredCustomKits(next);
  return { saved, kits: [...BUILT_IN_CALIBRATION_KITS, ...next] };
}

export function deleteCalibrationKit(id: string): readonly PhotoTraceCalibrationKit[] {
  const next = readStoredCustomKits().filter((k) => k.id !== id);
  writeStoredCustomKits(next);
  return [...BUILT_IN_CALIBRATION_KITS, ...next];
}

function markerQuadAt(
  x: number,
  y: number,
  size: number,
): readonly [Point2, Point2, Point2, Point2] {
  return [
    { x, y },
    { x: x + size, y },
    { x: x + size, y: y + size },
    { x, y: y + size },
  ];
}

/**
 * Computes world mm marker coordinates (`layout`) and span (`widthMm x heightMm`) for a kit.
 * Corner-tiles assign IDs `[TL, TR, BR, BL]`; multi-shot grids lay out `gridRows x gridCols` tags evenly.
 */
export function buildFiducialLayoutForKit(kit: PhotoTraceCalibrationKit): {
  readonly layout: FiducialLayout;
  readonly widthMm: number;
  readonly heightMm: number;
} {
  const s = kit.markerSizeMm;
  const m = kit.marginMm;
  if (kit.kind === 'scale-bar') {
    const idLeft = kit.markerIds[0] ?? 0;
    const idRight = kit.markerIds[1] ?? 1;
    const y0 = Math.max(2, (kit.barWidthMm - s) / 2);
    return {
      widthMm: kit.barLengthMm,
      heightMm: kit.barWidthMm,
      layout: {
        markers: [
          { id: idLeft, cornersMm: markerQuadAt(m, y0, s) },
          {
            id: idRight,
            cornersMm: markerQuadAt(Math.max(m + s + 4, kit.barLengthMm - m - s), y0, s),
          },
        ],
      },
    };
  }
  if (kit.kind === 'corner-tiles') {
    const w = kit.widthMm;
    const h = kit.heightMm;
    const ids = kit.markerIds;
    return {
      widthMm: w,
      heightMm: h,
      layout: {
        markers: [
          { id: ids[0] ?? 0, cornersMm: markerQuadAt(m, m, s) },
          { id: ids[1] ?? 1, cornersMm: markerQuadAt(w - m - s, m, s) },
          { id: ids[2] ?? 2, cornersMm: markerQuadAt(w - m - s, h - m - s, s) },
          { id: ids[3] ?? 3, cornersMm: markerQuadAt(m, h - m - s, s) },
        ],
      },
    };
  }
  const cols = Math.max(2, kit.gridCols);
  const rows = Math.max(2, kit.gridRows);
  const spanX = Math.max(s + 2, kit.widthMm - 2 * m - s);
  const spanY = Math.max(s + 2, kit.heightMm - 2 * m - s);
  const markers: {
    readonly id: number;
    readonly cornersMm: readonly [Point2, Point2, Point2, Point2];
  }[] = [];
  let idx = 0;
  for (let r = 0; r < rows; r += 1) {
    const y = m + (r / (rows - 1)) * spanY;
    for (let c = 0; c < cols; c += 1) {
      const x = m + (c / (cols - 1)) * spanX;
      const id = kit.markerIds[idx] ?? idx;
      markers.push({ id, cornersMm: markerQuadAt(x, y, s) });
      idx += 1;
    }
  }
  return { layout: { markers }, widthMm: kit.widthMm, heightMm: kit.heightMm };
}
