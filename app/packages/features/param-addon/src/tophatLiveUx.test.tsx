// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags } from '@3da/core';
import { ParamAddonPanel } from './index';
import { buildParametricPlan } from './buildParametricPlan';
import { BUILTIN_PARAMETRIC_DEFINITIONS, findParametricDefinitionById } from './builtinDefinitions';
import { readTophatDims, validateTophatDims } from './tophatBracketPlan';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el as HTMLElement;
}

function collectByClass(root: Element, className: string): Element[] {
  const out: Element[] = root.classList.contains(className) ? [root] : [];
  for (const child of Array.from(root.children)) out.push(...collectByClass(child, className));
  return out;
}

function hasTestId(root: HTMLElement, testId: string): boolean {
  return walkByTestId(root, testId) !== null;
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const JARGON = /\b(z-axis|x\/y|radial|flange|hub|gusset|clear span|through-hole|clamped|axis)\b/i;

describe('Tophat Bracket plain-language warnings', () => {
  it('uses the exact plain wording for the two headline warnings', () => {
    const narrow = validateTophatDims(readTophatDims({ bottomDiameter: 80, topOuterDiameter: 62 }));
    expect(narrow).toContain('Bottom holes do not fit - make the base wider or the holes smaller.');
    const tall = validateTophatDims(readTophatDims({ topSideHoleHeight: 17 }));
    expect(tall).toContain(
      'Side holes stick out of the top - make the top taller or the side holes smaller.',
    );
  });

  it('keeps every Tophat and L-Bracket warning free of CAD and axis jargon', () => {
    const messages: string[] = [];
    const planMessages = (defId: string, values: Record<string, number | string | boolean>) => {
      const def = findParametricDefinitionById(BUILTIN_PARAMETRIC_DEFINITIONS, defId);
      if (!def) throw new Error(`missing ${defId}`);
      const res = buildParametricPlan(def, values, { componentId: 'c1', displayUnit: 'mm' });
      messages.push(...res.errors, ...res.warnings);
    };
    const tophatTriggers: Record<string, number | string>[] = [
      { topOuterDiameter: 110 },
      { topOuterDiameter: 46 },
      { bottomDiameter: 70 },
      { boreThrough: 'blind', boreFloor: 1 },
      { boreThrough: 'blind', boreFloor: 40 },
      { topSideHoleHeight: 17 },
      { topSideHoleDia: 100 },
      { bottomHoleType: 'counterbore', bottomCboreDepth: 20 },
      { bottomHoleType: 'countersunk', bottomCskDia: 40, bottomHoleDia: 4, bottomThickness: 3 },
      { bottomShape: 'rounded-square', bottomCornerRadius: 60, bottomDiameter: 60 },
      { bottomBoltCircle: 200 },
      { bottomDiameter: 280 },
      { topSideHoleType: 'threaded', topOuterDiameter: 50 },
    ];
    for (const t of tophatTriggers) planMessages('tophat-bracket', t);
    const lbracketTriggers: Record<string, number | string>[] = [
      { legAHoles: 12, legAHoleSpacing: 20 },
      { legAHoles: 2, legAHoleSpacing: 3 },
      { legAHoleRows: 6, legAHoleRowSpacing: 30 },
      { legBHoleEdgeOffset: 1 },
      { legA: 300 },
      { legA: 8, thickness: 6.35 },
    ];
    for (const t of lbracketTriggers) planMessages('l-bracket', t);
    expect(messages.length).toBeGreaterThan(8);
    for (const m of messages) expect(m, m).not.toMatch(JARGON);
  });
});

describe('Tophat Bracket live panel feedback', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    resetFeatureFlags();
    localStorage.clear();
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    vi.useRealTimers();
  });

  type Projector = (p: { x: number; y: number; z: number }) => {
    x: number;
    y: number;
    visible: boolean;
  };

  function mountTophat(projector?: Projector) {
    const onPreviewPlanChange = vi.fn();
    const onApplyPlan = vi.fn();
    const host = document.createElement('div');
    container = host;
    document.body.appendChild(host);
    root = createRoot(host);
    const defaultProject: Projector = (p) => ({
      x: 640 + p.x * 3,
      y: 360 - p.y * 1.5 - p.z * 2,
      visible: true,
    });
    const rerender = (project: Projector) => {
      act(() => {
        root?.render(
          <ParamAddonPanel
            componentId="comp-1"
            instances={[]}
            initialDefinitionId="tophat-bracket"
            displayUnit="mm"
            viewport={{ width: 1280, height: 720 }}
            projectWorldToScreen={project}
            onApplyPlan={onApplyPlan}
            onPreviewPlanChange={onPreviewPlanChange}
            onRemoveInstance={vi.fn()}
            onClose={vi.fn()}
          />,
        );
      });
    };
    rerender(projector ?? defaultProject);
    return { rootEl: host, onPreviewPlanChange, onApplyPlan, rerender };
  }
  it('shows plain warnings and clears them the moment the values fit, without Update', () => {
    const { rootEl, onApplyPlan } = mountTophat();
    const dia = queryByTestId(rootEl, 'param-addon-field-bottomDiameter') as HTMLInputElement;
    act(() => {
      setInputValue(dia, '80');
    });
    const err = queryByTestId(rootEl, 'param-addon-validation-error').textContent;
    expect(err).toContain('Bottom holes do not fit - make the base wider or the holes smaller.');
    expect(queryByTestId(rootEl, 'param-addon-generate').hasAttribute('disabled')).toBe(true);
    act(() => {
      setInputValue(dia, '114.3');
    });
    expect(hasTestId(rootEl, 'param-addon-validation-error')).toBe(false);
    expect(queryByTestId(rootEl, 'param-addon-summary').textContent).toContain('114.3');
    expect(queryByTestId(rootEl, 'param-addon-generate').hasAttribute('disabled')).toBe(false);
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it('updates the side-hole warning live while typing and clears it once the holes fit', () => {
    const { rootEl } = mountTophat();
    const height = queryByTestId(rootEl, 'param-addon-field-topSideHoleHeight') as HTMLInputElement;
    act(() => {
      setInputValue(height, '17');
    });
    expect(queryByTestId(rootEl, 'param-addon-validation-error').textContent).toContain(
      'Side holes stick out of the top - make the top taller or the side holes smaller.',
    );
    act(() => {
      setInputValue(height, '9');
    });
    expect(hasTestId(rootEl, 'param-addon-validation-error')).toBe(false);
  });

  it('debounces the 3D preview by about 100 ms while edits stay instant', () => {
    vi.useFakeTimers();
    const { rootEl, onPreviewPlanChange } = mountTophat();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    onPreviewPlanChange.mockClear();
    const dia = queryByTestId(rootEl, 'param-addon-field-bottomDiameter') as HTMLInputElement;
    act(() => {
      setInputValue(dia, '130');
    });
    expect(queryByTestId(rootEl, 'param-addon-summary').textContent).toContain('130');
    act(() => {
      vi.advanceTimersByTime(90);
    });
    expect(onPreviewPlanChange).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(15);
    });
    expect(onPreviewPlanChange).toHaveBeenCalledTimes(1);
    expect(onPreviewPlanChange.mock.calls[0]?.[0]).not.toBeNull();
  });

  it('shows the plain section headers and no CAD jargon in section titles', () => {
    const { rootEl } = mountTophat();
    const titles = collectByClass(rootEl, 'paddon-section-title').map((el) => el.textContent);
    expect(titles).toEqual(['Bottom', 'Bottom holes', 'Top', 'Side holes', 'Inside bore']);
  });

  it('highlights the focused field region in translucent yellow with one active callout', () => {
    const { rootEl } = mountTophat();
    expect(hasTestId(rootEl, 'tophat-ghost-overlay')).toBe(false);
    const holeDia = queryByTestId(rootEl, 'param-addon-field-bottomHoleDia') as HTMLInputElement;
    act(() => {
      holeDia.focus();
    });
    const hl = queryByTestId(rootEl, 'tophat-highlight');
    expect(hl.getAttribute('data-region')).toBe('bottomHoles');
    expect(hl.getAttribute('fill')).toBe('#facc15');
    expect(hl.getAttribute('opacity')).toBe('0.4');
    expect(Number(hl.getAttribute('data-shape-count'))).toBeGreaterThan(0);
    const callout = queryByTestId(rootEl, 'tophat-active-callout');
    expect(callout.textContent).toContain('Editing: Bottom holes');
    expect(callout.textContent).not.toContain('\n');

    const topHeight = queryByTestId(rootEl, 'param-addon-field-topHeight') as HTMLInputElement;
    act(() => {
      topHeight.focus();
    });
    expect(queryByTestId(rootEl, 'tophat-highlight').getAttribute('data-region')).toBe('hub');
    const bore = queryByTestId(rootEl, 'param-addon-field-boreNptSize') as HTMLSelectElement;
    act(() => {
      bore.focus();
    });
    expect(queryByTestId(rootEl, 'tophat-highlight').getAttribute('data-region')).toBe('bore');
    act(() => {
      bore.blur();
    });
    expect(hasTestId(rootEl, 'tophat-ghost-overlay')).toBe(false);
  });

  it('keeps the highlight on a focused field while the pointer moves away and returns on hover', () => {
    const { rootEl } = mountTophat();
    const holeDia = queryByTestId(rootEl, 'param-addon-field-bottomHoleDia') as HTMLInputElement;
    act(() => {
      holeDia.focus();
    });
    act(() => {
      holeDia.dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(queryByTestId(rootEl, 'tophat-highlight').getAttribute('data-region')).toBe(
      'bottomHoles',
    );
    const topHeight = queryByTestId(rootEl, 'param-addon-field-topHeight') as HTMLInputElement;
    act(() => {
      topHeight.dispatchEvent(
        new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(queryByTestId(rootEl, 'tophat-highlight').getAttribute('data-region')).toBe('hub');
    act(() => {
      topHeight.dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(queryByTestId(rootEl, 'tophat-highlight').getAttribute('data-region')).toBe(
      'bottomHoles',
    );
    act(() => {
      holeDia.blur();
    });
    expect(hasTestId(rootEl, 'tophat-ghost-overlay')).toBe(false);
  });
  it('keeps the highlight on the last valid shape and re-projects after pan and zoom', () => {
    const at =
      (panX: number, scale: number): Projector =>
      (p) => ({
        x: 640 + panX + p.x * scale,
        y: 360 - p.y * 0.5 * scale - p.z * scale,
        visible: true,
      });
    const { rootEl, rerender } = mountTophat(at(0, 3));
    const holeDia = queryByTestId(rootEl, 'param-addon-field-bottomHoleDia') as HTMLInputElement;
    act(() => {
      holeDia.focus();
    });
    const firstPoint = (): { x: number; y: number } => {
      const poly = queryByTestId(rootEl, 'tophat-highlight-shape').getAttribute('points') ?? '';
      const [x, y] = (poly.split(' ')[0] ?? '0,0').split(',').map(Number);
      return { x: x ?? 0, y: y ?? 0 };
    };
    const calloutAnchor = (): { x: number; y: number } => {
      const el = queryByTestId(rootEl, 'tophat-active-callout');
      return {
        x: Number(el.getAttribute('data-anchor-x')),
        y: Number(el.getAttribute('data-anchor-y')),
      };
    };
    const before = firstPoint();
    const anchorBefore = calloutAnchor();
    // Pan: the highlight and callout anchor translate with the camera.
    rerender(at(25, 3));
    expect(firstPoint().x - before.x).toBeCloseTo(25, 0);
    expect(firstPoint().y).toBeCloseTo(before.y, 0);
    expect(calloutAnchor().x - anchorBefore.x).toBeCloseTo(25, 0);
    // Zoom: distances from the screen centre double.
    rerender(at(0, 6));
    const zoomed = firstPoint();
    expect(zoomed.x - 640).toBeCloseTo((before.x - 640) * 2, 0);
    expect(calloutAnchor().x - 640).toBeCloseTo((anchorBefore.x - 640) * 2, 0);
    // Top-locked Ortho style move: a pure screen-space offset keeps shape and anchor together.
    rerender(at(-40, 6));
    expect(firstPoint().x - zoomed.x).toBeCloseTo(-40, 0);
    // An invalid edit keeps the highlight drawn on the last valid bracket.
    act(() => {
      setInputValue(
        queryByTestId(rootEl, 'param-addon-field-bottomDiameter') as HTMLInputElement,
        '60',
      );
    });
    expect(hasTestId(rootEl, 'param-addon-validation-error')).toBe(true);
    expect(hasTestId(rootEl, 'tophat-highlight')).toBe(true);
  });
});
