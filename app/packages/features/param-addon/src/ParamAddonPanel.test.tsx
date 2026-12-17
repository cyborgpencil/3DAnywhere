// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import type { ApplyParametricObjectInput } from '@3da/core';
import { ParamAddonPanel, type ParamAddonPanelProps } from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function collectTestIdsWithPrefix(root: Element, prefix: string): string[] {
  const out: string[] = [];
  const tid = root.getAttribute('data-testid');
  if (tid && tid.startsWith(prefix)) out.push(tid);
  for (const child of Array.from(root.children)) {
    out.push(...collectTestIdsWithPrefix(child, prefix));
  }
  return out;
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el as HTMLElement;
}

describe('ParamAddonPanel', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    resetFeatureFlags();
    localStorage.clear();
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  function renderPanel(overrides: Partial<ParamAddonPanelProps> = {}) {
    const onApplyPlan = vi.fn();
    const onRemoveInstance = vi.fn();
    const onClose = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          instances={overrides.instances ?? []}
          initialDefinitionId={overrides.initialDefinitionId}
          initialInstanceId={overrides.initialInstanceId}
          displayUnit={overrides.displayUnit}
          onChangeDisplayUnit={overrides.onChangeDisplayUnit}
          animatingInstanceId={overrides.animatingInstanceId}
          onAnimateInstance={overrides.onAnimateInstance}
          onAnimatePlan={overrides.onAnimatePlan}
          onApplyPlan={overrides.onApplyPlan ?? onApplyPlan}
          onRemoveInstance={overrides.onRemoveInstance ?? onRemoveInstance}
          onExportJson={overrides.onExportJson}
          onExportCsv={overrides.onExportCsv}
          onClose={overrides.onClose ?? onClose}
        />,
      );
    });
    return { onApplyPlan, onRemoveInstance, onClose };
  }

  it('switches from Library to Configure, updates preset, generates plan, and closes cleanly', () => {
    const { onApplyPlan, onClose } = renderPanel();
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');
    expect(queryByTestId(rootEl, 'param-addon-card-case-with-inserts')).toBeTruthy();

    act(() => {
      queryByTestId(rootEl, 'param-addon-def-case-with-inserts').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });

    const presetHeavy = queryByTestId(rootEl, 'param-addon-preset-heavy-3x2');
    act(() => {
      presetHeavy.click();
    });

    const generateBtn = queryByTestId(rootEl, 'param-addon-generate');
    expect((generateBtn as HTMLButtonElement).disabled).toBe(false);
    act(() => {
      generateBtn.click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const call = onApplyPlan.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    const [plan, isEdit] = call as [ApplyParametricObjectInput, boolean];
    expect(isEdit).toBe(false);
    expect(plan.values.H_base).toBe(44);
    expect(plan.features).toHaveLength(7);

    act(() => {
      queryByTestId(rootEl, 'param-addon-close').click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lists existing project instances, edits values, and emits regenerate call with same instanceId', () => {
    const { onApplyPlan } = renderPanel({
      instances: [
        {
          id: 'inst-existing',
          definitionId: 'organizer-bin',
          name: 'Parametric Organizer Bin',
          values: { L: 120, W: 80, H: 35, t_wall: 2.4, t_floor: 2, cols: 3, rows: 2, t_div: 1.8 },
          componentId: 'comp-1',
          ownedPlaneIds: ['pl-1'],
          ownedSketchIds: ['sk-1', 'sk-2'],
          ownedFeatureIds: ['f-1', 'f-2'],
          updatedAt: 100,
        },
      ],
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');
    act(() => {
      queryByTestId(rootEl, 'param-addon-tab-project').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-instance-edit-inst-existing').click();
    });
    expect(queryByTestId(rootEl, 'param-addon-editing-badge')).toBeTruthy();
    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-parts-4x3').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const call = onApplyPlan.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    const [plan, isEdit] = call as [ApplyParametricObjectInput, boolean];
    expect(isEdit).toBe(true);
    expect(plan.instanceId).toBe('inst-existing');
    expect(plan.values.L).toBe(160);
  });

  it('renders Rugged Storage Box sections, disables inactive corner/gusset fields, and surfaces plain validation errors', () => {
    renderPanel();
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    act(() => {
      queryByTestId(rootEl, 'param-addon-def-rugged-box').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });

    expect(rootEl.textContent).toContain('Corners');
    expect(rootEl.textContent).toContain('Lip & Lid');
    expect(rootEl.textContent).toContain('Third center hinge');
    expect(rootEl.textContent).toContain('Hex nuts');
    expect(rootEl.textContent).toContain('Threaded inserts');
    expect(rootEl.textContent).toContain('Latch & hinge gussets');
    expect(rootEl.textContent).not.toContain('Corner gussets');
    const centerHinge = queryByTestId(rootEl, 'param-addon-field-centerHinge') as HTMLInputElement;
    expect(centerHinge.disabled).toBe(false);
    const drawOffset = queryByTestId(
      rootEl,
      'param-addon-field-drawLeverOffset',
    ) as HTMLInputElement;
    const clipGap = queryByTestId(
      rootEl,
      'param-addon-field-clipSnapClearance',
    ) as HTMLInputElement;
    expect(drawOffset.disabled).toBe(false);
    expect(clipGap.disabled).toBe(true);
    expect(clipGap.parentElement?.getAttribute('title')).toContain('Clip latch');
    const lipToggle = queryByTestId(rootEl, 'param-addon-field-lip') as HTMLInputElement;
    const lipHeight = queryByTestId(rootEl, 'param-addon-field-lipHeight') as HTMLInputElement;
    const breakToggle = queryByTestId(
      rootEl,
      'param-addon-field-lidAngleBreak',
    ) as HTMLInputElement;
    const breakHeight = queryByTestId(
      rootEl,
      'param-addon-field-lidBreakHeight',
    ) as HTMLInputElement;
    const botBreakToggle = queryByTestId(
      rootEl,
      'param-addon-field-bottomAngleBreak',
    ) as HTMLInputElement;
    const botBreakHeight = queryByTestId(
      rootEl,
      'param-addon-field-bottomBreakHeight',
    ) as HTMLInputElement;
    const botBreakInset = queryByTestId(
      rootEl,
      'param-addon-field-bottomBreakInset',
    ) as HTMLInputElement;
    expect(lipHeight.disabled).toBe(false);
    expect(breakHeight.disabled).toBe(false);
    expect(botBreakHeight.disabled).toBe(false);
    expect(botBreakInset.disabled).toBe(false);
    act(() => {
      lipToggle.click();
      breakToggle.click();
      botBreakToggle.click();
    });
    expect(lipHeight.disabled).toBe(true);
    expect(breakHeight.disabled).toBe(true);
    expect(botBreakHeight.disabled).toBe(true);
    expect(botBreakInset.disabled).toBe(true);
    act(() => {
      lipToggle.click();
      breakToggle.click();
      botBreakToggle.click();
    });
    const rInput = queryByTestId(rootEl, 'param-addon-field-r') as HTMLInputElement;
    const ccInput = queryByTestId(rootEl, 'param-addon-field-cornerChamfer') as HTMLInputElement;
    expect(rInput.disabled).toBe(false);
    expect(ccInput.disabled).toBe(true);
    expect(ccInput.parentElement?.getAttribute('title')).toContain('Chamfered');

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-chamfered-rugged').click();
    });
    expect(rInput.disabled).toBe(true);
    expect(ccInput.disabled).toBe(false);
    expect(rInput.parentElement?.getAttribute('title')).toContain('Rounded');
    expect(drawOffset.disabled).toBe(true);
    expect(clipGap.disabled).toBe(false);
    expect(drawOffset.parentElement?.getAttribute('title')).toContain('Draw latch');

    const gussetToggle = queryByTestId(rootEl, 'param-addon-field-gussets') as HTMLInputElement;
    const gussetThick = queryByTestId(rootEl, 'param-addon-field-gussetThick') as HTMLInputElement;
    const gussetDepth = queryByTestId(rootEl, 'param-addon-field-gussetDepth') as HTMLInputElement;
    expect(gussetThick.disabled).toBe(false);
    expect(gussetDepth.disabled).toBe(false);
    act(() => {
      gussetToggle.click();
    });
    expect(gussetThick.disabled).toBe(true);
    expect(gussetDepth.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-classic-200x150').click();
    });
    const edgeChamfer = queryByTestId(rootEl, 'param-addon-field-edgeChamfer') as HTMLInputElement;
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    act(() => {
      valueDesc?.set?.call(edgeChamfer, '8');
      edgeChamfer.dispatchEvent(new Event('input', { bubbles: true }));
      edgeChamfer.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(queryByTestId(rootEl, 'param-addon-validation-error').textContent).toContain(
      'Top/bottom chamfer',
    );
    expect((queryByTestId(rootEl, 'param-addon-generate') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('opens directly into Bolt Tool configure form and enforces Metric/SAE and Standard/Custom rules', () => {
    const { onApplyPlan } = renderPanel({ initialDefinitionId: 'bolt-tool' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    expect(queryByTestId(rootEl, 'param-addon-back-library')).toBeTruthy();
    expect(rootEl.textContent).toContain('Nuts and Bolts (Metric & SAE)');

    const metricSize = queryByTestId(rootEl, 'param-addon-field-metricSize') as HTMLSelectElement;
    const saeSize = queryByTestId(rootEl, 'param-addon-field-saeSize') as HTMLSelectElement;
    const metricLength = queryByTestId(
      rootEl,
      'param-addon-field-metricLength',
    ) as HTMLSelectElement;
    const saeLength = queryByTestId(rootEl, 'param-addon-field-saeLength') as HTMLSelectElement;
    const customLen = queryByTestId(rootEl, 'param-addon-field-customLengthMm') as HTMLInputElement;
    const nutStyle = queryByTestId(rootEl, 'param-addon-field-nutStyle') as HTMLSelectElement;

    expect(metricSize.disabled).toBe(false);
    expect(saeSize.disabled).toBe(true);
    expect(metricLength.disabled).toBe(false);
    expect(saeLength.disabled).toBe(true);
    expect(customLen.disabled).toBe(true);
    expect(nutStyle.disabled).toBe(false);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-m8-wing-nut').click();
    });
    expect(nutStyle.disabled).toBe(false);
    expect(metricLength.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-sae-14-hex').click();
    });
    expect(metricSize.disabled).toBe(true);
    expect(saeSize.disabled).toBe(false);
    expect(metricLength.disabled).toBe(true);
    expect(saeLength.disabled).toBe(false);
    expect(queryByTestId(rootEl, 'param-addon-summary').textContent).toContain('ASME B18.2.1');

    const lengthMode = queryByTestId(rootEl, 'param-addon-field-lengthMode') as HTMLSelectElement;
    act(() => {
      lengthMode.value = 'custom';
      lengthMode.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(saeLength.disabled).toBe(true);
    expect(customLen.disabled).toBe(false);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-m6-hex-nut').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const [plan] = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean];
    expect(plan.definitionId).toBe('bolt-tool');
    expect(plan.features.some((f) => f.name === 'Hex Nut')).toBe(true);
  });

  it('shows Animate option for Rugged Storage Box in Configure and In Project without changing saved geometry when editing', () => {
    const onAnimateInstance = vi.fn();
    const onAnimatePlan = vi.fn();
    const onApplyPlan = vi.fn();
    renderPanel({
      instances: [
        {
          id: 'inst-rugged-1',
          definitionId: 'rugged-box',
          name: 'Rugged Storage Box with Hardware',
          values: { W: 180, D: 120, H: 82 },
          componentId: 'comp-1',
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-1', 'f-2'],
          updatedAt: 200,
        },
      ],
      onAnimateInstance,
      onAnimatePlan,
      onApplyPlan,
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    // Parametric Bolt (selected by default at top) does not expose Animate in Configure
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });
    expect(walkByTestId(rootEl, 'param-addon-animate')).toBeNull();

    // Rugged Storage Box Configure exposes Animate and routes to onAnimatePlan when unlinked
    act(() => {
      queryByTestId(rootEl, 'param-addon-back-library').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-def-rugged-box').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });
    const animateConfigureBtn = queryByTestId(rootEl, 'param-addon-animate') as HTMLButtonElement;
    expect(animateConfigureBtn.disabled).toBe(false);
    act(() => {
      animateConfigureBtn.click();
    });
    expect(onAnimatePlan).toHaveBeenCalledTimes(1);

    // Editing an existing Rugged Box in In Project calls onAnimateInstance directly with zero geometry mutations
    act(() => {
      queryByTestId(rootEl, 'param-addon-back-library').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-tab-project').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-instance-animate-inst-rugged-1').click();
    });
    expect(onAnimateInstance).toHaveBeenCalledTimes(1);
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it('defaults Organizer Bin Bottom style to Flat, toggles radius fields, and builds Rounded Scoop plan', () => {
    const { onApplyPlan } = renderPanel({ initialDefinitionId: 'organizer-bin' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const styleSelect = queryByTestId(rootEl, 'param-addon-field-bottomStyle') as HTMLSelectElement;
    const outerRadius = queryByTestId(rootEl, 'param-addon-field-bottomRadius') as HTMLInputElement;
    const insideRadius = queryByTestId(
      rootEl,
      'param-addon-field-insideFilletRadius',
    ) as HTMLInputElement;

    expect(styleSelect.value).toBe('flat');
    expect(outerRadius.disabled).toBe(true);
    expect(insideRadius.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-scoop-3x2').click();
    });
    expect(styleSelect.value).toBe('rounded');
    expect(outerRadius.disabled).toBe(false);
    expect(insideRadius.disabled).toBe(false);

    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const [plan] = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean];
    expect(plan.definitionId).toBe('organizer-bin');
    expect(plan.values.bottomStyle).toBe('rounded');
    expect(plan.features.some((f) => f.name === 'Bin Rounded Bottom')).toBe(true);
    expect(plan.features.some((f) => f.name.endsWith('Scoop Floor'))).toBe(true);
  });

  it('toggles Nuts & Bolts modeled threads and custom chamfer size/angle enable states', () => {
    setFeatureFlagOverride('paramThreadsPlus', false); // legacy thread engine path (paramThreadsPlus default-ON since Q-269)
    const { onApplyPlan } = renderPanel({ initialDefinitionId: 'bolt-tool' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const modelThreads = queryByTestId(
      rootEl,
      'param-addon-field-modelThreads',
    ) as HTMLInputElement;
    const enableChamfer = queryByTestId(
      rootEl,
      'param-addon-field-enableChamfer',
    ) as HTMLInputElement;
    const chamferMode = queryByTestId(rootEl, 'param-addon-field-chamferMode') as HTMLSelectElement;
    const chamferSize = queryByTestId(
      rootEl,
      'param-addon-field-chamferSizeMm',
    ) as HTMLInputElement;
    const chamferAngle = queryByTestId(
      rootEl,
      'param-addon-field-chamferAngleDeg',
    ) as HTMLInputElement;

    expect(modelThreads.checked).toBe(false);
    expect(enableChamfer.checked).toBe(true);
    expect(chamferMode.value).toBe('standard');
    expect(chamferMode.disabled).toBe(false);
    expect(chamferSize.disabled).toBe(true);
    expect(chamferAngle.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-m6-threaded-custom').click();
    });
    expect(modelThreads.checked).toBe(true);
    expect(enableChamfer.checked).toBe(true);
    expect(chamferMode.value).toBe('custom');
    expect(chamferSize.disabled).toBe(false);
    expect(chamferAngle.disabled).toBe(false);
    expect(chamferSize.value).toBe('1.2');
    expect(chamferAngle.value).toBe('30');

    act(() => {
      enableChamfer.click();
    });
    expect(enableChamfer.checked).toBe(false);
    expect(chamferMode.disabled).toBe(true);
    expect(chamferSize.disabled).toBe(true);
    expect(chamferAngle.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-m6-threaded-custom').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const [plan] = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean];
    expect(plan.values.modelThreads).toBe(true);
    expect(plan.features.some((f) => f.name === 'Bolt Thread Geometry')).toBe(true);
    expect(plan.features.some((f) => f.name === 'Hex Nut Thread Geometry')).toBe(true);
  });

  it('defaults Window insert OFF and Seal None on Rugged Box, enabling controls on Window + O-Ring preset', () => {
    const { onApplyPlan } = renderPanel({ initialDefinitionId: 'rugged-box' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const winToggle = queryByTestId(rootEl, 'param-addon-field-windowEnabled') as HTMLInputElement;
    const winSide = queryByTestId(rootEl, 'param-addon-field-windowSide') as HTMLSelectElement;
    const sealSelect = queryByTestId(rootEl, 'param-addon-field-sealProfile') as HTMLSelectElement;
    const sealWidth = queryByTestId(
      rootEl,
      'param-addon-field-sealGrooveWidth',
    ) as HTMLInputElement;

    expect(winToggle.checked).toBe(false);
    expect(winSide.disabled).toBe(true);
    expect(sealSelect.value).toBe('none');
    expect(sealWidth.disabled).toBe(true);

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-window-oring').click();
    });
    expect(winToggle.checked).toBe(true);
    expect(winSide.disabled).toBe(false);
    expect(sealSelect.value).toBe('oring');
    expect(sealWidth.disabled).toBe(false);

    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const [plan] = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean];
    expect(plan.features.some((f) => f.name === 'Window Opening Cut')).toBe(true);
    expect(plan.features.some((f) => f.name.includes('O-Ring'))).toBe(true);
  });

  it('renders Parametric Enclosure Rules, Cut List CSV export, BOM, sheet preset sync, and error blocking', () => {
    const onExportCsv = vi.fn();
    const { onApplyPlan } = renderPanel({
      initialDefinitionId: 'parametric-enclosure',
      onExportCsv,
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    expect(queryByTestId(rootEl, 'enclosure-outputs-panel')).toBeTruthy();
    expect(queryByTestId(rootEl, 'enclosure-validation-panel').textContent).toContain('Door swing');

    const sheetPreset = queryByTestId(rootEl, 'param-addon-field-sheetPreset') as HTMLSelectElement;
    const tInput = queryByTestId(rootEl, 'param-addon-field-t') as HTMLInputElement;
    expect(tInput.value).toBe('18.26');
    act(() => {
      sheetPreset.value = 'baltic-18';
      sheetPreset.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(tInput.value).toBe('18');

    act(() => {
      queryByTestId(rootEl, 'enclosure-tab-cutlist').click();
    });
    expect(queryByTestId(rootEl, 'enclosure-cutlist-table').textContent).toContain('Left Side');
    act(() => {
      queryByTestId(rootEl, 'enclosure-export-csv').click();
    });
    expect(onExportCsv).toHaveBeenCalledTimes(1);
    const [csvFile, csvText] = onExportCsv.mock.calls[0] as [string, string];
    expect(csvFile).toBe('enclosure-cut-list.csv');
    expect(csvText).toContain('L_mm,W_mm,t_mm');

    act(() => {
      queryByTestId(rootEl, 'enclosure-tab-bom').click();
    });
    expect(queryByTestId(rootEl, 'enclosure-bom-panel').textContent).toContain('Confirmat');

    const dadoInput = queryByTestId(rootEl, 'param-addon-field-dadoDepthRatio') as HTMLInputElement;
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    act(() => {
      valueDesc?.set?.call(dadoInput, '0.65');
      dadoInput.dispatchEvent(new Event('input', { bubbles: true }));
      dadoInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(queryByTestId(rootEl, 'param-addon-validation-error').textContent).toContain(
      'Dado depth',
    );
    expect((queryByTestId(rootEl, 'param-addon-generate') as HTMLButtonElement).disabled).toBe(
      true,
    );

    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-printer-cabinet').click();
    });
    expect((queryByTestId(rootEl, 'param-addon-generate') as HTMLButtonElement).disabled).toBe(
      false,
    );
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
  });

  it('supports Single door hinge-side swing preview and Sliding bypass validation in Enclosure UI', () => {
    renderPanel({ initialDefinitionId: 'parametric-enclosure' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const doorSelect = queryByTestId(rootEl, 'param-addon-field-doorStyle') as HTMLSelectElement;
    const hingeSideSelect = queryByTestId(
      rootEl,
      'param-addon-field-hingeSide',
    ) as HTMLSelectElement;
    expect(hingeSideSelect.disabled).toBe(true);

    act(() => {
      doorSelect.value = 'single';
      doorSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(hingeSideSelect.disabled).toBe(false);
    act(() => {
      hingeSideSelect.value = 'right';
      hingeSideSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const singlePreview = queryByTestId(rootEl, 'enclosure-door-preview');
    expect(singlePreview.getAttribute('data-hinge-side')).toBe('right');
    expect(queryByTestId(rootEl, 'enclosure-swing-arc')).toBeTruthy();

    act(() => {
      doorSelect.value = 'sliding';
      doorSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(hingeSideSelect.disabled).toBe(true);
    expect(queryByTestId(rootEl, 'enclosure-door-preview').getAttribute('data-door-mode')).toBe(
      'sliding',
    );
    expect(walkByTestId(rootEl, 'enclosure-swing-arc')).toBeNull();
    expect(queryByTestId(rootEl, 'enclosure-validation-panel').textContent).toContain(
      'Only half the opening is open at once',
    );

    const overlapInput = queryByTestId(
      rootEl,
      'param-addon-field-slidingOverlapMm',
    ) as HTMLInputElement;
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    act(() => {
      valueDesc?.set?.call(overlapInput, '10');
      overlapInput.dispatchEvent(new Event('input', { bubbles: true }));
      overlapInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect((queryByTestId(rootEl, 'param-addon-generate') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('updates Enclosure fields, Cut List, BOM, Door preview and preserves focused edit across mm/in toggles', () => {
    const onChangeDisplayUnit = vi.fn();
    renderPanel({
      initialDefinitionId: 'parametric-enclosure',
      displayUnit: 'mm',
      onChangeDisplayUnit,
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const wInput = queryByTestId(rootEl, 'param-addon-field-W') as HTMLInputElement;
    expect(wInput.value).toBe('700');
    act(() => {
      queryByTestId(rootEl, 'enclosure-tab-cutlist').click();
    });
    expect(queryByTestId(rootEl, 'enclosure-cutlist-table').textContent).toContain('mm');

    const unitsSelect = queryByTestId(rootEl, 'param-addon-field-units') as HTMLSelectElement;
    act(() => {
      unitsSelect.value = 'in';
      unitsSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onChangeDisplayUnit).toHaveBeenCalledWith('in');

    act(() => {
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          instances={[]}
          initialDefinitionId="parametric-enclosure"
          displayUnit="in"
          onChangeDisplayUnit={onChangeDisplayUnit}
          onApplyPlan={vi.fn()}
          onRemoveInstance={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    expect(Number(wInput.value)).toBeCloseTo(700 / 25.4, 2);
    expect(queryByTestId(rootEl, 'enclosure-cutlist-table').textContent).toContain('in');
    expect(queryByTestId(rootEl, 'enclosure-door-preview').textContent).toContain('in');
    act(() => {
      queryByTestId(rootEl, 'enclosure-tab-bom').click();
    });
    expect(queryByTestId(rootEl, 'enclosure-bom-panel').textContent).toContain('in');

    const hInput = queryByTestId(rootEl, 'param-addon-field-H') as HTMLInputElement;
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    act(() => {
      hInput.focus();
      valueDesc?.set?.call(hInput, '20');
      hInput.dispatchEvent(new Event('input', { bubbles: true }));
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          instances={[]}
          initialDefinitionId="parametric-enclosure"
          displayUnit="mm"
          onChangeDisplayUnit={onChangeDisplayUnit}
          onApplyPlan={vi.fn()}
          onRemoveInstance={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    expect(wInput.value).toBe('700');
    expect(hInput.value).toBe('508');
  });

  it('lists Bolt and Nut as the top two Library cards, separates fields, syncs mm/in live, and preserves legacy bolt-tool edit', () => {
    setFeatureFlagOverride('paramThreadsPlus', false); // legacy Nut clearance field path (paramThreadsPlus default-ON since Q-269)
    const onApplyPlan = vi.fn();
    renderPanel({
      instances: [
        {
          id: 'inst-legacy-bolt-tool',
          definitionId: 'bolt-tool',
          name: 'Nuts and Bolts (Metric & SAE) (M6 × 1.0 × 25 mm)',
          values: {
            partMode: 'bolt-and-nut',
            system: 'metric',
            metricSize: 'M6',
            headStyle: 'hex',
            metricLength: '25',
            nutStyle: 'flange',
            nutClearanceMm: 0.25,
          },
          componentId: 'comp-1',
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-1'],
          updatedAt: 500,
        },
      ],
      onApplyPlan,
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    // Top two cards in Library are Bolt and Nut; combined bolt-tool is omitted from new picks
    const cards = collectTestIdsWithPrefix(rootEl, 'param-addon-card-');
    expect(cards.slice(0, 3)).toEqual([
      'param-addon-card-bolt',
      'param-addon-card-nut',
      'param-addon-card-case-with-inserts',
    ]);
    expect(walkByTestId(rootEl, 'param-addon-card-bolt-tool')).toBeNull();

    // Selecting Bolt shows bolt-only parameters & no Nut or partMode controls
    act(() => {
      queryByTestId(rootEl, 'param-addon-def-bolt').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });
    expect(queryByTestId(rootEl, 'param-addon-field-headStyle')).toBeTruthy();
    expect(queryByTestId(rootEl, 'param-addon-field-lengthMode')).toBeTruthy();
    expect(walkByTestId(rootEl, 'param-addon-field-partMode')).toBeNull();
    expect(walkByTestId(rootEl, 'param-addon-field-nutStyle')).toBeNull();
    expect(walkByTestId(rootEl, 'param-addon-field-nutClearanceMm')).toBeNull();
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const [boltPlan] = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean];
    expect(boltPlan.definitionId).toBe('bolt');
    expect(boltPlan.features.some((f) => f.name.includes('Nut'))).toBe(false);

    // Go back -> select Nut -> nut-only parameters & real-time mm/in unit update
    act(() => {
      queryByTestId(rootEl, 'param-addon-back-library').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-def-nut').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-configure').click();
    });
    expect(queryByTestId(rootEl, 'param-addon-field-nutStyle')).toBeTruthy();
    expect(queryByTestId(rootEl, 'param-addon-field-nutClearanceMm')).toBeTruthy();
    expect(walkByTestId(rootEl, 'param-addon-field-partMode')).toBeNull();
    expect(walkByTestId(rootEl, 'param-addon-field-headStyle')).toBeNull();
    expect(walkByTestId(rootEl, 'param-addon-field-lengthMode')).toBeNull();
    expect(queryByTestId(rootEl, 'param-addon-summary').textContent).toContain('6.2 mm');

    act(() => {
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          instances={[]}
          initialDefinitionId="nut"
          displayUnit="in"
          onApplyPlan={onApplyPlan}
          onRemoveInstance={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    const nutClearInput = queryByTestId(
      rootEl,
      'param-addon-field-nutClearanceMm',
    ) as HTMLInputElement;
    expect(Number(nutClearInput.value)).toBeCloseTo(0.2 / 25.4, 3);
    expect(queryByTestId(rootEl, 'param-addon-summary').textContent).toContain('0.244 in');
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(2);
    const [nutPlan] = onApplyPlan.mock.calls[1] as [ApplyParametricObjectInput, boolean];
    expect(nutPlan.definitionId).toBe('nut');
    expect(nutPlan.features.some((f) => f.name.includes('Bolt'))).toBe(false);

    // Legacy saved bolt-tool instance still opens & regenerates cleanly from In Project
    act(() => {
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          instances={[
            {
              id: 'inst-legacy-bolt-tool',
              definitionId: 'bolt-tool',
              name: 'Nuts and Bolts (Metric & SAE) (M6 × 1.0 × 25 mm)',
              values: {
                partMode: 'bolt-and-nut',
                system: 'metric',
                metricSize: 'M6',
                headStyle: 'hex',
                metricLength: '25',
                nutStyle: 'flange',
                nutClearanceMm: 0.25,
              },
              componentId: 'comp-1',
              ownedPlaneIds: [],
              ownedSketchIds: [],
              ownedFeatureIds: ['f-1'],
              updatedAt: 500,
            },
          ]}
          displayUnit="mm"
          onApplyPlan={onApplyPlan}
          onRemoveInstance={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-back-library').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-tab-project').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-instance-edit-inst-legacy-bolt-tool').click();
    });
    expect(queryByTestId(rootEl, 'param-addon-editing-badge')).toBeTruthy();
    expect((queryByTestId(rootEl, 'param-addon-field-nutStyle') as HTMLSelectElement).value).toBe(
      'flange',
    );
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(3);
    const [legacyPlan, legacyIsEdit] = onApplyPlan.mock.calls[2] as [
      ApplyParametricObjectInput,
      boolean,
    ];
    expect(legacyIsEdit).toBe(true);
    expect(legacyPlan.definitionId).toBe('bolt-tool');
  });
});
