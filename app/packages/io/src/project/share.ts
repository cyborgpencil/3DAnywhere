/** Downloads a file, or shares it via the Web Share API with clean Abort/fallback handling. */

export type ShareOrDownloadResult = 'share' | 'download';

export type ShareExportResult = 'shared' | 'aborted' | 'fallback-download';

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

/** Triggers a browser download for the given file. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Shares `file` using `navigator.canShare({ files: [file] })` + `navigator.share`,
 * silently handles `AbortError` when the user cancels the OS share sheet,
 * and falls back to browser download when file sharing is unsupported or blocked.
 */
export async function shareExportFile(
  file: File,
  options?: {
    readonly title?: string | undefined;
    readonly text?: string | undefined;
  },
): Promise<ShareExportResult> {
  const nav = navigator as ShareNavigator;
  const checkData: ShareData = { files: [file] };
  let canShare = false;
  if (typeof nav.canShare === 'function') {
    try {
      canShare = nav.canShare(checkData);
    } catch {
      canShare = false;
    }
  }
  if (canShare && typeof nav.share === 'function') {
    try {
      await nav.share({
        files: [file],
        title: options?.title ?? file.name,
        text: options?.text ?? 'Exported from 3DAnywhere',
      });
      return 'shared';
    } catch (error) {
      if (isAbortError(error)) {
        return 'aborted';
      }
      // Fall through to browser download when OS/Chrome rejects share (e.g. NotAllowedError).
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
  return `Share unsupported — downloaded ${fileName}${suffix}`;
}

/** Shares a file when possible, otherwise falls back to a download. */
export async function shareOrDownloadFile(file: File): Promise<ShareOrDownloadResult> {
  const result = await shareExportFile(file);
  return result === 'shared' || result === 'aborted' ? 'share' : 'download';
}
