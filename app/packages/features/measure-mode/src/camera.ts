import type { MeasurePhoto } from './measureTypes';

/** Longest photo side kept in memory; larger photos are scaled down on load. */
export const MAX_PHOTO_SIDE = 3200;

/** Scales `(width, height)` down so the longer side is at most `maxSide` (never up). */
export function limitSize(
  width: number,
  height: number,
  maxSide = MAX_PHOTO_SIDE,
): { readonly width: number; readonly height: number; readonly scale: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest === 0) return { width, height, scale: 1 };
  const scale = maxSide / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

/** Camera constraints: rear camera, as sharp as the device offers. */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 4096 },
    height: { ideal: 3072 },
  },
};

/** The part of `navigator` the camera helpers use (`mediaDevices` is absent on insecure origins). */
export type CameraHost = { readonly mediaDevices?: MediaDevices | undefined };

/** True when the browser can open a camera (needs a secure context). */
export function cameraSupported(nav: CameraHost | undefined = globalThis.navigator): boolean {
  return typeof nav.mediaDevices?.getUserMedia === 'function';
}

function cameraError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return new Error('Camera permission was denied. Use Open photo instead.', { cause: error });
  }
  if (name === 'NotFoundError') {
    return new Error('No camera was found. Use Open photo instead.', { cause: error });
  }
  return new Error('The camera could not start. Use Open photo instead.', { cause: error });
}

/** Opens the camera and attaches the stream to `video`; rejects with a readable message on failure. */
export async function openCamera(
  video: HTMLVideoElement,
  nav: CameraHost | undefined = globalThis.navigator,
): Promise<MediaStream> {
  const devices = nav.mediaDevices;
  if (!devices || !cameraSupported(nav)) {
    throw new Error('This browser cannot open a camera. Use Open photo instead.');
  }
  try {
    const stream = await devices.getUserMedia(CAMERA_CONSTRAINTS);
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    return stream;
  } catch (error) {
    throw cameraError(error);
  }
}
/** Stops every track of a camera stream. */
export function stopCamera(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

function drawToPhoto(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  label: string,
): MeasurePhoto {
  const size = limitSize(sourceWidth, sourceHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.drawImage(source, 0, 0, size.width, size.height);
  const data = ctx.getImageData(0, 0, size.width, size.height);
  return { width: size.width, height: size.height, data: data.data, label };
}

/** Freezes the current video frame into a photo. */
export function freezeFrame(video: HTMLVideoElement): MeasurePhoto {
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    throw new Error('The camera has no picture yet. Wait a moment and try again.');
  }
  return drawToPhoto(video, video.videoWidth, video.videoHeight, 'Camera frame');
}

/** Reads an image file (JPEG, PNG, WebP, HEIC where the browser supports it) into a photo. */
export async function photoFromFile(
  file: Blob & { readonly name?: string },
): Promise<MeasurePhoto> {
  const bitmap = await createImageBitmap(file);
  try {
    return drawToPhoto(bitmap, bitmap.width, bitmap.height, file.name ?? 'Photo');
  } finally {
    bitmap.close();
  }
}
