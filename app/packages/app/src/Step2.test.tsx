// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addSketchDimensionCommand,
  addSketchEntityCommand,
  getSketchNode,
  setDisplayUnitCommand,
} from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { App } from './App';
import { createPwaUpdateController, type RegisterSwFn } from './pwaUpdate';
import { createAppRuntime } from './runtime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child instanceof HTMLElement) {
      if (child.getAttribute('data-testid') === testId) {
        return child;
      }
      const nested = findByTestId(child, testId);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

function findAllByTestIdPrefix(root: Element, prefix: string): HTMLElement[] {
  const results: HTMLElement[] = [];
  const walk = (el: Element): void => {
    for (const child of Array.from(el.children)) {
      if (child instanceof HTMLElement) {
        if (child.getAttribute('data-testid')?.startsWith(prefix)) {
          results.push(child);
        }
        walk(child);
      }
    }
  };
  walk(root);
  return results;
}

function clickEl(el: HTMLElement | null): void {
  if (!el) throw new Error('Expected element to click');
  act(() => {
    el.click();
  });
}

const NO_MODS = { shift: false, ctrl: false, alt: false, meta: false } as const;

function tapSketchMm(runtime: ReturnType<typeof createAppRuntime>, xMm: number, yMm: number): void {
  const size = runtime.getCanvasSize();
  const px = { x: size.width / 2 + xMm * 4, y: size.height / 2 - yMm * 4 };
  act(() => {
    runtime.dispatchIntent({
      channel: 'tool',
      event: { kind: 'tap', position: px, modifiers: NO_MODS, timestampMs: 1 },
    });
  });
}

function sendAction(
  runtime: ReturnType<typeof createAppRuntime>,
  action: 'tool.dimension' | 'tool.leave' | 'edit.delete' | 'edit.undo' | 'session.apply',
): void {
  act(() => {
    runtime.dispatchIntent({ channel: 'action', action, timestampMs: 1 });
  });
}

describe('Step 2: Dimensions, constraints, solver, and Edit Later UI', () => {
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

  async function mountWithRealSolver() {
    const registerSW = vi.fn<RegisterSwFn>(() =>
      vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    );
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    await runtime.solver.ready;
    const controller = createPwaUpdateController({
      registerSW,
      saveBeforeReload: () => Promise.resolve(),
      reload: vi.fn(),
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} runtime={runtime} />);
    });
    return { rootEl: container, runtime };
  }

  function drawRect(
    runtime: ReturnType<typeof createAppRuntime>,
    rootEl: HTMLElement,
    widthMm: number,
    heightMm: number,
  ) {
    clickEl(findByTestId(rootEl, 'rail-tool-sketch.rect'));
    tapSketchMm(runtime, 0, 0);
    tapSketchMm(runtime, widthMm, heightMm);
    act(() => {
      runtime.toolManager.setParam('width', widthMm);
      runtime.toolManager.setParam('height', heightMm);
    });
    clickEl(findByTestId(rootEl, 'tool-popup-apply'));
    clickEl(findByTestId(rootEl, 'rail-tool-sketch.rect'));
  }

  it('enables Dimension (shortcut D) and Constrain rail buttons and manages constraint icon visibility & deletion', async () => {
    const { rootEl, runtime } = await mountWithRealSolver();

    expect(findByTestId(rootEl, 'rail-tool-dimensions.dimension')).not.toBeNull();
    expect(findByTestId(rootEl, 'rail-tool-3d-view.constrain')).not.toBeNull();

    // Shortcut D activates Dimension tool.
    sendAction(runtime, 'tool.dimension');
    expect(runtime.toolManager.getActiveTool()?.id).toBe('dimensions.dimension');
    sendAction(runtime, 'tool.leave');
    expect(runtime.toolManager.getActiveTool()).toBeNull();

    // Draw a rectangle -> 4 auto-added H/V constraint icons shown by default.
    drawRect(runtime, rootEl, 60, 40);
    const toggleBtn = findByTestId(rootEl, 'rail-show-constraints');
    expect(toggleBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(4);

    // Left-rail toggle hides constraint icons.
    clickEl(toggleBtn);
    expect(toggleBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(0);

    // Constrain tool forces icons visible even when toggle is off, and greys inapplicable types.
    clickEl(findByTestId(rootEl, 'rail-tool-3d-view.constrain'));
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(4);
    expect(findByTestId(rootEl, 'constrain-type-parallel')?.hasAttribute('disabled')).toBe(true);

    // Leave Constrain -> returns to hidden; toggle back ON.
    clickEl(findByTestId(rootEl, 'rail-tool-3d-view.constrain'));
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(0);
    clickEl(toggleBtn);
    const icons = findAllByTestIdPrefix(rootEl, 'constraint-icon-');
    expect(icons).toHaveLength(4);

    // While Dimension is active, icons stay visible but do not steal mid-edge picks.
    sendAction(runtime, 'tool.dimension');
    expect(
      findAllByTestIdPrefix(rootEl, 'constraint-icon-').every(
        (el) => !el.className.includes('ci--interactive'),
      ),
    ).toBe(true);
    sendAction(runtime, 'tool.leave');
    expect(
      findAllByTestIdPrefix(rootEl, 'constraint-icon-').every((el) =>
        el.className.includes('ci--interactive'),
      ),
    ).toBe(true);

    // Tap selects only (no menu); hold / right-click opens Delete + Swap.
    clickEl(icons[0] ?? null);
    expect(findByTestId(rootEl, 'constraint-delete-bubble')).toBeNull();
    clickEl(icons[0] ?? null);
    act(() => {
      icons[0]?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(findByTestId(rootEl, 'constraint-delete-bubble')).not.toBeNull();
    clickEl(findByTestId(rootEl, 'constraint-delete-btn'));
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(3);

    // Tap another icon -> keyboard edit.delete removes it; undo restores it.
    const remaining = findAllByTestIdPrefix(rootEl, 'constraint-icon-');
    clickEl(remaining[0] ?? null);
    sendAction(runtime, 'edit.delete');
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(2);
    sendAction(runtime, 'edit.undo');
    expect(findAllByTestIdPrefix(rootEl, 'constraint-icon-')).toHaveLength(3);
  });

  it('supports lock toggle, blocked over-constraint Apply, and Edit Later geometry solve', async () => {
    const { rootEl, runtime } = await mountWithRealSolver();
    drawRect(runtime, rootEl, 60, 40);

    // Fix corner p0 so solver anchors the left edge at x = 0.
    clickEl(findByTestId(rootEl, 'rail-tool-3d-view.constrain'));
    tapSketchMm(runtime, 0, 0);
    expect(findByTestId(rootEl, 'constrain-type-fix')?.hasAttribute('disabled')).toBe(false);
    expect(findByTestId(rootEl, 'constrain-type-equal')?.hasAttribute('disabled')).toBe(true);
    clickEl(findByTestId(rootEl, 'constrain-type-fix'));
    clickEl(findByTestId(rootEl, 'tool-popup-apply'));
    clickEl(findByTestId(rootEl, 'rail-tool-3d-view.constrain'));
    expect(runtime.getSolverState().dof).toBe(0);

    const sketchBefore = getSketchNode(
      runtime.store.getDocument(),
      runtime.store.getDocument().activeSketchId ?? '',
    );
    const widthDim = Object.values(sketchBefore?.dimensions ?? {}).find(
      (d) => Math.abs(d.value - 60) < 0.1,
    );
    expect(widthDim).toBeDefined();
    const widthDimId = widthDim?.id ?? '';

    // Lock toggle (dim-02): tap lock -> unlocks; tap again -> locks.
    clickEl(findByTestId(rootEl, `dim-label-lock-${widthDimId}`));
    expect(
      getSketchNode(runtime.store.getDocument(), runtime.store.getDocument().activeSketchId ?? '')
        ?.dimensions[widthDimId]?.locked,
    ).toBe(false);
    clickEl(findByTestId(rootEl, `dim-label-lock-${widthDimId}`));
    expect(
      getSketchNode(runtime.store.getDocument(), runtime.store.getDocument().activeSketchId ?? '')
        ?.dimensions[widthDimId]?.locked,
    ).toBe(true);

    // Over-constraint on top edge (y = 40, midpoint x = 30): banner, ✓ Apply greyed, no swap offer.
    clickEl(findByTestId(rootEl, 'rail-tool-dimensions.dimension'));
    tapSketchMm(runtime, 30, 40);
    const banner = findByTestId(rootEl, 'overconstraint-banner');
    expect(banner?.textContent).toContain('60.00');
    expect(findByTestId(rootEl, 'overconstraint-swap-btn')).toBeNull();
    expect(findByTestId(rootEl, 'tool-popup-apply')?.hasAttribute('disabled')).toBe(true);
    const dimCount = (): number =>
      Object.keys(
        getSketchNode(runtime.store.getDocument(), runtime.store.getDocument().activeSketchId ?? '')
          ?.dimensions ?? {},
      ).length;
    const countBefore = dimCount();
    sendAction(runtime, 'session.apply');
    expect(dimCount()).toBe(countBefore);

    // ✗ Cancel drops it.
    clickEl(findByTestId(rootEl, 'tool-popup-cancel'));
    expect(findByTestId(rootEl, 'overconstraint-banner')).toBeNull();
    expect(dimCount()).toBe(countBefore);

    // Resolve by unlocking the old 60.00, then dimension the top edge.
    clickEl(findByTestId(rootEl, 'rail-tool-dimensions.dimension'));
    clickEl(findByTestId(rootEl, `dim-label-lock-${widthDimId}`));
    clickEl(findByTestId(rootEl, 'rail-tool-dimensions.dimension'));
    tapSketchMm(runtime, 30, 40);
    expect(findByTestId(rootEl, 'overconstraint-banner')).toBeNull();
    clickEl(findByTestId(rootEl, 'tool-popup-apply'));
    const afterSwap = getSketchNode(
      runtime.store.getDocument(),
      runtime.store.getDocument().activeSketchId ?? '',
    );
    expect(afterSwap?.dimensions[widthDimId]?.locked).toBe(false);
    const lockedTop = Object.values(afterSwap?.dimensions ?? {}).find(
      (d) => d.id !== widthDimId && d.locked && Math.abs(d.value - 60) < 0.1,
    );
    expect(lockedTop).toBeDefined();

    // Leave Dimension tool -> Edit Later on the new locked 60.00 dim -> change to 80!
    clickEl(findByTestId(rootEl, 'rail-tool-dimensions.dimension'));
    clickEl(findByTestId(rootEl, `dim-label-val-${lockedTop?.id ?? ''}`));
    expect(findByTestId(rootEl, 'number-pad')).not.toBeNull();
    clickEl(findByTestId(rootEl, 'numpad-key-8'));
    clickEl(findByTestId(rootEl, 'numpad-key-0'));
    clickEl(findByTestId(rootEl, 'tool-popup-apply'));

    const afterEdit = getSketchNode(
      runtime.store.getDocument(),
      runtime.store.getDocument().activeSketchId ?? '',
    );
    const maxX = Math.max(
      ...Object.values(afterEdit?.entities ?? {})
        .filter((e) => e.kind === 'point')
        .map((e) => e.xMm),
    );
    expect(maxX).toBeCloseTo(80, 1);
    expect(runtime.getSolverState().dof).toBe(0);
  });

  it('formats inches at 0.001 in precision while keeping angles in degrees', async () => {
    const { rootEl, runtime } = await mountWithRealSolver();
    const sketchId = runtime.store.getDocument().activeSketchId ?? '';
    act(() => {
      runtime.store.dispatchBatch('Seed line and arc angle', [
        addSketchEntityCommand(sketchId, {
          id: 'p1',
          kind: 'point',
          xMm: 0,
          yMm: 0,
          construction: false,
        }),
        addSketchEntityCommand(sketchId, {
          id: 'p2',
          kind: 'point',
          xMm: 25.4,
          yMm: 0,
          construction: false,
        }),
        addSketchEntityCommand(sketchId, {
          id: 'l1',
          kind: 'line',
          startPointId: 'p1',
          endPointId: 'p2',
          construction: false,
        }),
        addSketchDimensionCommand(sketchId, {
          id: 'd-len',
          kind: 'length',
          entityIds: ['l1'],
          value: 25.4,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 12.7, y: -6 },
        }),
        addSketchDimensionCommand(sketchId, {
          id: 'd-ang',
          kind: 'angle',
          entityIds: ['l1'],
          value: 45,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 12.7, y: 8 },
        }),
        setDisplayUnitCommand('in', 0.001),
      ]);
    });

    expect(findByTestId(rootEl, 'dim-label-val-d-len')?.textContent).toBe('1.000');
    expect(findByTestId(rootEl, 'dim-label-val-d-ang')?.textContent).toBe('∠ 45.00°');
  });
});
