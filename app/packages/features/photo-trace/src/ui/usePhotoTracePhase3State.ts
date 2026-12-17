import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import {
  BUILT_IN_CALIBRATION_KITS,
  buildFiducialLayoutForKit,
  deleteCalibrationKit,
  loadCalibrationKits,
  saveCalibrationKit,
} from '../photoTraceCalibrationKits';
import { detectPhotoTraceMarkers } from '../photoTraceCalibrate';
import { photoFromBlob } from '../photoTraceCamera';
import { buildCalibrationKitStl, buildCalibrationKitSvg } from '../photoTraceKitExport';
import { stitchPhotosByMarkers } from '../photoTraceStitch';
import type {
  PhotoTraceCalMethod,
  PhotoTraceCalibration,
  PhotoTraceCalibrationKit,
  PhotoTraceCalibrationKitKind,
  PhotoTraceImage,
  PhotoTraceStitchResult,
  PhotoTraceStitchShot,
} from '../photoTraceTypes';

export type CalibrationKitDraft = {
  readonly name: string;
  readonly kind: PhotoTraceCalibrationKitKind;
  readonly barLengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly markerSizeMm: number;
  readonly gridCols: number;
  readonly gridRows: number;
};

export type PhotoTracePhase3Api = {
  readonly kits: readonly PhotoTraceCalibrationKit[];
  readonly selectedKitId: string;
  readonly selectedKit: PhotoTraceCalibrationKit;
  readonly setSelectedKitId: (id: string) => void;
  readonly activeKitId: string | null;
  readonly applySelectedKit: () => void;
  readonly saveNewKit: (draft: CalibrationKitDraft) => void;
  readonly removeSelectedKit: () => void;
  readonly downloadKitSvg: () => void;
  readonly downloadKitStl: () => void;
  readonly stitchInputRef: RefObject<HTMLInputElement | null>;
  readonly stitchShots: readonly PhotoTraceStitchShot[];
  readonly stitchBusy: boolean;
  readonly stitchSummary: PhotoTraceStitchResult | null;
  readonly addStitchFiles: (files: FileList | readonly File[]) => Promise<void>;
  readonly addCurrentPhotoShot: (photo: PhotoTraceImage | null) => Promise<void>;
  readonly removeStitchShot: (id: string) => void;
  readonly clearStitchShots: () => void;
  readonly runMultiShotStitch: () => Promise<void>;
};

function triggerDownload(data: BlobPart, filename: string, mime: string): void {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function useKitExportCallbacks(
  selectedKit: PhotoTraceCalibrationKit,
  setStatusMessage: (msg: string) => void,
) {
  const downloadKitSvg = useCallback(() => {
    const out = buildCalibrationKitSvg(selectedKit);
    triggerDownload(out.svg, out.filename, 'image/svg+xml');
    setStatusMessage(`Exported ${out.filename} (print at 100%).`);
  }, [selectedKit, setStatusMessage]);
  const downloadKitStl = useCallback(() => {
    const out = buildCalibrationKitStl(selectedKit);
    triggerDownload(new Uint8Array(out.stl), out.filename, 'model/stl');
    const b = out.boundsMm;
    setStatusMessage(
      `Exported ${out.filename} (${String(b.width)} × ${String(b.height)} × ${String(b.thickness)} mm, lay-flat Z=0).`,
    );
  }, [selectedKit, setStatusMessage]);
  return { downloadKitSvg, downloadKitStl };
}

function useCalibrationKitControls(args: {
  readonly setCalMethod: (method: PhotoTraceCalMethod) => void;
  readonly setCustomWidthMm: (v: number) => void;
  readonly setCustomHeightMm: (v: number) => void;
  readonly setScaleKnownMm: (v: number) => void;
  readonly setStatusMessage: (msg: string) => void;
}) {
  const { setCalMethod, setCustomWidthMm, setCustomHeightMm, setScaleKnownMm, setStatusMessage } =
    args;
  const [kits, setKits] = useState<PhotoTraceCalibrationKit[]>(() => loadCalibrationKits());
  const [selectedKitId, setSelectedKitId] = useState<string>(
    () => BUILT_IN_CALIBRATION_KITS[0]?.id ?? 'builtin-caliper-bar-150',
  );
  const [activeKitId, setActiveKitId] = useState<string | null>(null);
  const fallbackKit = BUILT_IN_CALIBRATION_KITS[0];
  if (!fallbackKit) throw new Error('Missing built-in calibration kit');
  const selectedKit = useMemo(
    () => kits.find((k) => k.id === selectedKitId) ?? kits[0] ?? fallbackKit,
    [fallbackKit, kits, selectedKitId],
  );
  const applySelectedKit = useCallback(() => {
    setActiveKitId(selectedKit.id);
    if (selectedKit.kind === 'scale-bar') {
      setCalMethod('scale-bar');
      setScaleKnownMm(selectedKit.barLengthMm);
      setStatusMessage(
        `Applied ${selectedKit.name} (${selectedKit.barLengthMm.toFixed(2)} mm caliper scale).`,
      );
      return;
    }
    setCalMethod('fiducial');
    setCustomWidthMm(selectedKit.widthMm);
    setCustomHeightMm(selectedKit.heightMm);
    setStatusMessage(
      `Applied ${selectedKit.name} (${String(selectedKit.widthMm)} × ${String(selectedKit.heightMm)} mm). Detect markers or Stitch.`,
    );
  }, [
    selectedKit,
    setCalMethod,
    setCustomHeightMm,
    setCustomWidthMm,
    setScaleKnownMm,
    setStatusMessage,
  ]);
  const saveNewKit = useCallback(
    (draft: CalibrationKitDraft) => {
      const { saved, kits: updated } = saveCalibrationKit({
        ...draft,
        caliperVerified: draft.kind === 'scale-bar',
      });
      setKits([...updated]);
      setSelectedKitId(saved.id);
      setActiveKitId(saved.id);
      setStatusMessage(`Saved calibration kit "${saved.name}".`);
    },
    [setStatusMessage],
  );
  const removeSelectedKit = useCallback(() => {
    if (selectedKit.builtIn) return;
    const updated = deleteCalibrationKit(selectedKit.id);
    setKits([...updated]);
    setSelectedKitId(updated[0]?.id ?? 'builtin-caliper-bar-150');
    if (activeKitId === selectedKit.id) setActiveKitId(null);
    setStatusMessage(`Deleted kit "${selectedKit.name}".`);
  }, [activeKitId, selectedKit, setStatusMessage]);
  const exports = useKitExportCallbacks(selectedKit, setStatusMessage);
  return {
    kits,
    selectedKitId,
    selectedKit,
    setSelectedKitId,
    activeKitId,
    applySelectedKit,
    saveNewKit,
    removeSelectedKit,
    ...exports,
  };
}

async function loadShotsFromFiles(
  files: FileList | readonly File[],
): Promise<PhotoTraceStitchShot[]> {
  const added: PhotoTraceStitchShot[] = [];
  for (const file of Array.from(files)) {
    const img = await photoFromBlob(file);
    const markers = await detectPhotoTraceMarkers(img);
    added.push({
      id: `shot-${String(Date.now())}-${String(Math.random()).slice(2, 7)}`,
      label: img.label,
      photo: img,
      markers,
    });
  }
  return added;
}

async function executeMultiShotStitch(
  stitchShots: readonly PhotoTraceStitchShot[],
  kits: readonly PhotoTraceCalibrationKit[],
  selectedKit: PhotoTraceCalibrationKit,
  activeKitId: string | null,
) {
  const kit = activeKitId ? (kits.find((k) => k.id === activeKitId) ?? null) : null;
  const layoutInfo = kit && kit.kind === 'multi-shot-grid' ? buildFiducialLayoutForKit(kit) : null;
  return stitchPhotosByMarkers(stitchShots, {
    markerSizeMm: (kit ?? selectedKit).markerSizeMm,
    kitLayout: layoutInfo?.layout,
    kitWidthMm: layoutInfo?.widthMm,
    kitHeightMm: layoutInfo?.heightMm,
  });
}

async function createShotFromPhoto(photo: PhotoTraceImage): Promise<PhotoTraceStitchShot> {
  const markers = await detectPhotoTraceMarkers(photo);
  return { id: `shot-${String(Date.now())}`, label: photo.label, photo, markers };
}

type StitchControlArgs = {
  readonly kits: readonly PhotoTraceCalibrationKit[];
  readonly selectedKit: PhotoTraceCalibrationKit;
  readonly activeKitId: string | null;
  readonly applyStitchedFrame: (res: PhotoTraceStitchResult) => void;
  readonly setStatusMessage: (msg: string) => void;
};

function useMultiShotStitchControls(args: StitchControlArgs) {
  const { kits, selectedKit, activeKitId, applyStitchedFrame, setStatusMessage } = args;
  const stitchInputRef = useRef<HTMLInputElement | null>(null);
  const [stitchShots, setStitchShots] = useState<readonly PhotoTraceStitchShot[]>([]);
  const [stitchBusy, setStitchBusy] = useState(false);
  const [stitchSummary, setStitchSummary] = useState<PhotoTraceStitchResult | null>(null);
  const addStitchFiles = useCallback(
    async (files: FileList | readonly File[]) => {
      setStitchBusy(true);
      try {
        const added = await loadShotsFromFiles(files);
        if (added.length > 0) {
          setStitchShots((prev) => [...prev, ...added]);
          setStatusMessage(`Added ${String(added.length)} shot(s) for multi-shot stitching.`);
        }
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Failed to load stitch photo.');
      } finally {
        setStitchBusy(false);
      }
    },
    [setStatusMessage],
  );
  const addCurrentPhotoShot = useCallback(
    async (photo: PhotoTraceImage | null) => {
      if (!photo) return;
      setStitchBusy(true);
      try {
        const shot = await createShotFromPhoto(photo);
        setStitchShots((prev) => [...prev, shot]);
        setStatusMessage(
          `Added "${shot.label}" (${String(shot.markers?.length ?? 0)} tags found).`,
        );
      } finally {
        setStitchBusy(false);
      }
    },
    [setStatusMessage],
  );
  const runMultiShotStitch = useCallback(async () => {
    setStitchBusy(true);
    setStatusMessage('Stitching overlapping fiducial shots…');
    try {
      const outcome = await executeMultiShotStitch(stitchShots, kits, selectedKit, activeKitId);
      if (!outcome.result) {
        setStatusMessage(outcome.message);
        return;
      }
      setStitchSummary(outcome.result);
      applyStitchedFrame(outcome.result);
      setStatusMessage(outcome.message);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Multi-shot stitching failed.');
    } finally {
      setStitchBusy(false);
    }
  }, [activeKitId, applyStitchedFrame, kits, selectedKit, setStatusMessage, stitchShots]);
  return {
    stitchInputRef,
    stitchShots,
    stitchBusy,
    stitchSummary,
    addStitchFiles,
    addCurrentPhotoShot,
    removeStitchShot: (id: string) => {
      setStitchShots((prev) => prev.filter((s) => s.id !== id));
      setStitchSummary(null);
    },
    clearStitchShots: () => {
      setStitchShots([]);
      setStitchSummary(null);
    },
    runMultiShotStitch,
  };
}

export function usePhotoTracePhase3State(args: {
  readonly setCalMethod: (method: PhotoTraceCalMethod) => void;
  readonly setCustomWidthMm: (v: number) => void;
  readonly setCustomHeightMm: (v: number) => void;
  readonly setScaleKnownMm: (v: number) => void;
  readonly setCalibration: (cal: PhotoTraceCalibration | null) => void;
  readonly applyStitchedFrame: (res: PhotoTraceStitchResult) => void;
  readonly setStatusMessage: (msg: string) => void;
}): PhotoTracePhase3Api {
  const kitCtrl = useCalibrationKitControls(args);
  const stitchCtrl = useMultiShotStitchControls({
    kits: kitCtrl.kits,
    selectedKit: kitCtrl.selectedKit,
    activeKitId: kitCtrl.activeKitId,
    applyStitchedFrame: args.applyStitchedFrame,
    setStatusMessage: args.setStatusMessage,
  });
  return { ...kitCtrl, ...stitchCtrl };
}
