// Pure checks called from App.test.tsx (split out to keep that file under the line limit).
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect } from 'vitest';
import { BlockedMovePrompt } from '@3da/ui';
import { canShrinkOnEmptyTap } from './sketchViewModel';

export function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) {
      return child;
    }
    const nested = findByTestId(child, testId);
    if (nested) {
      return nested;
    }
  }
  return null;
}

export function checkShrinkOnEmptyTapCases(): void {
  // 9. canShrinkOnEmptyTap cases
  const shrinkCases = [
    {
      toolId: 'sketch.rect',
      vals: { width: { value: 40, locked: false }, height: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: Array.from({ length: 4 }, () => ({
          startMm: { x: 0, y: 0 },
          endMm: { x: 10, y: 0 },
          dashed: true,
        })),
      },
      expected: false,
    },
    {
      toolId: 'sketch.rect',
      vals: { width: { value: 40, locked: false }, height: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: Array.from({ length: 4 }, () => ({
          startMm: { x: 0, y: 0 },
          endMm: { x: 10, y: 0 },
          dashed: false,
        })),
      },
      expected: true,
    },
    {
      toolId: 'sketch.line',
      vals: {},
      preview: {
        points: [],
        segments: [{ startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 0 }, dashed: false }],
      },
      expected: false,
    },
    {
      toolId: 'sketch.line',
      vals: {},
      preview: {
        points: [],
        segments: [{ startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 0 }, dashed: false }],
        closedPolygonMm: [{ x: 0, y: 0 }],
      },
      expected: true,
    },
    {
      toolId: 'sketch.circle',
      vals: { diameter: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: [],
        circles: [{ centerMm: { x: 0, y: 0 }, diameterMm: 20, dashed: true }],
      },
      expected: false,
    },
    {
      toolId: 'sketch.circle',
      vals: { diameter: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: [],
        circles: [{ centerMm: { x: 0, y: 0 }, diameterMm: 20, dashed: false }],
      },
      expected: true,
    },
    {
      toolId: 'sketch.circle',
      vals: {},
      preview: null,
      expected: false,
    },
  ];
  for (const { toolId, vals, preview, expected } of shrinkCases) {
    expect(canShrinkOnEmptyTap(toolId, vals, preview as never)).toBe(expected);
  }
}

export function checkBlockedMovePromptBadges(): void {
  // 10. BlockedMovePrompt desktop shortcut badges vs touch/pen
  const promptHost = document.createElement('div');
  document.body.appendChild(promptHost);
  const promptRoot = createRoot(promptHost);
  act(() => {
    promptRoot.render(
      <BlockedMovePrompt
        visible
        promptPrefix="Make "
        promptHighlight="30.00 mm"
        promptSuffix=" a reference dimension?"
        showShortcutBadges
        onApplyFix={() => undefined}
        onNotNow={() => undefined}
      />,
    );
  });
  const notNowBtn = findByTestId(promptHost, 'blocked-move-not-now');
  const applyFixBtn = findByTestId(promptHost, 'blocked-move-apply-fix');
  expect(findByTestId(promptHost, 'blocked-move-not-now-kbd')?.textContent).toBe('Esc');
  expect(findByTestId(promptHost, 'blocked-move-apply-fix-kbd')?.textContent).toBe('Enter');
  expect(notNowBtn?.getAttribute('aria-keyshortcuts')).toBe('Escape');
  expect(applyFixBtn?.getAttribute('aria-keyshortcuts')).toBe('Enter');
  expect(notNowBtn?.getAttribute('data-tooltip')).toBeNull();
  expect(applyFixBtn?.getAttribute('data-tooltip')).toBeNull();

  act(() => {
    promptRoot.render(
      <BlockedMovePrompt
        visible
        promptPrefix="Make "
        promptHighlight="30.00 mm"
        promptSuffix=" a reference dimension?"
        showShortcutBadges={false}
        onApplyFix={() => undefined}
        onNotNow={() => undefined}
      />,
    );
  });
  expect(findByTestId(promptHost, 'blocked-move-not-now-kbd')).toBeNull();
  expect(findByTestId(promptHost, 'blocked-move-apply-fix-kbd')).toBeNull();
  expect(findByTestId(promptHost, 'blocked-move-not-now')?.getAttribute('aria-keyshortcuts')).toBe(
    'Escape',
  );
  expect(
    findByTestId(promptHost, 'blocked-move-apply-fix')?.getAttribute('aria-keyshortcuts'),
  ).toBe('Enter');
  expect(findByTestId(promptHost, 'blocked-move-not-now')?.getAttribute('data-tooltip')).toBeNull();
  expect(
    findByTestId(promptHost, 'blocked-move-apply-fix')?.getAttribute('data-tooltip'),
  ).toBeNull();
  act(() => {
    promptRoot.unmount();
  });
  promptHost.remove();
}
