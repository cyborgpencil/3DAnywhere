// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftRail, type LeftRailPartAction, type LeftRailProps } from './LeftRail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

const noop = (): void => undefined;

function action(id: string, onTap: () => void, prefix = 'rail-blueprints'): LeftRailPartAction {
  return {
    id,
    testId: `${prefix}-${id}`,
    label: id,
    icon: 'plus',
    disabledReason: '',
    enabled: true,
    active: false,
    onTap,
  };
}

function props(overrides: Partial<LeftRailProps>): LeftRailProps {
  return {
    uiMode: 'part',
    tools: [],
    partActions: [action('extrude', noop, 'rail-part')],
    constraintIconsVisible: false,
    featuresOpen: false,
    onSelectModeSketch: noop,
    onSelectModePart: noop,
    onSelectTool: noop,
    onToggleConstraintIcons: noop,
    onToggleFeatures: noop,
    ...overrides,
  };
}

function byId(root: Element, id: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === id) return root as HTMLElement;
  for (const child of Array.from(root.children)) {
    const found = byId(child, id);
    if (found) return found;
  }
  return null;
}

describe('LeftRail Blueprints section (Part mode)', () => {
  it('shows a Blueprints button below the Part tools and opens the sheet on press', () => {
    const onToggle = vi.fn();
    const el = mount(
      <LeftRail {...props({ blueprints: { active: false, onToggle, actions: [] } })} />,
    );
    expect(byId(el, 'rail-part-extrude')).not.toBeNull();
    const button = byId(el, 'rail-blueprints');
    expect(button).not.toBeNull();
    act(() => {
      button?.click();
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('swaps the Part tools for the Blueprints rail (+, Add box, Back) while the sheet is open', () => {
    const newBp = vi.fn();
    const addBox = vi.fn();
    const back = vi.fn();
    const el = mount(
      <LeftRail
        {...props({
          blueprints: {
            active: true,
            onToggle: noop,
            actions: [action('new', newBp), action('add-box', addBox), action('back', back)],
          },
        })}
      />,
    );
    expect(byId(el, 'rail-part-extrude')).toBeNull();
    expect(byId(el, 'rail-blueprints')).toBeNull();
    act(() => {
      byId(el, 'rail-blueprints-new')?.click();
      byId(el, 'rail-blueprints-add-box')?.click();
      byId(el, 'rail-blueprints-back')?.click();
    });
    expect(newBp).toHaveBeenCalledTimes(1);
    expect(addBox).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('has no Blueprints entry outside Part mode or when the section is not provided', () => {
    const none = mount(<LeftRail {...props({})} />);
    expect(byId(none, 'rail-blueprints')).toBeNull();
    act(() => {
      root?.unmount();
    });
    host?.remove();
    const mesh = mount(
      <LeftRail
        {...props({
          uiMode: 'mesh',
          meshActions: [],
          blueprints: { active: false, onToggle: noop, actions: [] },
        })}
      />,
    );
    expect(byId(mesh, 'rail-blueprints')).toBeNull();
  });
});
