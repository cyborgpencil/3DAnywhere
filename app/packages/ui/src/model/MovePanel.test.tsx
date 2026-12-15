// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DisplayUnit, Vec3, Vec3Mm } from '@3da/core';
import { MovePanel, type MovePanelProps } from './MovePanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function byTestId(root: Element, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root as HTMLElement;
  for (const child of Array.from(root.children)) {
    const found = byTestId(child, testId);
    if (found) return found;
  }
  return null;
}

function baseProps(over: Partial<MovePanelProps> = {}): MovePanelProps {
  return {
    mode: 'move',
    onChangeMode: vi.fn(),
    deltaMm: { x: 25.4, y: 0, z: 0 } satisfies Vec3Mm,
    rotationDeg: { x: 0, y: 0, z: 0 } satisfies Vec3,
    rotationEnabled: true,
    scale: { x: 1, y: 1, z: 1 } satisfies Vec3,
    uniformScale: true,
    onToggleUniformScale: vi.fn(),
    nonUniformCommitBlocked: false,
    noSelection: false,
    targetName: 'Body 1',
    snapMode: '1mm',
    displayUnit: 'mm' satisfies DisplayUnit,
    displayPrecision: 0.01,
    editingFieldKey: null,
    editingBuffer: '',
    activeAxis: null,
    canApply: true,
    onOpenField: vi.fn(),
    onPadKey: vi.fn(),
    onPadNext: vi.fn(),
    onPadDone: vi.fn(),
    onSnapMode: vi.fn(),
    onApply: vi.fn(),
    onCancel: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
}

describe('MovePanel separated Transform modes, help & live units', () => {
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

  function renderPanel(over: Partial<MovePanelProps> = {}) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const rerender = (patch: Partial<MovePanelProps>) => {
      act(() => {
        root?.render(createElement(MovePanel, baseProps({ ...over, ...patch })));
      });
    };
    rerender({});
    return { host, rerender };
  }

  it('switches separated Move/Rotate/Scale fields, shows Uniform toggle and warnings', () => {
    const onChangeMode = vi.fn();
    const onToggleUniformScale = vi.fn();
    const { host: el, rerender } = renderPanel({ onChangeMode, onToggleUniformScale });

    expect(byTestId(el, 'move-x')).not.toBeNull();
    expect(byTestId(el, 'move-rx')).toBeNull();
    expect(byTestId(el, 'move-sx')).toBeNull();

    const rotTab = byTestId(el, 'move-mode-rotate');
    act(() => {
      rotTab?.click();
    });
    expect(onChangeMode).toHaveBeenCalledWith('rotate');

    rerender({ mode: 'rotate', onChangeMode, onToggleUniformScale });
    expect(byTestId(el, 'move-rx')).not.toBeNull();
    expect(byTestId(el, 'move-x')).toBeNull();
    expect(byTestId(el, 'move-sx')).toBeNull();

    rerender({ mode: 'scale', onChangeMode, onToggleUniformScale });
    expect(byTestId(el, 'move-sx')).not.toBeNull();
    expect(byTestId(el, 'move-x')).toBeNull();
    const uniformBtn = byTestId(el, 'move-scale-uniform');
    expect(uniformBtn?.textContent).toBe('On');
    act(() => {
      uniformBtn?.click();
    });
    expect(onToggleUniformScale).toHaveBeenCalledTimes(1);

    rerender({ mode: 'scale', nonUniformCommitBlocked: true, canApply: false });
    expect(byTestId(el, 'scale-nonuniform-note')).not.toBeNull();
    const applyBtn = byTestId(el, 'move-apply') as HTMLButtonElement | null;
    expect(applyBtn?.disabled).toBe(true);
  });

  it('opens ? option help popover, converts mm <-> in live, and handles noSelection state', () => {
    const { host: el, rerender } = renderPanel({
      mode: 'move',
      displayUnit: 'mm',
      deltaMm: { x: 25.4, y: 0, z: 0 },
    });

    const xValBefore = byTestId(el, 'move-x')?.textContent ?? '';
    expect(xValBefore).toContain('25.40');
    expect(xValBefore).toContain('mm');

    rerender({ displayUnit: 'in', deltaMm: { x: 25.4, y: 0, z: 0 } });
    const xValAfter = byTestId(el, 'move-x')?.textContent ?? '';
    expect(xValAfter).toContain('1.00');
    expect(xValAfter).toContain('in');

    const helpBtn = byTestId(el, 'transform-help-mode');
    act(() => {
      helpBtn?.click();
    });
    expect(byTestId(el, 'opt-help-popover')).not.toBeNull();

    rerender({ noSelection: true, canApply: false });
    expect(byTestId(el, 'transform-empty-note')).not.toBeNull();
    expect(byTestId(el, 'transform-target-pill')?.textContent).toBe('No selection');
  });

  it('renders Origin row with Selection center default, Pick Origin toggle, Reset, unit sync & help', () => {
    const onTogglePickOrigin = vi.fn();
    const onResetOrigin = vi.fn();
    const { host: el, rerender } = renderPanel({
      mode: 'rotate',
      onTogglePickOrigin,
      onResetOrigin,
      customOrigin: null,
      pickOriginActive: false,
    });

    expect(byTestId(el, 'transform-origin-value')?.textContent).toBe('Selection center');
    const resetBtn = byTestId(el, 'transform-origin-reset') as HTMLButtonElement | null;
    expect(resetBtn?.disabled).toBe(true);
    expect(byTestId(el, 'transform-origin-hint')).toBeNull();

    const pickBtn = byTestId(el, 'transform-origin-pick');
    act(() => {
      pickBtn?.click();
    });
    expect(onTogglePickOrigin).toHaveBeenCalledTimes(1);

    rerender({ pickOriginActive: true });
    expect(byTestId(el, 'transform-origin-pick')?.getAttribute('aria-pressed')).toBe('true');
    expect(byTestId(el, 'transform-origin-hint')).not.toBeNull();

    rerender({
      pickOriginActive: false,
      customOrigin: { pointMm: { x: 25.4, y: 0, z: 0 }, label: 'Corner' },
      displayUnit: 'mm',
    });
    expect(byTestId(el, 'transform-origin-value')?.textContent).toContain(
      'Corner · 25.40, 0.00, 0.00 mm',
    );
    expect((byTestId(el, 'transform-origin-reset') as HTMLButtonElement | null)?.disabled).toBe(
      false,
    );

    rerender({
      pickOriginActive: false,
      customOrigin: { pointMm: { x: 25.4, y: 0, z: 0 }, label: 'Corner' },
      displayUnit: 'in',
    });
    expect(byTestId(el, 'transform-origin-value')?.textContent).toContain(
      'Corner · 1.000, 0.000, 0.000 in',
    );

    act(() => {
      byTestId(el, 'transform-origin-reset')?.click();
    });
    expect(onResetOrigin).toHaveBeenCalledTimes(1);

    act(() => {
      byTestId(el, 'transform-help-origin')?.click();
    });
    expect(byTestId(el, 'opt-help-popover')).not.toBeNull();
  });

  it('shows blockedReason inline with an Unlock button and hides it when unlocked', () => {
    const onUnlockBlockers = vi.fn();
    const { host: el, rerender } = renderPanel({
      mode: undefined,
      snapMode: undefined,
      targetName: 'Point 1',
      canApply: false,
      blockedReason: 'Blocked: Locked X/Y dimensions on Point 1',
      onUnlockBlockers,
    });

    const banner = byTestId(el, 'move-blocked-banner');
    expect(banner).not.toBeNull();
    expect(byTestId(el, 'move-blocked-reason')?.textContent).toContain(
      'Blocked: Locked X/Y dimensions',
    );
    const applyBtn = byTestId(el, 'move-apply') as HTMLButtonElement | null;
    expect(applyBtn?.disabled).toBe(true);

    act(() => {
      byTestId(el, 'move-unlock-blockers')?.click();
    });
    expect(onUnlockBlockers).toHaveBeenCalledTimes(1);

    rerender({
      mode: undefined,
      snapMode: undefined,
      targetName: 'Point 1',
      canApply: true,
      blockedReason: null,
      onUnlockBlockers: undefined,
    });
    expect(byTestId(el, 'move-blocked-banner')).toBeNull();
    expect((byTestId(el, 'move-apply') as HTMLButtonElement | null)?.disabled).toBe(false);
  });
});
