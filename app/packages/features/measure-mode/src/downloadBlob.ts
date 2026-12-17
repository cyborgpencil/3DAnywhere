/** How long the object URL stays alive after the click so the browser can start the download. */
const REVOKE_DELAY_MS = 30_000;

/** Saves a blob as a file download through a temporary anchor and object URL (revoked later). */
export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}
