// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addSketchEntityCommand,
  buildDuplicateBodyCommands,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  duplicateNodeCommand,
  findBasePlaneId,
  getComponentNode,
  updateFeatureCommand,
  type IdGenerator,
  type RevolveFeature,
} from '@3da/core';
import {
  applyRevolveDraft,
  availableBaseAxesForSketch,
  defaultRevolveDraft,
  listSketchAxisLines,
  pickDefaultAxis,
  RevolvePanel,
  validateRevolveDraft,
  type RevolvePanelProps,
} from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedRevolveDoc(opts?: { readonly withAxisLine?: boolean; readonly minX?: number }) {
  const minX = opts?.minX ?? 10;
  const maxX = minX + 20;
  const ids = seqIds();
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: ids }));
  const doc0 = store.getDocument();
  const planeId = findBasePlaneId(doc0, 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk-rev';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: minX, y: -10 },
    { id: 'p1', x: maxX, y: -10 },
    { id: 'p2', x: maxX, y: 10 },
    { id: 'p3', x: minX, y: 10 },
  ];
  for (const p of pts) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: p.id,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      }),
    );
  }
  const pairs: Array<[string, string, string]> = [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p3'],
    ['l3', 'p3', 'p0'],
  ];
  for (const [id, a, b] of pairs) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
  if (opts?.withAxisLine) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: 'ax-p0',
        kind: 'point',
        xMm: 0,
        yMm: -20,
        construction: true,
      }),
    );
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: 'ax-p1',
        kind: 'point',
        xMm: 0,
        yMm: 20,
        construction: true,
      }),
    );
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: 'ax-line',
        kind: 'line',
        startPointId: 'ax-p0',
        endPointId: 'ax-p1',
        construction: true,
      }),
    );
  }
  return { store, sketchId, componentId: store.getDocument().activeComponentId, ids };
}

function byTestId(el: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(el.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = byTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function hasHeadingTag(el: Element): boolean {
  for (const child of Array.from(el.children)) {
    if (['H1', 'H2', 'H3'].includes(child.tagName) || hasHeadingTag(child)) return true;
  }
  return false;
}

describe('revolve math, commands, and duplicate remapping', () => {
  it('validates axes, rejects crossing profiles, estimates Pappus volume, and updates/duplicates cleanly', () => {
    const { store, sketchId, componentId, ids } = seedRevolveDoc({ withAxisLine: true });
    const doc = store.getDocument();

    const lines = listSketchAxisLines(doc, sketchId);
    expect(lines[0]?.entityId).toBe('ax-line');
    expect(lines[0]?.construction).toBe(true);
    expect(pickDefaultAxis(doc, sketchId)).toEqual({ kind: 'line', entityId: 'ax-line' });

    const axes = availableBaseAxesForSketch(doc, sketchId);
    expect(axes.find((a) => a.axis === 'x')?.available).toBe(true);
    expect(axes.find((a) => a.axis === 'y')?.available).toBe(true);
    expect(axes.find((a) => a.axis === 'z')?.available).toBe(false);

    // Profile y in [-10, 10] crosses X axis (y = 0)
    const crossCheck = validateRevolveDraft(
      doc,
      {
        sketchId,
        axis: { kind: 'base', axis: 'x' },
        angleMode: 'full',
        angleDeg: 360,
        angle2Deg: 0,
        operation: 'new-body',
      },
      false,
    );
    expect(crossCheck).toEqual({ ok: false, reason: 'Profile cannot cross the revolve axis.' });

    // Perpendicular Z axis on XY sketch fails
    const perpCheck = validateRevolveDraft(
      doc,
      {
        sketchId,
        axis: { kind: 'base', axis: 'z' },
        angleMode: 'full',
        angleDeg: 360,
        angle2Deg: 0,
        operation: 'new-body',
      },
      false,
    );
    expect(perpCheck.ok).toBe(false);

    // Touching Y axis (minX = 0) is allowed
    const touching = seedRevolveDoc({ minX: 0 });
    const touchOk = validateRevolveDraft(
      touching.store.getDocument(),
      {
        sketchId: touching.sketchId,
        axis: { kind: 'base', axis: 'y' },
        angleMode: 'one-side',
        angleDeg: 180,
        angle2Deg: 0,
        operation: 'new-body',
      },
      false,
    );
    expect(touchOk.ok).toBe(true);
    if (touchOk.ok) {
      // 20x20 touching Y axis: centroid x=10, 180 deg -> pi * 10 * 400 = 4000*pi
      expect(touchOk.estimatedVolumeMm3).toBeCloseTo(4000 * Math.PI, 2);
    }

    // Apply Revolve 1 in one undo step, update, duplicate body & duplicate component
    const beforeDoc = JSON.stringify(store.getDocument());
    const draft = defaultRevolveDraft(doc, sketchId);
    const applied = applyRevolveDraft(store, draft, ids);
    expect(applied).not.toBeNull();
    const afterApplyDoc = JSON.stringify(store.getDocument());
    const comp = getComponentNode(store.getDocument(), componentId);
    expect(comp?.features).toHaveLength(1);
    expect(comp?.features[0]?.name).toBe('Revolve 1');
    expect(comp?.features[0]?.kind).toBe('revolve');

    store.undo();
    expect(JSON.stringify(store.getDocument())).toBe(beforeDoc);
    store.redo();
    expect(JSON.stringify(store.getDocument())).toBe(afterApplyDoc);

    if (applied) {
      store.dispatch(
        updateFeatureCommand(componentId, applied.featureId, {
          angleMode: 'two-sides',
          angleDeg: 90,
          angle2Deg: 45,
          flip: true,
        }),
      );
      const updated = getComponentNode(store.getDocument(), componentId)?.features[0] as
        RevolveFeature | undefined;
      expect(updated?.angleMode).toBe('two-sides');
      expect(updated?.angleDeg).toBe(90);
      expect(updated?.angle2Deg).toBe(45);
      expect(updated?.flip).toBe(true);

      // Duplicate body remaps sketch line axis entityId
      const dupCmds = buildDuplicateBodyCommands(store.getDocument(), applied.featureId, ids, {
        x: 5,
        y: 5,
      });
      store.dispatchBatch('Duplicate body', dupCmds);
      const featuresAfterBodyDup =
        getComponentNode(store.getDocument(), componentId)?.features ?? [];
      expect(featuresAfterBodyDup).toHaveLength(2);
      const cloned = featuresAfterBodyDup[1] as RevolveFeature;
      expect(cloned.axis.kind).toBe('line');
      if (cloned.axis.kind === 'line') {
        expect(cloned.axis.entityId).not.toBe('ax-line');
        const clonedSketch = store.getDocument().nodes[cloned.sketchId];
        expect(clonedSketch?.kind).toBe('sketch');
        if (clonedSketch?.kind === 'sketch') {
          expect(clonedSketch.entities[cloned.axis.entityId]).toBeDefined();
        }
      }

      // Duplicate component remaps sketch line axis entityId
      store.dispatch(duplicateNodeCommand(componentId, ids));
      const dupComp = Object.values(store.getDocument().nodes).find(
        (n) => n.kind === 'component' && n.id !== componentId,
      );
      expect(dupComp?.kind).toBe('component');
      if (dupComp?.kind === 'component') {
        const compRev = dupComp.features[0] as RevolveFeature;
        expect(compRev.axis.kind).toBe('line');
        if (compRev.axis.kind === 'line') {
          expect(compRev.axis.entityId).not.toBe('ax-line');
          const compSketch = store.getDocument().nodes[compRev.sketchId];
          expect(compSketch?.kind).toBe('sketch');
          if (compSketch?.kind === 'sketch') {
            expect(compSketch.entities[compRev.axis.entityId]).toBeDefined();
          }
        }
      }
    }
  });
});

describe('RevolvePanel UI', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  function mountPanel(overrides?: Partial<RevolvePanelProps>): HTMLDivElement {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const noop = (): void => undefined;
    const props: RevolvePanelProps = {
      draft: {
        sketchId: 'sk-1',
        profileId: null,
        axis: { kind: 'base', axis: 'y' },
        angleMode: 'full',
        angleDeg: 360,
        angle2Deg: 0,
        flip: false,
        operation: 'new-body',
        targetBodyIds: [],
      },
      contextLabel: 'Part 1 · Sketch 1',
      featureLabel: 'Revolve 1',
      profileLabel: 'Sketch 1',
      profileSubLabel: '1 picked',
      canPickProfile: true,
      axisLines: [
        {
          entityId: 'ax-1',
          label: 'Line 1',
          construction: true,
          startMm: { x: 0, y: 0 },
          endMm: { x: 0, y: 10 },
        },
      ],
      baseAxes: [
        { axis: 'x', label: 'X', available: true },
        { axis: 'y', label: 'Y', available: true },
        { axis: 'z', label: 'Z', available: false, reason: 'Z axis is perpendicular' },
      ],
      hasExistingBody: false,
      estimatedVolumeMm3: 50265,
      previewVolumeMm3: null,
      validationError: null,
      previewError: null,
      planeSummary: 'Sketch 1 on XY',
      nextBodyName: 'Revolve 1',
      editingFieldKey: null,
      editingBuffer: '',
      canApply: true,
      engineStatus: 'ready',
      showKeypadButton: true,
      onOpenField: noop,
      onPadKey: noop,
      onPadNext: noop,
      onPadDone: noop,
      onClearProfile: noop,
      onCycleProfile: noop,
      onSelectAxis: noop,
      onCycleAxisLine: noop,
      onAngleMode: noop,
      onFlip: noop,
      onOperation: noop,
      onApply: noop,
      onCancel: noop,
      ...overrides,
    };
    act(() => {
      root?.render(<RevolvePanel {...props} />);
    });
    return host;
  }

  it('renders solid-10 controls without a heading, shows Flip/Angle2 per mode, and disables OK on errors', () => {
    const onApply = vi.fn();
    const onAngleMode = vi.fn();
    const el = mountPanel({ onApply, onAngleMode });
    const panel = byTestId(el, 'revolve-panel');
    expect(panel).not.toBeNull();
    expect(panel ? hasHeadingTag(panel) : false).toBe(false);
    expect(byTestId(el, 'revolve-profile-chip')?.textContent).toContain('Sketch 1');
    expect(byTestId(el, 'revolve-profile-pick')).not.toBeNull();
    expect((byTestId(el, 'revolve-axis-z') as HTMLButtonElement).disabled).toBe(true);
    expect((byTestId(el, 'revolve-op-join') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId(el, 'revolve-flip')).toBeNull();
    expect(byTestId(el, 'revolve-angle2')).toBeNull();

    act(() => {
      byTestId(el, 'revolve-mode-one-side')?.click();
    });
    expect(onAngleMode).toHaveBeenCalledWith('one-side');

    // Two-sides shows Flip + Angle 2 and displays validation error with disabled Apply
    const twoSides = mountPanel({
      draft: {
        sketchId: 'sk-1',
        profileId: null,
        axis: { kind: 'line', entityId: 'ax-1' },
        angleMode: 'two-sides',
        angleDeg: 120,
        angle2Deg: 60,
        flip: false,
        operation: 'new-body',
        targetBodyIds: [],
      },
      validationError: 'Profile cannot cross the revolve axis.',
      canApply: false,
    });
    expect(byTestId(twoSides, 'revolve-axis-chip')?.textContent).toContain('Line 1');
    expect(byTestId(twoSides, 'revolve-flip')).not.toBeNull();
    expect(byTestId(twoSides, 'revolve-angle2')).not.toBeNull();
    expect(byTestId(twoSides, 'revolve-result')?.textContent).toContain(
      'Profile cannot cross the revolve axis.',
    );
    expect((byTestId(twoSides, 'revolve-apply') as HTMLButtonElement).disabled).toBe(true);
  });
});
