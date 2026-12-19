import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ModeId,
  RenderFinishId,
  RenderLightingPresetId,
  RenderLookSpec,
  RenderSnapshotScale,
  RenderTurntableSpeed,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import {
  applyLightingPresetToPrefs,
  buildRenderLookSpec,
  clampRenderLookValues,
  defaultRenderModePrefs,
  loadRenderModePrefs,
  saveRenderModePrefs,
  type RenderModePrefs,
} from './renderModePresets';

export type RenderPanelKind = 'lighting' | 'material' | 'stage' | null;

export type RenderCanvasHandle = HTMLCanvasElement & {
  captureRenderSnapshot?: ((scale?: 1 | 2) => string | null) | undefined;
};

export type RenderModeSessionDeps = {
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onReturnToMode: (targetMode: ModeId) => void;
  readonly onTurntableStep: (deltaYawRad: number) => void;
  readonly onCapturePng?: ((scale: RenderSnapshotScale) => string | null) | undefined;
};

export type RenderModeChromeProps = {
  readonly panel: RenderPanelKind;
  readonly prefs: RenderModePrefs;
  readonly previousMode: ModeId;
  readonly hasCarvedStock: boolean;
  readonly showCarvedStock: boolean;
  readonly cleanView: boolean;
  readonly turntablePlaying: boolean;
  readonly onReturn: () => void;
  readonly onSelectPreset: (id: RenderLightingPresetId) => void;
  readonly onResetPreset: () => void;
  readonly onUpdatePrefs: (patch: Partial<RenderModePrefs>) => void;
  readonly onSelectFinish: (finish: RenderFinishId) => void;
  readonly onToggleCarvedStock: () => void;
  readonly onToggleCleanView: () => void;
  readonly onToggleTurntable: () => void;
  readonly onSelectTurntableSpeed: (speed: RenderTurntableSpeed) => void;
  readonly onSelectSnapshotScale: (scale: RenderSnapshotScale) => void;
  readonly onCaptureSnapshot: () => void;
};

const MODE_LABELS: Readonly<Partial<Record<ModeId, string>>> = {
  cam: 'CAM',
  part: 'Part',
  mesh: 'Mesh',
  draw: 'Draw',
  sketch: 'Sketch',
  svg: 'SVG',
  scan: 'Scan',
  motion: 'Motion',
  materials: 'Materials',
  measure: 'Measure',
};

function capturePngFromWorldCanvas(
  scale: RenderSnapshotScale,
  onCapturePng?: (scale: RenderSnapshotScale) => string | null,
): string | null {
  return onCapturePng ? onCapturePng(scale) : null;
}

function triggerPngDownload(dataUrl: string, scale: RenderSnapshotScale): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `3da-render-snapshot-${String(scale)}x.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function useRenderCleanViewEffects(
  active: boolean,
  cleanView: boolean,
  onExitClean: () => void,
): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (active && cleanView) document.body.dataset.renderCleanView = 'true';
    else delete document.body.dataset.renderCleanView;
    return () => {
      delete document.body.dataset.renderCleanView;
    };
  }, [active, cleanView]);

  useEffect(() => {
    if (!active || !cleanView) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onExitClean();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [active, cleanView, onExitClean]);
}

function useRenderTurntableLoop(
  active: boolean,
  playing: boolean,
  speed: RenderTurntableSpeed,
  onStep: (deltaYawRad: number) => void,
  onPause: () => void,
): void {
  const stepRef = useRef(onStep);
  stepRef.current = onStep;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    if (!active || !playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      stepRef.current(dtSec * speedRef.current * 0.45);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-testid="world-view-canvas"]')) onPause();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [active, onPause, playing]);
}

function makeRenderRailAction(
  id: string,
  testId: string,
  label: string,
  icon: LeftRailPartAction['icon'],
  active: boolean,
  onTap: () => void,
  tooltipLabel?: string,
): LeftRailPartAction {
  return {
    id,
    testId,
    label,
    tooltipLabel,
    icon,
    disabledReason: '',
    enabled: true,
    active,
    onTap,
  };
}

function buildRenderRailActions(args: {
  readonly previousMode: ModeId;
  readonly panel: RenderPanelKind;
  readonly cleanView: boolean;
  readonly turntablePlaying: boolean;
  readonly onReturn: () => void;
  readonly onTogglePanel: (target: Exclude<RenderPanelKind, null>) => void;
  readonly onToggleTurntable: () => void;
  readonly onToggleCleanView: () => void;
  readonly onCaptureSnapshot: () => void;
}): readonly LeftRailPartAction[] {
  const prevLabel = MODE_LABELS[args.previousMode] ?? 'Part';
  const isPanel = (p: Exclude<RenderPanelKind, null>) => args.panel === p && !args.cleanView;
  const items: Array<Parameters<typeof makeRenderRailAction>> = [
    [
      'render-return',
      'render-return-btn',
      'Return',
      'chevl',
      false,
      args.onReturn,
      `Return to ${prevLabel}`,
    ],
    [
      'render-lighting',
      'render-rail-lighting',
      'Lighting',
      'iso',
      isPanel('lighting'),
      () => {
        args.onTogglePanel('lighting');
      },
    ],
    [
      'render-material',
      'render-rail-material',
      'Material',
      'layers',
      isPanel('material'),
      () => {
        args.onTogglePanel('material');
      },
    ],
    [
      'render-stage',
      'render-rail-stage',
      'Stage',
      'grid',
      isPanel('stage'),
      () => {
        args.onTogglePanel('stage');
      },
    ],
    [
      'render-turntable',
      'render-rail-turntable',
      'Turntable',
      'rotate',
      args.turntablePlaying,
      args.onToggleTurntable,
    ],
    [
      'render-clean',
      'render-rail-clean',
      'Clean View',
      'eyeOff',
      args.cleanView,
      args.onToggleCleanView,
    ],
    [
      'render-snapshot',
      'render-rail-snapshot',
      'Snapshot',
      'fitAll',
      false,
      args.onCaptureSnapshot,
    ],
  ];
  return items.map((tuple) => makeRenderRailAction(...tuple));
}

function useRenderPrefsState() {
  const [prefs, setPrefs] = useState<RenderModePrefs>(() => loadRenderModePrefs());
  const updatePrefs = useCallback((patch: Partial<RenderModePrefs>) => {
    setPrefs((cur) => {
      const next = clampRenderLookValues(patch, cur);
      saveRenderModePrefs(next);
      return next;
    });
  }, []);
  const onSelectPreset = useCallback((id: RenderLightingPresetId) => {
    setPrefs((cur) => {
      const next = applyLightingPresetToPrefs(id, cur);
      saveRenderModePrefs(next);
      return next;
    });
  }, []);
  const onResetPreset = useCallback(() => {
    setPrefs((cur) => {
      const next = applyLightingPresetToPrefs(cur.presetId, defaultRenderModePrefs());
      saveRenderModePrefs(next);
      return next;
    });
  }, []);
  return { prefs, updatePrefs, onSelectPreset, onResetPreset };
}

function useRenderSessionFlags() {
  const [active, setActive] = useState(false);
  const [previousMode, setPreviousMode] = useState<ModeId>('part');
  const [panel, setPanel] = useState<RenderPanelKind>('lighting');
  const [cleanView, setCleanView] = useState(false);
  const [turntablePlaying, setTurntablePlaying] = useState(false);
  const [showCarvedStock, setShowCarvedStock] = useState(true);
  const [hasCarvedStock, setHasCarvedStock] = useState(false);
  const [lastSnapshotUrl, setLastSnapshotUrl] = useState<string | null>(null);
  return {
    active,
    setActive,
    previousMode,
    setPreviousMode,
    panel,
    setPanel,
    cleanView,
    setCleanView,
    turntablePlaying,
    setTurntablePlaying,
    showCarvedStock,
    setShowCarvedStock,
    hasCarvedStock,
    setHasCarvedStock,
    lastSnapshotUrl,
    setLastSnapshotUrl,
  };
}

type RenderSessionFlags = ReturnType<typeof useRenderSessionFlags>;

function useRenderSessionActions(
  f: RenderSessionFlags,
  prefs: RenderModePrefs,
  deps: RenderModeSessionDeps,
) {
  const enter = useCallback(
    (fromMode: ModeId, carvedStockAvailable: boolean) => {
      f.setPreviousMode(fromMode === 'render' ? 'part' : fromMode);
      f.setHasCarvedStock(carvedStockAvailable);
      if (carvedStockAvailable) f.setShowCarvedStock(true);
      f.setPanel('lighting');
      f.setCleanView(false);
      f.setTurntablePlaying(false);
      f.setActive(true);
    },
    [f],
  );
  const exitSilent = useCallback(() => {
    f.setActive(false);
    f.setCleanView(false);
    f.setTurntablePlaying(false);
  }, [f]);
  const exitToPrevious = useCallback(() => {
    const target = f.previousMode === 'render' ? 'part' : f.previousMode;
    exitSilent();
    deps.onReturnToMode(target);
  }, [deps, exitSilent, f.previousMode]);
  const onCaptureSnapshot = useCallback(() => {
    const dataUrl = capturePngFromWorldCanvas(prefs.snapshotScale, deps.onCapturePng);
    if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
      deps.showToast('Could not capture snapshot', 'warn');
      return;
    }
    f.setLastSnapshotUrl(dataUrl);
    triggerPngDownload(dataUrl, prefs.snapshotScale);
    deps.showToast(`Snapshot saved: 3da-render-snapshot-${String(prefs.snapshotScale)}x.png`);
  }, [deps, f, prefs.snapshotScale]);
  const togglePanel = useCallback(
    (target: Exclude<RenderPanelKind, null>) => {
      f.setCleanView(false);
      f.setPanel((cur) => (cur === target ? null : target));
    },
    [f],
  );
  const toggleTurntable = useCallback(() => {
    f.setTurntablePlaying((v) => !v);
  }, [f]);
  const toggleCleanView = useCallback(() => {
    f.setCleanView((v) => !v);
  }, [f]);
  return {
    enter,
    exitSilent,
    exitToPrevious,
    onCaptureSnapshot,
    togglePanel,
    toggleTurntable,
    toggleCleanView,
  };
}

function buildRenderChromeProps(args: {
  readonly f: RenderSessionFlags;
  readonly prefs: RenderModePrefs;
  readonly updatePrefs: (patch: Partial<RenderModePrefs>) => void;
  readonly onSelectPreset: (id: RenderLightingPresetId) => void;
  readonly onResetPreset: () => void;
  readonly actions: ReturnType<typeof useRenderSessionActions>;
}): RenderModeChromeProps {
  const { f, prefs, updatePrefs, onSelectPreset, onResetPreset, actions } = args;
  return {
    panel: f.panel,
    prefs,
    previousMode: f.previousMode,
    hasCarvedStock: f.hasCarvedStock,
    showCarvedStock: f.showCarvedStock,
    cleanView: f.cleanView,
    turntablePlaying: f.turntablePlaying,
    onReturn: actions.exitToPrevious,
    onSelectPreset,
    onResetPreset,
    onUpdatePrefs: updatePrefs,
    onSelectFinish: (finish) => {
      updatePrefs({ finish });
    },
    onToggleCarvedStock: () => {
      f.setShowCarvedStock((v) => !v);
    },
    onToggleCleanView: actions.toggleCleanView,
    onToggleTurntable: actions.toggleTurntable,
    onSelectTurntableSpeed: (turntableSpeed) => {
      updatePrefs({ turntableSpeed });
    },
    onSelectSnapshotScale: (snapshotScale) => {
      updatePrefs({ snapshotScale });
    },
    onCaptureSnapshot: actions.onCaptureSnapshot,
  };
}

export function useRenderModeSession(deps: RenderModeSessionDeps) {
  const f = useRenderSessionFlags();
  const { prefs, updatePrefs, onSelectPreset, onResetPreset } = useRenderPrefsState();
  const exitClean = useCallback(() => {
    f.setCleanView(false);
  }, [f]);
  const pauseTurntable = useCallback(() => {
    f.setTurntablePlaying(false);
  }, [f]);
  useRenderCleanViewEffects(f.active, f.cleanView, exitClean);
  useRenderTurntableLoop(
    f.active,
    f.turntablePlaying,
    prefs.turntableSpeed,
    deps.onTurntableStep,
    pauseTurntable,
  );
  const actions = useRenderSessionActions(f, prefs, deps);
  const renderLook: RenderLookSpec = useMemo(
    () => buildRenderLookSpec(prefs, f.active, f.cleanView),
    [f.active, f.cleanView, prefs],
  );
  const railActions = useMemo(
    () =>
      buildRenderRailActions({
        previousMode: f.previousMode,
        panel: f.panel,
        cleanView: f.cleanView,
        turntablePlaying: f.turntablePlaying,
        onReturn: actions.exitToPrevious,
        onTogglePanel: actions.togglePanel,
        onToggleTurntable: actions.toggleTurntable,
        onToggleCleanView: actions.toggleCleanView,
        onCaptureSnapshot: actions.onCaptureSnapshot,
      }),
    [actions, f.cleanView, f.panel, f.previousMode, f.turntablePlaying],
  );
  const chromeProps = buildRenderChromeProps({
    f,
    prefs,
    updatePrefs,
    onSelectPreset,
    onResetPreset,
    actions,
  });
  return {
    active: f.active,
    previousMode: f.previousMode,
    panel: f.panel,
    prefs,
    cleanView: f.cleanView,
    turntablePlaying: f.turntablePlaying,
    showCarvedStock: f.showCarvedStock,
    lastSnapshotUrl: f.lastSnapshotUrl,
    renderLook,
    railActions,
    chromeProps,
    enter: actions.enter,
    exitSilent: actions.exitSilent,
    exitToPrevious: actions.exitToPrevious,
    setHasCarvedStock: f.setHasCarvedStock,
  };
}
