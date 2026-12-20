import { describe, expect, it } from 'vitest';
import { HOOK_DEFINITION } from './hookDefinition';
import {
  buildHookCalloutSpecs,
  calloutMatchesField,
  resolveHookPresetTooltip,
} from './hookCalloutData';
import { layoutHookCallouts } from './hookCalloutLayout';
import type { WorldToScreenProjector } from './LBracketGhostOverlay';

function makeOrthoProjector(cx: number, cy: number, scale: number): WorldToScreenProjector {
  return (pt) => ({
    x: cx + pt.x * scale,
    y: cy - pt.y * scale - pt.z * scale * 0.25,
    visible: true,
  });
}

function presetValues(id: string) {
  const p = HOOK_DEFINITION.presets?.find((item) => item.id === id);
  if (!p) throw new Error(`Missing hook preset: ${id}`);
  return p.values;
}

function boxesOverlap(
  a: { left: number; top: number; width: number; height: number },
  b: { left: number; top: number; width: number; height: number },
): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

describe('buildHookCalloutSpecs & plain-language presets', () => {
  it('emits Round S-Hook flat-bar callouts with spine, thickness, width, radius, sweep, mouth, and tip', () => {
    const { callouts } = buildHookCalloutSpecs(presetValues('s-hook'), 'mm');
    const ids = callouts.map((c) => c.id);
    expect(ids).toContain('spine');
    expect(ids).toContain('stock-thickness');
    expect(ids).toContain('stock-width');
    expect(ids).toContain('endA-radius');
    expect(ids).toContain('endA-sweep');
    expect(ids).toContain('endA-mouth');
    expect(ids).toContain('endA-tip');
    expect(ids).toContain('endB-radius');
    expect(ids).toContain('endB-sweep');
    expect(ids).not.toContain('endA-size');
    expect(ids).not.toContain('endA-width');
    expect(ids).not.toContain('endA-depth');
    expect(callouts.find((c) => c.id === 'spine')?.label).toBe('Spine: 80 mm');
    expect(callouts.find((c) => c.id === 'stock-thickness')?.label).toBe('Thick: 6 mm');
    expect(callouts.find((c) => c.id === 'stock-width')?.label).toBe('Width: 12 mm');
    expect(callouts.find((c) => c.id === 'endA-tip')?.label).toContain('Round');
  });

  it('switches dynamically to Square and Rectangle callouts and mixed ends', () => {
    const sq = buildHookCalloutSpecs(presetValues('square-shelf-s'), 'mm');
    const sqIds = sq.callouts.map((c) => c.id);
    expect(sqIds).toContain('endA-size');
    expect(sqIds).toContain('endA-corner');
    expect(sqIds).toContain('endB-size');
    expect(sqIds).not.toContain('endA-radius');
    expect(sqIds).not.toContain('endA-sweep');
    expect(sq.callouts.find((c) => c.id === 'endA-size')?.label).toBe('End A size: 22 mm');
    expect(sq.callouts.find((c) => c.id === 'endA-tip')?.label).toContain('Flat');

    const mixed = buildHookCalloutSpecs(
      { ...presetValues('rect-frame-c'), endAShape: 'round' },
      'mm',
    );
    const mixIds = mixed.callouts.map((c) => c.id);
    expect(mixIds).toContain('endA-radius');
    expect(mixIds).toContain('endA-sweep');
    expect(mixIds).toContain('endB-width');
    expect(mixIds).toContain('endB-depth');
    expect(mixIds).toContain('endB-corner');
    expect(mixed.callouts.find((c) => c.id === 'endB-width')?.label).toBe('End B W: 32 mm');
    expect(mixed.callouts.find((c) => c.id === 'endB-depth')?.label).toBe('End B D: 18 mm');
  });

  it('shows Wire diameter and omits Bar width for round wire stock, converting cleanly to inches', () => {
    const { callouts } = buildHookCalloutSpecs(presetValues('round-s-hook'), 'in');
    const ids = callouts.map((c) => c.id);
    expect(ids).toContain('stock-thickness');
    expect(ids).not.toContain('stock-width');
    expect(callouts.find((c) => c.id === 'stock-thickness')?.label).toContain('Wire Ø:');
    expect(callouts.find((c) => c.id === 'stock-thickness')?.label).toContain('in');
    expect(callouts.find((c) => c.id === 'spine')?.label).toContain('3.15 in');
  });

  it('matches active field keys accurately and provides plain-language tooltips for all 7 presets', () => {
    const { callouts } = buildHookCalloutSpecs(presetValues('s-hook'), 'mm');
    const radiusSpec = callouts.find((c) => c.id === 'endA-radius');
    const spineSpec = callouts.find((c) => c.id === 'spine');
    expect(radiusSpec && calloutMatchesField(radiusSpec, 'endARadius')).toBe(true);
    expect(radiusSpec && calloutMatchesField(radiusSpec, 'endBRadius')).toBe(false);
    expect(spineSpec && calloutMatchesField(spineSpec, 'centerLength')).toBe(true);

    expect(HOOK_DEFINITION.presets).toHaveLength(7);
    for (const preset of HOOK_DEFINITION.presets ?? []) {
      const mmTip = resolveHookPresetTooltip(preset.id, 'mm');
      const inTip = resolveHookPresetTooltip(preset.id, 'in');
      expect(mmTip, `mm tooltip missing for ${preset.id}`).toBeTruthy();
      expect(inTip, `in tooltip missing for ${preset.id}`).toBeTruthy();
      expect(mmTip).not.toMatch(/apply .* preset values/i);
      expect(inTip).toContain('in');
    }
  });
});

describe('layoutHookCallouts', () => {
  it('keeps desktop badges clear of left panel and right rail with zero pairwise overlaps', () => {
    const viewport = { width: 1280, height: 720 };
    const { callouts, hullMm } = buildHookCalloutSpecs(presetValues('rect-frame-c'), 'mm');
    const items = layoutHookCallouts(callouts, hullMm, viewport, makeOrthoProjector(760, 360, 2.2));
    expect(items.length).toBe(callouts.length);
    for (const item of items) {
      expect(item.left).toBeGreaterThanOrEqual(460);
      expect(item.left + item.width).toBeLessThanOrEqual(viewport.width - 80);
      expect(item.top).toBeGreaterThanOrEqual(48);
      expect(item.top + item.height).toBeLessThanOrEqual(viewport.height - 62);
    }
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (a && b) expect(boxesOverlap(a, b)).toBe(false);
      }
    }
  });

  it('keeps inner-screen badges strictly right of fold x=376, clear of the hook bbox, with zero pairwise overlaps', () => {
    const viewport = { width: 752, height: 835 };
    const { callouts, hullMm } = buildHookCalloutSpecs(presetValues('rect-frame-c'), 'mm');
    const projector = makeOrthoProjector(540, 360, 1.5);
    const items = layoutHookCallouts(callouts, hullMm, viewport, projector);
    const ys = hullMm.map((p) => projector(p)?.y ?? 0);
    const hookMinY = Math.min(...ys);
    const hookMaxY = Math.max(...ys);
    expect(items.length).toBe(callouts.length);
    for (const item of items) {
      expect(item.left).toBeGreaterThanOrEqual(384);
      expect(item.left + item.width).toBeLessThanOrEqual(viewport.width - 78);
      if (item.group === 'endA') {
        expect(item.top + item.height).toBeLessThanOrEqual(hookMinY);
      } else {
        expect(item.top).toBeGreaterThanOrEqual(hookMaxY);
      }
    }
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (a && b) expect(boxesOverlap(a, b)).toBe(false);
      }
    }
  });
});
