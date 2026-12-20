// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatShareExportToast,
  isChromiumWebSharePermittedFile,
  isFileShareSupported,
  shareExportFile,
  shareOrDownloadFile,
} from './share';

const CHROMIUM_ALLOWED_MIMES: Record<string, string> = {
  '.txt': 'text/plain',
  '.text': 'text/plain',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function isAllowlistedByChromium(file: File): boolean {
  const lower = file.name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return CHROMIUM_ALLOWED_MIMES[lower.slice(dot)] === file.type;
}

/**
 * Mirrors real Chromium / Android Chrome behavior:
 * - `navigator.canShare({ files })` returns `true` for ANY non-empty file (even `.stl`/`.3da`).
 * - `navigator.share({ files })` enforces the allowlist AND consumes transient user activation
 *   on the first call (even if rejected), so a second share in the same tap fails with
 *   `NotAllowedError: Must be handling a user gesture`.
 */
function createRealisticChromiumShareMock(mode: 'allow' | 'abort' | 'permission-denied' = 'allow') {
  let activationConsumed = false;
  const canShare = vi.fn((data?: ShareData): boolean => {
    return Array.isArray(data?.files) && data.files.length > 0;
  });
  const share = vi.fn<(data?: ShareData) => Promise<void>>((data?: ShareData) => {
    if (activationConsumed) {
      return Promise.reject(new DOMException('Must be handling a user gesture', 'NotAllowedError'));
    }
    activationConsumed = true;
    if (mode === 'abort') {
      return Promise.reject(new DOMException('Share canceled', 'AbortError'));
    }
    if (mode === 'permission-denied') {
      return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    }
    const files = data?.files ?? [];
    if (!files.every(isAllowlistedByChromium)) {
      return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    }
    return Promise.resolve();
  });
  return {
    canShare,
    share,
    resetTap: () => {
      activationConsumed = false;
    },
  };
}

describe('shareExportFile & formatShareExportToast', () => {
  const originalCanShare = Object.getOwnPropertyDescriptor(Navigator.prototype, 'canShare');
  const originalShare = Object.getOwnPropertyDescriptor(Navigator.prototype, 'share');

  afterEach(() => {
    if (originalCanShare) Object.defineProperty(Navigator.prototype, 'canShare', originalCanShare);
    else Reflect.deleteProperty(navigator, 'canShare');
    if (originalShare) Object.defineProperty(Navigator.prototype, 'share', originalShare);
    else Reflect.deleteProperty(navigator, 'share');
    vi.restoreAllMocks();
  });

  it('classifies Chromium allowlisted extensions and MIME types accurately', () => {
    expect(
      isChromiumWebSharePermittedFile(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' })),
    ).toBe(true);
    expect(
      isChromiumWebSharePermittedFile(
        new File(['hi'], 'a.txt', { type: 'text/plain;charset=utf-8' }),
      ),
    ).toBe(true);
    expect(
      isChromiumWebSharePermittedFile(
        new File([new Uint8Array([1])], 'a.stl', { type: 'model/stl' }),
      ),
    ).toBe(false);
    expect(
      isChromiumWebSharePermittedFile(
        new File([new Uint8Array([1])], 'a.3da', { type: 'application/zip' }),
      ),
    ).toBe(false);
    expect(
      isChromiumWebSharePermittedFile(new File(['G0 X0'], 'part.nc', { type: 'text/plain' })),
    ).toBe(false);
    expect(
      isChromiumWebSharePermittedFile(new File(['<svg/>'], 'a.svg', { type: 'text/plain' })),
    ).toBe(false);
  });

  it('keeps permitted SVG files as .svg (image/svg+xml) without adding url', async () => {
    const mock = createRealisticChromiumShareMock('allow');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const file = new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' });
    const result = await shareExportFile(file);

    expect(result).toBe('shared');
    expect(mock.canShare).toHaveBeenCalledWith({ files: [file] });
    expect(mock.share).toHaveBeenCalledTimes(1);
    expect(mock.share).toHaveBeenCalledWith({
      files: [file],
      title: 'sketch.svg',
      text: 'Exported from 3DAnywhere',
    });
    expect(mock.share.mock.calls[0]?.[0]).not.toHaveProperty('url');
    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('sketch.svg', result)).toBe('Shared sketch.svg');
  });

  it('wraps disallowed CAD/archive/G-code files as .txt on the first and only share call even when canShare returns true', async () => {
    const mock = createRealisticChromiumShareMock('allow');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const cases: readonly { readonly name: string; readonly type: string }[] = [
      { name: 'bracket.stl', type: 'model/stl' },
      { name: 'bracket.3mf', type: 'model/3mf' },
      { name: 'bracket.step', type: 'model/step' },
      { name: 'bracket.obj', type: 'model/obj' },
      { name: 'bracket.glb', type: 'model/gltf-binary' },
      { name: 'project.3da', type: 'application/zip' },
      { name: 'part-cam.nc', type: 'text/plain' },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i];
      if (!c) continue;
      mock.resetTap();
      const rawBytes = new Uint8Array([i + 1, 2, 3, 4, 5]);
      const file = new File([rawBytes], c.name, { type: c.type });
      const result = await shareExportFile(file);

      expect(result).toBe('shared-txt');
      expect(mock.share).toHaveBeenCalledTimes(i + 1);
      const payload = mock.share.mock.calls[i]?.[0];
      expect(payload).not.toHaveProperty('url');
      const sharedFile = payload?.files?.[0];
      if (!sharedFile) throw new Error(`Expected .txt fallback File for ${c.name}`);
      expect(sharedFile.name).toBe(`${c.name}.txt`);
      expect(sharedFile.name.toLowerCase()).not.toMatch(/\.zip$/);
      expect(sharedFile.type).toBe('text/plain');
      expect(new Uint8Array(await sharedFile.arrayBuffer())).toEqual(rawBytes);
    }

    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('bracket.stl', 'shared-txt', true)).toBe(
      'Shared bracket.stl as .txt (laid flat) — rename after saving if needed',
    );
  });

  it('uses a prewrappedTxtFile directly without rebuilding when provided', async () => {
    const mock = createRealisticChromiumShareMock('allow');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });

    const raw = new File([new Uint8Array([9, 8, 7])], 'hook.stl', { type: 'model/stl' });
    const prewrapped = new File([new Uint8Array([9, 8, 7])], 'hook.stl.txt', {
      type: 'text/plain',
    });
    const result = await shareExportFile(raw, { prewrappedTxtFile: prewrapped });

    expect(result).toBe('shared-txt');
    expect(mock.share).toHaveBeenCalledTimes(1);
    expect(mock.share.mock.calls[0]?.[0]?.files?.[0]).toBe(prewrapped);
  });

  it('returns aborted silently without fallback download when user cancels share sheet', async () => {
    const mock = createRealisticChromiumShareMock('abort');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const svg = new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' });
    expect(await shareExportFile(svg)).toBe('aborted');
    mock.resetTap();
    const stl = new File([new Uint8Array([1, 2])], 'bracket.stl', { type: 'model/stl' });
    expect(await shareExportFile(stl)).toBe('aborted');

    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('sketch.svg', 'aborted')).toBeNull();
  });

  it('returns unavailable without downloading when canShare rejects even .txt', async () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fallback');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([9, 8])], 'part.3mf', { type: 'model/3mf' });
    const result = await shareExportFile(file);

    expect(result).toBe('unavailable');
    expect(createSpy).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('part.3mf', result, true)).toBe(
      'Could not open the device share sheet — use Google Drive or Download',
    );
  });

  it('calls navigator.share only once (never retries after await) on NotAllowedError and returns unavailable without downloading', async () => {
    const mock = createRealisticChromiumShareMock('permission-denied');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:denied');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([1, 2])], 'bracket.stl', { type: 'model/stl' });
    const result = await shareExportFile(file);

    expect(result).toBe('unavailable');
    expect(mock.share).toHaveBeenCalledTimes(1);
    expect(mock.share.mock.calls[0]?.[0]?.files?.[0]?.name).toBe('bracket.stl.txt');
    expect(createSpy).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    const toast = formatShareExportToast('bracket.stl', result, true);
    expect(toast).toBe('Could not open the device share sheet — use Google Drive or Download');
    expect(toast?.toLowerCase()).not.toContain('permission denied');
  });

  it('returns unavailable without downloading when navigator.canShare throws', async () => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => {
        throw new TypeError('Unsupported share payload');
      },
    });
    const share = vi.fn();
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:throw');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([4, 5])], 'part.3da', { type: 'application/zip' });
    const result = await shareExportFile(file);

    expect(result).toBe('unavailable');
    expect(share).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('maps shared-txt to share and unavailable to explicit download in shareOrDownloadFile', async () => {
    const mock = createRealisticChromiumShareMock('allow');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mock.share });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:dl');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([7, 8])], 'bracket.obj', { type: 'model/obj' });
    expect(await shareOrDownloadFile(file)).toBe('share');
    expect(clickSpy).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    expect(await shareOrDownloadFile(file)).toBe('download');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('detects file Share support using text/plain probe (never application/zip)', () => {
    expect(isFileShareSupported({} as Navigator)).toBe(false);
    expect(
      isFileShareSupported({
        share: () => Promise.resolve(),
        canShare: () => false,
      } as unknown as Navigator),
    ).toBe(false);
    expect(
      isFileShareSupported({
        share: () => Promise.resolve(),
        canShare: (d?: ShareData) => d?.files?.[0]?.type === 'application/zip',
      } as unknown as Navigator),
    ).toBe(false);
    expect(
      isFileShareSupported({
        share: () => Promise.resolve(),
        canShare: (d?: ShareData) => d?.files?.[0]?.type === 'text/plain',
      } as unknown as Navigator),
    ).toBe(true);
  });
});
