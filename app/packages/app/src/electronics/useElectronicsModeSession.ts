import { createElement, useCallback, useMemo } from 'react';
import {
  getMeshBodies,
  setElectronicsDataCommand,
  type ElectronicsProjectData,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { PcbCamHandoffSpec } from '../../../features/electronics-mode/src/model/pcbCamHandoff';
import type { EnclosureBodySummary } from '../../../features/electronics-mode/src/ui/Pcb3dEnclosurePanel';
import { useElectronicsModeSession as useFeatureElectronicsModeSession } from '../../../features/electronics-mode/src/useElectronicsModeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { LazyElectronicsChrome } from './LazyElectronicsChrome';
import { loadElectronicsModeFeature } from './electronicsModeLoader';
import { Pcb3dClashOverlay } from './Pcb3dClashOverlay';
import { usePcb3dAppCallbacks } from './usePcb3dAppCallbacks';
import { usePcbAutorouterCallback } from './usePcbAutorouterCallback';
import { useElectronicsLibraryCallbacks } from './useElectronicsLibraryCallbacks';
import { usePcbMfgAppCallbacks } from './usePcbMfgAppCallbacks';
import { useSpiceSimCallback } from './useSpiceSimCallback';

export type ElectronicsModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly onSendPcbToCam?: ((spec: PcbCamHandoffSpec) => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function collectEnclosureBodySummaries(doc: ProjectDocument): readonly EnclosureBodySummary[] {
  const bodies: EnclosureBodySummary[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.visible) bodies.push({ id: node.id, name: node.name });
  }
  for (const mb of getMeshBodies(doc)) {
    if (mb.visible && !bodies.some((b) => b.id === mb.id)) {
      bodies.push({ id: mb.id, name: mb.name });
    }
  }
  return bodies;
}

function renderPcb3dClashOverlay(p3d: ReturnType<typeof usePcb3dAppCallbacks>) {
  return createElement(Pcb3dClashOverlay, {
    clashes:
      p3d.clearanceReport?.findings.map((f) => ({
        id: f.id,
        refDes: f.refDes,
        severity: f.severity,
        boxMinMm: f.boxMinMm,
        boxMaxMm: f.boxMaxMm,
        worldPointMm: f.worldPointMm,
        message: f.message,
      })) ?? [],
    onFocusRefDes: p3d.setPcb3dFocusRefDes,
  });
}

/** App wrapper hosting the feature-owned Electronics Mode session; heavy 3D/pour code stays lazy. */
export function useElectronicsModeSession(deps: ElectronicsModeSessionDeps) {
  const { runtime, doc, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const mechanicalSketches = useMemo(
    () =>
      Object.values(doc.nodes)
        .filter((node): node is SketchNode => node.kind === 'sketch')
        .map((sk) => ({ id: sk.id, name: sk.name, entities: sk.entities })),
    [doc.nodes],
  );
  const enclosureBodies = useMemo(() => collectEnclosureBodySummaries(doc), [doc]);
  const commitElectronics = useCallback(
    (next: ElectronicsProjectData, label: string) => {
      runtime.store.dispatch(setElectronicsDataCommand(next, label));
    },
    [runtime],
  );
  const p3d = usePcb3dAppCallbacks({
    runtime,
    doc,
    mechanicalSketches,
    commitElectronics,
    showToast,
  });
  const mfg = usePcbMfgAppCallbacks({
    doc,
    onSendPcbToCam: deps.onSendPcbToCam,
    showToast,
  });
  const autorouter = usePcbAutorouterCallback({ commitElectronics, showToast });
  const libCallbacks = useElectronicsLibraryCallbacks({
    runtime,
    projectName: doc.name,
    commitElectronics,
    showToast,
  });
  const spiceCallbacks = useSpiceSimCallback({ showToast });
  const session = useFeatureElectronicsModeSession({
    host,
    electronics: doc.electronics,
    mechanicalSketches,
    enclosureBodies,
    ...p3d,
    ...mfg,
    ...autorouter,
    ...libCallbacks,
    ...spiceCallbacks,
    onCommitElectronics: commitElectronics,
    renderClashOverlay: () => renderPcb3dClashOverlay(p3d),
    onUndo: () => {
      runtime.toolManager.stepBack();
    },
    onRedo: () => {
      runtime.toolManager.stepForward();
    },
    renderChrome: (props) => createElement(LazyElectronicsChrome, props),
  });
  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'electronics-mode-session',
    featureId: 'electronics-mode',
    modeId: 'electronics',
    lazy: true,
    isActive: () => session.active,
  });
  const { enter: enterSession } = session;
  const enter = useCallback(async () => {
    await enterSession();
    await loadElectronicsModeFeature();
  }, [enterSession]);
  return { ...session, enter };
}

export type ElectronicsModeSession = ReturnType<typeof useElectronicsModeSession>;
