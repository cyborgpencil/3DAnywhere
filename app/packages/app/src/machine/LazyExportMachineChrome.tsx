import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  getSketchLayers,
  machineFileExtension,
  reconcileMachineExportSettings,
  setMachineExportSettingsCommand,
  swapMachineFileExtension,
  type CameraState,
  type MachineExportSettings,
  type MachineKind,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import type { ShowToast } from '../files/projectFileActions';
import { createOverlayProjector } from '../overlayProjector';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import {
  getLoadedMachineExportFeature,
  loadMachineExportFeature,
  type MachineExportModule,
} from './machineExportLoader';

const LAST_MACHINE_STORAGE_KEY = '3da.ui.lastMachineKind';

function readLastMachineKind(): MachineKind {
  try {
    const val = window.localStorage.getItem(LAST_MACHINE_STORAGE_KEY);
    if (val === 'pen-plotter' || val === 'drag-knife' || val === 'cnc-router') return val;
    return 'laser';
  } catch {
    return 'laser';
  }
}

function writeLastMachineKind(machine: MachineKind): void {
  try {
    window.localStorage.setItem(LAST_MACHINE_STORAGE_KEY, machine);
  } catch {
    // Ignore storage errors in private/restricted modes.
  }
}

function normalizedMachineFileName(settings: MachineExportSettings): string {
  const ext = machineFileExtension(
    settings.machine,
    settings.knifeFormat ?? 'gcode',
    settings.laserFormat ?? 'gcode',
  );
  const trimmed = (settings.fileName ?? '').trim();
  if (!trimmed) return `bracket${ext}`;
  if (trimmed.toLowerCase().endsWith(ext)) return trimmed;
  return swapMachineFileExtension(trimmed, ext);
}

export type LazyExportMachineChromeProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onClose: () => void;
};

type PlannedCnc = NonNullable<ReturnType<MachineExportModule['planMachineExport']>['cnc']>;

type SimSessionState = {
  readonly gcode: string;
  readonly fileName: string;
  readonly stock: NonNullable<PlannedCnc['stock']>;
  readonly cncPlan: PlannedCnc;
};

function useMachineExportModule(
  showToast: ShowToast,
  onClose: () => void,
): MachineExportModule | null {
  const [mod, setMod] = useState<MachineExportModule | null>(() => getLoadedMachineExportFeature());
  useEffect(() => {
    let alive = true;
    if (!mod) {
      void loadMachineExportFeature().then(
        (loaded) => {
          if (alive) setMod(loaded);
        },
        () => {
          if (alive) {
            showToast('Machine export tools could not be loaded.', 'warn');
            onClose();
          }
        },
      );
    }
    return () => {
      alive = false;
    };
  }, [mod, showToast, onClose]);
  return mod;
}

function buildExportHandlers(
  mod: MachineExportModule,
  props: LazyExportMachineChromeProps,
  settings: MachineExportSettings,
  setSimSession: (next: SimSessionState | null) => void,
): {
  readonly handleExport: () => void;
  readonly handleShare: () => void;
  readonly handleSimulate: () => void;
} {
  const handleExport = (): void => {
    const fileName = normalizedMachineFileName(settings);
    const saved: MachineExportSettings = { ...settings, fileName };
    const result = mod.generateMachineOutput(props.sketch, saved, props.doc.name);
    props.runtime.store.dispatch(setMachineExportSettingsCommand(saved));
    writeLastMachineKind(saved.machine);
    mod.downloadFile(new File([result.content], fileName, { type: 'text/plain;charset=utf-8' }));
    props.showToast(`Exported ${fileName}`);
    props.onClose();
  };

  const handleShare = (): void => {
    const fileName = normalizedMachineFileName(settings);
    const saved: MachineExportSettings = { ...settings, fileName };
    const result = mod.generateMachineOutput(props.sketch, saved, props.doc.name);
    props.runtime.store.dispatch(setMachineExportSettingsCommand(saved));
    writeLastMachineKind(saved.machine);
    const file = new File([result.content], fileName, { type: 'text/plain;charset=utf-8' });
    void mod.shareExportFile(file).then(
      (status) => {
        const toast = mod.formatShareExportToast(fileName, status);
        if (toast) props.showToast(toast);
      },
      () => {
        props.showToast('Share failed.', 'warn');
      },
    );
  };

  const handleSimulate = (): void => {
    const fileName = normalizedMachineFileName(settings);
    const saved: MachineExportSettings = { ...settings, fileName };
    const result = mod.generateMachineOutput(props.sketch, saved, props.doc.name);
    const cncPlan = result.plan.cnc;
    if (!cncPlan?.stock) return;
    setSimSession({ gcode: result.content, fileName, stock: cncPlan.stock, cncPlan });
  };

  return { handleExport, handleShare, handleSimulate };
}

/** Loads the Export for machine chunk on demand and renders the dialog + canvas order overlay. */
export function LazyExportMachineChrome(props: LazyExportMachineChromeProps): ReactElement | null {
  const mod = useMachineExportModule(props.showToast, props.onClose);
  const layers = useMemo(() => getSketchLayers(props.sketch), [props.sketch]);
  const [settings, setSettings] = useState<MachineExportSettings>(() =>
    reconcileMachineExportSettings(
      props.doc.machineExport,
      layers,
      readLastMachineKind(),
      props.doc.name,
    ),
  );
  const [simSession, setSimSession] = useState<SimSessionState | null>(null);

  useEffect(() => {
    setSettings((prev) =>
      reconcileMachineExportSettings(prev, layers, prev.machine, props.doc.name),
    );
  }, [layers, props.doc.name]);

  const liveCamera = useLiveOverlayCamera(props.camera);
  const projector = useMemo(
    () =>
      createOverlayProjector({
        camera: liveCamera,
        viewport: props.viewport,
        planeFrame: getActivePlaneFrame(props.doc),
      }),
    [liveCamera, props.doc, props.viewport],
  );

  if (!mod) return null;

  const plan = mod.planMachineExport(props.sketch, settings);
  const { CncSimulationWorkspace, ExportMachineDialog, ExportMachineOverlay } = mod;
  const { handleExport, handleShare, handleSimulate } = buildExportHandlers(
    mod,
    props,
    settings,
    setSimSession,
  );

  if (simSession) {
    return (
      <CncSimulationWorkspace
        width={props.viewport.width}
        height={props.viewport.height}
        fileName={simSession.fileName}
        gcode={simSession.gcode}
        stock={simSession.stock}
        cncPlan={simSession.cncPlan}
        toScreen={projector.toScreen}
        onBack={() => {
          setSimSession(null);
        }}
        onExport={handleExport}
      />
    );
  }

  return (
    <>
      <ExportMachineOverlay
        width={props.viewport.width}
        height={props.viewport.height}
        plan={plan}
        toScreen={projector.toScreen}
      />
      <ExportMachineDialog
        sketchName={props.sketch.name}
        layers={layers}
        settings={settings}
        plan={plan}
        onChange={setSettings}
        onCancel={props.onClose}
        onSimulate={handleSimulate}
        onShare={handleShare}
        onExport={handleExport}
      />
    </>
  );
}
