import type { Vec3 } from '@3da/core';
import type { HookCalloutGroup, HookCalloutSpec } from './hookCalloutData';
import type { WorldToScreenProjector } from './LBracketGhostOverlay';

export type HookCalloutLayoutItem = {
  readonly id: string;
  readonly label: string;
  readonly group: HookCalloutGroup;
  readonly fieldKeys: readonly string[];
  readonly anchorX: number;
  readonly anchorY: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly leaderX2: number;
  readonly leaderY2: number;
  readonly spanPx?: readonly [number, number, number, number] | undefined;
};

type SafeBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly isInner: boolean;
  readonly badgeH: number;
  readonly gap: number;
};

type DraftItem = {
  readonly spec: HookCalloutSpec;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly desiredY: number;
  width: number;
  readonly height: number;
  readonly spanPx?: readonly [number, number, number, number] | undefined;
  left: number;
  top: number;
  col: 'left' | 'right';
};

function computeSafeBounds(viewport: {
  readonly width: number;
  readonly height: number;
}): SafeBounds {
  const isInner = viewport.width < 1000;
  const minX = isInner ? 384 : Math.min(460, Math.max(84, viewport.width - 360));
  const maxX = Math.max(minX + 120, viewport.width - (isInner ? 78 : 80));
  const minY = isInner ? 54 : 48;
  const maxY = Math.max(minY + 120, viewport.height - (isInner ? 68 : 62));
  return {
    minX,
    maxX,
    minY,
    maxY,
    isInner,
    badgeH: isInner ? 20 : 22,
    gap: 5,
  };
}

function estimateBadgeWidth(label: string, bounds: SafeBounds): number {
  const available = Math.max(84, bounds.maxX - bounds.minX);
  const maxW = bounds.isInner ? Math.min(184, available) : Math.min(220, available);
  const charPx = bounds.isInner ? 5.9 : 6.5;
  return Math.min(maxW, Math.max(76, Math.round(label.length * charPx + 18)));
}

function computeHookScreenBox(
  hullMm: readonly Vec3[],
  anchorFallback: readonly { x: number; y: number }[],
  project: WorldToScreenProjector,
  bounds: SafeBounds,
): { minX: number; maxX: number; minY: number; maxY: number; cx: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of hullMm) {
    const p = project(pt);
    if (!p || !p.visible) continue;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) {
    for (const p of anchorFallback) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) {
    const midX = (bounds.minX + bounds.maxX) * 0.5;
    return {
      minX: midX - 40,
      maxX: midX + 40,
      minY: bounds.minY + 40,
      maxY: bounds.maxY - 40,
      cx: midX,
    };
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) * 0.5 };
}

function packColumnVertically(colItems: DraftItem[], bounds: SafeBounds): void {
  if (colItems.length === 0) return;
  colItems.sort((a, b) => a.desiredY - b.desiredY || a.anchorX - b.anchorX);
  let cursor = bounds.minY;
  for (const item of colItems) {
    item.top = Math.max(cursor, Math.min(item.desiredY, bounds.maxY - item.height));
    cursor = item.top + item.height + bounds.gap;
  }
  const last = colItems[colItems.length - 1];
  if (last && last.top + last.height > bounds.maxY) {
    let bottom = bounds.maxY;
    for (let i = colItems.length - 1; i >= 0; i -= 1) {
      const it = colItems[i];
      if (!it) continue;
      it.top = Math.max(bounds.minY, Math.min(it.top, bottom - it.height));
      bottom = it.top - bounds.gap;
    }
  }
  for (let i = 1; i < colItems.length; i += 1) {
    const prev = colItems[i - 1];
    const cur = colItems[i];
    if (!prev || !cur) continue;
    if (cur.top < prev.top + prev.height + 2) {
      cur.top = Math.min(bounds.maxY - cur.height, prev.top + prev.height + 2);
    }
  }
}

function resolveLeaderTarget(item: DraftItem): { x: number; y: number } {
  const right = item.left + item.width;
  const midY = item.top + item.height * 0.5;
  if (item.anchorX < item.left) return { x: item.left, y: midY };
  if (item.anchorX > right) return { x: right, y: midY };
  const topDist = Math.abs(item.anchorY - item.top);
  const botDist = Math.abs(item.anchorY - (item.top + item.height));
  return {
    x: Math.min(right - 8, Math.max(item.left + 8, item.anchorX)),
    y: topDist <= botDist ? item.top : item.top + item.height,
  };
}

function assignHorizontalColumn(
  item: DraftItem,
  hookBox: { minX: number; maxX: number; cx: number },
  bounds: SafeBounds,
): void {
  const canFitTwoColumns = bounds.maxX - bounds.minX >= 360;
  const wantLeft =
    item.spec.preferredSide === 'left' ||
    (item.spec.preferredSide !== 'right' && item.anchorX <= hookBox.cx);

  if (bounds.isInner && !canFitTwoColumns) {
    item.col = 'left';
    item.left = bounds.minX;
    return;
  }

  if (wantLeft) {
    item.col = 'left';
    const targetRight = Math.min(hookBox.minX - 14, bounds.maxX);
    item.left = Math.max(bounds.minX, Math.min(targetRight - item.width, bounds.maxX - item.width));
  } else {
    item.col = 'right';
    const targetLeft = Math.max(hookBox.maxX + 14, bounds.minX);
    item.left = Math.min(bounds.maxX - item.width, Math.max(bounds.minX, targetLeft));
  }
}

function packTrayGrid(
  items: DraftItem[],
  bounds: SafeBounds,
  anchorY: number,
  growUp: boolean,
): void {
  if (items.length === 0) return;
  const colGap = 6;
  const rowGap = 4;
  const colW = Math.floor((bounds.maxX - bounds.minX - colGap) / 2);
  const rows = Math.ceil(items.length / 2);
  const rowStep = bounds.badgeH + rowGap;
  items.sort((a, b) => a.desiredY - b.desiredY || a.anchorX - b.anchorX);
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (!it) continue;
    const colIdx = i % 2;
    const rowIdx = Math.floor(i / 2);
    it.width = colW;
    it.left = bounds.minX + colIdx * (colW + colGap);
    if (growUp) {
      const startTop = anchorY - rows * rowStep + rowGap;
      it.top = Math.max(bounds.minY, startTop + rowIdx * rowStep);
    } else {
      it.top = Math.min(bounds.maxY - it.height, anchorY + rowIdx * rowStep);
    }
  }
  if (!growUp && rows > 0) {
    const lastTop = anchorY + (rows - 1) * rowStep;
    const overflow = lastTop + bounds.badgeH - bounds.maxY;
    if (overflow > 0) {
      for (const it of items) it.top = Math.max(bounds.minY, it.top - overflow);
    }
  }
}

function layoutInnerScreenCallouts(
  drafts: DraftItem[],
  hookBox: { minX: number; maxX: number; minY: number; maxY: number },
  bounds: SafeBounds,
): void {
  const topTray = drafts.filter((d) => d.spec.group === 'endA');
  const botTray = drafts.filter((d) => d.spec.group !== 'endA');
  const topRows = Math.ceil(topTray.length / 2);
  const botRows = Math.ceil(botTray.length / 2);
  const rowStep = bounds.badgeH + 4;
  const topTrayH = topRows * rowStep;
  const botTrayH = botRows * rowStep;
  const topAnchorBottom = Math.max(
    bounds.minY + topTrayH,
    Math.min(hookBox.minY - 10, bounds.maxY - botTrayH - 20),
  );
  const botAnchorTop = Math.min(
    bounds.maxY - botTrayH,
    Math.max(hookBox.maxY + 12, topAnchorBottom + 16),
  );
  packTrayGrid(topTray, bounds, topAnchorBottom, true);
  packTrayGrid(botTray, bounds, botAnchorTop, false);
}

function layoutDesktopCallouts(
  drafts: DraftItem[],
  hookBox: { minX: number; maxX: number; cx: number },
  bounds: SafeBounds,
): void {
  for (const d of drafts) assignHorizontalColumn(d, hookBox, bounds);
  const leftCol = drafts.filter((d) => d.col === 'left');
  const rightCol = drafts.filter((d) => d.col === 'right');
  const maxPerCol = Math.max(1, Math.floor((bounds.maxY - bounds.minY) / (bounds.badgeH + 2)));
  if (leftCol.length > maxPerCol && rightCol.length < maxPerCol) {
    const move = leftCol.splice(maxPerCol, 1)[0];
    if (move) {
      move.col = 'right';
      move.left = Math.min(bounds.maxX - move.width, Math.max(bounds.minX, hookBox.maxX + 14));
      rightCol.push(move);
    }
  } else if (rightCol.length > maxPerCol && leftCol.length < maxPerCol) {
    const move = rightCol.splice(maxPerCol, 1)[0];
    if (move) {
      move.col = 'left';
      move.left = Math.max(
        bounds.minX,
        Math.min(hookBox.minX - 14 - move.width, bounds.maxX - move.width),
      );
      leftCol.push(move);
    }
  }
  packColumnVertically(leftCol, bounds);
  packColumnVertically(rightCol, bounds);
}

/** Projects hook callouts into screen space with deterministic non-overlapping clamping. */
export function layoutHookCallouts(
  specs: readonly HookCalloutSpec[],
  hullMm: readonly Vec3[],
  viewport: { readonly width: number; readonly height: number },
  project: WorldToScreenProjector,
): readonly HookCalloutLayoutItem[] {
  const bounds = computeSafeBounds(viewport);
  const drafts: DraftItem[] = [];
  const projectedAnchors: Array<{ x: number; y: number }> = [];

  for (const spec of specs) {
    const p = project(spec.anchorMm);
    if (!p || !p.visible) continue;
    projectedAnchors.push({ x: p.x, y: p.y });
    let spanPx: readonly [number, number, number, number] | undefined;
    if (spec.spanMm) {
      const a = project(spec.spanMm[0]);
      const b = project(spec.spanMm[1]);
      if (a && a.visible && b && b.visible) spanPx = [a.x, a.y, b.x, b.y];
    }
    const w = estimateBadgeWidth(spec.label, bounds);
    drafts.push({
      spec,
      anchorX: p.x,
      anchorY: p.y,
      desiredY: p.y - bounds.badgeH * 0.5,
      width: w,
      height: bounds.badgeH,
      spanPx,
      left: bounds.minX,
      top: bounds.minY,
      col: 'left',
    });
  }

  const hookBox = computeHookScreenBox(hullMm, projectedAnchors, project, bounds);
  if (bounds.isInner) layoutInnerScreenCallouts(drafts, hookBox, bounds);
  else layoutDesktopCallouts(drafts, hookBox, bounds);

  return drafts.map((d) => {
    const leader = resolveLeaderTarget(d);
    return {
      id: d.spec.id,
      label: d.spec.label,
      group: d.spec.group,
      fieldKeys: d.spec.fieldKeys,
      anchorX: Math.round(d.anchorX * 10) / 10,
      anchorY: Math.round(d.anchorY * 10) / 10,
      left: Math.round(d.left),
      top: Math.round(d.top),
      width: d.width,
      height: d.height,
      leaderX2: Math.round(leader.x * 10) / 10,
      leaderY2: Math.round(leader.y * 10) / 10,
      spanPx: d.spanPx,
    };
  });
}
