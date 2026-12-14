// @vitest-environment jsdom
import { MODE_IDS, type ModeId } from '@3da/core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeftRail, type LeftRailPartAction, type LeftRailProps } from './LeftRail';
import { ModifyFlyout } from './ModifyFlyout';
import { RailFlyout, type RailFlyoutItem } from './RailFlyout';
import { RightRail, type RightRailProps } from './RightRail';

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

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

function queryByTestId(el: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(el.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = queryByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function collectTestIds(el: Element, prefix: string, out: string[] = []): string[] {
  const id = el.getAttribute('data-testid');
  if (id?.startsWith(prefix)) out.push(id);
  for (const child of Array.from(el.children)) {
    collectTestIds(child, prefix, out);
  }
  return out;
}

const noop = (): void => undefined;

const baseRightProps: RightRailProps = {
  uiMode: 'sketch',
  activeToolId: null,
  toolPanelOpen: false,
  snapEnabled: true,
  snapMenuOpen: false,
  showMenuOpen: false,
  settingsMenuOpen: false,
  canUndo: true,
  canRedo: false,
  onSelectIdle: noop,
  onSelectTool: noop,
  onToggleSnapMenu: noop,
  onToggleShowMenu: noop,
  onUndo: noop,
  onRedo: noop,
  onToggleSettingsMenu: noop,
  onMove: noop,
  canMove: true,
  onMeasure: noop,
};

const baseLeftProps: LeftRailProps = {
  uiMode: 'sketch',
  tools: [
    { id: 'sketch.line', label: 'Line', icon: 'line', active: false },
    { id: 'sketch.arc', label: 'Arc', icon: 'arc', active: false },
    { id: 'sketch.circle', label: 'Circle', icon: 'circle', active: false },
    { id: 'sketch.rect', label: 'Rect', icon: 'rect', active: false },
    { id: 'dimensions.dimension', label: 'Dimension', icon: 'dim', active: false },
    { id: '3d-view.constrain', label: 'Constrain', icon: 'constraint', active: false },
  ],
  partActions: [],
  constraintIconsVisible: true,
  featuresOpen: false,
  onSelectModeSketch: noop,
  onSelectModePart: noop,
  onSelectTool: noop,
  onToggleConstraintIcons: noop,
  onToggleFeatures: noop,
  onConstruct: noop,
  onOpenProject: noop,
  onOpenHatch: noop,
  onOpenOffset: noop,
  onOpenStrokeOutline: noop,
  onOpenCombineRegions: noop,
};

describe('RightRail Select-pressed contract (R3) and Spline hook (R6)', () => {
  it('marks Select pressed only when no tool, tool panel, or right-rail tool is open in either mode', () => {
    const cases: readonly {
      readonly label: string;
      readonly patch: Partial<RightRailProps>;
      readonly expected: 'true' | 'false';
    }[] = [
      {
        label: 'sketch idle',
        patch: { uiMode: 'sketch', activeToolId: null, toolPanelOpen: false },
        expected: 'true',
      },
      {
        label: 'sketch drawing tool',
        patch: { uiMode: 'sketch', activeToolId: 'sketch.line' },
        expected: 'false',
      },
      {
        label: 'sketch node tool',
        patch: { uiMode: 'sketch', activeToolId: 'sketch.node' },
        expected: 'false',
      },
      {
        label: 'sketch panel open (Project/Offset/Hatch)',
        patch: { uiMode: 'sketch', toolPanelOpen: true },
        expected: 'false',
      },
      {
        label: 'sketch Move open',
        patch: { uiMode: 'sketch', moveActive: true },
        expected: 'false',
      },
      {
        label: 'sketch Measure open',
        patch: { uiMode: 'sketch', measureActive: true },
        expected: 'false',
      },
      {
        label: 'sketch Spline active',
        patch: { uiMode: 'sketch', splineActive: true },
        expected: 'false',
      },
      {
        label: 'part idle',
        patch: { uiMode: 'part', activeToolId: null, toolPanelOpen: false },
        expected: 'true',
      },
      {
        label: 'part panel open (Extrude/Revolve/Fillet/Hole/Boolean/Split)',
        patch: { uiMode: 'part', toolPanelOpen: true },
        expected: 'false',
      },
      { label: 'part Move open', patch: { uiMode: 'part', moveActive: true }, expected: 'false' },
      {
        label: 'part Measure open',
        patch: { uiMode: 'part', measureActive: true },
        expected: 'false',
      },
    ];

    for (const c of cases) {
      const el = mount(<RightRail {...baseRightProps} {...c.patch} />);
      expect(queryByTestId(el, 'rail-select')?.getAttribute('aria-pressed'), c.label).toBe(
        c.expected,
      );
      act(() => {
        root?.unmount();
      });
      host?.remove();
    }
  });

  it('keeps Spline disabled until onSpline is provided (R6)', () => {
    const onSpline = vi.fn();
    const el = mount(<RightRail {...baseRightProps} />);
    const disabledBtn = queryByTestId(el, 'rail-spline') as HTMLButtonElement | null;
    expect(disabledBtn?.disabled).toBe(true);
    expect(disabledBtn?.parentElement?.getAttribute('data-tooltip')).toBe('Spline: coming later');

    act(() => {
      root?.render(<RightRail {...baseRightProps} onSpline={onSpline} splineActive />);
    });
    const liveBtn = queryByTestId(el, 'rail-spline') as HTMLButtonElement | null;
    expect(liveBtn?.disabled).toBe(false);
    expect(liveBtn?.getAttribute('data-tooltip')).toBe('Spline (S)');
    expect(liveBtn?.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      liveBtn?.click();
    });
    expect(onSpline).toHaveBeenCalledTimes(1);
  });

  it('renders right-rail mm/in unit toggle with active state and click callback', () => {
    const onToggleUnits = vi.fn();
    const el = mount(
      <RightRail {...baseRightProps} displayUnit="mm" onToggleUnits={onToggleUnits} />,
    );
    const toggle = queryByTestId(el, 'rail-units-toggle') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('data-unit')).toBe('mm');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(toggle?.textContent).toContain('mm');
    expect(toggle?.textContent).toContain('in');

    act(() => {
      toggle?.click();
    });
    expect(onToggleUnits).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(
        <RightRail {...baseRightProps} displayUnit="in" onToggleUnits={onToggleUnits} />,
      );
    });
    expect(toggle?.getAttribute('data-unit')).toBe('in');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
  });

  it('renders right-rail Align button in Part mode with enabled and disabled states', () => {
    const onAlign = vi.fn();
    const elDisabled = mount(
      <RightRail
        {...baseRightProps}
        uiMode="part"
        onAlign={onAlign}
        canAlign={false}
        alignActive={false}
      />,
    );
    const disabledBtn = queryByTestId(elDisabled, 'rail-align') as HTMLButtonElement | null;
    expect(disabledBtn).not.toBeNull();
    expect(disabledBtn?.disabled).toBe(true);

    const elEnabled = mount(
      <RightRail
        {...baseRightProps}
        uiMode="part"
        onAlign={onAlign}
        canAlign={true}
        alignActive={true}
      />,
    );
    const enabledBtn = queryByTestId(elEnabled, 'rail-align') as HTMLButtonElement | null;
    expect(enabledBtn?.disabled).toBe(false);
    expect(enabledBtn?.getAttribute('data-tooltip')).toContain('Align');
    expect(enabledBtn?.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      enabledBtn?.click();
    });
    expect(onAlign).toHaveBeenCalledTimes(1);
  });
});

const GLOBAL_RIGHT_RAIL_IDS = [
  'rail-select',
  'rail-spline',
  'rail-move',
  'rail-rotate',
  'rail-scale',
  'rail-array',
  'rail-align',
  'rail-measure',
  'rail-snap',
  'rail-show',
  'rail-undo',
  'rail-redo',
  'rail-settings',
] as const;

function railButtonIds(el: Element): string[] {
  return collectTestIds(el, 'rail-').filter((id) => id !== 'rail-units-toggle');
}

function tooltipOf(el: Element, testId: string): string | null {
  const button = queryByTestId(el, testId);
  return (
    button?.parentElement?.getAttribute('data-tooltip') ??
    button?.getAttribute('data-tooltip') ??
    null
  );
}

describe('RightRail stays mounted in every mode', () => {
  it('keeps the same button order in every mode, with inapplicable tools disabled', () => {
    const orderByMode = new Map<ModeId, string[]>();
    for (const uiMode of MODE_IDS) {
      const el = mount(
        <RightRail
          {...baseRightProps}
          uiMode={uiMode}
          onSpline={noop}
          onArray={noop}
          onAlign={noop}
          canAlign
        />,
      );
      orderByMode.set(uiMode, railButtonIds(el));
      act(() => {
        root?.unmount();
      });
      host?.remove();
    }

    for (const uiMode of MODE_IDS) {
      expect(orderByMode.get(uiMode), uiMode).toEqual([...GLOBAL_RIGHT_RAIL_IDS]);
    }

    const sketch = mount(
      <RightRail {...baseRightProps} uiMode="sketch" onSpline={noop} onArray={noop} />,
    );
    expect((queryByTestId(sketch, 'rail-spline') as HTMLButtonElement).disabled).toBe(false);
    expect((queryByTestId(sketch, 'rail-array') as HTMLButtonElement).disabled).toBe(false);
    expect((queryByTestId(sketch, 'rail-align') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(sketch, 'rail-align')).toBe('Pick a body to align');

    const part = mount(
      <RightRail
        {...baseRightProps}
        uiMode="part"
        onArray={noop}
        onAlign={noop}
        canAlign={false}
      />,
    );
    expect((queryByTestId(part, 'rail-spline') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(part, 'rail-spline')).toBe('Spline: Sketch mode only');
    expect((queryByTestId(part, 'rail-align') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(part, 'rail-align')).toBe('Align: create at least 2 bodies first');

    const mesh = mount(
      <RightRail {...baseRightProps} uiMode="mesh" onSpline={noop} onArray={noop} />,
    );
    expect((queryByTestId(mesh, 'rail-spline') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(mesh, 'rail-spline')).toBe('Spline: Sketch mode only');
    expect((queryByTestId(mesh, 'rail-array') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(mesh, 'rail-array')).toBe('Array: Sketch or Part only');
    expect((queryByTestId(mesh, 'rail-align') as HTMLButtonElement).disabled).toBe(true);
    expect(tooltipOf(mesh, 'rail-align')).toBe('Pick a body to align');
  });
});

describe('RailFlyout and ModifyFlyout (R2)', () => {
  it('renders nothing when items is empty and supports click, outside close, and keyboard nav', () => {
    const onChooseA = vi.fn();
    const onHint = vi.fn();
    const items: RailFlyoutItem[] = [
      {
        id: 'poly',
        label: 'Polygon',
        icon: 'polygon',
        testId: 'shapes-polygon',
        active: false,
        onChoose: onChooseA,
      },
      {
        id: 'trim',
        label: 'Trim',
        icon: 'spline',
        shortcut: 'T',
        testId: 'shapes-trim',
        active: true,
        onChoose: noop,
      },
    ];
    const emptyEl = mount(
      <RailFlyout
        testId="rail-shapes"
        menuTestId="shapes-flyout"
        label="Shapes"
        tooltip="Shapes"
        icon="polygon"
        items={[]}
      />,
    );
    expect(queryByTestId(emptyEl, 'rail-shapes')).toBeNull();

    const el = mount(
      <RailFlyout
        testId="rail-shapes"
        menuTestId="shapes-flyout"
        label="Shapes"
        tooltip="Shapes"
        icon="polygon"
        items={items}
        onButtonHint={onHint}
      />,
    );
    const trigger = queryByTestId(el, 'rail-shapes') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('data-tooltip')).toBe('Shapes');
    expect(trigger.className).toContain('rb--active');

    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = queryByTestId(el, 'shapes-flyout') as HTMLElement;
    expect(menu).not.toBeNull();
    const first = queryByTestId(el, 'shapes-polygon') as HTMLButtonElement;
    const second = queryByTestId(el, 'shapes-trim') as HTMLButtonElement;
    expect(document.activeElement).toBe(first);

    act(() => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(second);

    act(() => {
      second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(queryByTestId(el, 'shapes-flyout')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    act(() => {
      trigger.click();
    });
    expect(queryByTestId(el, 'shapes-flyout')).not.toBeNull();
    act(() => {
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(queryByTestId(el, 'shapes-flyout')).toBeNull();

    act(() => {
      trigger.click();
    });
    act(() => {
      (queryByTestId(el, 'shapes-polygon') as HTMLButtonElement).click();
    });
    expect(onChooseA).toHaveBeenCalledTimes(1);
    expect(queryByTestId(el, 'shapes-flyout')).toBeNull();
  });

  it('renders ModifyFlyout entries through RailFlyout', () => {
    const onHatch = vi.fn();
    const onTrim = vi.fn();
    const onMirror = vi.fn();
    const onSendSketch = vi.fn();
    const el = mount(
      <ModifyFlyout
        hatchOpen
        mirrorOpen
        onSelectHatch={onHatch}
        onSelectOffset={noop}
        onSelectTrim={onTrim}
        onSelectMirror={onMirror}
        onSelectSendSketch={onSendSketch}
      />,
    );
    const trigger = queryByTestId(el, 'rail-modify') as HTMLButtonElement;
    expect(trigger.className).toContain('rb--active');
    act(() => {
      trigger.click();
    });
    expect(queryByTestId(el, 'modify-flyout')).not.toBeNull();
    expect(queryByTestId(el, 'modify-offset')).not.toBeNull();
    expect(queryByTestId(el, 'modify-trim')).not.toBeNull();
    expect(queryByTestId(el, 'modify-mirror')).not.toBeNull();
    expect(queryByTestId(el, 'modify-hatch')).not.toBeNull();
    expect(queryByTestId(el, 'modify-send-sketch')).not.toBeNull();
    act(() => {
      (queryByTestId(el, 'modify-send-sketch') as HTMLButtonElement).click();
    });
    expect(onSendSketch).toHaveBeenCalledTimes(1);
    act(() => {
      trigger.click();
    });
    act(() => {
      (queryByTestId(el, 'modify-trim') as HTMLButtonElement).click();
    });
    expect(onTrim).toHaveBeenCalledTimes(1);
    act(() => {
      trigger.click();
    });
    act(() => {
      (queryByTestId(el, 'modify-mirror') as HTMLButtonElement).click();
    });
    expect(onMirror).toHaveBeenCalledTimes(1);
  });

  it('omits Hatch/Outline/Combine from Modify flyout when SVG artwork callbacks are omitted in Sketch mode', () => {
    const el = mount(
      <LeftRail
        {...baseLeftProps}
        onOpenTrim={noop}
        onOpenMirror={noop}
        onOpenHatch={undefined}
        onOpenStrokeOutline={undefined}
        onOpenCombineRegions={undefined}
      />,
    );
    const trigger = queryByTestId(el, 'rail-modify') as HTMLButtonElement;
    act(() => {
      trigger.click();
    });
    expect(queryByTestId(el, 'modify-flyout')).not.toBeNull();
    expect(queryByTestId(el, 'modify-offset')).not.toBeNull();
    expect(queryByTestId(el, 'modify-trim')).not.toBeNull();
    expect(queryByTestId(el, 'modify-mirror')).not.toBeNull();
    expect(queryByTestId(el, 'modify-hatch')).toBeNull();
    expect(queryByTestId(el, 'modify-stroke-outline')).toBeNull();
    expect(queryByTestId(el, 'modify-combine-regions')).toBeNull();
  });
});

describe('LeftRail data-driven Part actions and Shapes/Mesh hooks (R1, R2, R4, R6)', () => {
  it('renders partActions in order with tooltips and disabled reasons', () => {
    const onExtrude = vi.fn();
    const partActions: LeftRailPartAction[] = [
      {
        id: 'extrude',
        label: 'Extrude',
        icon: 'extrude',
        shortcut: 'E',
        disabledReason: 'Extrude: draw a sketch first',
        enabled: true,
        active: false,
        onTap: onExtrude,
      },
      {
        id: 'shell',
        label: 'Shell',
        icon: 'shell',
        disabledReason: 'Shell: coming later',
        enabled: false,
        active: false,
      },
    ];
    const el = mount(<LeftRail {...baseLeftProps} uiMode="part" partActions={partActions} />);
    expect(collectTestIds(el, 'rail-part-')).toEqual(['rail-part-extrude', 'rail-part-shell']);
    const ext = queryByTestId(el, 'rail-part-extrude') as HTMLButtonElement;
    expect(ext.getAttribute('data-tooltip')).toBe('Extrude (E)');
    act(() => {
      ext.click();
    });
    expect(onExtrude).toHaveBeenCalledTimes(1);
    const shell = queryByTestId(el, 'rail-part-shell') as HTMLButtonElement;
    expect(shell.disabled).toBe(true);
    expect(shell.parentElement?.getAttribute('data-tooltip')).toBe('Shell: coming later');
  });

  it('hides Shapes when empty and renders Shapes flyout when provided; renders meshActions in Mesh mode', () => {
    const el = mount(<LeftRail {...baseLeftProps} />);
    expect(queryByTestId(el, 'rail-shapes')).toBeNull();

    const shapesItems: RailFlyoutItem[] = [
      {
        id: 'polygon',
        label: 'Polygon',
        icon: 'polygon',
        testId: 'shapes-polygon',
        active: false,
        onChoose: noop,
      },
    ];
    act(() => {
      root?.render(<LeftRail {...baseLeftProps} shapesItems={shapesItems} />);
    });
    expect(queryByTestId(el, 'rail-shapes')).not.toBeNull();

    const meshActions: LeftRailPartAction[] = [
      {
        id: 'add',
        testId: 'rail-mesh-add',
        label: 'Add',
        icon: 'cube',
        disabledReason: 'Add',
        enabled: true,
        active: false,
        onTap: noop,
      },
    ];
    act(() => {
      root?.render(<LeftRail {...baseLeftProps} uiMode="mesh" meshActions={meshActions} />);
    });
    expect(queryByTestId(el, 'rail-mesh-add')).not.toBeNull();

    const modeActions: LeftRailPartAction[] = [
      {
        id: 'import',
        label: 'Import',
        icon: 'cube',
        disabledReason: 'Import',
        enabled: true,
        active: false,
        onTap: noop,
      },
    ];
    act(() => {
      root?.render(<LeftRail {...baseLeftProps} uiMode="svg" modeActions={modeActions} />);
    });
    expect(queryByTestId(el, 'rail-svg-import')).not.toBeNull();
  });
});
