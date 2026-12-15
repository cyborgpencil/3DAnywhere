// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExtrudePanel, type ExtrudePanelProps } from '../model/ExtrudePanel';
import { StatusPill, type StatusPillProps } from './StatusPill';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function byTestId(el: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(el.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = byTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: React.ReactElement): HTMLDivElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

const pillProps: StatusPillProps = {
  projectName: 'Untitled',
  contextName: 'Part',
  uiMode: 'part',
  viewMode: '3d-view',
  viewLabel: 'Iso',
  activeToolLabel: null,
  hint: '',
  toast: null,
};

const noop = (): void => undefined;
const panelProps: ExtrudePanelProps = {
  distanceMm: 10,
  direction: 'positive',
  operation: 'new',
  hasExistingBody: false,
  displayUnit: 'mm',
  editingFieldKey: null,
  editingBuffer: '',
  canApply: false,
  onOpenField: noop,
  onPadKey: noop,
  onPadNext: noop,
  onPadDone: noop,
  onDirection: noop,
  onOperation: noop,
  onApply: noop,
  onCancel: noop,
};

describe('StatusPill 3D engine states', () => {
  it('shows the 3D engine is starting while it loads and uses non-live region semantics', () => {
    const el = mount(<StatusPill {...pillProps} kernelStatus="loading" />);
    const pill = byTestId(el, 'status-pill');
    expect(pill?.getAttribute('role')).toBe('region');
    expect(pill?.getAttribute('aria-label')).toBe('Workspace status');
    expect(pill?.getAttribute('aria-live')).toBeNull();
    expect(byTestId(el, 'kernel-loading')?.textContent).toBe('Starting 3D engine…');
  });

  it('shows the plain-words error with a working Retry button', () => {
    const retry = vi.fn();
    const el = mount(
      <StatusPill
        {...pillProps}
        kernelStatus="error"
        kernelError="3D engine is taking too long to start"
        onRetryKernel={retry}
      />,
    );
    expect(el.textContent).toContain('3D engine is taking too long to start');
    expect(el.textContent).not.toMatch(/OCCT|120000|worker/);
    const button = byTestId(el, 'kernel-retry');
    expect(button?.textContent).toBe('Retry');
    act(() => {
      button?.click();
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('renders Pre-feature / Full preview toggle when editContext is active', () => {
    const onChangeMode = vi.fn();
    const el = mount(
      <StatusPill
        {...pillProps}
        editContext={{ featureName: 'Fillet 1', mode: 'pre-feature', onChangeMode }}
      />,
    );
    expect(byTestId(el, 'edit-preview-mode-toggle')).not.toBeNull();
    expect(byTestId(el, 'edit-preview-pre')?.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      byTestId(el, 'edit-preview-full')?.click();
    });
    expect(onChangeMode).toHaveBeenCalledWith('full');
  });
});

describe('ExtrudePanel 3D engine row', () => {
  it('shows a visible wait while the engine starts', () => {
    const el = mount(<ExtrudePanel {...panelProps} engineStatus="loading" />);
    const row = byTestId(el, 'extrude-engine-status');
    expect(row?.getAttribute('role')).toBe('status');
    expect(row?.textContent).toContain('Starting 3D engine…');
  });

  it('offers Retry after a failure and nothing once ready', () => {
    const retry = vi.fn();
    const el = mount(
      <ExtrudePanel
        {...panelProps}
        engineStatus="error"
        engineError="3D engine couldn't start"
        onRetryEngine={retry}
      />,
    );
    const button = byTestId(el, 'extrude-engine-retry');
    act(() => {
      button?.click();
    });
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => {
      root?.render(<ExtrudePanel {...panelProps} engineStatus="ready" canApply />);
    });
    expect(byTestId(el, 'extrude-engine-status')).toBeNull();
    expect(byTestId(el, 'extrude-engine-retry')).toBeNull();
  });
});
