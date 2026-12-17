import { useCallback, useMemo, useState, type RefObject } from 'react';
import type { Point2 } from '../../../photo-calibration/src/index';
import { buildFiducialLayoutForKit } from '../photoTraceCalibrationKits';
import {
  buildCalibrationSheetSvg,
  calibrateFromFiducialLayout,
  calibrateFromFiducialMarkers,
  calibrateFromManualQuad,
  calibrateFromScaleBar,
  rectifyPhotoToMm,
} from '../photoTraceCalibrate';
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
import {
  methodHint,
  resolveQuadDimensions,
  usePhotoCaptureSource,
  useStitchedFrameApplier,
} from './usePhotoTraceCapture';
import { usePhotoTracePhase3State, type PhotoTracePhase3Api } from './usePhotoTracePhase3State';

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
  readonly phase3: PhotoTracePhase3Api;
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
  return {
    busy,
    setBusy,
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
    setCalibration,
    addPickedPoint: picking.addPickedPoint,
    clearPickedPoints,
    applyManualCalibration: picking.applyManualCalibration,
  };
}

function useDetectMarkersAction(args: {
  readonly photo: PhotoTraceImage | null;
  readonly presetId: PhotoTraceSheetPresetId;
  readonly phase3: PhotoTracePhase3Api;
  readonly setBusy: (v: boolean) => void;
  readonly setCalibration: (cal: PhotoTraceCalibration | null) => void;
  readonly setStatusMessage: (msg: string) => void;
}) {
  const { photo, presetId, phase3, setBusy, setCalibration, setStatusMessage } = args;
  return useCallback(async () => {
    if (!photo) return;
    setBusy(true);
    setStatusMessage('Detecting fiducial markers…');
    try {
      const kit = phase3.activeKitId
        ? (phase3.kits.find((k) => k.id === phase3.activeKitId) ?? null)
        : null;
      const outcome =
        kit && kit.kind !== 'scale-bar'
          ? await (() => {
              const info = buildFiducialLayoutForKit(kit);
              return calibrateFromFiducialLayout(
                photo,
                info.layout,
                info.widthMm,
                info.heightMm,
                kit.name,
              );
            })()
          : await calibrateFromFiducialMarkers(photo, presetId === 'letter' ? 'letter' : 'a4');
      setCalibration(outcome.calibration);
      setStatusMessage(outcome.message);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Marker detection failed.');
    } finally {
      setBusy(false);
    }
  }, [phase3.activeKitId, phase3.kits, photo, presetId, setBusy, setCalibration, setStatusMessage]);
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

function useStageActions(args: {
  readonly step: PhotoTraceStep;
  readonly photo: PhotoTraceImage | null;
  readonly rectified: RectifiedFrame | null;
  readonly calibration: PhotoTraceCalibration | null;
  readonly addCalibrationPoint: (pt: Point2) => void;
  readonly seedMode: PhotoTraceAiControlApi['seedMode'];
  readonly setParams: (fn: (prev: PhotoTraceParams) => PhotoTraceParams) => void;
  readonly setRectified: (frame: RectifiedFrame | null) => void;
  readonly setStep: (step: PhotoTraceStep) => void;
  readonly setStatusMessage: (msg: string) => void;
}) {
  const {
    step,
    photo,
    rectified,
    calibration,
    addCalibrationPoint,
    seedMode,
    setParams,
    setRectified,
    setStep,
    setStatusMessage,
  } = args;
  const addPickedPoint = useCallback(
    (pt: Point2) => {
      if (step === 'calibrate') {
        addCalibrationPoint(pt);
        return;
      }
      if (rectified && seedMode !== 'off') {
        const seed = {
          xMm: pt.x / rectified.pxPerMm,
          yMm: pt.y / rectified.pxPerMm,
          kind: seedMode,
        };
        setParams((prev) => ({ ...prev, foregroundSeeds: [...prev.foregroundSeeds, seed] }));
      }
    },
    [addCalibrationPoint, rectified, seedMode, setParams, step],
  );
  const rectifyNow = useCallback(() => {
    if (!photo || !calibration) return;
    try {
      const nextRectified = rectifyPhotoToMm(photo, calibration);
      setRectified(nextRectified);
      setStep('trace');
      setStatusMessage(
        `Rectified ${nextRectified.widthMm.toFixed(1)} × ${nextRectified.heightMm.toFixed(1)} mm at ${nextRectified.pxPerMm.toFixed(1)} px/mm.`,
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Rectification failed.');
    }
  }, [calibration, photo, setRectified, setStatusMessage, setStep]);
  const downloadSheetSvg = useCallback(
    (paper: 'a4' | 'letter') => {
      const sheet = buildCalibrationSheetSvg(paper);
      downloadTextFile(sheet.svg, sheet.filename, 'image/svg+xml');
      setStatusMessage(`Downloaded ${sheet.filename}. Print at 100% scale.`);
    },
    [setStatusMessage],
  );
  return { addPickedPoint, rectifyNow, downloadSheetSvg };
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
  const applyStitchedFrame = useStitchedFrameApplier(setPhoto, setRectified, setStep);
  const phase3 = usePhotoTracePhase3State({
    setCalMethod: cal.setCalMethod,
    setCustomWidthMm: cal.setCustomWidthMm,
    setCustomHeightMm: cal.setCustomHeightMm,
    setScaleKnownMm: cal.setScaleKnownMm,
    setCalibration: cal.setCalibration,
    applyStitchedFrame,
    setStatusMessage,
  });
  const detectMarkers = useDetectMarkersAction({
    photo,
    presetId: cal.presetId,
    phase3,
    setBusy: cal.setBusy,
    setCalibration: cal.setCalibration,
    setStatusMessage,
  });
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
  const { result, buildExportSvg } = useTraceOutputActions(params, rectified, ai.aiPriors);
  const stageActions = useStageActions({
    step,
    photo,
    rectified,
    calibration: cal.calibration,
    addCalibrationPoint: cal.addPickedPoint,
    seedMode: ai.seedMode,
    setParams,
    setRectified,
    setStep,
    setStatusMessage,
  });

  return {
    ...capture,
    ...cal,
    ...stageActions,
    detectMarkers,
    ai,
    phase3,
    step,
    setStep,
    photo,
    rectified,
    params,
    updateParams,
    result,
    statusMessage,
    buildExportSvg,
  };
}
