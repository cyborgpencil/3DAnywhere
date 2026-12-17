import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { closeSelectOptions, openSelectOptions } from '../drivers/selectOptions';

const INTERACTIVE_SELECTOR =
  'button, [role="button"], input, select, [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="radio"], [role="checkbox"], [role="switch"]';

type ProbeIssue = {
  readonly kind: 'crease' | 'hit';
  readonly summary: string;
  readonly detail: string;
};

type AuditParams = {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly creaseX: number;
  readonly foregroundTestId: string | null;
  readonly onlyScrolled: boolean;
};

function runDomAudit(elements: (Element | SVGElement)[], params: AuditParams): ProbeIssue[] {
  const issues: ProbeIssue[] = [];
  const fgId = params.foregroundTestId;
  const fg = fgId
    ? (elements
        .find((el) => el.closest(`[data-testid="${fgId}"]`) !== null)
        ?.closest(`[data-testid="${fgId}"]`) ?? null)
    : null;

  const isVisible = (el: Element): boolean => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    if (el.closest('.status-pill') !== null) {
      return false;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      return false;
    }
    if (
      r.right <= 0 ||
      r.bottom <= 0 ||
      r.left >= params.viewportWidth ||
      r.top >= params.viewportHeight
    ) {
      return false;
    }
    return true;
  };

  const describe = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    const testId = el.getAttribute('data-testid');
    const label = el.getAttribute('aria-label');
    const text = el.textContent.trim().slice(0, 30);
    return `${tag}${testId ? `[data-testid="${testId}"]` : ''}${label ? `[aria-label="${label}"]` : ''}${text ? `("${text}")` : ''}`;
  };

  const findScrollPort = (el: Element): HTMLElement | null => {
    let cur = el.parentElement;
    while (cur) {
      const s = getComputedStyle(cur);
      const scrollY =
        (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1;
      const scrollX =
        (s.overflowX === 'auto' || s.overflowX === 'scroll') &&
        cur.scrollWidth > cur.clientWidth + 1;
      if (scrollY || scrollX) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  };

  const isClippedByScrollPort = (r: DOMRect, port: HTMLElement): boolean => {
    const pr = port.getBoundingClientRect();
    return (
      r.top < pr.top + 1 ||
      r.bottom > pr.bottom - 1 ||
      r.left < pr.left + 1 ||
      r.right > pr.right - 1
    );
  };

  const clampX = (x: number): number => Math.max(0, Math.min(params.viewportWidth - 1, x));
  const clampY = (y: number): number => Math.max(0, Math.min(params.viewportHeight - 1, y));

  const savedScrolls = new Map<HTMLElement, { top: number; left: number }>();

  for (const el of elements) {
    if (!isVisible(el)) continue;

    const port = findScrollPort(el);
    const initialRect = el.getBoundingClientRect();
    const clipped = port !== null && isClippedByScrollPort(initialRect, port);
    if (params.onlyScrolled) {
      if (!clipped) continue;
      if (!savedScrolls.has(port)) {
        savedScrolls.set(port, { top: port.scrollTop, left: port.scrollLeft });
      }
      el.scrollIntoView({ block: 'center', inline: 'center' });
    } else if (clipped) {
      continue;
    }

    const rect = el.getBoundingClientRect();
    const label = describe(el);

    if (!params.onlyScrolled && rect.left < params.creaseX && rect.right > params.creaseX) {
      issues.push({
        kind: 'crease',
        summary: `${label} crosses fold crease x=${String(params.creaseX)}`,
        detail: `rect=[${rect.left.toFixed(1)}, ${rect.top.toFixed(1)}, ${rect.right.toFixed(1)}, ${rect.bottom.toFixed(1)}]`,
      });
    }

    const cx = clampX(rect.left + rect.width / 2);
    const cy = clampY(rect.top + rect.height / 2);
    const centreHit = document.elementFromPoint(cx, cy);

    if (fg && !fg.contains(el) && centreHit && fg.contains(centreHit)) {
      continue;
    }

    const probes: readonly { readonly name: string; readonly x: number; readonly y: number }[] = [
      { name: 'centre', x: cx, y: cy },
      { name: 'left-21', x: clampX(cx - 21), y: cy },
      { name: 'right+21', x: clampX(cx + 21), y: cy },
      { name: 'top-21', x: cx, y: clampY(cy - 21) },
      { name: 'bottom+21', x: cx, y: clampY(cy + 21) },
    ];

    for (const p of probes) {
      const hit = document.elementFromPoint(p.x, p.y);
      // An open menu is the foreground. A probe that lands on it is covered on purpose.
      if (fg && hit && fg.contains(hit)) continue;
      if (!hit || !el.contains(hit)) {
        issues.push({
          kind: 'hit',
          summary: `${label} missed ${p.name} probe at (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
          detail: `rect=${rect.width.toFixed(1)}x${rect.height.toFixed(1)}@[${rect.left.toFixed(1)},${rect.top.toFixed(1)}], hit=${hit ? describe(hit) : 'null'}`,
        });
        break;
      }
    }
  }

  for (const [port, pos] of savedScrolls) {
    port.scrollTop = pos.top;
    port.scrollLeft = pos.left;
  }

  return issues;
}

async function auditInnerScreenState(
  page: Page,
  testInfo: TestInfo,
  stateName: string,
  foregroundTestId: string | null = null,
): Promise<void> {
  const vp = page.viewportSize();
  if (!vp) {
    throw new Error('Missing viewport size');
  }
  await page.screenshot({
    path: testInfo.outputPath(`${stateName}.png`),
    fullPage: true,
  });

  const creaseX = vp.width / 2;
  const locator = page.locator(INTERACTIVE_SELECTOR);
  const unScrolledIssues = await locator.evaluateAll(runDomAudit, {
    viewportWidth: vp.width,
    viewportHeight: vp.height,
    creaseX,
    foregroundTestId,
    onlyScrolled: false,
  });
  const scrolledIssues = await locator.evaluateAll(runDomAudit, {
    viewportWidth: vp.width,
    viewportHeight: vp.height,
    creaseX,
    foregroundTestId,
    onlyScrolled: true,
  });

  const allIssues = [...unScrolledIssues, ...scrolledIssues];
  expect(
    allIssues,
    `${stateName} layout/hit issues:\n${allIssues.map((i) => `- [${i.kind}] ${i.summary} (${i.detail})`).join('\n')}`,
  ).toEqual([]);
}

test.describe('inner-screen fold crease and 44px touch target audit', () => {
  test('keeps every interactive control off the fold crease and >= 44x44 across inner-screen states', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'desktop-mouse',
      'Inner-screen layout audit runs on inner-screen-touch and inner-screen-pen only',
    );

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await expect
        .poll(async () => (await harness.readHarnessState()).launch.status)
        .not.toMatch(/^(idle|loading)$/);
      if ((await page.getByTestId('recovery-prompt-discard').count()) > 0) {
        await page.getByTestId('recovery-prompt-discard').click();
        await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
      }

      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');
      // Register touch/pen pointer in AppShell so NumberPad opens automatically on field tap.
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');

      // 1. Sketch mode baseline
      await auditInnerScreenState(page, testInfo, '01-sketch-mode');

      // 2. Part mode: the Select options stay hidden until Select is held (Q-259); then they show
      // inside the Select hold menu, left of the right rail and off the fold crease, with the
      // coarse-pointer hints hidden.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('selection-bar')).toHaveCount(0);
      await openSelectOptions(page);
      const selBar = page.getByTestId('selection-bar');
      await expect(selBar).toBeVisible();
      const menuBox = await page.getByTestId('select-tool-popup').boundingBox();
      expect(menuBox).not.toBeNull();
      if (menuBox) {
        expect(menuBox.x).toBeGreaterThanOrEqual(376 + 8);
        expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(752 - 10 - 68 - 8);
        expect(menuBox.y).toBeGreaterThanOrEqual(0);
        expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(835);
      }
      await expect(selBar.locator('.selection-bar__label')).toHaveCount(0);
      await expect(selBar.locator('.selection-bar__kb')).toHaveCount(3);
      for (const kb of await selBar.locator('.selection-bar__kb').all()) {
        await expect(kb).toBeHidden();
      }
      for (const id of [
        'select-mode-body',
        'select-mode-vertex',
        'select-mode-edge',
        'select-mode-face',
        'select-xray',
        'select-multi',
      ]) {
        await expect(page.getByTestId(id)).toBeVisible();
      }
      await closeSelectOptions(page);
      await expect(page.getByTestId('selection-bar')).toHaveCount(0);
      await auditInnerScreenState(page, testInfo, '02-part-mode');

      // 3. Mode menu
      await page.getByTestId('mode-dropdown').click();
      await expect(page.getByTestId('mode-menu')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '03-mode-menu', 'mode-menu');
      await page.getByTestId('mode-draw').click();
      await expect(page.getByTestId('mode-menu')).toHaveCount(0);

      // 4. Snap menu
      await page.getByTestId('rail-snap').click();
      await expect(page.getByTestId('snap-menu')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '04-snap-menu', 'snap-menu');
      await page.getByTestId('rail-snap').click();
      await expect(page.getByTestId('snap-menu')).toHaveCount(0);

      // 5. Show menu
      await page.getByTestId('rail-show').click();
      await expect(page.getByTestId('show-menu')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '05-show-menu', 'show-menu');
      await page.getByTestId('rail-show').click();
      await expect(page.getByTestId('show-menu')).toHaveCount(0);

      // 6. Settings menu
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '06-settings-menu', 'settings-menu');
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toHaveCount(0);

      // 7. Features panel
      await page.getByTestId('rail-pull-left').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '07-features-panel', 'features-panel');
      await page.getByTestId('features-close').click();
      await expect(page.getByTestId('features-panel')).toHaveCount(0);

      // 8. Outliner panel
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '08-outliner-panel', 'outliner-panel');
      await page.getByTestId('outliner-close').click();
      await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

      // 9. Rectangle tool panel + NumberPad
      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await page.getByTestId('popup-field-width').click();
      await expect(page.getByTestId('number-pad')).toBeVisible();
      await auditInnerScreenState(page, testInfo, '09-rect-and-numpad');
      // The panel is tall enough that its OK and Cancel buttons sit wholly inside it (not clipped).
      const panelBox = await page.getByTestId('tool-popup').boundingBox();
      for (const id of ['tool-popup-apply', 'tool-popup-cancel']) {
        const buttonBox = await page.getByTestId(id).boundingBox();
        expect(
          buttonBox &&
            panelBox &&
            buttonBox.y + buttonBox.height <= panelBox.y + panelBox.height + 0.5,
        ).toBe(true);
      }
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-cancel').click();
    } finally {
      await driver.dispose();
    }
  });
});
