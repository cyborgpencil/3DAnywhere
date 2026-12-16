import { useMemo, type ReactNode } from 'react';
import { getSketchNode, isFeatureEnabled, type NodeId, type ProjectDocument } from '@3da/core';
import type { LeftRailPartAction, OpenMenuKind, SketchLayersSectionProps } from '@3da/ui';
import {
  useSvgModeSession as useFeatureSvgModeSession,
  type SvgModeSessionBridge,
} from '../../../features/svg-mode/src/useSvgModeSession';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { ShowToast } from '../files/projectFileActions';
import type { ArtworkSessions } from '../machine/artworkSessions';
import type { MachineExportSession } from '../machine/useMachineExport';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { activateSketchView } from '../sketchControllerHelpers';
import { createSketchOnBasePlane } from '../sketchViewCubeHandlers';
import { getLoadedSvgModeFeature, loadSvgModeFeature } from './svgModeLoader';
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

/** App wrapper hosting the lazily loaded feature-owned SVG Mode (`Alt+4`) session. */
export function useSvgModeSession(deps: SvgModeSessionDeps) {
  const { runtime, doc, modelUi, artwork, machineExport, trace, openMenu, setOpenMenu, showToast } =
    deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const bridge = useMemo<SvgModeSessionBridge>(
    () => ({
      loadFeature: loadSvgModeFeature,
      getLoadedFeature: getLoadedSvgModeFeature,
      ensureSketchReady: () => {
        findOrCreateSketchForSvgMode(runtime);
      },
      enterSketchAppMode: () => {
        modelUi.setAppMode('sketch');
      },
      onExtrudeSketch: modelUi.onExtrudeSvgSketch,
      cancelAllTools: () => {
        trace.cancelTrace();
        artwork.cancelAll();
        machineExport.closeExportMachine();
      },
      artwork,
      machineExport,
      trace,
      openMenu,
      setOpenMenu,
    }),
    [artwork, machineExport, modelUi, openMenu, runtime, setOpenMenu, trace],
  );

  const session = useFeatureSvgModeSession({ host, doc, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'svg-mode-session',
    featureId: 'svg-mode',
    modeId: 'svg',
    lazy: true,
    isActive: () => session.active,
  });

  return {
    ...session,
    trace,
    runtime,
    showToast,
    openMachineExport: machineExport.openExportMachine,
    ensureSketchReady: () => {
      findOrCreateSketchForSvgMode(runtime);
    },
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
      if (svgMode.active || isFeatureEnabled('drawMode')) {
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
    if (screenProps.uiMode !== 'sketch' || isFeatureEnabled('drawMode')) return screenProps;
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
