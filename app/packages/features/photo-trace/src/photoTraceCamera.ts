import type { PhotoTraceImage } from './photoTraceTypes';

/** Longest photo side kept in memory; larger photos are scaled down on load. */
export const MAX_PHOTO_SIDE = 3200;

/** Scales `(width, height)` down so the longer side is at most `maxSide` (never up). */
export function limitPhotoSize(
  width: number,
  height: number,
  maxSide = MAX_PHOTO_SIDE,
): { readonly width: number; readonly height: number; readonly scale: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest === 0) return { width, height, scale: 1 };
  const scale = maxSide / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

export const PHOTO_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 4096 },
    height: { ideal: 3072 },
  },
};

export type CameraHost = { readonly mediaDevices?: MediaDevices | undefined };

/** True when the browser exposes `navigator.mediaDevices.getUserMedia`. */
export function cameraSupported(nav: CameraHost | undefined = globalThis.navigator): boolean {
  return typeof nav.mediaDevices?.getUserMedia === 'function';
}

function mapCameraError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return new Error('Camera permission was denied. Use Open photo instead.', { cause: error });
  }
  if (name === 'NotFoundError') {
    return new Error('No camera was found. Use Open photo instead.', { cause: error });
  }
  return new Error('The camera could not start. Use Open photo instead.', { cause: error });
}

/** Opens the rear camera stream onto `video` and starts playback. */
export async function openPhotoCamera(
  video: HTMLVideoElement,
  nav: CameraHost | undefined = globalThis.navigator,
): Promise<MediaStream> {
  const devices = nav.mediaDevices;
  if (!devices || !cameraSupported(nav)) {
    throw new Error('This browser cannot open a camera. Use Open photo instead.');
  }
  try {
    const stream = await devices.getUserMedia(PHOTO_CAMERA_CONSTRAINTS);
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    return stream;
  } catch (error) {
    throw mapCameraError(error);
  }
}

/** Stops every track on an open camera stream. */
export function stopPhotoCamera(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

function rasterizeCanvasSource(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  label: string,
): PhotoTraceImage {
  const size = limitPhotoSize(sourceWidth, sourceHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context is not available in this browser.');
  ctx.drawImage(source, 0, 0, size.width, size.height);
  const imgData = ctx.getImageData(0, 0, size.width, size.height);
  return { width: size.width, height: size.height, data: imgData.data, label };
}

/** Captures the current video frame into a `PhotoTraceImage`. */
export function freezePhotoFrame(video: HTMLVideoElement): PhotoTraceImage {
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    throw new Error('The camera has no picture yet. Wait a moment and try again.');
  }
  return rasterizeCanvasSource(video, video.videoWidth, video.videoHeight, 'Camera frame');
}

/** Decodes an uploaded image blob into a `PhotoTraceImage` capped at `MAX_PHOTO_SIDE`. */
export async function photoFromBlob(
  file: Blob & { readonly name?: string },
): Promise<PhotoTraceImage> {
  const bitmap = await createImageBitmap(file);
  try {
    return rasterizeCanvasSource(bitmap, bitmap.width, bitmap.height, file.name ?? 'Photo');
  } finally {
    bitmap.close();
  }
}
