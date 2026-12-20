export const GOOGLE_DRIVE_UPLOAD_URL = 'https://drive.google.com/drive/my-drive';

/** Opens Google Drive in a new tab so users can upload a saved file. */
export function openGoogleDriveTab(): Window | null {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return null;
  return window.open(GOOGLE_DRIVE_UPLOAD_URL, '_blank', 'noopener,noreferrer');
}
