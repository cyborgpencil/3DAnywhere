// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WORKSPACE_BRIDGE_PREFS } from '@3da/core';
import { BridgePanel, type BridgePanelProps } from './BridgePanel';
import { createInitialBridgeDraft } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: HTMLElement, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    if (child instanceof HTMLElement) {
      const hit = walkByTestId(child, testId);
      if (hit) return hit;
    }
  }
  return null;
}

function getByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el;
}

function makeProps(overrides: Partial<BridgePanelProps> = {}): BridgePanelProps {
  const draft = createInitialBridgeDraft(
    DEFAULT_WORKSPACE_BRIDGE_PREFS,
    { ref: { sketchId: 'sk-1', pointId: 'pt-1' }, label: 'Sketch 4 · Pt 1' },
    { ref: { sketchId: 'sk-2', pointId: 'pt-2' }, label: 'Sketch 5 · Pt 1' },
  );
  return {
    draft,
    featureLabel: 'Bridge 1',
    displayUnit: 'mm',
    displayPrecision: 0.01,
    closedSketches: [],
    canJoin: true,
    canApply: true,
    editingFieldKey: null,
    editingBuffer: '',
    onOpenField: vi.fn(),
    onPadKey: vi.fn(),
    onPadNext: vi.fn(),
    onPadDone: vi.fn(),
    onUpdateDraft: vi.fn(),
    onApply: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

describe('BridgePanel', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function mount(props: BridgePanelProps): HTMLDivElement {
    if (!container) {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
    }
    act(() => {
      root?.render(<BridgePanel {...props} />);
    });
    return container;
  }

  it('hides Mode and Support controls when bridgeSupport flag is false', () => {
    const el = mount(makeProps({ bridgeSupportEnabled: false }));
    expect(walkByTestId(el, 'bridge-mode')).toBeNull();
    expect(walkByTestId(el, 'bridge-same-body-badge')).toBeNull();
    expect(walkByTestId(el, 'bridge-support-direction')).toBeNull();
    expect(el.textContent).toContain('Join both bodies');
  });

  it('shows Mode, Same body detected badge, and Join (auto) while keeping New body selectable', () => {
    const onUpdateDraft = vi.fn();
    const el = mount(
      makeProps({
        bridgeSupportEnabled: true,
        sameBodyDetected: true,
        draft: createInitialBridgeDraft(
          DEFAULT_WORKSPACE_BRIDGE_PREFS,
          { ref: { sketchId: 'sk-1', pointId: 'pt-1' }, label: 'Sketch 4 · Pt 1' },
          { ref: { sketchId: 'sk-2', pointId: 'pt-2' }, label: 'Sketch 5 · Pt 1' },
          { operation: 'join', operationAuto: true },
        ),
        onUpdateDraft,
      }),
    );
    expect(getByTestId(el, 'bridge-mode')).toBeTruthy();
    expect(getByTestId(el, 'bridge-same-body-badge').textContent).toContain('Same body detected');
    expect(el.textContent).toContain('Join (auto)');
    expect((getByTestId(el, 'bridge-result-join') as HTMLInputElement).checked).toBe(true);
    act(() => {
      getByTestId(el, 'bridge-result-new').click();
    });
    expect(onUpdateDraft).toHaveBeenCalledWith({
      operation: 'new-body',
      operationAuto: false,
      operationTouchedByUser: true,
    });
  });

  it('renders Support mode controls and Breakaway toggle defaulting to 0.2 mm', () => {
    const onUpdateDraft = vi.fn();
    const el = mount(
      makeProps({
        bridgeSupportEnabled: true,
        supportHitStatus: { state: 'hit', label: 'Hits Body 1 below' },
        draft: createInitialBridgeDraft(
          DEFAULT_WORKSPACE_BRIDGE_PREFS,
          { ref: { sketchId: 'sk-1', pointId: 'pt-1' }, label: 'Sketch 6 · Pt 1' },
          null,
          { mode: 'support', operation: 'join', operationAuto: true },
        ),
        onUpdateDraft,
      }),
    );
    expect(getByTestId(el, 'bridge-support-hit-badge').textContent).toContain('Hits Body 1 below');
    expect(walkByTestId(el, 'bridge-node-chip-1')).toBeNull();
    expect(walkByTestId(el, 'bridge-ends-readonly')).toBeNull();
    expect(getByTestId(el, 'bridge-support-direction')).toBeTruthy();
    expect(getByTestId(el, 'bridge-contact-end')).toBeTruthy();
    expect(getByTestId(el, 'bridge-gap')).toBeTruthy();
    expect(getByTestId(el, 'bridge-support-array-tip').textContent).toContain('Pattern');
    act(() => {
      getByTestId(el, 'bridge-breakaway-toggle').click();
    });
    expect(onUpdateDraft).toHaveBeenCalledWith({
      breakawayGapMm: 0.2,
      operation: 'new-body',
      operationAuto: true,
    });
  });

  it('renders self-intersection modal with Cancel focused and Flip direction disabled in Two nodes mode', () => {
    const onConfirmKeep = vi.fn();
    const onConfirmCancel = vi.fn();
    const el = mount(
      makeProps({
        bridgeSupportEnabled: true,
        selfIntersection: { bodyName: 'Body 1', lengthMm: 24 },
        selfIntersectConfirmOpen: true,
        onConfirmKeep,
        onConfirmCancel,
      }),
    );
    const dialog = getByTestId(el, 'bridge-self-intersect-dialog');
    expect(dialog.textContent).toContain('Bridge passes through Body 1');
    expect(dialog.textContent).toContain('24.0 mm');
    const cancelBtn = getByTestId(el, 'bridge-warn-cancel');
    expect(document.activeElement).toBe(cancelBtn);
    expect((getByTestId(el, 'bridge-warn-flip') as HTMLButtonElement).disabled).toBe(true);
    act(() => {
      getByTestId(el, 'bridge-warn-keep').click();
    });
    expect(onConfirmKeep).toHaveBeenCalledTimes(1);

    const onConfirmFlipDirection = vi.fn();
    mount(
      makeProps({
        bridgeSupportEnabled: true,
        draft: createInitialBridgeDraft(
          DEFAULT_WORKSPACE_BRIDGE_PREFS,
          { ref: { sketchId: 'sk-1', pointId: 'pt-1' }, label: 'Sketch 6 · Pt 1' },
          null,
          { mode: 'support', operation: 'join' },
        ),
        selfIntersection: { bodyName: 'Body 1', lengthMm: 18 },
        selfIntersectConfirmOpen: true,
        onConfirmFlipDirection,
        onConfirmCancel,
      }),
    );
    const flipBtn = getByTestId(el, 'bridge-warn-flip') as HTMLButtonElement;
    expect(flipBtn.disabled).toBe(false);
    act(() => {
      flipBtn.click();
    });
    expect(onConfirmFlipDirection).toHaveBeenCalledTimes(1);
  });

  it('renders inline non-blocking badge and suppresses modal on same-body self-intersection', () => {
    const el = mount(
      makeProps({
        bridgeSupportEnabled: true,
        sameBodyDetected: true,
        sameBodySelfIntersection: true,
        selfIntersection: { bodyName: 'Body 1', lengthMm: 12.4 },
        selfIntersectConfirmOpen: true,
      }),
    );
    expect(getByTestId(el, 'bridge-same-body-badge').textContent).toContain('Same body detected');
    expect(getByTestId(el, 'bridge-self-intersect-badge').textContent).toContain(
      'Passes through Body 1 (12.4 mm)',
    );
    expect(walkByTestId(el, 'bridge-self-intersect-dialog')).toBeNull();

    const crossBodyEl = mount(
      makeProps({
        bridgeSupportEnabled: true,
        sameBodyDetected: false,
        sameBodySelfIntersection: false,
        selfIntersection: { bodyName: 'Body 2', lengthMm: 24.0 },
        selfIntersectConfirmOpen: true,
      }),
    );
    expect(walkByTestId(crossBodyEl, 'bridge-self-intersect-badge')).toBeNull();
    expect(getByTestId(crossBodyEl, 'bridge-self-intersect-dialog')).toBeTruthy();
  });
});
