// Table-driven journey: every sketch tool on every place you can sketch.
// Add a tool to SKETCH_TOOLS or a place to PLACES (places.ts) and the matrix grows by itself.
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../../drivers';
import { PLACES, ownEntityCounts } from './places';

type SketchTool = {
  readonly id: string;
  readonly label: string;
  /** Draws one shape with the tool, near the canvas center, and presses OK. */
  readonly draw: (page: Page, driver: InputDriver) => Promise<void>;
  /** Entities by kind that the shape must add to the active sketch (at least). */
  readonly adds: Readonly<Record<string, number>>;
};

const SKETCH_TOOLS: readonly SketchTool[] = [
  {
    id: 'line',
    label: 'Line (2 clicks, OK)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -30, dy: 10 });
      await driver.tap({ dx: 30, dy: 10 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { line: 1 },
  },
  {
    id: 'line-vertical',
    label: 'Line, vertical (2 clicks, OK)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -40, dy: 24 });
      await driver.tap({ dx: -40, dy: -24 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { line: 1 },
  },
  {
    id: 'line-diagonal',
    label: 'Line, slanted (2 clicks, OK)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -20, dy: 20 });
      await driver.tap({ dx: 25, dy: -15 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { line: 1 },
  },
  {
    id: 'rect',
    label: 'Rectangle',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -24, dy: 16 });
      await driver.tap({ dx: 24, dy: -16 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { line: 4 },
  },
  {
    id: 'circle',
    label: 'Circle',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 20, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { circle: 1 },
  },
  {
    id: 'arc',
    label: 'Arc (3 points)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.arc').click();
      await driver.tap({ dx: -30, dy: 0 });
      await driver.tap({ dx: 30, dy: 0 });
      await driver.tap({ dx: 0, dy: -24 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { arc: 1 },
  },
  {
    id: 'node',
    label: 'Node',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.node').click();
      await driver.tap({ dx: 36, dy: -28 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { point: 1 },
  },
  {
    id: 'mirror',
    label: 'Mirror across Y axis',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 40, dy: 20 });
      await driver.tap({ dx: 40, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-mirror').click();
      await driver.tap({ dx: 40, dy: 0 });
      await page.getByTestId('popup-option-axisKind-y').click();
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { line: 2 },
  },
  {
    id: 'trim',
    label: 'Trim middle span of crossed line',
    draw: async (page, driver) => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -60, dy: 0 });
      await driver.tap({ dx: 60, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -20, dy: 40 });
      await driver.tap({ dx: -20, dy: -40 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 20, dy: 40 });
      await driver.tap({ dx: 20, dy: -40 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-trim').click();
      await driver.tap({ dx: 0, dy: 0 });
    },
    adds: { line: 4 },
  },
  {
    id: 'spline',
    label: 'Spline (4 points, OK)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-spline').click();
      await driver.tap({ dx: -32, dy: 12 });
      await driver.tap({ dx: -10, dy: -16 });
      await driver.tap({ dx: 16, dy: 12 });
      await driver.tap({ dx: 36, dy: -8 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { spline: 1 },
  },
  {
    id: 'ellipse',
    label: 'Ellipse (Center + axes, OK)',
    draw: async (page, driver) => {
      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-ellipse').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 32, dy: 0 });
      await driver.tap({ dx: 0, dy: 16 });
      await page.getByTestId('tool-popup-apply').click();
    },
    adds: { ellipse: 1 },
  },
];

test.describe('sketch tools x places matrix', () => {
  for (const place of PLACES) {
    for (const tool of SKETCH_TOOLS) {
      test(`${tool.label} on ${place.label}`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
        test.setTimeout(place.needsKernel ? 540_000 : 90_000);

        await gotoApp(page);
        const harness = createHarnessClient(page);
        const driver = await createInputDriver(page, testInfo);
        try {
          await harness.reset({ deterministicIds: true, withActiveSketch: true });
          await place.enter(page, driver, harness);

          const before = ownEntityCounts(await harness.readDocument());
          await tool.draw(page, driver);

          for (const [kind, n] of Object.entries(tool.adds)) {
            await expect
              .poll(
                async () => {
                  const after = ownEntityCounts(await harness.readDocument());
                  return (after[kind] ?? 0) - (before[kind] ?? 0);
                },
                { message: `${tool.id} on ${place.id}: new ${kind} entities` },
              )
              .toBeGreaterThanOrEqual(n);
          }
          await page.screenshot({ path: testInfo.outputPath(`${place.id}-${tool.id}.png`) });
        } finally {
          await driver.dispose();
        }
      });
    }
  }
});
