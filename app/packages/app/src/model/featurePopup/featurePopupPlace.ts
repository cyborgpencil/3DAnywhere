import type { Feature } from '@3da/core';
import {
  BOTTOM_CLEARANCE,
  DESKTOP_MIN_WIDTH,
  FOLD_CREASE_MARGIN,
  TOP_CLEAR_Y,
  type FeaturePopupRect,
  type FeaturePopupSide,
  type ViewportSize,
} from '@3da/ui';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const FEATURE_KIND_LABELS: Readonly<Record<Feature['kind'], string>> = {
  extrude: 'Extrude',
  cut: 'Cut',
  revolve: 'Revolve',
  hole: 'Hole',
  fillet: 'Fillet',
  boolean: 'Boolean',
  bridge: 'Bridge',
  split: 'Split',
  shell: 'Shell',
  draft: 'Draft',
  sweep: 'Sweep',
  loft: 'Loft',
  'linear-pattern': 'Pattern',
  'circular-pattern': 'Pattern',
  'mirror-body': 'Mirror',
  move: 'Move',
  'direct-edit': 'Push / Pull',
};

/** Returns a concise human-readable type badge for a feature popup header. */
export function formatFeatureKindLabel(feature: Feature): string {
  if (feature.kind === 'fillet' && feature.mode === 'chamfer') return 'Chamfer';
  return FEATURE_KIND_LABELS[feature.kind];
}

/**
 * Clamps a floating feature action popup beside or above its anchor rect inside safe viewport bounds,
 * and on inner screens (< 1000 px) guarantees zero intersection with the central fold crease ±8 px.
 */
export function computeFeaturePopupCoords(
  anchorRect: FeaturePopupRect,
  popupSize: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
  preferredSide: FeaturePopupSide,
): { readonly left: number; readonly top: number } {
  const margin = 8;
  const gap = 8;
  const width = Math.max(180, popupSize.width);
  const height = Math.max(80, popupSize.height);
  const minTop = TOP_CLEAR_Y + 4;
  const maxBottom = Math.max(minTop + height, viewport.height - BOTTOM_CLEARANCE);
  const maxTop = Math.max(minTop, maxBottom - height);

  let minLeft = margin;
  let maxLeft = Math.max(margin, viewport.width - width - margin);
  if (viewport.width < DESKTOP_MIN_WIDTH) {
    const creaseX = viewport.width / 2;
    const anchorCenterX = (anchorRect.left + anchorRect.right) / 2;
    if (anchorCenterX < creaseX) {
      maxLeft = Math.max(minLeft, Math.floor(creaseX - FOLD_CREASE_MARGIN - width));
    } else {
      minLeft = Math.ceil(creaseX + FOLD_CREASE_MARGIN);
      maxLeft = Math.max(minLeft, viewport.width - margin - width);
    }
  }

  let rawLeft: number;
  let rawTop: number;
  if (preferredSide === 'above') {
    const center = (anchorRect.left + anchorRect.right) / 2;
    rawLeft = center - width / 2;
    rawTop = anchorRect.top - height - gap;
    if (rawTop < minTop) {
      rawTop = anchorRect.bottom + gap;
    }
  } else {
    const rightSpace = maxLeft - (anchorRect.right + gap);
    const leftSpace = anchorRect.left - gap - width - minLeft;
    if (viewport.width < DESKTOP_MIN_WIDTH) {
      rawLeft = rightSpace >= 0 ? anchorRect.right + gap : anchorRect.left;
      const fitsBelow = anchorRect.bottom + 4 + height <= maxBottom;
      rawTop = fitsBelow ? anchorRect.bottom + 4 : anchorRect.top - height - 4;
    } else {
      rawLeft =
        rightSpace >= 0 || rightSpace >= leftSpace
          ? anchorRect.right + gap
          : anchorRect.left - width - gap;
      rawTop = anchorRect.top;
    }
  }

  return {
    left: Math.round(clampNumber(rawLeft, minLeft, maxLeft)),
    top: Math.round(clampNumber(rawTop, minTop, maxTop)),
  };
}
