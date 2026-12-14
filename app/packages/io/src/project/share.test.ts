// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatShareExportToast, shareExportFile } from './share';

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
});
