import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cameraSupported,
  freezePhotoFrame,
  openPhotoCamera,
  photoFromBlob,
  stopPhotoCamera,
} from '../photoTraceCamera';
import { getSheetPreset } from '../photoTraceCalibrate';
import type {
  PhotoTraceCalMethod,
  PhotoTraceImage,
  PhotoTraceSheetPresetId,
  PhotoTraceStitchResult,
} from '../photoTraceTypes';

export function resolveQuadDimensions(
  presetId: PhotoTraceSheetPresetId,
  customW: number,
  customH: number,
): { readonly widthMm: number; readonly heightMm: number } {
  if (presetId === 'custom') return { widthMm: customW, heightMm: customH };
  const p = getSheetPreset(presetId);
  return { widthMm: p.widthMm, heightMm: p.heightMm };
}

export function methodHint(method: PhotoTraceCalMethod): string {
  if (method === 'fiducial') return 'Place 4 corner markers in view and click Detect markers.';
  if (method === 'manual-quad') {
    return 'Click 4 known corners clockwise: Top-Left, Top-Right, Bottom-Right, Bottom-Left.';
  }
  return 'Click 2 points on a known length, enter mm, then click Set scale.';
}

export function usePhotoCaptureSource(
  onPhotoLoaded: (img: PhotoTraceImage, status: string) => void,
  setStatusMessage: (msg: string) => void,
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const canUseCamera = useMemo(() => cameraSupported(), []);

  const stopStream = useCallback(() => {
    stopPhotoCamera(streamRef.current);
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => stopStream, [stopStream]);

  const startCamera = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    stopStream();
    try {
      streamRef.current = await openPhotoCamera(video);
      setCameraOn(true);
      setStatusMessage('Camera live. Frame the part and click Freeze.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Camera failed to start.');
    }
  }, [setStatusMessage, stopStream]);

  const captureCameraFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    try {
      const img = freezePhotoFrame(video);
      stopStream();
      onPhotoLoaded(img, `Captured ${String(img.width)} × ${String(img.height)} px frame.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not freeze frame.');
    }
  }, [onPhotoLoaded, setStatusMessage, stopStream]);

  const loadPhotoFile = useCallback(
    async (file: File) => {
      stopStream();
      try {
        const img = await photoFromBlob(file);
        onPhotoLoaded(
          img,
          `Loaded ${img.label} (${String(img.width)} × ${String(img.height)} px).`,
        );
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Could not load image.');
      }
    },
    [onPhotoLoaded, setStatusMessage, stopStream],
  );

  return {
    videoRef,
    fileInputRef,
    cameraOn,
    canUseCamera,
    startCamera,
    captureCameraFrame,
    loadPhotoFile,
  };
}

export function useStitchedFrameApplier(
  setPhoto: (img: PhotoTraceImage | null) => void,
  setRectified: (
    frame: {
      readonly image: PhotoTraceImage;
      readonly pxPerMm: number;
      readonly widthMm: number;
      readonly heightMm: number;
    } | null,
  ) => void,
  setStep: (step: 'calibrate' | 'trace') => void,
) {
  return useCallback(
    (stitched: PhotoTraceStitchResult) => {
      setPhoto(stitched.image);
      setRectified({
        image: stitched.image,
        pxPerMm: stitched.pxPerMm,
        widthMm: stitched.widthMm,
        heightMm: stitched.heightMm,
      });
      setStep('trace');
    },
    [setPhoto, setRectified, setStep],
  );
}
