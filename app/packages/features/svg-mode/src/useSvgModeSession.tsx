import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collectComponentAnd2DSketchIds,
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

/**
 * Resolves which sketch Draw/SVG Extrude should target: the active sketch if one is open,
 * otherwise the newest visible sketch (including inside the 2D folder) containing closed regions.
 */
export function resolveTargetSketchForSvgExtrude(
  doc: ProjectDocument,
  summarize: (sk: SketchNode) => { readonly regionCount: number },
): { readonly sketch: SketchNode | null; readonly hasAnySketch: boolean } {
  if (doc.activeSketchId) {
    const active = getSketchNode(doc, doc.activeSketchId);
    if (active) return { sketch: active, hasAnySketch: true };
  }
  const sketchIds = collectComponentAnd2DSketchIds(doc);
  for (let i = sketchIds.length - 1; i >= 0; i -= 1) {
    const id = sketchIds[i];
    const sk = id !== undefined ? getSketchNode(doc, id) : undefined;
    if (sk && sk.visible && summarize(sk).regionCount > 0) {
      return { sketch: sk, hasAnySketch: true };
    }
  }
  return { sketch: null, hasAnySketch: sketchIds.length > 0 };
}

function runExtrudeForDocument(
  doc: ProjectDocument,
  mod: SvgModeFeatureApi,
  exit: () => void,
  onExtrudeSketch: SvgModeSessionBridge['onExtrudeSketch'],
  showToast: FeatureHostContext['toast']['show'],
): void {
  if (doc.activeSketchId) {
    const active = getSketchNode(doc, doc.activeSketchId);
    if (active) {
      runExtrudeForSketch(active, mod, exit, onExtrudeSketch, showToast);
      return;
    }
  }
  const resolved = resolveTargetSketchForSvgExtrude(doc, mod.summarizeSketchRegions);
  if (resolved.sketch) {
    exit();
    onExtrudeSketch({
      sketchId: resolved.sketch.id,
      fileName: `${resolved.sketch.name}.svg`,
    });
    return;
  }
  showToast(
    resolved.hasAnySketch
      ? 'Draw or import a closed region before extruding.'
      : 'Open a sketch before extruding.',
    'warn',
  );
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
    const dispatchForDoc = (mod: SvgModeFeatureApi): void => {
      runExtrudeForDocument(
        host.document.getDocument(),
        mod,
        exit,
        bridge.onExtrudeSketch,
        host.toast.show,
      );
    };
    if (feature) {
      dispatchForDoc(feature);
    } else {
      void ensureLoaded().then(dispatchForDoc);
    }
  }, [bridge.onExtrudeSketch, ensureLoaded, exit, feature, host.document, host.toast.show]);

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
