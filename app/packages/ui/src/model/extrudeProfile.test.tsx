// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusPill, type StatusPillProps } from '../rails/StatusPill';
import { ExtrudePanel, type ExtrudePanelProps } from './ExtrudePanel';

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

describe('Extrude from a ghosted sketch profile (mt-06)', () => {
  it('shows the read-only Profile field with the picked count', () => {
    const el = mount(<ExtrudePanel {...panelProps} profileLabel="Sketch 3 · 1 of 2" />);
    const field = byTestId(el, 'extrude-profile');
    expect(field?.textContent).toBe('Sketch 3 · 1 of 2');
    expect(field?.className).toContain('dlg-field--act');
  });

  it('prompts for a pick when nothing is picked and hides the row otherwise', () => {
    const el = mount(<ExtrudePanel {...panelProps} profileLabel="pick a profile" />);
    expect(byTestId(el, 'extrude-profile')?.className).toContain('dlg-field--empty');
    act(() => {
      root?.render(<ExtrudePanel {...panelProps} />);
    });
    expect(byTestId(el, 'extrude-profile')).toBeNull();
  });

  it('puts the pick hint on the pill while Extrude is open', () => {
    const el = mount(<StatusPill {...pillProps} extrudeOpen extrudeProfileHint="pick a profile" />);
    expect(el.textContent).toBe('Untitled · Part · Extrude · pick a profile');
    act(() => {
      root?.render(<StatusPill {...pillProps} extrudeOpen />);
    });
    expect(el.textContent).not.toContain('pick a profile');
  });

  it('puts the pick hint on the pill while Revolve is open (frame mt-15)', () => {
    const el = mount(
      <StatusPill {...pillProps} revolveOpen revolveProfileHint="pick a profile or axis" />,
    );
    expect(el.textContent).toBe('Untitled · Part · Revolve · pick a profile or axis');
    act(() => {
      root?.render(<StatusPill {...pillProps} revolveOpen />);
    });
    expect(el.textContent).not.toContain('pick a profile');
  });
});
