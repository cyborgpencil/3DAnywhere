import type { Page } from '@playwright/test';

export type ShareMode =
  'share' | 'chromium-allowlist' | 'abort' | 'unsupported' | 'permission-denied';

export type RecordedShareCall = {
  readonly mode: ShareMode;
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly hasUrl: boolean;
  readonly textSnippet: string;
  readonly stlZSpan: number | null;
  readonly hasZipHeader: boolean;
  readonly glbMagicOk: boolean;
};

type ShareMockState = {
  mode: ShareMode;
  readonly calls: RecordedShareCall[];
};

export async function installShareMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const parseBinaryStlZSpan = (buf: ArrayBuffer): number | null => {
      if (buf.byteLength < 84) return null;
      const view = new DataView(buf);
      const triCount = view.getUint32(80, true);
      if (84 + triCount * 50 > buf.byteLength || triCount === 0) return null;
      let minZ = Number.POSITIVE_INFINITY;
      let maxZ = Number.NEGATIVE_INFINITY;
      for (let t = 0; t < triCount; t += 1) {
        const base = 84 + t * 50;
        for (let v = 0; v < 3; v += 1) {
          const z = view.getFloat32(base + 12 + v * 12 + 8, true);
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
      return maxZ - minZ;
    };

    const state: ShareMockState = { mode: 'share', calls: [] };
    let tapConsumed = false;
    const resetTap = () => {
      tapConsumed = false;
    };
    window.addEventListener('pointerdown', resetTap, true);
    window.addEventListener('click', resetTap, true);
    const openedUrls: Array<{ url: string; target?: string | undefined }> = [];
    window.open = (url?: string | URL, target?: string): Window | null => {
      openedUrls.push({ url: String(url ?? ''), target });
      return null;
    };
    Object.defineProperty(window, '__openedUrls', { value: openedUrls, writable: true });
    Object.defineProperty(window, '__shareMock', { value: state, writable: true });
    const allowed: Record<string, string> = {
      '.txt': 'text/plain',
      '.text': 'text/plain',
      '.csv': 'text/csv',
      '.pdf': 'application/pdf',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
    };
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: ShareData) =>
        state.mode !== 'unsupported' && Array.isArray(data?.files) && data.files.length > 0,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data?: ShareData): Promise<void> => {
        const file = data?.files?.[0];
        if (!file) throw new TypeError('Expected a File in share payload');
        const wasConsumed = tapConsumed;
        tapConsumed = true;
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const lower = file.name.toLowerCase();
        const isStl = lower.endsWith('.stl') || lower.endsWith('.stl.txt');
        const isText = /svg|step|obj/.test(file.type) || /\.(step|obj)\.txt$/.test(lower);
        state.calls.push({
          mode: state.mode,
          name: file.name,
          type: file.type,
          size: file.size,
          hasUrl: Boolean(data.url),
          textSnippet: isText ? new TextDecoder().decode(buf.slice(0, 512)) : '',
          stlZSpan: isStl ? parseBinaryStlZSpan(buf) : null,
          hasZipHeader:
            bytes.byteLength >= 4 &&
            bytes[0] === 0x50 &&
            bytes[1] === 0x4b &&
            bytes[2] === 0x03 &&
            bytes[3] === 0x04,
          glbMagicOk: bytes.byteLength >= 4 && new DataView(buf).getUint32(0, true) === 0x46546c67,
        });
        if (wasConsumed)
          throw new DOMException('Must be handling a user gesture', 'NotAllowedError');
        if (state.mode === 'abort') throw new DOMException('Share canceled', 'AbortError');
        if (state.mode === 'permission-denied')
          throw new DOMException('Permission denied', 'NotAllowedError');
        const dot = lower.lastIndexOf('.');
        if (
          state.mode === 'chromium-allowlist' &&
          (dot < 0 || allowed[lower.slice(dot)] !== file.type)
        ) {
          throw new DOMException('Permission denied', 'NotAllowedError');
        }
      },
    });
  });
}

export async function readShareCalls(page: Page): Promise<readonly RecordedShareCall[]> {
  return page.evaluate(() => {
    const mock = (window as { __shareMock?: ShareMockState }).__shareMock;
    return mock?.calls ?? [];
  });
}

export async function setShareMode(page: Page, mode: ShareMode): Promise<void> {
  await page.evaluate((nextMode) => {
    const mock = (window as { __shareMock?: ShareMockState }).__shareMock;
    if (mock) mock.mode = nextMode;
  }, mode);
}
