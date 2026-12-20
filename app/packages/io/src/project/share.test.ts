// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatShareExportToast,
  isFileShareSupported,
  shareExportFile,
  shareOrDownloadFile,
} from './share';

/**
 * Mirrors Android Chrome's Web Share permitted file list: accepts common text/csv/pdf/svg/media
 * types while rejecting `.zip`, `application/zip`, and CAD extensions (`.stl`, `.3mf`, `.step`,
 * `.obj`, `.glb`, `.3da`, `.nc`, `.gcode`, `.dxf`, `.plt`).
 */
function chromiumCanShare(data?: ShareData): boolean {
  const files = data?.files;
  if (!Array.isArray(files) || files.length === 0) return false;
  const allowed: Record<string, string> = {
    '.txt': 'text/plain',
    '.text': 'text/plain',
    '.csv': 'text/csv',
    '.pdf': 'application/pdf',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
  };
  return files.every((f) => {
    const lower = f.name.toLowerCase();
    const dot = lower.lastIndexOf('.');
    if (dot < 0) return false;
    const ext = lower.slice(dot);
    return allowed[ext] === f.type;
  });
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

  it('keeps permitted SVG files as .svg (image/svg+xml) without adding url', async () => {
    const canShare = vi.fn(chromiumCanShare);
    const share = vi.fn<(data?: ShareData) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const file = new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' });
    const result = await shareExportFile(file);

    expect(result).toBe('shared');
    expect(canShare).toHaveBeenCalledWith({ files: [file] });
    expect(share).toHaveBeenCalledWith({
      files: [file],
      title: 'sketch.svg',
      text: 'Exported from 3DAnywhere',
    });
    expect(share.mock.calls[0]?.[0]).not.toHaveProperty('url');
    expect(createSpy).not.toHaveBeenCalled();
    expect(formatShareExportToast('sketch.svg', result)).toBe('Shared sketch.svg');
  });

  it('shares rejected CAD, archive, and G-code files as ORIGINAL_FILENAME.txt (text/plain) with unchanged bytes', async () => {
    const canShare = vi.fn(chromiumCanShare);
    const share = vi.fn<(data?: ShareData) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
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
      const rawBytes = new Uint8Array([i + 1, 2, 3, 4, 5]);
      const file = new File([rawBytes], c.name, { type: c.type });
      const result = await shareExportFile(file);

      expect(result).toBe('shared-txt');
      const payload = share.mock.calls[i]?.[0];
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

  it('returns aborted silently without fallback download when user cancels share sheet', async () => {
    const abortErr = new DOMException('Share canceled', 'AbortError');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: chromiumCanShare });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(abortErr)),
    });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');

    const svg = new File(['<svg/>'], 'sketch.svg', { type: 'image/svg+xml' });
    expect(await shareExportFile(svg)).toBe('aborted');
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
      'Native file share unavailable — choose Google Drive or Download',
    );
  });

  it('retries as .txt when navigator.share rejects raw file, then returns unavailable without downloading if .txt also fails', async () => {
    const deniedErr = new DOMException('Permission denied', 'NotAllowedError');
    const share = vi.fn<(data?: ShareData) => Promise<void>>(() => Promise.reject(deniedErr));
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:denied');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const file = new File([new Uint8Array([1, 2])], 'bracket.stl', { type: 'model/stl' });
    const result = await shareExportFile(file);

    expect(result).toBe('unavailable');
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1]?.[0]?.files?.[0]?.name).toBe('bracket.stl.txt');
    expect(createSpy).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    const toast = formatShareExportToast('bracket.stl', result, true);
    expect(toast).toBe('Native file share unavailable — choose Google Drive or Download');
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
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: chromiumCanShare });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.resolve()),
    });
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
        canShare: chromiumCanShare,
      } as unknown as Navigator),
    ).toBe(true);
  });
});
