/** Downloads a file, or shares it via the Web Share API with .txt allowlist fallback. */

export type ShareOrDownloadResult = 'share' | 'download';

export type ShareExportResult = 'shared' | 'shared-txt' | 'aborted' | 'unavailable';

const CHROMIUM_WEB_SHARE_ALLOWLIST: Readonly<Record<string, readonly string[]>> = {
  '.txt': ['text/plain'],
  '.text': ['text/plain'],
  '.csv': ['text/csv'],
  '.pdf': ['application/pdf'],
  '.svg': ['image/svg+xml'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.gif': ['image/gif'],
};

/**
 * Returns true only when both the file extension and normalized MIME type are on
 * Chromium's Web Share permitted file list. `navigator.canShare` does not enforce
 * this allowlist on Android Chrome, so callers decide before calling `navigator.share`.
 */
export function isChromiumWebSharePermittedFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const dot = lowerName.lastIndexOf('.');
  if (dot < 0) return false;
  const ext = lowerName.slice(dot);
  const allowedMimes = CHROMIUM_WEB_SHARE_ALLOWLIST[ext];
  if (!allowedMimes) return false;
  const baseMime = (file.type.split(';')[0] ?? '').trim().toLowerCase();
  return allowedMimes.includes(baseMime);
}

type ShareNavigator = Navigator & {
  readonly canShare?: ((data: ShareData) => boolean) | undefined;
  readonly share?: ((data: ShareData) => Promise<void>) | undefined;
};

/** Returns true when an error represents user cancellation of a share sheet or file picker. */
export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException) return error.name === 'AbortError';
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return (error as { readonly name?: unknown }).name === 'AbortError';
  }
  return false;
}

/**
 * Returns true when the browser exposes `navigator.share` + `navigator.canShare`
 * and accepts a `.txt` (`text/plain`) test file payload (matching Android Chrome's allowlist).
 */
export function isFileShareSupported(nav?: Navigator | null): boolean {
  const candidate = (nav ?? (typeof navigator !== 'undefined' ? navigator : undefined)) as
    ShareNavigator | undefined;
  if (
    !candidate ||
    typeof candidate.share !== 'function' ||
    typeof candidate.canShare !== 'function'
  ) {
    return false;
  }
  try {
    const probeTxt = new File(['probe'], 'probe.txt', { type: 'text/plain' });
    return candidate.canShare({ files: [probeTxt] });
  } catch {
    return false;
  }
}

/**
 * Synchronously wraps an export file's unchanged bytes as `ORIGINAL_FILENAME.txt`
 * (`text/plain`) so Android Chrome's Web Share allowlist accepts it without losing
 * the user tap gesture.
 */
export function wrapFileAsTextPlain(file: File): File {
  const name = file.name.toLowerCase().endsWith('.txt') ? file.name : `${file.name}.txt`;
  return new File([file], name, { type: 'text/plain', lastModified: file.lastModified });
}

/** Triggers a browser download for the given file. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

function tryCanShareFile(nav: ShareNavigator, file: File): boolean {
  if (typeof nav.canShare !== 'function') return false;
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

async function tryShareFile(
  nav: ShareNavigator,
  file: File,
  title: string,
  text: string,
): Promise<'ok' | 'aborted' | 'error'> {
  if (typeof nav.share !== 'function') return 'error';
  try {
    await nav.share({ files: [file], title, text });
    return 'ok';
  } catch (error) {
    return isAbortError(error) ? 'aborted' : 'error';
  }
}

/**
 * Shares `file` using `navigator.share` (always passing `files`, never `url`).
 * Decides against `CHROMIUM_WEB_SHARE_ALLOWLIST` before calling `navigator.share`
 * because Chromium's `canShare` returns `true` for disallowed CAD/archive types while
 * `navigator.share` rejects them and consumes the tap gesture. Non-permitted files are
 * wrapped synchronously as `ORIGINAL_FILENAME.txt` (`text/plain`) and shared on the
 * first and only `navigator.share` call of the tap — never retrying after an await.
 */
export async function shareExportFile(
  file: File,
  options?: {
    readonly title?: string | undefined;
    readonly text?: string | undefined;
    readonly prewrappedTxtFile?: File | undefined;
  },
): Promise<ShareExportResult> {
  const nav = navigator as ShareNavigator;
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return 'unavailable';
  }
  const permitted = isChromiumWebSharePermittedFile(file);
  const payloadFile = permitted ? file : (options?.prewrappedTxtFile ?? wrapFileAsTextPlain(file));
  const wrapped = !permitted;
  if (!tryCanShareFile(nav, payloadFile)) {
    return 'unavailable';
  }
  const defaultText = wrapped
    ? `Exported from 3DAnywhere (${file.name} shared as .txt)`
    : 'Exported from 3DAnywhere';
  const status = await tryShareFile(
    nav,
    payloadFile,
    options?.title ?? payloadFile.name,
    options?.text ?? defaultText,
  );
  if (status === 'ok') return wrapped ? 'shared-txt' : 'shared';
  if (status === 'aborted') return 'aborted';
  return 'unavailable';
}

/** Formats the non-blocking toast copy for a Share attempt (`null` on user cancel). */
export function formatShareExportToast(
  fileName: string,
  result: ShareExportResult,
  laidFlat = false,
): string | null {
  if (result === 'aborted') return null;
  const suffix = laidFlat ? ' (laid flat)' : '';
  if (result === 'shared') {
    return `Shared ${fileName}${suffix}`;
  }
  if (result === 'shared-txt') {
    return `Shared ${fileName} as .txt${suffix} — rename after saving if needed`;
  }
  return 'Could not open the device share sheet — use Google Drive or Download';
}

/** Shares a file when possible, otherwise explicitly falls back to a download. */
export async function shareOrDownloadFile(file: File): Promise<ShareOrDownloadResult> {
  const result = await shareExportFile(file);
  if (result === 'unavailable') {
    downloadFile(file);
    return 'download';
  }
  return 'share';
}
