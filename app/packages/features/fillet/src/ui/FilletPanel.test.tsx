// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultFilletDraft } from '../applyFillet';
import type { FilletDraft } from '../types';
import { FilletPanel, type FilletPanelProps } from './FilletPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function byTestId(root: Element, id: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === id) {
      return child as HTMLElement;
    }
    const nested = byTestId(child, id);
    if (nested) return nested;
  }
  return null;
}

function hasHeadingElement(root: Element): boolean {
  for (const child of Array.from(root.children)) {
    if (/^H[1-6]$/.test(child.tagName) || hasHeadingElement(child)) {
      return true;
    }
  }
  return false;
}

function makePanelProps(
  draft: FilletDraft,
  overrides: Partial<FilletPanelProps> = {},
): FilletPanelProps {
  return {
    draft,
    featureName: draft.mode === 'chamfer' ? 'Chamfer 1' : 'Fillet 1',
    contextLabel: 'Part 1 · Extrude 1',
    tangentAddedCount: 2,
    displayUnit: 'mm',
    displayPrecision: 0.01,
    editingFieldKey: null,
    editingBuffer: '',
    canApply: draft.edges.length > 0,
    disabledReason: 'OK: pick at least one edge',
    showKeypadButton: true,
    padVisible: false,
    onTogglePad: vi.fn(),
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

describe('FilletPanel', () => {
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

  function renderPanel(props: FilletPanelProps): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<FilletPanel {...props} />);
    });
    return container;
  }

  it('renders Fillet card per solid-07 with no title, disabled Variable, and result summary', () => {
    const draft = defaultFilletDraft('fillet', [
      { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' },
    ]);
    const el = renderPanel(makePanelProps(draft));
    const panel = byTestId(el, 'fillet-panel');
    expect(panel).not.toBeNull();
    if (panel) {
      expect(hasHeadingElement(panel)).toBe(false);
    }
    expect(panel?.textContent).toContain('Part 1 · Extrude 1');
    expect(panel?.textContent).toContain('Fillet 1');
    expect(byTestId(el, 'fillet-radius')).not.toBeNull();
    const variableBtn = byTestId(el, 'fillet-type-variable') as HTMLButtonElement | null;
    expect(variableBtn?.disabled).toBe(true);
    expect(byTestId(el, 'fillet-result')?.textContent).toContain('1 picked');
    expect(byTestId(el, 'fillet-result')?.textContent).toContain('2 added');
  });

  it('switches Chamfer fields across Equal, 2 dist., and Dist. + angle', () => {
    const onUpdateDraft = vi.fn();
    const edge = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' };
    const equalDraft = defaultFilletDraft('chamfer', [edge]);
    const el1 = renderPanel(makePanelProps(equalDraft, { onUpdateDraft }));
    expect(byTestId(el1, 'fillet-distance')).not.toBeNull();
    expect(byTestId(el1, 'fillet-distance2')).toBeNull();
    expect(byTestId(el1, 'fillet-angle')).toBeNull();

    act(() => {
      byTestId(el1, 'chamfer-type-two-distances')?.click();
    });
    expect(onUpdateDraft).toHaveBeenCalledWith({ chamferType: 'two-distances' });

    const twoDist = { ...equalDraft, chamferType: 'two-distances' as const };
    act(() => {
      root?.render(<FilletPanel {...makePanelProps(twoDist, { onUpdateDraft })} />);
    });
    expect(byTestId(el1, 'fillet-distance2')).not.toBeNull();

    const distAngle = { ...equalDraft, chamferType: 'distance-angle' as const };
    act(() => {
      root?.render(<FilletPanel {...makePanelProps(distAngle, { onUpdateDraft })} />);
    });
    expect(byTestId(el1, 'fillet-angle')).not.toBeNull();
  });

  it('shows warning banner, disabled OK reason, and triggers Enter / Cancel', () => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    const emptyDraft = defaultFilletDraft('fillet');
    const el = renderPanel(
      makePanelProps(emptyDraft, {
        canApply: false,
        previewError: 'Fillet failed: radius too large',
        onApply,
        onCancel,
      }),
    );
    expect(byTestId(el, 'fillet-warn')?.textContent).toBe('Fillet failed: radius too large');
    const applyBtn = byTestId(el, 'fillet-apply') as HTMLButtonElement | null;
    expect(applyBtn?.disabled).toBe(true);
    expect(applyBtn?.parentElement?.getAttribute('data-tooltip')).toContain(
      'pick at least one edge',
    );

    const picked = defaultFilletDraft('fillet', [
      { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' },
    ]);
    act(() => {
      root?.render(<FilletPanel {...makePanelProps(picked, { onApply, onCancel })} />);
    });
    const panel = byTestId(el, 'fillet-panel');
    act(() => {
      panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      byTestId(el, 'fillet-cancel')?.click();
    });
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('switches mode between Fillet and Chamfer via fillet-mode control', () => {
    const onUpdateDraft = vi.fn();
    const edge = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e1' };
    const filletDraft = defaultFilletDraft('fillet', [edge]);
    const el = renderPanel(makePanelProps(filletDraft, { onUpdateDraft }));
    expect(byTestId(el, 'fillet-mode')).not.toBeNull();
    act(() => {
      byTestId(el, 'fillet-mode-chamfer')?.click();
    });
    expect(onUpdateDraft).toHaveBeenCalledWith({ mode: 'chamfer' });
  });
});
