// Table-driven journey: every solid tool used on a body (desktop mouse).
// Add a row to SOLID_TOOLS and it runs with the same setup, apply and timeline checks.
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../../drivers';
import {
  applyExtrudeAndClose,
  bodyNodeIds,
  type MatrixCtx,
  pickAnEdge,
  pickTopFace,
  setupScene,
  solidCount,
  topFacePoint,
  waitForKernel,
} from './places';

type Ctx = MatrixCtx;

type SolidTool = {
  readonly id: string;
  readonly label: string;
  /** What the tool starts from: one box, two overlapping boxes, or a sketch profile only. */
  readonly setup: 'box' | 'two-boxes' | 'profile';
  /** Opens the tool, picks what it needs and applies it. */
  readonly run: (c: Ctx) => Promise<void>;
  /** The timeline row the tool must add. */
  readonly timelineRow: string;
  /** Solid count after the tool, when it changes. */
  readonly solidsAfter?: string;
};

async function edgeTool(page: Page, shortcut: string): Promise<void> {
  await page.getByTestId('view-cube-fit').click();
  await page.keyboard.press(shortcut);
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await pickAnEdge(page, 'fillet-apply');
  await page.getByTestId('fillet-apply').click();
}

const SOLID_TOOLS: readonly SolidTool[] = [
  {
    id: 'extrude-on-face',
    label: 'Extrude (from a sketch on the top face)',
    setup: 'box',
    run: async ({ page, driver }) => {
      const pt = await pickTopFace(page);
      await page.mouse.click(pt.x, pt.y, { button: 'right' });
      await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('s');
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
      );
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -24, dy: 16 });
      await driver.tap({ dx: 24, dy: -16 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await applyExtrudeAndClose(page);
    },
    timelineRow: 'Extrude 2',
  },
  {
    id: 'revolve',
    label: 'Revolve (off-axis profile, Y axis)',
    setup: 'profile',
    run: async ({ page }) => {
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-revolve').click();
      await expect(page.getByTestId('revolve-panel')).toBeVisible();
      await waitForKernel(page);
      await page.getByTestId('revolve-axis-y').click();
      await expect(page.getByTestId('revolve-apply')).toBeEnabled();
      await page.getByTestId('revolve-apply').click();
    },
    timelineRow: 'Revolve 1',
    solidsAfter: '1',
  },
  {
    id: 'hole',
    label: 'Hole (2 points on the top face)',
    setup: 'box',
    run: async ({ page }) => {
      const pt = await topFacePoint(page);
      await page.getByTestId('rail-part-hole').click();
      await expect(page.getByTestId('hole-panel')).toBeVisible();
      await page.mouse.click(pt.x - 20, pt.y);
      await page.mouse.click(pt.x + 20, pt.y);
      await expect(page.getByTestId('hole-result')).toContainText('Holes 2');
      await page.getByTestId('hole-apply').click();
    },
    timelineRow: 'Hole 1',
  },
  {
    id: 'fillet',
    label: 'Fillet (one edge)',
    setup: 'box',
    run: ({ page }) => edgeTool(page, 'Shift+F'),
    timelineRow: 'Fillet 1',
  },
  {
    id: 'chamfer',
    label: 'Chamfer (one edge)',
    setup: 'box',
    run: ({ page }) => edgeTool(page, 'Shift+C'),
    timelineRow: 'Chamfer 1',
  },
  {
    id: 'split',
    label: 'Split (YZ plane through the body)',
    setup: 'box',
    run: async ({ page }) => {
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      if (!(await page.getByTestId('split-apply').isEnabled())) {
        await page.getByTestId('split-offset').click();
        await page.getByTestId('split-offset-input').fill('5');
        await page.keyboard.press('Enter');
      } else {
        await page.getByTestId('split-apply').click();
      }
      await expect(page.getByTestId('status-pill')).toContainText('Split applied');
    },
    timelineRow: 'Split 1',
    solidsAfter: '2',
  },
  {
    id: 'pattern',
    label: 'Linear pattern (4 x Join)',
    setup: 'box',
    run: async ({ page }) => {
      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('status-pill')).toContainText('Linear pattern applied');
    },
    timelineRow: 'Pattern 1',
    solidsAfter: '1',
  },
  {
    id: 'boolean',
    label: 'Boolean (combine two overlapping bodies)',
    setup: 'two-boxes',
    run: async ({ page, harness }) => {
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      const [a, b] = bodyNodeIds(await harness.readDocument());
      await page.keyboard.press('b');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await page.getByTestId(`outliner-name-${a ?? ''}`).click();
      await expect(page.getByTestId('boolean-target-chip')).toBeVisible();
      await page.getByTestId(`outliner-name-${b ?? ''}`).click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);
    },
    timelineRow: 'Boolean 1',
    solidsAfter: '1',
  },
  {
    id: 'offset-reference',
    label: 'Offset reference (face outline copied as locked references)',
    setup: 'box',
    run: async ({ page, harness }) => {
      const pt = await pickTopFace(page);
      await page.mouse.click(pt.x, pt.y, { button: 'right' });
      await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('s');
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
      );
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          const sk = doc.nodes[doc.activeSketchId ?? ''];
          if (sk?.kind !== 'sketch') return 0;
          return Object.values(sk.entities).filter(
            (e) => (e as { reference?: boolean }).reference === true && e.kind === 'line',
          ).length;
        })
        .toBe(4);
    },
    timelineRow: 'Extrude 1',
  },
];

test.describe('solid tools on a body matrix', () => {
  for (const tool of SOLID_TOOLS) {
    test(tool.label, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
      test.setTimeout(540_000);
      await gotoApp(page);
      const harness = createHarnessClient(page);
      const driver = await createInputDriver(page, testInfo);
      const c = { page, driver, harness };
      try {
        await harness.reset({ deterministicIds: true, withActiveSketch: true });
        await harness.startKernel();
        await setupScene(c, tool.setup);
        await tool.run(c);
        if (tool.solidsAfter) {
          await expect.poll(() => solidCount(page), { timeout: 60_000 }).toBe(tool.solidsAfter);
        }
        if (!(await page.getByTestId('timeline-strip').isVisible())) {
          await page.getByTestId('rail-features').click();
        }
        await expect(page.getByTestId('timeline-strip')).toContainText(tool.timelineRow, {
          timeout: 60_000,
        });
        await page.screenshot({ path: testInfo.outputPath(`solid-${tool.id}.png`) });
      } finally {
        await driver.dispose();
      }
    });
  }
});
