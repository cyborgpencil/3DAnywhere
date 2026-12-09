import { expect, test } from '@playwright/test';
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  type NodeId,
  type Vec2Mm,
} from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, enterNumericValue } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

function roundCoordMm(value: number): number {
  const rounded = Math.round(value * 10_000) / 10_000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function hexagonVertices(cx: number, cy: number, r: number): readonly Vec2Mm[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (2 * Math.PI * i) / 6;
    return { x: roundCoordMm(cx + r * Math.cos(a)), y: roundCoordMm(cy + r * Math.sin(a)) };
  });
}

const EXPECTED_POLYGON_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const centerId = nextId();
  const circleId = nextId();
  const vertices = hexagonVertices(10, 10, 25);
  const commands = [
    addSketchEntityCommand(sketchId, {
      id: centerId,
      kind: 'point',
      xMm: 10,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm: 50,
      construction: true,
    }),
  ];

  const vertexIds: NodeId[] = [];
  for (const v of vertices) {
    const vid = nextId();
    vertexIds.push(vid);
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: vid,
        kind: 'point',
        xMm: v.x,
        yMm: v.y,
        construction: false,
      }),
    );
  }

  const lineIds: NodeId[] = [];
  for (let i = 0; i < vertexIds.length; i += 1) {
    const startPointId = vertexIds[i];
    const endPointId = vertexIds[(i + 1) % vertexIds.length];
    if (!startPointId || !endPointId) continue;
    const lid = nextId();
    lineIds.push(lid);
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: lid,
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
      }),
    );
  }

  for (const vid of vertexIds) {
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: nextId(),
        kind: 'coincident',
        entityIds: [vid, circleId],
      }),
    );
  }

  const firstLineId = lineIds[0];
  if (firstLineId) {
    for (let i = 1; i < lineIds.length; i += 1) {
      const lid = lineIds[i];
      if (!lid) continue;
      commands.push(
        addSketchConstraintCommand(sketchId, {
          id: nextId(),
          kind: 'equal',
          entityIds: [firstLineId, lid],
        }),
      );
    }
  }

  const v0 = vertices[0];
  if (v0) {
    commands.push(
      addSketchDimensionCommand(sketchId, {
        id: nextId(),
        kind: 'radius',
        entityIds: [circleId],
        value: 25,
        locked: true,
        reference: false,
        labelOffsetMm: {
          x: roundCoordMm((v0.x - 10) * 0.5),
          y: roundCoordMm((v0.y - 10) * 0.5 - 4),
        },
      }),
    );
  }
  return commands;
});

test.describe('sketch.polygon journey and parity (S1)', () => {
  test('draws a 6-gon by radius via Shapes flyout and matches across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-shapes').click();
      await expect(page.getByTestId('shapes-flyout')).toBeVisible();
      await page.getByTestId('shapes-polygon').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-shapes')).toHaveClass(/rb--active/);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');

      await driver.tap({ dx: 40, dy: -40 });
      await page.getByTestId('popup-field-radius').click();
      await enterNumericValue(page, driver.kind, '25', 'done');

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      expect(await harness.readDocument()).toEqual(EXPECTED_POLYGON_DOC);

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });

  test('supports Shapes flyout keyboard nav, ArrowUp/Down sides, Fit/Type, Tab/Enter/Esc on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop keyboard & dialog workflow.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Shapes trigger hover tooltip and keyboard navigation -> Polygon.
      const shapesBtn = page.getByTestId('rail-shapes');
      const box = await shapesBtn.boundingBox();
      if (!box) throw new Error('Missing rail-shapes bounding box');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(450);
      await expect(page.getByTestId('desktop-tooltip')).toHaveText('Shapes');

      await shapesBtn.focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('shapes-flyout')).toBeVisible();
      await expect(page.getByTestId('shapes-polygon')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('popup-field-sides')).toContainText('6');

      // ArrowUp / ArrowDown adjusts side count (3 to 64).
      await page.keyboard.press('ArrowUp');
      await expect(page.getByTestId('popup-field-sides')).toContainText('7');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('popup-field-sides')).toContainText('6');

      // Place center at (30, 10) and set Radius = 25 to preview beside sketch-tools-01-polygon.
      await page.getByTestId('popup-field-centerX').click();
      await enterNumericValue(page, 'mouse', '30', 'done');
      await page.getByTestId('popup-field-centerY').click();
      await enterNumericValue(page, 'mouse', '10', 'done');
      await page.getByTestId('popup-field-radius').click();
      await enterNumericValue(page, 'mouse', '25', 'none');
      await page.screenshot({ path: testInfo.outputPath('s1-polygon-desktop.png') });

      // Tab walks controls cleanly inside ToolPopup (Radius -> Sides -> Center X).
      await page.keyboard.press('Tab');
      await expect(page.getByTestId('popup-input-sides')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByTestId('popup-input-centerX')).toBeFocused();

      // Switch Fit to Circumscribed and Type to Construction, apply via Enter, then Esc leaves tool.
      await page.getByTestId('popup-option-fit-circumscribed').click();
      await page.getByTestId('popup-option-kind-construction').click();
      await page.getByTestId('popup-field-radius').focus();
      await page.keyboard.press('Enter');

      // Apply via Enter closes Polygon and returns to Select (SP2-6); Construction creates 0 solid profiles.
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      const doc = await harness.readDocument();
      const sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const lines = Object.values(sk.entities).filter((e) => e.kind === 'line');
      expect(lines).toHaveLength(6);
      expect(lines.every((l) => l.construction)).toBe(true);
      await expect(page.getByTestId('canvas-overlays')).not.toContainText('Profile 1');

      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-polygon').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await driver.dispose();
    }
  });
});
