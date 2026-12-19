// @vitest-environment jsdom
import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatShareExportToast,
  isFileShareSupported,
  shareExportFile,
  shareOrDownloadFile,
} from './share';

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

  it('calls navigator.canShare and navigator.share with File, title, and text when supported', async () => {
    const canShare = vi.fn(() => true);
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const file = new File([new Uint8Array([1, 2, 3])], 'bracket.stl', { type: 'model/stl' });
    const result = await shareExportFile(file);

    expect(result).toBe('shared');
    expect(canShare).toHaveBeenCalledWith({ files: [file] });
    expect(share).toHaveBeenCalledWith({
      files: [file],
      title: 'bracket.stl',
      text: 'Exported from 3DAnywhere',
    });
    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('bracket.stl', result, true)).toBe(
      'Shared bracket.stl (laid flat)',
    );
  });

  it('returns aborted silently without fallback download when user cancels share sheet', async () => {
    const abortErr = new DOMException('Share canceled', 'AbortError');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(abortErr)),
    });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const file = new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' });
    const result = await shareExportFile(file);

    expect(result).toBe('aborted');
    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('sketch.svg', result)).toBeNull();
  });

  it('falls back to browser download with unsupported toast when canShare is false or absent', async () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fallback');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([9, 8])], 'part.3mf', { type: 'model/3mf' });
    const result = await shareExportFile(file);

    expect(result).toBe('fallback-download');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(formatShareExportToast('part.3mf', result, true)).toBe(
      'Share unsupported — downloaded part.3mf (laid flat)',
    );
  });

  it('falls back to browser download without throwing when navigator.share rejects with Permission denied', async () => {
    const deniedErr = new DOMException('Permission denied', 'NotAllowedError');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(deniedErr)),
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:denied');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([1, 2])], 'bracket.stl', { type: 'model/stl' });
    const result = await shareExportFile(file);

    expect(result).toBe('fallback-download');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const toast = formatShareExportToast('bracket.stl', result, true);
    expect(toast).toBe('Share unsupported — downloaded bracket.stl (laid flat)');
    expect(toast?.toLowerCase()).not.toContain('permission denied');
  });

  it('falls back to browser download when navigator.canShare throws', async () => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => {
        throw new TypeError('Unsupported share payload');
      },
    });
    const share = vi.fn();
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:throw');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([4, 5])], 'part.3da', { type: 'application/zip' });
    const result = await shareExportFile(file);

    expect(result).toBe('fallback-download');
    expect(share).not.toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('wraps raw CAD files in .zip when canShare rejects the raw extension and accepts application/zip', async () => {
    const canShare = vi.fn<(data?: ShareData) => boolean>(
      (data?: ShareData) => data?.files?.[0]?.type === 'application/zip',
    );
    const share = vi.fn<(data?: ShareData) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const rawBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const file = new File([rawBytes], 'bracket.stl', { type: 'model/stl' });
    const result = await shareExportFile(file);

    expect(result).toBe('shared-zip');
    expect(createSpy).not.toHaveBeenCalled();
    expect(canShare).toHaveBeenCalledTimes(2);
    const sharedFile = share.mock.calls[0]?.[0]?.files?.[0];
    if (!sharedFile) throw new Error('Expected zipped File');
    expect(sharedFile.name).toBe('bracket.stl.zip');
    expect(sharedFile.type).toBe('application/zip');
    const unzipped = unzipSync(new Uint8Array(await sharedFile.arrayBuffer()));
    expect(unzipped['bracket.stl']).toEqual(rawBytes);
    expect(formatShareExportToast('bracket.stl', result, true)).toBe(
      'Wrapped bracket.stl as .zip for Share (laid flat)',
    );
  });

  it('returns aborted silently on .zip cancel and falls back to download when .zip is also rejected', async () => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: ShareData) => data?.files?.[0]?.type === 'application/zip',
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(new DOMException('Canceled', 'AbortError'))),
    });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:zip');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([7, 8])], 'bracket.obj', { type: 'model/obj' });
    expect(await shareExportFile(file)).toBe('aborted');
    expect(createSpy).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => false,
    });
    expect(await shareOrDownloadFile(file)).toBe('download');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('detects file Share support cleanly via isFileShareSupported', () => {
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
    ).toBe(true);
  });
});
