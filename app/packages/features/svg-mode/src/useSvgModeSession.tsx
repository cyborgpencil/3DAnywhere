import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getSketchNode,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { LeftRailPartAction, OpenMenuKind } from '@3da/ui';
import type * as SvgModeApi from './index';

export type SvgModeFeatureApi = Pick<typeof SvgModeApi, 'buildSvgModeRailActions'> & {
  readonly summarizeSketchRegions: (sk: SketchNode) => { readonly regionCount: number };
};

export type SvgModeSessionBridge = {
  readonly loadFeature: () => Promise<SvgModeFeatureApi>;
  readonly getLoadedFeature: () => SvgModeFeatureApi | null;
  readonly ensureSketchReady: () => void;
  readonly enterSketchAppMode: () => void;
  readonly onExtrudeSketch: (args: {
    readonly sketchId: NodeId;
    readonly fileName: string;
  }) => void;
  readonly cancelAllTools: () => void;
  readonly artwork: {
    readonly offset: { readonly open: boolean; readonly openOffset: () => void };
    readonly hatch: { readonly open: boolean; readonly openHatch: () => void };
    readonly strokeOutline: { readonly open: boolean; readonly openStrokeOutline: () => void };
    readonly combineRegions: { readonly open: boolean; readonly openCombineRegions: () => void };
  };
  readonly machineExport: {
    readonly open: boolean;
    readonly openExportMachine: () => void;
  };
  readonly trace: {
    readonly open: boolean;
    readonly openTrace: () => void;
  };
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
};

export type SvgModeFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly bridge: SvgModeSessionBridge;
};

function runExtrudeForSketch(
  sk: SketchNode,
  mod: SvgModeFeatureApi,
  exit: () => void,
  onExtrudeSketch: SvgModeSessionBridge['onExtrudeSketch'],
  showToast: FeatureHostContext['toast']['show'],
): void {
  const summary = mod.summarizeSketchRegions(sk);
  if (summary.regionCount === 0) {
    showToast('Draw or import a closed region before extruding.', 'warn');
    return;
  }
  exit();
  onExtrudeSketch({
    sketchId: sk.id,
    fileName: `${sk.name}.svg`,
  });
}

function useSvgRailActionsMemo(
  feature: SvgModeFeatureApi | null,
  bridge: SvgModeSessionBridge,
  hasSketch: boolean,
  hasExtrudeRegions: boolean,
  onOpenSvgExtrude: () => void,
): readonly LeftRailPartAction[] {
  return useMemo<readonly LeftRailPartAction[]>(() => {
    if (!feature) return [];
    return feature.buildSvgModeRailActions({
      layersOpen: bridge.openMenu === 'features',
      offsetOpen: bridge.artwork.offset.open,
      hatchOpen: bridge.artwork.hatch.open,
      strokeOutlineOpen: bridge.artwork.strokeOutline.open,
      combineRegionsOpen: bridge.artwork.combineRegions.open,
      traceOpen: bridge.trace.open,
      machineOpen: bridge.machineExport.open,
      hasSketch,
      hasExtrudeRegions,
      onToggleLayers: () => {
        bridge.setOpenMenu(bridge.openMenu === 'features' ? 'none' : 'features');
      },
      onOpenOffset: bridge.artwork.offset.openOffset,
      onOpenHatch: bridge.artwork.hatch.openHatch,
      onOpenStrokeOutline: bridge.artwork.strokeOutline.openStrokeOutline,
      onOpenCombineRegions: bridge.artwork.combineRegions.openCombineRegions,
      onOpenTrace: bridge.trace.openTrace,
      onOpenSvgExtrude,
      onOpenMachine: bridge.machineExport.openExportMachine,
    });
  }, [bridge, feature, hasExtrudeRegions, hasSketch, onOpenSvgExtrude]);
}

/** Feature-owned SVG Mode (`Alt+4`) session hook using `FeatureHostContext`. */
export function useSvgModeSession(deps: SvgModeFeatureSessionDeps) {
  const { host, doc, bridge } = deps;
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<SvgModeFeatureApi | null>(() => bridge.getLoadedFeature());

  const ensureLoaded = useCallback(async () => {
    const mod = await bridge.loadFeature();
    setFeature(mod);
    return mod;
  }, [bridge]);

  const exit = useCallback(() => {
    bridge.cancelAllTools();
    setActive(false);
  }, [bridge]);

  const enter = useCallback(
    async (afterEnter?: () => void) => {
      bridge.ensureSketchReady();
      bridge.enterSketchAppMode();
      setActive(true);
      await ensureLoaded();
      afterEnter?.();
    },
    [bridge, ensureLoaded],
  );

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'svg-mode-session',
        modeId: 'svg',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, host.modeHost],
  );

  const activeSketch = doc.activeSketchId ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
  const hasExtrudeRegions = useMemo(() => {
    if (!active || !activeSketch || !feature) return false;
    return feature.summarizeSketchRegions(activeSketch).regionCount > 0;
  }, [active, activeSketch, feature]);

  const openSvgExtrude = useCallback(() => {
    const curDoc = host.document.getDocument();
    const sk = curDoc.activeSketchId ? getSketchNode(curDoc, curDoc.activeSketchId) : undefined;
    if (!sk) {
      host.toast.show('Open a sketch before extruding.', 'warn');
      return;
    }
    if (feature) {
      runExtrudeForSketch(sk, feature, exit, bridge.onExtrudeSketch, host.toast.show);
    } else {
      void ensureLoaded().then((mod) => {
        runExtrudeForSketch(sk, mod, exit, bridge.onExtrudeSketch, host.toast.show);
      });
    }
  }, [bridge.onExtrudeSketch, ensureLoaded, exit, feature, host.document, host.toast]);

  const railActions = useSvgRailActionsMemo(
    feature,
    bridge,
    activeSketch !== null,
    hasExtrudeRegions,
    openSvgExtrude,
  );

  return {
    active,
    enter,
    exit,
    railActions,
    openSvgExtrude,
    activeSketchName: activeSketch?.name,
  };
}
