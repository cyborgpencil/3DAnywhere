import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getSketchNode, isFeatureEnabled, type NodeId, type ProjectDocument } from '@3da/core';
import type { LeftRailPartAction, OpenMenuKind, SketchLayersSectionProps } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { ShowToast } from '../files/projectFileActions';
import type { ArtworkSessions } from '../machine/artworkSessions';
import type { MachineExportSession } from '../machine/useMachineExport';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { activateSketchView } from '../sketchControllerHelpers';
import { createSketchOnBasePlane } from '../sketchViewCubeHandlers';
import {
  getLoadedSvgModeFeature,
  loadSvgModeFeature,
  type SvgModeFeatureModule,
} from './svgModeLoader';
import type { TraceSession } from './useTraceSession';

export type SvgModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly artwork: ArtworkSessions;
  readonly machineExport: MachineExportSession;
  readonly trace: TraceSession;
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly showToast: ShowToast;
};

function findOrCreateSketchForSvgMode(runtime: AppRuntime): void {
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId && getSketchNode(doc, doc.activeSketchId)) {
    activateSketchView(runtime, doc.activeSketchId);
    return;
  }
  const comp = doc.nodes[doc.activeComponentId];
  let foundId: NodeId | null = null;
  if (comp?.kind === 'component') {
    for (let i = comp.childIds.length - 1; i >= 0; i -= 1) {
      const id = comp.childIds[i];
      if (id !== undefined && doc.nodes[id]?.kind === 'sketch') {
        foundId = id;
        break;
      }
    }
  }
  if (!foundId) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind === 'sketch') {
        foundId = node.id;
        break;
      }
    }
  }
  if (foundId) activateSketchView(runtime, foundId);
  else createSketchOnBasePlane(runtime, 'XY');
}

function runExtrudeForSketch(
  sk: NonNullable<ReturnType<typeof getSketchNode>>,
  mod: SvgModeFeatureModule,
  exit: () => void,
  modelUi: ModelWorkspace,
  showToast: ShowToast,
): void {
  const summary = mod.summarizeSketchRegions(sk);
  if (summary.regionCount === 0) {
    showToast('Draw or import a closed region before extruding.', 'warn');
    return;
  }
  exit();
  modelUi.onExtrudeSvgSketch({
    sketchId: sk.id,
    fileName: `${sk.name}.svg`,
  });
}

function useSvgRailActionsMemo(
  deps: Pick<
    SvgModeSessionDeps,
    'artwork' | 'machineExport' | 'trace' | 'openMenu' | 'setOpenMenu'
  > & {
    readonly feature: SvgModeFeatureModule | null;
    readonly hasSketch: boolean;
    readonly hasExtrudeRegions: boolean;
    readonly onOpenSvgExtrude: () => void;
  },
): readonly LeftRailPartAction[] {
  const {
    feature,
    hasSketch,
    hasExtrudeRegions,
    artwork,
    machineExport,
    trace,
    openMenu,
    setOpenMenu,
    onOpenSvgExtrude,
  } = deps;
  return useMemo<readonly LeftRailPartAction[]>(() => {
    if (!feature) return [];
    return feature.buildSvgModeRailActions({
      layersOpen: openMenu === 'features',
      offsetOpen: artwork.offset.open,
      hatchOpen: artwork.hatch.open,
      strokeOutlineOpen: artwork.strokeOutline.open,
      combineRegionsOpen: artwork.combineRegions.open,
      traceOpen: trace.open,
      machineOpen: machineExport.open,
      hasSketch,
      hasExtrudeRegions,
      onToggleLayers: () => {
        setOpenMenu(openMenu === 'features' ? 'none' : 'features');
      },
      onOpenOffset: artwork.offset.openOffset,
      onOpenHatch: artwork.hatch.openHatch,
      onOpenStrokeOutline: artwork.strokeOutline.openStrokeOutline,
      onOpenCombineRegions: artwork.combineRegions.openCombineRegions,
      onOpenTrace: trace.openTrace,
      onOpenSvgExtrude,
      onOpenMachine: machineExport.openExportMachine,
    });
  }, [
    artwork.combineRegions.open,
    artwork.combineRegions.openCombineRegions,
    artwork.hatch.open,
    artwork.hatch.openHatch,
    artwork.offset.open,
    artwork.offset.openOffset,
    artwork.strokeOutline.open,
    artwork.strokeOutline.openStrokeOutline,
    feature,
    hasExtrudeRegions,
    hasSketch,
    machineExport.open,
    machineExport.openExportMachine,
    onOpenSvgExtrude,
    openMenu,
    setOpenMenu,
    trace.open,
    trace.openTrace,
  ]);
}

/** Lazily loads SVG Mode (Alt+4) chrome and coordinates Sketch layers, artwork, Trace, Extrude, and Machine tools. */
export function useSvgModeSession(deps: SvgModeSessionDeps) {
  const { runtime, doc, modelUi, artwork, machineExport, trace, openMenu, setOpenMenu, showToast } =
    deps;
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<SvgModeFeatureModule | null>(() =>
    getLoadedSvgModeFeature(),
  );

  const ensureLoaded = useCallback(async () => {
    const mod = await loadSvgModeFeature();
    setFeature(mod);
    return mod;
  }, []);

  const exit = useCallback(() => {
    trace.cancelTrace();
    artwork.cancelAll();
    machineExport.closeExportMachine();
    setActive(false);
  }, [artwork, machineExport, trace]);

  const enter = useCallback(
    async (afterEnter?: () => void) => {
      if (!isFeatureEnabled('svgMode')) return;
      findOrCreateSketchForSvgMode(runtime);
      modelUi.setAppMode('sketch');
      setActive(true);
      await ensureLoaded();
      afterEnter?.();
    },
    [ensureLoaded, modelUi, runtime],
  );

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'svg-mode-session',
        modeId: 'svg',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, runtime.modeHost],
  );

  const activeSketch = doc.activeSketchId ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
  const hasExtrudeRegions = useMemo(() => {
    if (!active || !activeSketch || !feature) return false;
    return feature.summarizeSketchRegions(activeSketch).regionCount > 0;
  }, [active, activeSketch, feature]);

  const openSvgExtrude = useCallback(() => {
    const curDoc = runtime.store.getDocument();
    const sk = curDoc.activeSketchId ? getSketchNode(curDoc, curDoc.activeSketchId) : undefined;
    if (!sk) {
      showToast('Open a sketch before extruding.', 'warn');
      return;
    }
    if (feature) runExtrudeForSketch(sk, feature, exit, modelUi, showToast);
    else {
      void ensureLoaded().then((mod) => {
        runExtrudeForSketch(sk, mod, exit, modelUi, showToast);
      });
    }
  }, [ensureLoaded, exit, feature, modelUi, runtime.store, showToast]);

  const railActions = useSvgRailActionsMemo({
    feature,
    hasSketch: activeSketch !== null,
    hasExtrudeRegions,
    artwork,
    machineExport,
    trace,
    openMenu,
    setOpenMenu,
    onOpenSvgExtrude: openSvgExtrude,
  });

  return {
    active,
    enter,
    exit,
    trace,
    railActions,
    openSvgExtrude,
    activeSketchName: activeSketch?.name,
  };
}

export type SvgModeSession = ReturnType<typeof useSvgModeSession>;

/** Wraps machine-export opening so triggered entry from Sketch/Part/Files auto-enters SVG Mode first. */
export function wrapMachineExportWithSvgMode(
  machineExport: MachineExportSession,
  svgMode: SvgModeSession,
): MachineExportSession {
  return {
    ...machineExport,
    openExportMachine: () => {
      if (svgMode.active) {
        machineExport.openExportMachine();
      } else {
        void svgMode.enter(() => {
          machineExport.openExportMachine();
        });
      }
    },
  };
}

/** Adapts screen props for SVG Mode when active, and strips SVG-only controls from Sketch Mode. */
export function withSvgModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly sketchLayers?: SketchLayersSectionProps | undefined;
    readonly onOpenHatch?: (() => void) | undefined;
    readonly onOpenStrokeOutline?: (() => void) | undefined;
    readonly onOpenCombineRegions?: (() => void) | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, svgMode: SvgModeSession): T & { readonly traceOpen?: boolean | undefined } {
  if (!svgMode.active) {
    if (screenProps.uiMode !== 'sketch') return screenProps;
    return {
      ...screenProps,
      sketchLayers: undefined,
      onOpenHatch: undefined,
      onOpenStrokeOutline: undefined,
      onOpenCombineRegions: undefined,
    };
  }
  const traceChrome = svgMode.trace.renderChrome();
  return {
    ...screenProps,
    uiMode: 'svg',
    contextName: svgMode.activeSketchName ?? screenProps.contextName,
    modeActions: svgMode.railActions,
    traceOpen: svgMode.trace.open,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || svgMode.trace.open,
    viewChrome: traceChrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="svg-workspace"
          panelLabel="SVG workspace"
          placement="workspace"
          modeLabel="svg"
          onResetPanel={() => {
            resetRegisteredMode('svg');
          }}
        >
          {traceChrome}
        </PanelErrorBoundary>
      </>
    ) : (
      screenProps.viewChrome
    ),
  };
}
