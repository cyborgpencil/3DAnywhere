import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Point2 } from '../../../photo-calibration/src/index';
import {
  buildCalibrationSheetSvg,
  calibrateFromFiducialMarkers,
  calibrateFromManualQuad,
  calibrateFromScaleBar,
  getSheetPreset,
  rectifyPhotoToMm,
} from '../photoTraceCalibrate';
import {
  cameraSupported,
  freezePhotoFrame,
  openPhotoCamera,
  photoFromBlob,
  stopPhotoCamera,
} from '../photoTraceCamera';
import { extractPhotoTraceContours } from '../photoTraceContours';
import { buildPhotoTraceSvg } from '../photoTraceExport';
import {
  DEFAULT_PHOTO_TRACE_PARAMS,
  type PhotoTraceCalMethod,
  type PhotoTraceCalibration,
  type PhotoTraceImage,
  type PhotoTraceParams,
  type PhotoTraceResult,
  type PhotoTraceSheetPresetId,
} from '../photoTraceTypes';
import { usePhotoTraceAiState, type PhotoTraceAiControlApi } from './usePhotoTraceAiState';

export type PhotoTraceStep = 'calibrate' | 'trace';

export type RectifiedFrame = {
  readonly image: PhotoTraceImage;
  readonly pxPerMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
};

export type PhotoTraceSessionApi = {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly step: PhotoTraceStep;
  readonly setStep: (step: PhotoTraceStep) => void;
  readonly cameraOn: boolean;
  readonly canUseCamera: boolean;
  readonly busy: boolean;
  readonly photo: PhotoTraceImage | null;
  readonly rectified: RectifiedFrame | null;
  readonly calMethod: PhotoTraceCalMethod;
  readonly setCalMethod: (method: PhotoTraceCalMethod) => void;
  readonly presetId: PhotoTraceSheetPresetId;
  readonly setPresetId: (id: PhotoTraceSheetPresetId) => void;
  readonly customWidthMm: number;
  readonly customHeightMm: number;
  readonly setCustomWidthMm: (v: number) => void;
  readonly setCustomHeightMm: (v: number) => void;
  readonly scaleKnownMm: number;
  readonly setScaleKnownMm: (v: number) => void;
  readonly quadPoints: readonly Point2[];
  readonly scalePoints: readonly Point2[];
  readonly calibration: PhotoTraceCalibration | null;
  readonly params: PhotoTraceParams;
  readonly updateParams: (patch: Partial<PhotoTraceParams>) => void;
  readonly result: PhotoTraceResult | null;
  readonly statusMessage: string;
  readonly ai: PhotoTraceAiControlApi;
  readonly startCamera: () => Promise<void>;
  readonly captureCameraFrame: () => void;
  readonly loadPhotoFile: (file: File) => Promise<void>;
  readonly addPickedPoint: (pt: Point2) => void;
  readonly clearPickedPoints: () => void;
  readonly detectMarkers: () => Promise<void>;
  readonly applyManualCalibration: () => void;
  readonly rectifyNow: () => void;
  readonly downloadSheetSvg: (paper: 'a4' | 'letter') => void;
  readonly buildExportSvg: () => string | null;
};

function downloadTextFile(text: string, filename: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function resolveQuadDimensions(
  presetId: PhotoTraceSheetPresetId,
  customW: number,
  customH: number,
): { readonly widthMm: number; readonly heightMm: number } {
  if (presetId === 'custom') return { widthMm: customW, heightMm: customH };
  const p = getSheetPreset(presetId);
  return { widthMm: p.widthMm, heightMm: p.heightMm };
}

function methodHint(method: PhotoTraceCalMethod): string {
  if (method === 'fiducial') return 'Place 4 corner markers in view and click Detect markers.';
  if (method === 'manual-quad') {
    return 'Click 4 known corners clockwise: Top-Left, Top-Right, Bottom-Right, Bottom-Left.';
  }
  return 'Click 2 points on a known length, enter mm, then click Set scale.';
}

function usePhotoCaptureSource(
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

function commitManualQuad(
  pts: readonly Point2[],
  presetId: PhotoTraceSheetPresetId,
  customWidthMm: number,
  customHeightMm: number,
  setCalibration: (cal: PhotoTraceCalibration | null) => void,
  setStatusMessage: (msg: string) => void,
): void {
  const [p0, p1, p2, p3] = pts;
  if (!p0 || !p1 || !p2 || !p3) return;
  const dims = resolveQuadDimensions(presetId, customWidthMm, customHeightMm);
  const cal = calibrateFromManualQuad([p0, p1, p2, p3], dims.widthMm, dims.heightMm);
  setCalibration(cal);
  setStatusMessage(
    cal
      ? `4-corner quad ready (${cal.mmPerPx.toFixed(4)} mm/px). Click Rectify to 1:1 mm.`
      : 'Selected 4 corners are too small or collinear. Pick again.',
  );
}

function commitScaleBar(
  pts: readonly Point2[],
  photo: PhotoTraceImage | null,
  scaleKnownMm: number,
  setCalibration: (cal: PhotoTraceCalibration | null) => void,
  setStatusMessage: (msg: string) => void,
): void {
  const [p0, p1] = pts;
  if (!photo || !p0 || !p1) return;
  const cal = calibrateFromScaleBar(p0, p1, scaleKnownMm, photo.width, photo.height);
  setCalibration(cal);
  setStatusMessage(
    cal
      ? `Scale bar set (${cal.mmPerPx.toFixed(4)} mm/px). Click Rectify to 1:1 mm.`
      : 'Scale points coincide or length is invalid.',
  );
}

type ManualPickArgs = {
  readonly photo: PhotoTraceImage | null;
  readonly calMethod: PhotoTraceCalMethod;
  readonly presetId: PhotoTraceSheetPresetId;
  readonly customWidthMm: number;
  readonly customHeightMm: number;
  readonly scaleKnownMm: number;
  readonly setCalibration: (cal: PhotoTraceCalibration | null) => void;
  readonly setStatusMessage: (msg: string) => void;
};

function useManualPointPicking(args: ManualPickArgs) {
  const {
    photo,
    calMethod,
    presetId,
    customWidthMm,
    customHeightMm,
    scaleKnownMm,
    setCalibration,
    setStatusMessage,
  } = args;
  const [quadPoints, setQuadPoints] = useState<readonly Point2[]>([]);
  const [scalePoints, setScalePoints] = useState<readonly Point2[]>([]);

  const applyQuad = useCallback(
    (pts: readonly Point2[]) => {
      commitManualQuad(
        pts,
        presetId,
        customWidthMm,
        customHeightMm,
        setCalibration,
        setStatusMessage,
      );
    },
    [customHeightMm, customWidthMm, presetId, setCalibration, setStatusMessage],
  );

  const applyScale = useCallback(
    (pts: readonly Point2[]) => {
      commitScaleBar(pts, photo, scaleKnownMm, setCalibration, setStatusMessage);
    },
    [photo, scaleKnownMm, setCalibration, setStatusMessage],
  );

  const addPickedPoint = useCallback(
    (pt: Point2) => {
      if (!photo) return;
      if (calMethod === 'manual-quad') {
        setQuadPoints((prev) => {
          const next = prev.length >= 4 ? [pt] : [...prev, pt];
          if (next.length === 4) applyQuad(next);
          else {
            setCalibration(null);
            setStatusMessage(`Picked corner ${String(next.length)}/4.`);
          }
          return next;
        });
      } else if (calMethod === 'scale-bar') {
        setScalePoints((prev) => {
          const next = prev.length >= 2 ? [pt] : [...prev, pt];
          if (next.length === 2) applyScale(next);
          else {
            setCalibration(null);
            setStatusMessage('Picked scale point 1/2.');
          }
          return next;
        });
      }
    },
    [applyQuad, applyScale, calMethod, photo, setCalibration, setStatusMessage],
  );

  const applyManualCalibration = useCallback(() => {
    if (calMethod === 'manual-quad') applyQuad(quadPoints);
    else if (calMethod === 'scale-bar') applyScale(scalePoints);
  }, [applyQuad, applyScale, calMethod, quadPoints, scalePoints]);

  return {
    quadPoints,
    setQuadPoints,
    scalePoints,
    setScalePoints,
    addPickedPoint,
    applyManualCalibration,
  };
}

function useCalibrationControls(
  photo: PhotoTraceImage | null,
  setStep: (step: PhotoTraceStep) => void,
  setRectified: (frame: RectifiedFrame | null) => void,
  setStatusMessage: (msg: string) => void,
) {
  const [busy, setBusy] = useState(false);
  const [calMethod, setCalMethodRaw] = useState<PhotoTraceCalMethod>('fiducial');
  const [presetId, setPresetId] = useState<PhotoTraceSheetPresetId>('a4');
  const [customWidthMm, setCustomWidthMm] = useState(200);
  const [customHeightMm, setCustomHeightMm] = useState(150);
  const [scaleKnownMm, setScaleKnownMm] = useState(100);
  const [calibration, setCalibration] = useState<PhotoTraceCalibration | null>(null);

  const picking = useManualPointPicking({
    photo,
    calMethod,
    presetId,
    customWidthMm,
    customHeightMm,
    scaleKnownMm,
    setCalibration,
    setStatusMessage,
  });

  const clearPickedPoints = useCallback(() => {
    picking.setQuadPoints([]);
    picking.setScalePoints([]);
    setCalibration(null);
    setRectified(null);
  }, [picking, setRectified]);

  const setCalMethod = useCallback(
    (method: PhotoTraceCalMethod) => {
      setCalMethodRaw(method);
      setCalibration(null);
      setRectified(null);
      setStep('calibrate');
      setStatusMessage(methodHint(method));
    },
    [setRectified, setStatusMessage, setStep],
  );

  const detectMarkers = useCallback(async () => {
    if (!photo) return;
    setBusy(true);
    setStatusMessage('Detecting fiducial markers…');
    try {
      const paper: 'a4' | 'letter' = presetId === 'letter' ? 'letter' : 'a4';
      const outcome = await calibrateFromFiducialMarkers(photo, paper);
      setCalibration(outcome.calibration);
      setStatusMessage(outcome.message);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Marker detection failed.');
    } finally {
      setBusy(false);
    }
  }, [photo, presetId, setStatusMessage]);

  return {
    busy,
    calMethod,
    setCalMethod,
    presetId,
    setPresetId,
    customWidthMm,
    customHeightMm,
    setCustomWidthMm,
    setCustomHeightMm,
    scaleKnownMm,
    setScaleKnownMm,
    quadPoints: picking.quadPoints,
    scalePoints: picking.scalePoints,
    calibration,
    addPickedPoint: picking.addPickedPoint,
    clearPickedPoints,
    applyManualCalibration: picking.applyManualCalibration,
    detectMarkers,
  };
}

function useTraceOutputActions(
  params: PhotoTraceParams,
  rectified: RectifiedFrame | null,
  aiPriors: PhotoTraceAiControlApi['aiPriors'],
) {
  const result = useMemo<PhotoTraceResult | null>(() => {
    if (!rectified) return null;
    return extractPhotoTraceContours(
      rectified.image,
      rectified.pxPerMm,
      rectified.widthMm,
      rectified.heightMm,
      params,
      { aiPriors },
    );
  }, [aiPriors, params, rectified]);

  const buildExportSvg = useCallback((): string | null => {
    if (!result || (result.paths.length === 0 && result.primitives.length === 0)) return null;
    return buildPhotoTraceSvg(result);
  }, [result]);

  return { result, buildExportSvg };
}

/** Manages state and calibration/contour pipeline for the Draw Mode Photo Trace workspace. */
export function usePhotoTraceSession(): PhotoTraceSessionApi {
  const [step, setStep] = useState<PhotoTraceStep>('calibrate');
  const [photo, setPhoto] = useState<PhotoTraceImage | null>(null);
  const [rectified, setRectified] = useState<RectifiedFrame | null>(null);
  const [params, setParams] = useState<PhotoTraceParams>(DEFAULT_PHOTO_TRACE_PARAMS);
  const [statusMessage, setStatusMessage] = useState('Open a photo or start the camera to begin.');

  const cal = useCalibrationControls(photo, setStep, setRectified, setStatusMessage);
  const { clearPickedPoints } = cal;
  const updateParams = useCallback((patch: Partial<PhotoTraceParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);
  const ai = usePhotoTraceAiState(updateParams, setStatusMessage);

  const onPhotoLoaded = useCallback(
    (img: PhotoTraceImage, msg: string) => {
      setPhoto(img);
      clearPickedPoints();
      updateParams({ foregroundSeeds: [] });
      setStep('calibrate');
      setStatusMessage(msg);
    },
    [clearPickedPoints, updateParams],
  );
  const capture = usePhotoCaptureSource(onPhotoLoaded, setStatusMessage);

  const addPickedPoint = useCallback(
    (pt: Point2) => {
      if (step === 'calibrate') {
        cal.addPickedPoint(pt);
        return;
      }
      if (rectified && ai.seedMode !== 'off') {
        const kind = ai.seedMode;
        const seed = { xMm: pt.x / rectified.pxPerMm, yMm: pt.y / rectified.pxPerMm, kind };
        setParams((prev) => ({ ...prev, foregroundSeeds: [...prev.foregroundSeeds, seed] }));
      }
    },
    [ai.seedMode, cal, rectified, step],
  );

  const rectifyNow = useCallback(() => {
    if (!photo || !cal.calibration) return;
    try {
      const nextRectified = rectifyPhotoToMm(photo, cal.calibration);
      setRectified(nextRectified);
      setStep('trace');
      setStatusMessage(
        `Rectified ${nextRectified.widthMm.toFixed(1)} × ${nextRectified.heightMm.toFixed(1)} mm at ${nextRectified.pxPerMm.toFixed(1)} px/mm.`,
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Rectification failed.');
    }
  }, [cal.calibration, photo]);

  const { result, buildExportSvg } = useTraceOutputActions(params, rectified, ai.aiPriors);
  const downloadSheetSvg = useCallback((paper: 'a4' | 'letter') => {
    const sheet = buildCalibrationSheetSvg(paper);
    downloadTextFile(sheet.svg, sheet.filename, 'image/svg+xml');
    setStatusMessage(`Downloaded ${sheet.filename}. Print at 100% scale.`);
  }, []);

  return {
    ...capture,
    ...cal,
    ai,
    step,
    setStep,
    photo,
    rectified,
    params,
    updateParams,
    result,
    statusMessage,
    addPickedPoint,
    rectifyNow,
    downloadSheetSvg,
    buildExportSvg,
  };
}
