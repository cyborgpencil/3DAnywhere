/** Downloads a file, or shares it via the Web Share API with .txt allowlist fallback. */

export type ShareOrDownloadResult = 'share' | 'download';

export type ShareExportResult = 'shared' | 'shared-txt' | 'aborted' | 'fallback-download';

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

function isTextPlainFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.txt') && file.type === 'text/plain';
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
 * Shares `file` using `navigator.canShare({ files: [file] })` + `navigator.share`
 * (always passing `files`, never `url`). When an export's extension or MIME type is
 * rejected by Android Chrome's allowlist (e.g. `.stl`, `.3mf`, `.step`, `.obj`, `.glb`,
 * `.3da`, `.nc`, `.zip`), synchronously wraps the unchanged bytes as
 * `ORIGINAL_FILENAME.txt` (`text/plain`) so the Android share sheet opens with Save to Drive.
 * Silently handles `AbortError` and falls back to browser download when sharing is
 * unavailable or rejected.
 */
export async function shareExportFile(
  file: File,
  options?: {
    readonly title?: string | undefined;
    readonly text?: string | undefined;
  },
): Promise<ShareExportResult> {
  const nav = navigator as ShareNavigator;
  const isTxt = isTextPlainFile(file);

  if (tryCanShareFile(nav, file) && typeof nav.share === 'function') {
    const rawStatus = await tryShareFile(
      nav,
      file,
      options?.title ?? file.name,
      options?.text ?? 'Exported from 3DAnywhere',
    );
    if (rawStatus === 'ok') return 'shared';
    if (rawStatus === 'aborted') return 'aborted';
    if (!isTxt) {
      const txtFile = wrapFileAsTextPlain(file);
      if (tryCanShareFile(nav, txtFile)) {
        const txtStatus = await tryShareFile(
          nav,
          txtFile,
          options?.title ?? txtFile.name,
          options?.text ?? `Exported from 3DAnywhere (${file.name} shared as .txt)`,
        );
        if (txtStatus === 'ok') return 'shared-txt';
        if (txtStatus === 'aborted') return 'aborted';
      }
    }
    downloadFile(file);
    return 'fallback-download';
  }

  if (typeof nav.canShare === 'function' && typeof nav.share === 'function' && !isTxt) {
    const txtFile = wrapFileAsTextPlain(file);
    if (tryCanShareFile(nav, txtFile)) {
      const txtStatus = await tryShareFile(
        nav,
        txtFile,
        options?.title ?? txtFile.name,
        options?.text ?? `Exported from 3DAnywhere (${file.name} shared as .txt)`,
      );
      if (txtStatus === 'ok') return 'shared-txt';
      if (txtStatus === 'aborted') return 'aborted';
      downloadFile(file);
      return 'fallback-download';
    }
  }

  downloadFile(file);
  return 'fallback-download';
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
  return `Share unsupported — downloaded ${fileName}${suffix}`;
}

/** Shares a file when possible, otherwise falls back to a download. */
export async function shareOrDownloadFile(file: File): Promise<ShareOrDownloadResult> {
  const result = await shareExportFile(file);
  return result === 'shared' || result === 'shared-txt' || result === 'aborted'
    ? 'share'
    : 'download';
}
