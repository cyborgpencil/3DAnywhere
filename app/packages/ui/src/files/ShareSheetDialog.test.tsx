// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareSheetDialog } from './ShareSheetDialog';
import { buildAppShareUrl, buildShareSheetPayload } from './shareSheetLinks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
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

describe('ShareSheetDialog and shareSheetLinks', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    const restore = (target: object, key: string, desc: PropertyDescriptor | undefined): void => {
      if (desc) Object.defineProperty(target, key, desc);
      else Reflect.deleteProperty(target, key);
    };
    restore(navigator, 'share', originalShare);
    restore(navigator, 'clipboard', originalClipboard);
  });

  function renderDialog(
    props: Partial<React.ComponentProps<typeof ShareSheetDialog>> = {},
  ): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ShareSheetDialog
          visible
          projectName="Alpha Bracket"
          shareUrl="https://3danywhere.vercel.app/?3da-test=1"
          onCopied={vi.fn()}
          onCopyError={vi.fn()}
          onMore={vi.fn()}
          onClose={vi.fn()}
          {...props}
        />,
      );
    });
    return container;
  }

  it('builds clean share URL and sms:/mailto: links stripping query params', () => {
    expect(buildAppShareUrl('https://3danywhere.vercel.app/?3da-test=1')).toBe(
      'https://3danywhere.vercel.app',
    );
    const payload = buildShareSheetPayload({
      projectName: 'Alpha Bracket',
      target: 'stl',
      layFlat: true,
      href: 'https://3danywhere.vercel.app/?3da-test=1',
    });
    expect(payload.itemLabel).toBe('Alpha Bracket.stl (laid flat)');
    expect(payload.url).toBe('https://3danywhere.vercel.app');
    expect(payload.smsHref.startsWith('sms:?body=')).toBe(true);
    expect(decodeURIComponent(payload.smsHref.slice('sms:?body='.length))).toContain(
      'https://3danywhere.vercel.app',
    );
    expect(payload.mailtoHref.startsWith('mailto:?subject=')).toBe(true);
    const mailQuery = new URLSearchParams(payload.mailtoHref.slice('mailto:?'.length));
    expect(mailQuery.get('subject')).toBe('3DAnywhere — Alpha Bracket (STL)');
    expect(mailQuery.get('body')).toContain('https://3danywhere.vercel.app');

    const camPayload = buildShareSheetPayload({
      projectName: 'Fixture',
      itemLabel: 'fixture-cam.nc',
      href: 'https://3danywhere.vercel.app/',
    });
    expect(camPayload.itemLabel).toBe('fixture-cam.nc');
    expect(camPayload.subject).toBe('3DAnywhere — Fixture (NC)');

    const laserPayload = buildShareSheetPayload({
      projectName: 'Sign',
      itemLabel: 'sign-laser.gcode',
      href: 'https://3danywhere.vercel.app/',
    });
    expect(laserPayload.itemLabel).toBe('sign-laser.gcode');
    expect(laserPayload.subject).toBe('3DAnywhere — Sign (G-code)');
  });

  it('renders Google Drive, Download, Messages, Email, Copy, and More when Web Share is present and calls handlers', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.resolve()),
    });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const onGoogleDrive = vi.fn();
    const onDownload = vi.fn();
    const onCopied = vi.fn();
    const onMore = vi.fn();
    const onClose = vi.fn();
    const el = renderDialog({
      fileShareSupported: true,
      onGoogleDrive,
      onDownload,
      onCopied,
      onMore,
      onClose,
    });

    expect(findByTestId(el, 'share-sheet-dialog')).not.toBeNull();
    expect(findByTestId(el, 'share-sheet-item')?.textContent).toBe('Alpha Bracket.3da');

    const driveBtn = findByTestId(el, 'share-sheet-drive') as HTMLButtonElement;
    const downloadBtn = findByTestId(el, 'share-sheet-download') as HTMLButtonElement;
    const messages = findByTestId(el, 'share-sheet-messages') as HTMLAnchorElement;
    const email = findByTestId(el, 'share-sheet-email') as HTMLAnchorElement;
    const copyBtn = findByTestId(el, 'share-sheet-copy') as HTMLButtonElement;
    const moreBtn = findByTestId(el, 'share-sheet-more') as HTMLButtonElement;
    expect(driveBtn.textContent).toContain('Google Drive');
    expect(downloadBtn.textContent).toContain('Download');
    expect(messages.getAttribute('href')?.startsWith('sms:?body=')).toBe(true);
    expect(email.getAttribute('href')?.startsWith('mailto:?subject=')).toBe(true);
    expect(messages.textContent).toContain('Messages');
    expect(email.textContent).toContain('Email');
    expect(copyBtn.textContent).toContain('Copy');
    expect(moreBtn.textContent).toContain('More');
    expect(findByTestId(el, 'share-sheet-hint')?.textContent).toContain('Save to Drive');

    act(() => {
      driveBtn.click();
    });
    expect(onGoogleDrive).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      downloadBtn.click();
    });
    expect(onDownload).toHaveBeenCalledTimes(1);

    await act(async () => {
      copyBtn.click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith('https://3danywhere.vercel.app');
    expect(onCopied).toHaveBeenCalledWith('https://3danywhere.vercel.app');
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => {
      moreBtn.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('hides More when Web Share API is missing, shows desktop Drive hint, and reports copy error cleanly', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) },
    });

    const onCopied = vi.fn();
    const onCopyError = vi.fn();
    const onClose = vi.fn();
    const el = renderDialog({
      fileShareSupported: false,
      onGoogleDrive: vi.fn(),
      onDownload: vi.fn(),
      onCopied,
      onCopyError,
      onClose,
    });

    expect(findByTestId(el, 'share-sheet-more')).toBeNull();
    expect(findByTestId(el, 'share-sheet-drive')).not.toBeNull();
    expect(findByTestId(el, 'share-sheet-download')).not.toBeNull();
    expect(findByTestId(el, 'share-sheet-hint')?.textContent).toContain('new tab');
    const copyBtn = findByTestId(el, 'share-sheet-copy') as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
      await Promise.resolve();
    });
    expect(onCopyError).toHaveBeenCalledTimes(1);
    expect(onCopied).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape key and backdrop click', () => {
    const onClose = vi.fn();
    const el = renderDialog({ onClose, hasWebShare: true });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = el.firstElementChild as HTMLElement;
    act(() => {
      backdrop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
