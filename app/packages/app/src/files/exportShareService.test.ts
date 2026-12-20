// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SHARE_SHEET_UNAVAILABLE_MSG,
  closeCustomShareSheet,
  getCustomShareSheet,
  openCustomShareSheet,
  prepareCustomShareFile,
  runUnifiedShareDownload,
  runUnifiedShareDrive,
  runUnifiedShareMore,
  subscribeCustomShareSheet,
} from './exportShareService';

function createChromiumShareMock(options?: {
  readonly failMode?: 'none' | 'abort' | 'permission-denied';
}) {
  const failMode = options?.failMode ?? 'none';
  let tapConsumed = false;
  const calls: Array<{
    readonly files: readonly File[];
    readonly title?: string | undefined;
    readonly text?: string | undefined;
    readonly url?: string | undefined;
  }> = [];
  const allowed: Record<string, string> = {
    '.txt': 'text/plain',
    '.text': 'text/plain',
    '.svg': 'image/svg+xml',
  };
  const canShare = vi.fn((data?: ShareData): boolean => {
    const files = data?.files;
    return Array.isArray(files) && files.length > 0;
  });
  const share = vi.fn((data?: ShareData): Promise<void> => {
    const files = data?.files ?? [];
    calls.push({
      files,
      title: data?.title,
      text: data?.text,
      url: data?.url,
    });
    if (tapConsumed) {
      return Promise.reject(new DOMException('Must be handling a user gesture', 'NotAllowedError'));
    }
    tapConsumed = true;
    if (failMode === 'abort') {
      return Promise.reject(new DOMException('Share cancelled', 'AbortError'));
    }
    if (failMode === 'permission-denied') {
      return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    }
    for (const file of files) {
      const dot = file.name.lastIndexOf('.');
      const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
      if (allowed[ext] !== file.type) {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
    }
    return Promise.resolve();
  });
  return { calls, canShare, share, resetTap: () => (tapConsumed = false) };
}

describe('exportShareService', () => {
  const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalOpenDesc = Object.getOwnPropertyDescriptor(window, 'open');
  const originalCreateObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevokeObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  let downloadedFiles: string[] = [];
  let openedUrls: string[] = [];

  beforeEach(() => {
    downloadedFiles = [];
    openedUrls = [];
    closeCustomShareSheet();
    Object.defineProperty(window, 'open', {
      configurable: true,
      writable: true,
      value: vi.fn((url?: string | URL) => {
        openedUrls.push(String(url ?? ''));
        return null;
      }),
    });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFiles.push(this.download);
    });
  });

  afterEach(() => {
    closeCustomShareSheet();
    vi.restoreAllMocks();
    const restoreProp = (
      target: object,
      key: string,
      desc: PropertyDescriptor | undefined,
    ): void => {
      if (desc) Object.defineProperty(target, key, desc);
      else Reflect.deleteProperty(target, key);
    };
    restoreProp(window, 'open', originalOpenDesc);
    restoreProp(URL, 'createObjectURL', originalCreateObjectUrlDesc);
    restoreProp(URL, 'revokeObjectURL', originalRevokeObjectUrlDesc);
    restoreProp(navigator, 'canShare', originalCanShare);
    restoreProp(navigator, 'share', originalShare);
  });

  it('pre-wraps non-allowlisted machine/CAM files as .txt and keeps .svg unwrapped', () => {
    for (const [name, type] of [
      ['part-cam.nc', 'text/plain;charset=utf-8'],
      ['sketch-laser.gcode', 'text/plain;charset=utf-8'],
      ['profile.dxf', 'text/plain;charset=utf-8'],
      ['cut.hpgl', 'text/plain;charset=utf-8'],
    ] as const) {
      const prepared = prepareCustomShareFile({
        file: new File(['G0 X0 Y0'], name, { type }),
        projectName: 'Bracket',
      });
      expect(prepared.itemLabel).toBe(name);
      expect(prepared.txtFile?.name).toBe(`${name}.txt`);
      expect(prepared.txtFile?.type).toBe('text/plain');
    }

    const svgPrepared = prepareCustomShareFile({
      file: new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' }),
      projectName: 'Sketch',
    });
    expect(svgPrepared.txtFile).toBeNull();
    expect(svgPrepared.itemLabel).toBe('sketch.svg');
  });

  it('manages custom Share sheet store subscriptions cleanly', () => {
    const listener = vi.fn();
    const unsub = subscribeCustomShareSheet(listener);
    const entry = prepareCustomShareFile({
      file: new File(['G0'], 'part-cam.nc', { type: 'text/plain' }),
      projectName: 'Part',
    });
    openCustomShareSheet(entry);
    expect(getCustomShareSheet()).toBe(entry);
    expect(listener).toHaveBeenCalledTimes(1);

    closeCustomShareSheet();
    expect(getCustomShareSheet()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    openCustomShareSheet(entry);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('Google Drive shares .nc.txt once on Chromium allowlist and falls back to save + Drive tab on NotAllowedError', async () => {
    const okMock = createChromiumShareMock();
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: okMock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: okMock.share });

    const entry = prepareCustomShareFile({
      file: new File(['G0 X0'], 'part-cam.nc', { type: 'text/plain;charset=utf-8' }),
      projectName: 'Part',
    });
    const showToast = vi.fn();
    const onClose = vi.fn();

    runUnifiedShareDrive(entry, showToast, onClose);
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    expect(okMock.calls).toHaveLength(1);
    expect(okMock.calls[0]?.files[0]?.name).toBe('part-cam.nc.txt');
    expect(okMock.calls[0]?.files[0]?.type).toBe('text/plain');
    expect(okMock.calls[0]?.url).toBeUndefined();
    expect(downloadedFiles).toEqual([]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('as .txt'));

    // NotAllowedError falls back to save + Google Drive tab with no circular toast
    const deniedMock = createChromiumShareMock({ failMode: 'permission-denied' });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: deniedMock.canShare,
    });
    Object.defineProperty(navigator, 'share', { configurable: true, value: deniedMock.share });
    showToast.mockClear();
    onClose.mockClear();

    runUnifiedShareDrive(entry, showToast, onClose);
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    expect(deniedMock.calls).toHaveLength(1);
    expect(downloadedFiles).toEqual(['part-cam.nc']);
    expect(openedUrls).toEqual(['https://drive.google.com/drive/my-drive']);
    expect(showToast).toHaveBeenCalledWith('Saved part-cam.nc — upload it in Google Drive');
  });

  it('Google Drive saves locally and opens Drive tab on desktop without Web Share', () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });

    const entry = prepareCustomShareFile({
      file: new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' }),
      projectName: 'Sketch',
    });
    const showToast = vi.fn();
    const onClose = vi.fn();

    runUnifiedShareDrive(entry, showToast, onClose);
    expect(downloadedFiles).toEqual(['sketch.svg']);
    expect(openedUrls).toEqual(['https://drive.google.com/drive/my-drive']);
    expect(showToast).toHaveBeenCalledWith('Saved sketch.svg — upload it in Google Drive');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('More shares .txt once, stays quiet on AbortError, warns without downloading on NotAllowedError', async () => {
    const abortMock = createChromiumShareMock({ failMode: 'abort' });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: abortMock.canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: abortMock.share });

    const entry = prepareCustomShareFile({
      file: new File(['G0 X0'], 'laser.gcode', { type: 'text/plain;charset=utf-8' }),
      projectName: 'Laser',
    });
    const showToast = vi.fn();
    const onClose = vi.fn();

    runUnifiedShareMore(entry, showToast, onClose);
    await vi.waitFor(() => {
      expect(abortMock.calls).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(abortMock.calls[0]?.files[0]?.name).toBe('laser.gcode.txt');
    expect(showToast).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(downloadedFiles).toEqual([]);

    const deniedMock = createChromiumShareMock({ failMode: 'permission-denied' });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: deniedMock.canShare,
    });
    Object.defineProperty(navigator, 'share', { configurable: true, value: deniedMock.share });

    runUnifiedShareMore(entry, showToast, onClose);
    await vi.waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
    });
    expect(deniedMock.calls).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(downloadedFiles).toEqual([]);
  });

  it('Download saves the raw file directly and closes the sheet', () => {
    const onAfterExport = vi.fn();
    const entry = prepareCustomShareFile({
      file: new File(['G0 X0'], 'part-cam.nc', { type: 'text/plain;charset=utf-8' }),
      projectName: 'Part',
      onAfterExport,
    });
    const showToast = vi.fn();
    const onClose = vi.fn();

    runUnifiedShareDownload(entry, showToast, onClose);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(downloadedFiles).toEqual(['part-cam.nc']);
    expect(onAfterExport).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Exported part-cam.nc');
  });
});
