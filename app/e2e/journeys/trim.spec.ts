import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

function normalizeParityDoc(rawDoc: unknown) {
  const doc = structuredClone(rawDoc) as {
    nodes: Record<
      string,
      {
        kind: string;
        entities?: Record<
          string,
          { id: string; kind: string; xMm?: number; yMm?: number; construction?: boolean }
        >;
        constraints?: Record<string, { kind: string; entityIds: string[] }>;
      }
    >;
    activeSketchId?: string;
  };
  const sk = doc.nodes[doc.activeSketchId ?? ''];
  if (!sk || sk.kind !== 'sketch' || !sk.entities) {
    throw new Error('Expected active sketch in document');
  }
  const points = Object.values(sk.entities)
    .filter((e) => e.kind === 'point')
    .map((e) => ({ xMm: e.xMm, yMm: e.yMm, construction: Boolean(e.construction) }))
    .sort((a, b) => (a.xMm ?? 0) - (b.xMm ?? 0) || (a.yMm ?? 0) - (b.yMm ?? 0));
  const lines = Object.values(sk.entities)
    .filter((e) => e.kind === 'line')
    .map((e) => {
      const l = e as unknown as { startPointId: string; endPointId: string; construction: boolean };
      const s = sk.entities?.[l.startPointId];
      const end = sk.entities?.[l.endPointId];
      return {
        a: { x: s?.xMm ?? 0, y: s?.yMm ?? 0 },
        b: { x: end?.xMm ?? 0, y: end?.yMm ?? 0 },
        construction: l.construction,
      };
    });
  const constraintKinds = Object.values(sk.constraints ?? {})
    .map((c) => c.kind)
    .sort();
  return { points, lines, constraintKinds };
}

test.describe('sketch.trim journey and 3-driver parity', () => {
  test('Modify > Trim produces identical document across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Horizontal line y = 0, x from -20 to 20 mm (dx -80 to +80)
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -80, dy: 0 });
      await driver.tap({ dx: 80, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      // Vertical cutter line x = 0, y from -20 to 20 mm (dy +80 to -80)
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 80 });
      await driver.tap({ dx: 0, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Open Modify › Trim via flyout
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await page.getByTestId('modify-trim').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-modify')).toHaveClass(/rb--active/);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');

      // Tap left overhang (-10, 0 mm -> dx -40, dy 0)
      await driver.tap({ dx: -40, dy: 0 });

      const doc = await harness.readDocument();
      const summary = normalizeParityDoc(doc);
      expect(summary.lines).toHaveLength(2);
      expect(summary.points.some((p) => p.xMm === 0 && p.yMm === 0)).toBe(true);
      expect(summary.points.some((p) => p.xMm === -20 && p.yMm === 0)).toBe(false);
      expect(summary.constraintKinds).toContain('coincident');
    } finally {
      await driver.dispose();
    }
  });

  test('supports T shortcut (Sketch only), orange hover + crossing dots screenshot vs frame, Shift-extend, circle-to-arc, Undo/Redo, and Esc leave', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop keyboard & hover workflow.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // T must not activate Trim when outside Sketch mode
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await page.keyboard.press('t');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);

      // Return to Sketch mode
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('bottom-ctx-action-0').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Draw closed bracket rectangle + overlapping crossing line + Ø20mm circle to trim
      await page.getByTestId('rail-tool-sketch.line').click();
      // Left overhang horizontal line x: -30..20 mm (dx -120..80), y = 0
      await driver.tap({ dx: -120, dy: 0 });
      await driver.tap({ dx: 80, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      // Vertical cutter x = -10 mm (dx -40), y: -25..25 mm (dy +100..-100)
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -40, dy: 100 });
      await driver.tap({ dx: -40, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      // Vertical wall on right at x = 35 mm (dx 140), y: -25..25 mm for Extend test
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 140, dy: 100 });
      await driver.tap({ dx: 140, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      // Press T shortcut to activate Trim
      await page.keyboard.press('t');
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Trim · click a piece to remove it · Shift extends · Esc leaves',
      );

      // Hover left overhang (dx -80, dy 0) -> orange remove preview + grey cut dot
      await driver.hover({ dx: -80, dy: 0 });
      await expect(page.locator('[data-trim-preview="remove"]')).toHaveCount(1);
      await expect(page.locator('[data-trim-cut="true"]')).toHaveCount(1);

      // Screenshot preview state beside sketch-tools-05-trim.html (1280 x 720)
      await page.screenshot({ path: testInfo.outputPath('s3-trim-desktop.png') });

      // Click trims left overhang; Trim stays active
      await driver.tap({ dx: -80, dy: 0 });
      await expect(page.getByTestId('tool-popup')).toBeVisible();

      let doc = await harness.readDocument();
      let sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const ptsAfterTrim = Object.values(sk.entities).filter((e) => e.kind === 'point');
      expect(ptsAfterTrim.some((p) => p.xMm === -30 && p.yMm === 0)).toBe(false);
      expect(ptsAfterTrim.some((p) => p.xMm === -10 && p.yMm === 0)).toBe(true);

      // Hold Shift and click near right end (x = 18 -> dx 72) to Extend to wall at x = 35 mm
      await page.keyboard.down('Shift');
      await driver.tap({ dx: 72, dy: 0 });
      await page.keyboard.up('Shift');

      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const ptsAfterExtend = Object.values(sk.entities).filter((e) => e.kind === 'point');
      expect(ptsAfterExtend.some((p) => p.xMm === 35 && p.yMm === 0)).toBe(true);

      // Esc leaves Trim cleanly -> back to Select
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      // Undo Extend in 1 step, Undo Trim in 1 step, Redo Trim in 1 step
      await page.keyboard.press('Control+z');
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(
        Object.values(sk.entities).some((p) => p.kind === 'point' && p.xMm === 20 && p.yMm === 0),
      ).toBe(true);

      await page.keyboard.press('Control+z');
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(
        Object.values(sk.entities).some((p) => p.kind === 'point' && p.xMm === -30 && p.yMm === 0),
      ).toBe(true);

      await page.keyboard.press('Control+y');
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(
        Object.values(sk.entities).some((p) => p.kind === 'point' && p.xMm === -30 && p.yMm === 0),
      ).toBe(false);

      // Draw Ø20mm circle centered at (10, 0) mm (dx 40), crossed twice by y=0 line -> Trim upper half to arc
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 40, dy: 0 });
      await driver.tap({ dx: 80, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      await page.keyboard.press('t');
      await driver.tap({ dx: 40, dy: -40 });
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(sk.entities).filter((e) => e.kind === 'circle')).toHaveLength(0);
      expect(Object.values(sk.entities).filter((e) => e.kind === 'arc')).toHaveLength(1);
    } finally {
      await driver.dispose();
    }
  });
});
