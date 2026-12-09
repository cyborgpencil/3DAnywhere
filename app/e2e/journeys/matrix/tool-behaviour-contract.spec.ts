// Tool x behaviour matrix: every Part tool checked against the tool behaviour contract
// (design/DESIGN.md §4 "Tool behaviour contract"). A cell marked 'next' is not built yet and is
// listed as fixme; the PR that builds it flips the cell to 'built' so the check runs.
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import { gotoApp, createHarnessClient, createInputDriver } from '../../drivers';
import { settledCamera } from '../../drivers/cameraFrames';
import { bodyNodeIds, type MatrixCtx, setupScene, topFacePoint, waitForKernel } from './places';

type Behaviour = 'live-preview' | 'apply-closes-select' | 'esc-cancels';
type Cell = 'built' | 'next';

type PartTool = {
  readonly id: string;
  readonly setup: 'box' | 'two-boxes' | 'profile';
  readonly panel: string;
  readonly apply: string;
  readonly timelineRow: string;
  /** Opens the tool and picks what it needs, leaving the panel ready to apply. */
  readonly open: (c: MatrixCtx) => Promise<void>;
  readonly cells: Readonly<Record<Behaviour, Cell>>;
};

async function toPart(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
}

async function openFilletOrChamfer(c: MatrixCtx, shortcut: 'Shift+F' | 'Shift+C'): Promise<void> {
  const { page, harness } = c;
  await page.getByTestId('view-cube-fit').click();
  await settledCamera(() => harness.readHarnessState());
  await page.keyboard.press(shortcut);
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await settledCamera(() => harness.readHarnessState());
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing box or world-view-canvas');
  const b = shape.boundingBoxMm;
  const screen = projectWorldToScreen(
    { x: b.max.x, y: (b.min.y + b.max.y) / 2, z: b.max.z },
    snap.camera,
    { width: canvasBox.width, height: canvasBox.height },
  );
  await page.mouse.click(canvasBox.x + screen.x, canvasBox.y + screen.y);
  await expect(page.getByTestId('fillet-apply')).toBeEnabled();
}

const PART_TOOLS: readonly PartTool[] = [
  {
    id: 'extrude',
    setup: 'profile',
    panel: 'extrude-panel',
    apply: 'extrude-apply',
    timelineRow: 'Extrude 1',
    open: async ({ page }) => {
      await toPart(page);
      await page.getByTestId('rail-part-extrude').click();
      await waitForKernel(page);
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'revolve',
    setup: 'profile',
    panel: 'revolve-panel',
    apply: 'revolve-apply',
    timelineRow: 'Revolve 1',
    open: async ({ page }) => {
      await toPart(page);
      await page.getByTestId('rail-part-revolve').click();
      await waitForKernel(page);
      await expect(page.getByTestId('revolve-panel')).toBeVisible();
      await page.getByTestId('revolve-axis-y').click();
      await expect(page.getByTestId('revolve-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'fillet',
    setup: 'box',
    panel: 'fillet-panel',
    apply: 'fillet-apply',
    timelineRow: 'Fillet 1',
    open: (c) => openFilletOrChamfer(c, 'Shift+F'),
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'chamfer',
    setup: 'box',
    panel: 'fillet-panel',
    apply: 'fillet-apply',
    timelineRow: 'Chamfer 1',
    open: (c) => openFilletOrChamfer(c, 'Shift+C'),
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'hole',
    setup: 'box',
    panel: 'hole-panel',
    apply: 'hole-apply',
    timelineRow: 'Hole 1',
    open: async ({ page }) => {
      const pt = await topFacePoint(page);
      await page.getByTestId('rail-part-hole').click();
      await page.mouse.click(pt.x - 20, pt.y);
      await page.mouse.click(pt.x + 20, pt.y);
      await expect(page.getByTestId('hole-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'split',
    setup: 'box',
    panel: 'split-panel',
    apply: 'split-apply',
    timelineRow: 'Split 1',
    open: async ({ page }) => {
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'pattern',
    setup: 'box',
    panel: 'pattern-panel',
    apply: 'pattern-apply',
    timelineRow: 'Pattern 1',
    open: async ({ page }) => {
      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'boolean',
    setup: 'two-boxes',
    panel: 'boolean-panel',
    apply: 'boolean-apply',
    timelineRow: 'Boolean 1',
    open: async ({ page, harness }) => {
      await page.getByTestId('rail-pull-right').click();
      const ids = bodyNodeIds(await harness.readDocument());
      await page.keyboard.press('b');
      await page.getByTestId(`outliner-name-${ids[0] ?? ''}`).click();
      await page.getByTestId(`outliner-name-${ids[1] ?? ''}`).click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
  {
    id: 'move',
    setup: 'box',
    panel: 'move-panel',
    apply: 'move-apply',
    timelineRow: 'Move 1',
    open: async ({ page, driver, harness }) => {
      await page.getByTestId('view-cube-fit').click();
      await settledCamera(() => harness.readHarnessState());
      await driver.tap({ dx: 0, dy: 0 });
      await page.keyboard.press('g');
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-x').click();
      await page.keyboard.type('20');
      await page.keyboard.press('Shift+Tab');
      await expect(page.getByTestId('move-apply')).toBeEnabled();
    },
    cells: { 'live-preview': 'built', 'apply-closes-select': 'built', 'esc-cancels': 'built' },
  },
];

async function timelineText(page: Page): Promise<string> {
  if (!(await page.getByTestId('timeline-strip').isVisible()))
    await page.getByTestId('rail-features').click();
  return (await page.getByTestId('timeline-strip').textContent()) ?? '';
}

/** Timeline features in the active part (the document, not the strip, so an empty list counts). */
async function featureCount(c: MatrixCtx): Promise<number> {
  const doc = await c.harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features.length : 0;
}

const CHECKS: Readonly<
  Record<Behaviour, (c: MatrixCtx, t: PartTool, featuresBefore: number) => Promise<void>>
> = {
  'live-preview': async ({ page }) => {
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).not.toHaveAttribute('data-tool-preview', 'none', { timeout: 60_000 });
    await expect
      .poll(async () => Number(await canvas.getAttribute('data-tool-preview-meshes')))
      .toBeGreaterThan(0);
  },
  'apply-closes-select': async (c, t, featuresBefore) => {
    const { page } = c;
    await page.getByTestId(t.apply).click();
    await expect(page.getByTestId(t.panel)).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'none',
    );
    await expect.poll(() => featureCount(c), { timeout: 60_000 }).toBe(featuresBefore + 1);
    await expect.poll(() => timelineText(page), { timeout: 60_000 }).toContain(t.timelineRow);
  },
  'esc-cancels': async (c, t, featuresBefore) => {
    const { page } = c;
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(t.panel)).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'none',
    );
    expect(await featureCount(c)).toBe(featuresBefore);
  },
};

function run(name: string, body: (c: MatrixCtx) => Promise<void>, fixme: boolean): void {
  test(name, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
    test.fixme(fixme, 'Contract cell not built yet (Notion tracker: next).');
    test.setTimeout(540_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await body({ page, driver, harness });
      await page.screenshot({ path: testInfo.outputPath(`${name.replace(/\W+/g, '-')}.png`) });
    } finally {
      await driver.dispose();
    }
  });
}

test.describe('tool x behaviour contract matrix', () => {
  for (const t of PART_TOOLS) {
    for (const b of Object.keys(CHECKS) as Behaviour[]) {
      run(
        `${t.id} x ${b}`,
        async (c) => {
          await setupScene(c, t.setup);
          const before = await featureCount(c);
          await t.open(c);
          await expect(c.page.getByTestId(t.panel)).toBeVisible();
          await expect(c.page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
          await CHECKS[b](c, t, before);
        },
        t.cells[b] !== 'built',
      );
    }
  }
  run(
    'sketch tools x return to Select after OK',
    async ({ page, driver }) => {
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -40, dy: 30 });
      await driver.tap({ dx: 40, dy: -30 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    },
    false,
  );
  function makeMinimalPng(size = 8): Buffer {
    const crc = (buf: Uint8Array): number => {
      let c = 0xffffffff;
      for (const b of buf) {
        c ^= b;
        for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ ((c & 1) !== 0 ? 0xedb88320 : 0);
      }
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type: string, data: Uint8Array): Uint8Array => {
      const out = new Uint8Array(12 + data.byteLength);
      const dv = new DataView(out.buffer);
      dv.setUint32(0, data.byteLength, false);
      for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      dv.setUint32(8 + data.byteLength, crc(out.subarray(4, 8 + data.byteLength)), false);
      return out;
    };
    const raw = new Uint8Array((1 + size * 4) * size).fill(200);
    for (let y = 0; y < size; y += 1) raw[y * (1 + size * 4)] = 0;
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, size, false);
    dv.setUint32(4, size, false);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array(0)),
    ]);
  }

  run(
    'place-image x live-preview / apply-closes-select / esc-cancels',
    async ({ page, harness }) => {
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId('image-import-input').setInputFiles({
        name: 'contract-ref.png',
        mimeType: 'image/png',
        buffer: makeMinimalPng(16),
      });
      await expect(page.getByTestId('toast-bar')).toContainText('Added contract-ref.png');
      const img = Object.values((await harness.readDocument()).nodes).find(
        (n) => n.kind === 'image',
      );
      if (!img) throw new Error('expected imported image');

      await page.getByTestId(`outliner-more-${img.id}`).click();
      await page.getByTestId(`outliner-place-${img.id}`).click();
      await expect(page.getByTestId('place-image-panel')).toBeVisible();
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-image-preview',
        'true',
      );
      await expect(page.getByTestId('place-image-overlay')).toBeVisible();

      await page.getByTestId('place-image-plane-xz').click();
      await page.getByTestId('place-image-apply').click();
      await expect(page.getByTestId('place-image-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-image-preview',
        'false',
      );
      const afterApply = (await harness.readDocument()).nodes[img.id];
      expect(afterApply?.kind === 'image' ? afterApply.placement.planeSource : null).toEqual({
        kind: 'base',
        plane: 'XZ',
      });

      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await page.getByTestId(`outliner-more-${img.id}`).click();
      await page.getByTestId(`outliner-place-${img.id}`).click();
      await page.getByTestId('place-image-plane-yz').click();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('place-image-panel')).toHaveCount(0);
      const afterEsc = (await harness.readDocument()).nodes[img.id];
      expect(afterEsc?.kind === 'image' ? afterEsc.placement.planeSource : null).toEqual({
        kind: 'base',
        plane: 'XZ',
      });
    },
    false,
  );
  for (const b of [
    'auto-hide other mode',
    'hover highlights, click selects',
    'Shift/Ctrl adds or removes',
    'ghosts pickable only when eye-on',
  ]) {
    run(`all tools x ${b}`, async () => {}, true);
  }
});
