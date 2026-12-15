import {
  createElement,
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  isFeatureEnabled,
  type CameraState,
  type FacePlaneSource,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type { RailFlyoutItem } from '@3da/ui';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { resolvePickedFaceForTool } from '../solid-tools/solidToolsHelpers';
import type { TextEmbossDraft } from './TextEmbossPanel';
import { TextPreviewSvg } from './TextPreviewSvg';
import type { TextPlaneFrameInput } from './textEmbossFeature';
import {
  getLoadedTextEmbossFeature,
  loadTextEmbossFeature,
  type TextEmbossFeatureModule,
} from './textEmbossLoader';

const LazyTextEmbossPanel = lazy(async () => {
  const mod = await import('./TextEmbossPanel');
  return { default: mod.TextEmbossPanel };
});

type PickedFaceTarget = {
  readonly bodyId: NodeId;
  readonly face: FacePlaneSource;
  readonly faceLabel: string;
  readonly frame: TextPlaneFrameInput;
};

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

function defaultTextDraft(context: 'sketch' | 'part'): TextEmbossDraft {
  return {
    context,
    text: '3DA',
    mode: context === 'sketch' ? 'sketch' : 'emboss',
    depthMm: 1.2,
    heightMm: 8,
    strokeWidthMm: 1.2,
    spacingMm: 1.2,
    align: 'center',
    xMm: 0,
    yMm: 0,
    angleDeg: 0,
  };
}

function resolveFaceTarget(
  doc: ProjectDocument,
  built: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): PickedFaceTarget | null {
  const picked = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
  if (!picked) return null;
  const plane = resolveFacePlane(doc, built, picked.face);
  if (!plane) return null;
  return {
    bodyId: picked.bodyId,
    face: picked.face,
    faceLabel: picked.faceLabel,
    frame: {
      originMm: plane.originMm,
      normal: plane.normal,
      xAxis: plane.xAxis,
    },
  };
}

function resolveSketchHostBody(
  doc: ProjectDocument,
  sketchId: NodeId,
  meshes: readonly BodyMeshView[],
): NodeId | null {
  const sketch = doc.nodes[sketchId];
  const plane = sketch?.kind === 'sketch' ? doc.nodes[sketch.planeId] : undefined;
  if (plane?.kind === 'plane' && plane.source.kind === 'face') {
    return plane.source.featureId;
  }
  const realMesh = meshes.find((m) => !m.handleId.startsWith('preview-'));
  return realMesh?.featureId ?? realMesh?.handleId ?? null;
}

function commitTextDraft(args: {
  readonly mod: TextEmbossFeatureModule;
  readonly runtime: AppRuntime;
  readonly draft: TextEmbossDraft;
  readonly faceTarget: PickedFaceTarget | null;
  readonly meshes: readonly BodyMeshView[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly close: () => void;
}): void {
  const { mod, runtime, draft, faceTarget, meshes, showToast, setAppMode, close } = args;
  const doc = runtime.store.getDocument();
  const options = {
    text: draft.text,
    heightMm: draft.heightMm,
    strokeWidthMm: draft.strokeWidthMm,
    spacingMm: draft.spacingMm,
    align: draft.align,
    xMm: draft.xMm,
    yMm: draft.yMm,
    angleDeg: draft.angleDeg,
  };
  let result;
  if (draft.context === 'sketch' && doc.activeSketchId) {
    result = mod.buildSketchTextApplyCommands({
      doc,
      sketchId: doc.activeSketchId,
      options,
      mode: draft.mode,
      depthMm: draft.depthMm,
      targetBodyId: resolveSketchHostBody(doc, doc.activeSketchId, meshes),
      nextId: runtime.nextId,
    });
  } else {
    result = mod.buildPartFaceTextApplyCommands({
      doc,
      face: faceTarget?.face ?? null,
      planeFrame: faceTarget?.frame ?? null,
      hostBodyId: faceTarget?.bodyId ?? null,
      faceLabel: faceTarget?.faceLabel ?? null,
      options,
      mode: draft.mode === 'sketch' ? 'emboss' : draft.mode,
      depthMm: draft.depthMm,
      nextId: runtime.nextId,
    });
  }
  if (result.exceededCap) {
    showToast('Text exceeds 12,000 segments. Shorten text or widen stroke.', 'warn');
    return;
  }
  if (result.commands.length === 0) {
    showToast('Select a planar face or enter text before applying.', 'warn');
    return;
  }
  if (!runtime.store.dispatchBatch(result.label, [...result.commands])) return;
  close();
  if (draft.mode !== 'sketch') setAppMode('model');
  const label =
    draft.mode === 'sketch'
      ? `Text · ${String(result.loopCount)} loops`
      : `${result.label} · "${draft.text.trim()}"`;
  showToast(label);
}

function useTextEmbossModAndFace(
  draft: TextEmbossDraft | null,
  doc: ProjectDocument,
  built: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const [faceTarget, setFaceTarget] = useState<PickedFaceTarget | null>(null);
  const [mod, setMod] = useState<TextEmbossFeatureModule | null>(() =>
    getLoadedTextEmbossFeature(),
  );

  const ensureLoaded = useCallback(() => {
    void loadTextEmbossFeature().then(setMod, () => {
      showToast('Text tool could not be loaded.', 'warn');
    });
  }, [showToast]);

  useEffect(() => {
    if (draft?.context !== 'part') return;
    const resolved = resolveFaceTarget(doc, built, meshes, selectedSolids);
    if (resolved) setFaceTarget(resolved);
  }, [built, doc, draft?.context, meshes, selectedSolids]);

  const onUseSelectedFace = useCallback(() => {
    const resolved = resolveFaceTarget(doc, built, meshes, selectedSolids);
    if (!resolved) {
      showToast('Select a planar face on a solid body first.', 'warn');
      return;
    }
    setFaceTarget(resolved);
  }, [built, doc, meshes, selectedSolids, showToast]);

  const outlines = useMemo(() => {
    if (!draft || !mod) return null;
    return mod.generateTextOutlines({
      text: draft.text,
      heightMm: draft.heightMm,
      strokeWidthMm: draft.strokeWidthMm,
      spacingMm: draft.spacingMm,
      align: draft.align,
      xMm: draft.xMm,
      yMm: draft.yMm,
      angleDeg: draft.angleDeg,
    });
  }, [draft, mod]);

  return { mod, ensureLoaded, faceTarget, setFaceTarget, onUseSelectedFace, outlines };
}

function renderTextEmbossPanelElement(args: {
  readonly draft: TextEmbossDraft | null;
  readonly displayUnit: ProjectDocument['units']['displayUnit'];
  readonly loopCount: number;
  readonly exceededCap: boolean;
  readonly faceLabel: string | null;
  readonly hasFaceTarget: boolean;
  readonly onChange: (patch: Partial<TextEmbossDraft>) => void;
  readonly onUseSelectedFace: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  if (!args.draft) return null;
  return createElement(
    Suspense,
    { fallback: null },
    createElement(LazyTextEmbossPanel, {
      draft: args.draft,
      displayUnit: args.displayUnit,
      loopCount: args.loopCount,
      exceededCap: args.exceededCap,
      faceLabel: args.faceLabel,
      hasFaceTarget: args.hasFaceTarget,
      onChange: args.onChange,
      onUseSelectedFace: args.onUseSelectedFace,
      onApply: args.onApply,
      onCancel: args.onCancel,
    }),
  );
}

/** Coordinates the lazy 3D Text / Emboss & Deboss session in Sketch and Part modes. */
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
  const [draft, setDraft] = useState<TextEmbossDraft | null>(null);
  const draftRef = useRef<TextEmbossDraft | null>(null);
  draftRef.current = draft;
  const { mod, ensureLoaded, faceTarget, setFaceTarget, onUseSelectedFace, outlines } =
    useTextEmbossModAndFace(draft, doc, built, meshes, selectedSolids, showToast);

  const cancel = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    setDraft(null);
    return true;
  }, []);

  const openInSketch = useCallback(() => {
    if (!isFeatureEnabled('textEmboss')) return;
    if (doc.activeSketchId === null) {
      showToast('Open a sketch before adding sketch text.', 'warn');
      return;
    }
    onBeforeOpen();
    ensureLoaded();
    setFaceTarget(null);
    setDraft(defaultTextDraft('sketch'));
  }, [doc.activeSketchId, ensureLoaded, onBeforeOpen, setFaceTarget, showToast]);

  const openInPart = useCallback(() => {
    if (!isFeatureEnabled('textEmboss')) return;
    onBeforeOpen();
    ensureLoaded();
    setFaceTarget(resolveFaceTarget(doc, built, meshes, selectedSolids));
    setDraft(defaultTextDraft('part'));
  }, [built, doc, ensureLoaded, meshes, onBeforeOpen, selectedSolids, setFaceTarget]);

  const apply = useCallback(() => {
    const cur = draftRef.current;
    if (!cur || !mod) return;
    commitTextDraft({
      mod,
      runtime,
      draft: cur,
      faceTarget,
      meshes,
      showToast,
      setAppMode,
      close: () => {
        setDraft(null);
      },
    });
  }, [faceTarget, meshes, mod, runtime, setAppMode, showToast]);

  const panel = renderTextEmbossPanelElement({
    draft,
    displayUnit: doc.units.displayUnit,
    loopCount: outlines?.loopCount ?? 0,
    exceededCap: outlines?.exceededCap ?? false,
    faceLabel: faceTarget?.faceLabel ?? null,
    hasFaceTarget: faceTarget !== null,
    onChange: (patch) => {
      setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    onUseSelectedFace: draft?.context === 'part' ? onUseSelectedFace : undefined,
    onApply: apply,
    onCancel: () => {
      setDraft(null);
    },
  });
  const preview =
    draft?.context === 'sketch' && outlines && !outlines.exceededCap
      ? createElement(TextPreviewSvg, { doc, camera, viewport, loops: outlines.loops })
      : null;

  return { open: draft !== null, openInSketch, openInPart, cancel, panel, preview };
}

export type TextEmbossSession = ReturnType<typeof useTextEmbossSession>;

/** Injects Shapes -> Text (Sketch) and More -> Text / Emboss (Part) when `textEmboss` is enabled. */
export function withTextEmbossScreenProps<
  T extends {
    readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
    readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
    readonly viewChrome: ReactNode;
    readonly canvasUnderlay?: ReactNode | undefined;
  },
>(screen: T, session: TextEmbossSession, uiMode: string): T {
  if (!isFeatureEnabled('textEmboss')) return screen;
  const shapesItems =
    uiMode === 'sketch' && screen.shapesItems
      ? [
          ...screen.shapesItems,
          {
            id: 'sketch.text',
            label: 'Text',
            icon: 'text' as const,
            testId: 'shapes-text',
            active: session.open,
            onChoose: session.openInSketch,
          },
        ]
      : screen.shapesItems;
  const partMoreItems =
    uiMode === 'part'
      ? [
          ...(screen.partMoreItems ?? []),
          {
            id: 'part.textEmboss',
            label: 'Text / Emboss',
            icon: 'text' as const,
            testId: 'part-more-text-emboss',
            active: session.open,
            onChoose: session.openInPart,
          },
        ]
      : screen.partMoreItems;
  return {
    ...screen,
    ...(shapesItems !== undefined ? { shapesItems } : {}),
    ...(partMoreItems !== undefined ? { partMoreItems } : {}),
    viewChrome: session.panel
      ? createElement(Fragment, null, screen.viewChrome, session.panel)
      : screen.viewChrome,
    canvasUnderlay: session.preview
      ? createElement(Fragment, null, screen.canvasUnderlay, session.preview)
      : screen.canvasUnderlay,
  };
}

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
