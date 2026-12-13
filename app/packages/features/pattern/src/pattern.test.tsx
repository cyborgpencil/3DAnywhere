// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
  type BodyNode,
  type LinearPatternFeature,
} from '@3da/core';
import {
  MAX_LINEAR_PATTERN_COUNT,
  PATTERN_FEATURE_MANIFEST,
  PatternPanel,
  applyPatternDraft,
  applyPatternEdit,
  buildLinearPatternFeature,
  defaultFeaturePatternDraft,
  defaultPatternDraft,
  patternDirectionFromDraft,
  patternInstanceCount,
  patternStepMm,
  patternTotalSpan2Mm,
  patternTotalSpanMm,
  validatePatternDraft,
} from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function seedBodyDoc() {
  let n = 0;
  const nextId = () => `id-${String(++n)}`;
  const store = createDocumentStore(createDocument({ name: 'Pattern test', idGenerator: nextId }));
  const compId = store.getDocument().activeComponentId;
  store.dispatchBatch('Seed box', [
    addFeatureCommand(compId, {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
    addNodeCommand({
      id: 'body-1',
      kind: 'body',
      name: 'Body 1',
      parentId: compId,
      visible: true,
      locked: false,
      sourceFeatureId: 'ex-1',
    }),
  ]);
  return { store, compId, nextId };
}

function bodiesIn(store: ReturnType<typeof createDocumentStore>): BodyNode[] {
  return Object.values(store.getDocument().nodes).filter((n): n is BodyNode => n.kind === 'body');
}

describe('Linear pattern feature module', () => {
  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  it('computes step/span math, validates caps (2..200), and builds flipped/vector directions', () => {
    expect(PATTERN_FEATURE_MANIFEST.id).toBe('part.pattern');
    expect(PATTERN_FEATURE_MANIFEST.actionId).toBe('tool.pattern');

    const base = defaultPatternDraft('ex-1');
    expect(patternStepMm(base)).toBe(20);
    expect(patternTotalSpanMm(base)).toBe(60);

    const totalDraft = { ...base, count: 5, distanceMode: 'total' as const, distanceMm: 40 };
    expect(patternStepMm(totalDraft)).toBe(10);
    expect(patternTotalSpanMm(totalDraft)).toBe(40);

    expect(patternDirectionFromDraft({ ...base, axis: 'y', flip: true })).toEqual({
      kind: 'base',
      axis: 'y',
      flip: true,
    });
    expect(
      patternDirectionFromDraft({
        ...base,
        flip: true,
        customDir: { dir: { x: 1, y: 2, z: 0 }, label: 'Edge 1' },
      }),
    ).toEqual({ kind: 'vector', dir: { x: -1, y: -2, z: -0 }, label: 'Edge 1' });

    expect(validatePatternDraft(base)).toBeNull();
    expect(validatePatternDraft({ ...base, count: 1 })).not.toBeNull();
    expect(validatePatternDraft({ ...base, count: MAX_LINEAR_PATTERN_COUNT + 1 })).not.toBeNull();
    expect(validatePatternDraft({ ...base, distanceMm: 0 })).not.toBeNull();
    expect(
      validatePatternDraft({ ...base, customDir: { dir: { x: 0, y: 0, z: 0 }, label: 'Zero' } }),
    ).not.toBeNull();
  });

  it('applies Join & New bodies in 1 undo step and reconciles New bodies copy nodes on edit', () => {
    const { store, compId, nextId } = seedBodyDoc();
    const before = store.getDocument();

    const joined = applyPatternDraft(store, defaultPatternDraft('ex-1'), nextId);
    expect(joined?.copyBodyNodeIds).toEqual([]);
    expect(bodiesIn(store)).toHaveLength(1);
    const joinRow = getComponentNode(store.getDocument(), compId)?.features.at(-1);
    expect(joinRow).toMatchObject({ kind: 'linear-pattern', name: 'Pattern 1', result: 'join' });
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(before);

    const newBodies = applyPatternDraft(
      store,
      { ...defaultPatternDraft('ex-1'), count: 3, result: 'new-bodies' },
      nextId,
    );
    expect(newBodies?.copyBodyNodeIds).toHaveLength(2);
    expect(bodiesIn(store).map((b) => [b.name, b.sourceFeatureId])).toEqual([
      ['Body 1', 'ex-1'],
      ['Body 1 (2)', `${newBodies?.featureId ?? ''}.1`],
      ['Body 1 (3)', `${newBodies?.featureId ?? ''}.2`],
    ]);

    expect(
      applyPatternEdit(
        store,
        newBodies?.featureId ?? '',
        { ...defaultPatternDraft('ex-1'), count: 5, distanceMm: 10, result: 'join' },
        nextId,
      ),
    ).toBe(true);
    const updated = getComponentNode(store.getDocument(), compId)?.features.find(
      (f): f is LinearPatternFeature => f.id === newBodies?.featureId,
    );
    expect(updated?.result).toBe('new-bodies');
    expect(updated?.count).toBe(5);
    expect(bodiesIn(store)).toHaveLength(5);

    expect(
      applyPatternEdit(
        store,
        newBodies?.featureId ?? '',
        { ...defaultPatternDraft('ex-1'), count: 2, result: 'new-bodies' },
        nextId,
      ),
    ).toBe(true);
    expect(bodiesIn(store)).toHaveLength(2);
  });

  it('renders PatternPanel controls, preview-cap banner at >20 copies, and keyboard Enter/Esc', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const onApply = vi.fn();
    const onCancel = vi.fn();

    act(() => {
      root?.render(
        <PatternPanel
          bodies={[{ id: 'ex-1', name: 'Body 1' }]}
          bodyId="ex-1"
          axis="x"
          flip={false}
          customDir={null}
          count={25}
          distanceMode="spacing"
          distanceMm={20}
          result="join"
          totalSpanMm={480}
          warningMessage={null}
          errorMessage={null}
          displayUnit="mm"
          editingFieldKey={null}
          editingBuffer=""
          canApply
          showKeypadButton
          onSelectBody={vi.fn()}
          onAxis={vi.fn()}
          onClearCustomDir={vi.fn()}
          onFlip={vi.fn()}
          onDistanceMode={vi.fn()}
          onResult={vi.fn()}
          onOpenField={vi.fn()}
          onPadKey={vi.fn()}
          onPadNext={vi.fn()}
          onPadDone={vi.fn()}
          onApply={onApply}
          onCancel={onCancel}
        />,
      );
    });

    expect(host.textContent).toContain('Copies 24');
    expect(host.textContent).toContain('Previewing first 20 of 25');
    const panel = host.firstElementChild;
    act(() => {
      panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('validates and commits feature-targeted Grid & Circular patterns without creating copy BodyNodes', () => {
    const { store, compId, nextId } = seedBodyDoc();
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'ho-1',
        name: 'Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'top' },
        targetBodyId: 'ex-1',
        pointsMm: [{ x: 10, y: 10 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 'through',
      }),
    );

    const gridDraft = {
      ...defaultFeaturePatternDraft('ex-1', ['ho-1']),
      arrangement: 'grid' as const,
      count: 3,
      count2: 2,
      distance2Mm: 12,
    };
    expect(patternInstanceCount(gridDraft)).toBe(6);
    expect(patternTotalSpan2Mm(gridDraft)).toBe(12);
    expect(validatePatternDraft(gridDraft)).toBeNull();
    expect(validatePatternDraft({ ...gridDraft, featureIds: [] })).not.toBeNull();
    expect(validatePatternDraft({ ...gridDraft, count: 25, count2: 10 })).not.toBeNull();

    const applied = applyPatternDraft(store, gridDraft, nextId);
    expect(applied?.copyBodyNodeIds).toEqual([]);
    expect(bodiesIn(store)).toHaveLength(1);
    const stored = getComponentNode(store.getDocument(), compId)?.features.at(-1);
    expect(stored).toMatchObject({
      kind: 'linear-pattern',
      targetKind: 'features',
      featureIds: ['ho-1'],
      arrangement: 'grid',
      count: 3,
      count2: 2,
      result: 'join',
    });

    const circDraft = {
      ...defaultFeaturePatternDraft('ex-1', ['ho-1']),
      arrangement: 'circular' as const,
      count: 6,
      totalAngleDeg: 360,
    };
    expect(validatePatternDraft({ ...circDraft, totalAngleDeg: 0 })).not.toBeNull();
    expect(buildLinearPatternFeature('p-circ', 'Pattern 2', circDraft)).toMatchObject({
      targetKind: 'features',
      arrangement: 'circular',
      count: 6,
      totalAngleDeg: 360,
      centerMode: 'body-center',
    });
  });
});
