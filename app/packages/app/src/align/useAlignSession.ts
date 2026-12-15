import { useMemo } from 'react';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { Point2D } from '@3da/core';
import type { UniversalSnapKind } from '../../../features/ref-center-snap/src/types';
import {
  useAlignSession as useFeatureAlignSession,
  type AlignFeatureSessionBridge,
  type AlignSession as FeatureAlignSession,
} from '../../../features/alignment-tools/src/useAlignSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { loadAlignFeature, type AlignFeatureModule } from './alignFeatureLoader';
import {
  commitAlignTransforms,
  resolvePreselection,
  syncAlignExternalPreview,
} from './alignSessionHelpers';

export type AlignSession = FeatureAlignSession<AlignFeatureModule>;

const ALIGN_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'edge-midpoint',
  'face-center',
  'part-center',
]);

function resolveSnapEntity(
  mod: AlignFeatureModule,
  solids: readonly WorldSolidMesh[],
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  hit: ModelSelectionRef | null,
  pointPx?: Point2D,
) {
  if (!pointPx || !runtime.snapSettings.getSettings().enabled) return null;
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  const units = runtime.store.getDocument().units;
  const match = probeUniversalSnap({
    worldView,
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    enabled: true,
    coarse: runtime.getLastInputDevice() === 'touch',
    includeKinds: ALIGN_SNAP_KINDS,
    displayUnit: units.displayUnit,
    precision: units.precision,
  });
  if (!match || match.target.kind === 'rect-midpoint') return null;
  if (match.target.kind === 'part-center' && (hit?.kind === 'face' || hit?.kind === 'edge')) {
    return null;
  }
  const solid = solids.find((s) => s.handleId === match.target.handleId);
  if (!solid) return null;
  const selectionRef: ModelSelectionRef =
    match.target.kind === 'edge-midpoint' && match.target.edgeId !== undefined
      ? {
          kind: 'edge',
          handleId: match.target.handleId,
          edgeId: match.target.edgeId,
          pointMm: match.target.worldMm,
        }
      : match.target.kind === 'face-center' && match.target.faceId !== undefined
        ? {
            kind: 'face',
            handleId: match.target.handleId,
            faceId: match.target.faceId,
            pointMm: match.target.worldMm,
          }
        : {
            kind: 'vertex',
            handleId: match.target.handleId,
            pointMm: match.target.worldMm,
          };
  const extracted = mod.extractAlignEntityFromSolid(
    selectionRef,
    solid,
    runtime.store.getDocument(),
    modelUi.lastRebuild ?? null,
  );
  if (!extracted) return null;
  if (selectionRef.kind === 'edge' || selectionRef.kind === 'face') return extracted;
  return { ...extracted, elementLabel: `${extracted.bodyLabel} · ${match.target.label}` };
}

/** App wrapper hosting the lazily loaded feature-owned Part Align session (`alignment-tools`). */
export function useAlignSession(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  uiMode: 'sketch' | 'part',
  onBeforeOpen: () => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): AlignSession {
  const host = useAppFeatureHost({ runtime, showToast });
  const doc = runtime.store.getDocument();

  const bridge = useMemo<AlignFeatureSessionBridge<AlignFeatureModule>>(
    () => ({
      loadFeature: loadAlignFeature,
      syncExternalPreview: (args) => {
        syncAlignExternalPreview({ ...args, runtime });
      },
      scheduleSnapPreload: scheduleRefSnapPreload,
      clearUniversalSnap,
      probeHoverSnap: (solids, pointPx) => {
        const worldView = getLoadedWorldView();
        if (!worldView) return;
        const units = runtime.store.getDocument().units;
        probeUniversalSnap({
          worldView,
          camera: runtime.store.getCamera(),
          viewport: runtime.getCanvasSize(),
          pointerPx: pointPx,
          solids,
          enabled: runtime.snapSettings.getSettings().enabled,
          coarse: runtime.getLastInputDevice() === 'touch',
          includeKinds: ALIGN_SNAP_KINDS,
          displayUnit: units.displayUnit,
          precision: units.precision,
        });
      },
      resolveSnapEntity: (mod, solids, hit, pointPx) =>
        resolveSnapEntity(mod, solids, runtime, modelUi, hit, pointPx),
      resolvePreselection: (mod) => resolvePreselection(mod, modelUi, runtime),
      commitTransforms: (args) => {
        if (!args.result.ok) return;
        commitAlignTransforms({
          ...args,
          result: args.result,
          runtime,
          showToast,
        });
      },
    }),
    [modelUi, runtime, showToast],
  );

  const session = useFeatureAlignSession({
    host,
    doc,
    solids: modelUi.solids,
    lastRebuildResult: modelUi.lastRebuild ?? null,
    uiMode,
    onBeforeOpen,
    bridge,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'align-session',
    featureId: 'alignment-tools',
    modeId: 'part',
    lazy: true,
    isActive: () => session.open,
  });

  return session;
}
