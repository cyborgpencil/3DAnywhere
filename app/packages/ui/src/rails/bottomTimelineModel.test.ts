import { describe, expect, it } from 'vitest';
import type { Feature, ParametricObjectInstance } from '@3da/core';
import {
  buildBottomTimelineEntries,
  computeRollbackForSlot,
  computeStepRollback,
  formatFeatureChipLabels,
  formatGroupShortLabel,
} from './bottomTimelineModel';

function makeExtrude(id: string, name: string, suppressed = false): Feature {
  return {
    id,
    kind: 'extrude',
    name,
    suppressed,
    sketchId: `sk-${id}`,
    profileId: null,
    operation: 'new-body',
    direction: 'positive',
    distanceMm: 10,
  };
}

function makeInstance(
  id: string,
  name: string,
  definitionId: string,
  ownedFeatureIds: readonly string[],
): ParametricObjectInstance {
  return {
    id,
    definitionId,
    name,
    values: {},
    componentId: 'comp-1',
    ownedPlaneIds: [],
    ownedSketchIds: [],
    ownedFeatureIds,
    updatedAt: 1,
  };
}

describe('bottomTimelineModel', () => {
  it('formats standard and custom feature labels plus compact group short labels', () => {
    expect(formatFeatureChipLabels(makeExtrude('f1', 'Extrude 1'))).toEqual({
      label: 'Ex1',
      shortLabel: 'Ex1',
    });
    expect(formatFeatureChipLabels(makeExtrude('f2', 'Bottom Case Shell 3'))).toEqual({
      label: 'Bottom Case She…',
      shortLabel: 'Ex3',
    });
    expect(formatGroupShortLabel('Rugged Storage Box')).toBe('Box');
    expect(formatGroupShortLabel('Case with Inserts')).toBe('Case');
    expect(formatGroupShortLabel('Organizer Bin')).toBe('Bin');
    expect(formatGroupShortLabel('Nuts and Bolts')).toBe('Bolt');
    expect(formatGroupShortLabel('Bolt (M6 × 1.0 × 25 mm)')).toBe('Bolt');
    expect(formatGroupShortLabel('Nut (M6 Hex Nut)')).toBe('Nut');
    expect(formatGroupShortLabel('L-Bracket')).toBe('L-Brk');
    expect(formatGroupShortLabel('Custom Enclosure')).toBe('Custom');
  });

  it('collapses a 34-feature parametric object into 1 group chip and expands/collapses on toggle', () => {
    const boxIds = Array.from({ length: 34 }, (_, i) => `box-${String(i + 1)}`);
    const features: Feature[] = [
      makeExtrude('f1', 'Extrude 1'),
      ...boxIds.map((id, idx) => makeExtrude(id, `Box Op ${String(idx + 1)}`)),
      makeExtrude('f2', 'Cut 2'),
    ];
    const boxInst = makeInstance('inst-box', 'Rugged Storage Box', 'rugged-box', boxIds);

    const collapsed = buildBottomTimelineEntries({
      features,
      parametricObjects: [boxInst],
      rollback: { mode: 'end' },
      selectedFeatureId: 'box-3',
      expandedGroupIds: new Set(),
    });
    expect(collapsed.entries).toHaveLength(3);
    expect(collapsed.barIndex).toBe(3);
    expect(collapsed.entries[1]).toMatchObject({
      kind: 'group',
      instanceId: 'inst-box',
      label: 'Rugged Storage Box (34 ops)',
      shortLabel: 'Box(34)',
      opCount: 34,
      selected: true,
      expanded: false,
    });

    const expanded = buildBottomTimelineEntries({
      features,
      parametricObjects: [boxInst],
      rollback: { mode: 'after', featureId: 'box-2' },
      selectedFeatureId: null,
      expandedGroupIds: new Set(['inst-box']),
    });
    // 1 standalone + 1 group header + 34 inner features + 1 standalone = 37 entries
    expect(expanded.entries).toHaveLength(37);
    expect(expanded.barIndex).toBe(4);
    expect(expanded.entries[3]?.rolled).toBe(false);
    expect(expanded.entries[4]?.rolled).toBe(true);
  });

  it('computes start/back/forward rollback steps and slot clamping across collapsed and expanded groups', () => {
    const features: Feature[] = [
      makeExtrude('f1', 'Extrude 1'),
      makeExtrude('b1', 'Box 1'),
      makeExtrude('b2', 'Box 2'),
      makeExtrude('f2', 'Extrude 2'),
    ];
    const inst = makeInstance('inst-1', 'Organizer Bin', 'organizer-bin', ['b1', 'b2']);

    const collapsed = buildBottomTimelineEntries({
      features,
      parametricObjects: [inst],
      rollback: { mode: 'end' },
      selectedFeatureId: null,
      expandedGroupIds: new Set(),
    });
    expect(collapsed.barIndex).toBe(3);
    expect(computeStepRollback(collapsed.entries, collapsed.barIndex, 'forward')).toBeNull();
    expect(computeStepRollback(collapsed.entries, collapsed.barIndex, 'start')).toEqual({
      mode: 'start',
    });
    expect(computeStepRollback(collapsed.entries, 3, 'back')).toEqual({
      mode: 'after',
      featureId: 'b2',
    });
    expect(computeStepRollback(collapsed.entries, 2, 'back')).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
    expect(computeStepRollback(collapsed.entries, 1, 'back')).toEqual({ mode: 'start' });
    expect(computeStepRollback(collapsed.entries, 0, 'back')).toBeNull();
    expect(computeStepRollback(collapsed.entries, 0, 'forward')).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
    expect(computeStepRollback(collapsed.entries, 1, 'forward')).toEqual({
      mode: 'after',
      featureId: 'b2',
    });
    expect(computeStepRollback(collapsed.entries, 2, 'forward')).toEqual({ mode: 'end' });

    // Slot clamping
    expect(computeRollbackForSlot(collapsed.entries, -5)).toEqual({ mode: 'start' });
    expect(computeRollbackForSlot(collapsed.entries, 1)).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
    expect(computeRollbackForSlot(collapsed.entries, 99)).toEqual({ mode: 'end' });

    // Expanded group header skipping when stepping back/forward
    const expanded = buildBottomTimelineEntries({
      features,
      parametricObjects: [inst],
      rollback: { mode: 'after', featureId: 'b1' },
      selectedFeatureId: null,
      expandedGroupIds: new Set(['inst-1']),
    });
    // entries: [f1(0), groupHeader(1), b1(2), b2(3), f2(4)], barIndex = 3
    expect(expanded.barIndex).toBe(3);
    // Stepping back from after b1 (barIndex=3) skips groupHeader(1) and lands after f1(0)
    expect(computeStepRollback(expanded.entries, 3, 'back')).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
    // Stepping forward from after f1 (barIndex=1) skips groupHeader(1) and lands after b1(2)
    expect(computeStepRollback(expanded.entries, 1, 'forward')).toEqual({
      mode: 'after',
      featureId: 'b1',
    });
  });
});
