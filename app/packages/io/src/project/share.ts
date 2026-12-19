import { zipSync } from 'fflate';

/** Downloads a file, or shares it via the Web Share API with .zip allowlist fallback. */

export type ShareOrDownloadResult = 'share' | 'download';

export type ShareExportResult = 'shared' | 'shared-zip' | 'aborted' | 'fallback-download';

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
 * and accepts at least a `.zip` or `.txt` test file payload.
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
    const probeZip = new File([new Uint8Array([0x50, 0x4b, 0x05, 0x06])], 'probe.zip', {
      type: 'application/zip',
    });
    if (candidate.canShare({ files: [probeZip] })) return true;
  } catch {
    // Ignore probe errors and try text fallback.
  }
  try {
    const probeTxt = new File(['probe'], 'probe.txt', { type: 'text/plain' });
    return candidate.canShare({ files: [probeTxt] });
  } catch {
    return false;
  }
}

/** Wraps an export file in a single-entry `.zip` archive (`application/zip`). */
export async function wrapFileInZip(file: File): Promise<File> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const zipped = zipSync({ [file.name]: [bytes, { level: 1 }] });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new File([copy], `${file.name}.zip`, { type: 'application/zip' });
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

function isZipFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.zip') && file.type === 'application/zip';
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
 * Shares `file` using `navigator.canShare({ files: [file] })` + `navigator.share`.
 * When raw CAD extensions are rejected by `canShare`, wraps the bytes in a `.zip`
 * archive (`application/zip`) and retries `canShare` so Share > Save to Drive works
 * on strict browser allowlists. Silently handles `AbortError` and falls back to
 * browser download when sharing is unavailable or rejected.
 */
export async function shareExportFile(
  file: File,
  options?: {
    readonly title?: string | undefined;
    readonly text?: string | undefined;
  },
): Promise<ShareExportResult> {
  const nav = navigator as ShareNavigator;
  if (tryCanShareFile(nav, file) && typeof nav.share === 'function') {
    const rawStatus = await tryShareFile(
      nav,
      file,
      options?.title ?? file.name,
      options?.text ?? 'Exported from 3DAnywhere',
    );
    if (rawStatus === 'ok') return 'shared';
    if (rawStatus === 'aborted') return 'aborted';
    downloadFile(file);
    return 'fallback-download';
  }

  if (typeof nav.canShare === 'function' && typeof nav.share === 'function' && !isZipFile(file)) {
    const zipFile = await wrapFileInZip(file);
    if (tryCanShareFile(nav, zipFile)) {
      const zipStatus = await tryShareFile(
        nav,
        zipFile,
        options?.title ?? zipFile.name,
        options?.text ?? `Exported from 3DAnywhere (${file.name} wrapped as .zip)`,
      );
      if (zipStatus === 'ok') return 'shared-zip';
      if (zipStatus === 'aborted') return 'aborted';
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
  if (result === 'shared-zip') {
    return `Wrapped ${fileName} as .zip for Share${suffix}`;
  }
  return `Share unsupported — downloaded ${fileName}${suffix}`;
}

/** Shares a file when possible, otherwise falls back to a download. */
export async function shareOrDownloadFile(file: File): Promise<ShareOrDownloadResult> {
  const result = await shareExportFile(file);
  return result === 'shared' || result === 'shared-zip' || result === 'aborted'
    ? 'share'
    : 'download';
}
