/** Downloads a file, or shares it on browsers that support the Web Share API. */

export type ShareOrDownloadResult = 'share' | 'download';

/** Triggers a browser download for the given file. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Shares a file when possible, otherwise falls back to a download. */
export async function shareOrDownloadFile(file: File): Promise<ShareOrDownloadResult> {
  const nav = navigator as Navigator & {
    readonly canShare?: (data: ShareData) => boolean;
    readonly share?: (data: ShareData) => Promise<void>;
  };
  const data: ShareData = { files: [file], title: file.name };
  if (typeof nav.canShare === 'function' && nav.canShare(data) && typeof nav.share === 'function') {
    await nav.share(data);
    return 'share';
  }
  downloadFile(file);
  return 'download';
}
