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

  it('renders sketch chooser, Profiles/Curves/Faces/Bodies filter, picked count, and removable chips', () => {
    const selectedSketches: string[] = [];
    const selectedFilters: string[] = [];
    const removedChips: string[] = [];
    const el = mount(
      <ExtrudePanel
        {...panelProps}
        sketchId="sk-2"
        sketchOptions={[
          { id: 'sk-1', label: 'Sketch 1' },
          { id: 'sk-2', label: 'Sketch 2' },
        ]}
        onSelectSketch={(id) => {
          selectedSketches.push(id);
        }}
        pickFilter="profiles"
        filterAvailability={{
          profiles: { tooltip: 'Pick profiles' },
          curves: { disabled: true, tooltip: 'Sketch has no open curves' },
          faces: { disabled: true, tooltip: 'Create or import a body first' },
          bodies: { disabled: true, tooltip: 'Create or import a body first' },
        }}
        onPickFilter={(f) => {
          selectedFilters.push(f);
        }}
        pickedSummary="2 of 3 selected"
        pickedChips={[
          { id: 'profile-1', label: 'Profile 1' },
          { id: 'profile-3', label: 'Profile 3 (hole)' },
        ]}
        onRemovePickedChip={(id) => {
          removedChips.push(id);
        }}
      />,
    );

    const select = byTestId(el, 'extrude-sketch-select') as HTMLSelectElement | null;
    expect(select?.value).toBe('sk-2');
    expect(byTestId(el, 'extrude-picked-count')?.textContent).toBe('2 of 3 selected');
    expect((byTestId(el, 'extrude-filter-curves') as HTMLButtonElement | null)?.disabled).toBe(
      true,
    );
    expect(byTestId(el, 'extrude-filter-curves')?.getAttribute('data-tooltip')).toBe(
      'Sketch has no open curves',
    );
    byTestId(el, 'extrude-picked-remove-profile-3')?.click();
    expect(removedChips).toEqual(['profile-3']);
    byTestId(el, 'extrude-filter-profiles')?.click();
    expect(selectedFilters).toEqual(['profiles']);
  });

  it('shows Target body selector for Join/Cut/Intersect when 2+ bodies exist', () => {
    const picked: string[] = [];
    const targets = [
      { id: 'ex-1', label: 'Body 1' },
      { id: 'ex-2', label: 'Body 2' },
    ];
    const el = mount(
      <ExtrudePanel
        {...panelProps}
        hasExistingBody
        operation="add"
        targetBodyOptions={targets}
        selectedTargetBodyId="ex-1"
        onSelectTargetBody={(id) => {
          picked.push(id);
        }}
      />,
    );
    const select = byTestId(el, 'extrude-target-body') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    expect(select?.value).toBe('ex-1');
    expect(Array.from(select?.options ?? []).map((o) => o.textContent)).toEqual([
      'Body 1',
      'Body 2',
    ]);
    if (select) {
      act(() => {
        select.value = 'ex-2';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    expect(picked).toEqual(['ex-2']);

    act(() => {
      root?.render(
        <ExtrudePanel
          {...panelProps}
          hasExistingBody
          operation="new"
          targetBodyOptions={targets}
          selectedTargetBodyId="ex-1"
          onSelectTargetBody={(id) => {
            picked.push(id);
          }}
        />,
      );
    });
    expect(byTestId(el, 'extrude-target-body')).toBeNull();
  });
});
