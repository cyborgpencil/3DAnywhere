import { createElement, Suspense, useMemo, type ReactNode } from 'react';
import type { CameraState, NodeId, ProjectDocument } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type { RailFlyoutItem } from '@3da/ui';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';
import {
  useTextEmbossSession as useFeatureTextEmbossSession,
  withTextEmbossScreenProps,
  type PickedTextFaceTarget,
  type TextEmbossSessionBridge,
} from '../../../features/sketch/src/text/useTextEmbossSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { resolvePickedFaceForTool } from '../solid-tools/solidToolsHelpers';
import { TextPreviewSvg } from './TextPreviewSvg';
import {
  getLoadedTextEmbossFeature,
  LazyTextEmbossPanel,
  loadTextEmbossFeature,
  type TextEmbossFeatureModule,
} from './textEmbossLoader';

export { withTextEmbossScreenProps };

export type TextEmbossSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly built: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly onBeforeOpen: () => void;
};

function resolveFaceTarget(
  doc: ProjectDocument,
  built: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): PickedTextFaceTarget | null {
  const picked = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
  if (!picked) return null;
  const plane = resolveFacePlane(doc, built, picked.face);
  if (!plane) return null;
  return {
    bodyId: picked.bodyId,
    face: picked.face,
    faceLabel: picked.faceLabel,
    frame: { originMm: plane.originMm, normal: plane.normal, xAxis: plane.xAxis },
  };
}

function resolveSketchHostBody(
  doc: ProjectDocument,
  sketchId: NodeId,
  meshes: readonly BodyMeshView[],
): NodeId | null {
  const sketch = doc.nodes[sketchId];
  const plane = sketch?.kind === 'sketch' ? doc.nodes[sketch.planeId] : undefined;
  if (plane?.kind === 'plane' && plane.source.kind === 'face') return plane.source.featureId;
  const realMesh = meshes.find((m) => !m.handleId.startsWith('preview-'));
  return realMesh?.featureId ?? realMesh?.handleId ?? null;
}

/** App wrapper hosting the feature-owned lazy Text / Emboss session (`text-emboss-session`). */
export function useTextEmbossSession(deps: TextEmbossSessionDeps) {
  const {
    runtime,
    doc,
    camera,
    viewport,
    built,
    meshes,
    selectedSolids,
    showToast,
    setAppMode,
    onBeforeOpen,
  } = deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const bridge = useMemo<TextEmbossSessionBridge<TextEmbossFeatureModule>>(
    () => ({
      getLoadedMod: getLoadedTextEmbossFeature,
      loadMod: loadTextEmbossFeature,
      resolveFaceTarget: () => resolveFaceTarget(doc, built, meshes, selectedSolids),
      resolveSketchHostBody: (d, sketchId) => resolveSketchHostBody(d, sketchId, meshes),
      setModelMode: () => {
        setAppMode('model');
      },
    }),
    [built, doc, meshes, selectedSolids, setAppMode],
  );

  const core = useFeatureTextEmbossSession({ host, doc, onBeforeOpen, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'text-emboss-session',
    featureId: 'sketch',
    modeId: 'part',
    lazy: true,
    isActive: () => core.open,
  });

  const panel = core.draft
    ? createElement(
        Suspense,
        { fallback: null },
        createElement(LazyTextEmbossPanel, {
          draft: core.draft,
          displayUnit: doc.units.displayUnit,
          loopCount: core.outlines?.loopCount ?? 0,
          exceededCap: core.outlines?.exceededCap ?? false,
          faceLabel: core.faceTarget?.faceLabel ?? null,
          hasFaceTarget: core.faceTarget !== null,
          onChange: core.onChange,
          onUseSelectedFace: core.onUseSelectedFace,
          onApply: core.apply,
          onCancel: core.cancel,
        }),
      )
    : null;
  const preview =
    core.draft?.context === 'sketch' && core.outlines && !core.outlines.exceededCap
      ? createElement(TextPreviewSvg, { doc, camera, viewport, loops: core.outlines.loops })
      : null;

  return {
    open: core.open,
    openInSketch: core.openInSketch,
    openInPart: core.openInPart,
    cancel: core.cancel,
    panel,
    preview,
  };
}

export type TextEmbossSession = ReturnType<typeof useTextEmbossSession>;

/** Wires `useTextEmbossSession` directly inside `useControllerScreenProps`. */
export function useWithTextEmbossScreenProps<
  T extends {
    readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
    readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
    readonly viewChrome: ReactNode;
    readonly canvasUnderlay?: ReactNode | undefined;
  },
>(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: string;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly modelUi: {
    readonly lastRebuild?: RebuildResult | null | undefined;
    readonly builtMeshes?: readonly BodyMeshView[] | undefined;
    readonly selectedSolids: readonly ModelSelectionRef[];
    readonly setAppMode: (mode: 'model') => void;
    readonly cancelExtrude: () => void;
    readonly cancelRevolve: () => void;
    readonly booleanSession: { readonly cancelBoolean: () => void };
    readonly hole: { readonly cancelDraft: () => void };
    readonly fillet: { readonly cancelDraft: () => void };
  };
  readonly cancelOthers: readonly (() => void)[];
  readonly screen: T;
}): T {
  const session = useTextEmbossSession({
    runtime: args.runtime,
    doc: args.doc,
    camera: args.camera,
    viewport: args.viewport,
    built: args.modelUi.lastRebuild ?? null,
    meshes: args.modelUi.builtMeshes ?? [],
    selectedSolids: args.modelUi.selectedSolids,
    showToast: args.showToast,
    setAppMode: args.modelUi.setAppMode,
    onBeforeOpen: () => {
      for (const fn of args.cancelOthers) fn();
      args.modelUi.cancelExtrude();
      args.modelUi.cancelRevolve();
      args.modelUi.booleanSession.cancelBoolean();
      args.modelUi.hole.cancelDraft();
      args.modelUi.fillet.cancelDraft();
    },
  });
  return withTextEmbossScreenProps(args.screen, session, args.uiMode);
}
