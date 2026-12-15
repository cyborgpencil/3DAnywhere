import {
  createElement,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  isFeatureEnabled,
  type FacePlaneSource,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import type { TextApplyResult, TextPlaneFrameInput } from './textCommands';
import type {
  TextAlign,
  TextEmbossMode,
  TextOutlineOptions,
  TextOutlineResult,
} from './textOutlineMath';

export type TextEmbossDraftShape = {
  readonly context: 'sketch' | 'part';
  readonly text: string;
  readonly mode: TextEmbossMode;
  readonly depthMm: number;
  readonly heightMm: number;
  readonly strokeWidthMm: number;
  readonly spacingMm: number;
  readonly align: TextAlign;
  readonly xMm: number;
  readonly yMm: number;
  readonly angleDeg: number;
};

export type PickedTextFaceTarget = {
  readonly bodyId: NodeId;
  readonly face: FacePlaneSource;
  readonly faceLabel: string;
  readonly frame: TextPlaneFrameInput;
};

export type TextEmbossFeatureModuleShape = {
  readonly generateTextOutlines: (opts: TextOutlineOptions) => TextOutlineResult;
  readonly buildSketchTextApplyCommands: (args: {
    readonly doc: ProjectDocument;
    readonly sketchId: NodeId;
    readonly options: TextOutlineOptions;
    readonly mode: TextEmbossMode;
    readonly depthMm: number;
    readonly targetBodyId: NodeId | null;
    readonly nextId: () => NodeId;
  }) => TextApplyResult;
  readonly buildPartFaceTextApplyCommands: (args: {
    readonly doc: ProjectDocument;
    readonly face: FacePlaneSource | null;
    readonly planeFrame: TextPlaneFrameInput | null;
    readonly hostBodyId: NodeId | null;
    readonly faceLabel: string | null;
    readonly options: TextOutlineOptions;
    readonly mode: Exclude<TextEmbossMode, 'sketch'>;
    readonly depthMm: number;
    readonly nextId: () => NodeId;
  }) => TextApplyResult;
};

export type TextEmbossSessionBridge<TMod extends TextEmbossFeatureModuleShape> = {
  readonly getLoadedMod: () => TMod | null;
  readonly loadMod: () => Promise<TMod>;
  readonly resolveFaceTarget: () => PickedTextFaceTarget | null;
  readonly resolveSketchHostBody: (doc: ProjectDocument, sketchId: NodeId) => NodeId | null;
  readonly setModelMode: () => void;
};

function defaultTextDraft(context: 'sketch' | 'part'): TextEmbossDraftShape {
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

function toOutlineOptions(draft: TextEmbossDraftShape): TextOutlineOptions {
  return {
    text: draft.text,
    heightMm: draft.heightMm,
    strokeWidthMm: draft.strokeWidthMm,
    spacingMm: draft.spacingMm,
    align: draft.align,
    xMm: draft.xMm,
    yMm: draft.yMm,
    angleDeg: draft.angleDeg,
  };
}

function commitTextDraft<TMod extends TextEmbossFeatureModuleShape>(args: {
  readonly host: FeatureHostContext;
  readonly mod: TMod;
  readonly draft: TextEmbossDraftShape;
  readonly faceTarget: PickedTextFaceTarget | null;
  readonly bridge: TextEmbossSessionBridge<TMod>;
  readonly close: () => void;
}): void {
  const { host, mod, draft, faceTarget, bridge, close } = args;
  const doc = host.document.getDocument();
  const options = toOutlineOptions(draft);
  const result =
    draft.context === 'sketch' && doc.activeSketchId
      ? mod.buildSketchTextApplyCommands({
          doc,
          sketchId: doc.activeSketchId,
          options,
          mode: draft.mode,
          depthMm: draft.depthMm,
          targetBodyId: bridge.resolveSketchHostBody(doc, doc.activeSketchId),
          nextId: host.document.nextId,
        })
      : mod.buildPartFaceTextApplyCommands({
          doc,
          face: faceTarget?.face ?? null,
          planeFrame: faceTarget?.frame ?? null,
          hostBodyId: faceTarget?.bodyId ?? null,
          faceLabel: faceTarget?.faceLabel ?? null,
          options,
          mode: draft.mode === 'sketch' ? 'emboss' : draft.mode,
          depthMm: draft.depthMm,
          nextId: host.document.nextId,
        });
  if (result.exceededCap) {
    host.toast.show('Text exceeds 12,000 segments. Shorten text or widen stroke.', 'warn');
    return;
  }
  if (result.commands.length === 0) {
    host.toast.show('Select a planar face or enter text before applying.', 'warn');
    return;
  }
  if (!host.document.store.dispatchBatch(result.label, [...result.commands])) return;
  close();
  if (draft.mode !== 'sketch') bridge.setModelMode();
  host.toast.show(
    draft.mode === 'sketch'
      ? `Text · ${String(result.loopCount)} loops`
      : `${result.label} · "${draft.text.trim()}"`,
  );
}

function useTextEmbossModAndFace<TMod extends TextEmbossFeatureModuleShape>(
  host: FeatureHostContext,
  draft: TextEmbossDraftShape | null,
  bridge: TextEmbossSessionBridge<TMod>,
) {
  const [faceTarget, setFaceTarget] = useState<PickedTextFaceTarget | null>(null);
  const [mod, setMod] = useState<TMod | null>(() => bridge.getLoadedMod());

  const ensureLoaded = useCallback(() => {
    void bridge.loadMod().then(setMod, () => {
      host.toast.show('Text tool could not be loaded.', 'warn');
    });
  }, [bridge, host.toast]);

  useEffect(() => {
    if (draft?.context !== 'part') return;
    const resolved = bridge.resolveFaceTarget();
    if (resolved) setFaceTarget(resolved);
  }, [bridge, draft?.context]);

  const onUseSelectedFace = useCallback(() => {
    const resolved = bridge.resolveFaceTarget();
    if (!resolved) {
      host.toast.show('Select a planar face on a solid body first.', 'warn');
      return;
    }
    setFaceTarget(resolved);
  }, [bridge, host.toast]);

  const outlines = useMemo(
    () => (draft && mod ? mod.generateTextOutlines(toOutlineOptions(draft)) : null),
    [draft, mod],
  );

  return { mod, ensureLoaded, faceTarget, setFaceTarget, onUseSelectedFace, outlines };
}

/** Feature-owned Text / Emboss session hook consuming `FeatureHostContext`. */
export function useTextEmbossSession<TMod extends TextEmbossFeatureModuleShape>(args: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly onBeforeOpen: () => void;
  readonly bridge: TextEmbossSessionBridge<TMod>;
}) {
  const { host, doc, onBeforeOpen, bridge } = args;
  const [draft, setDraft] = useState<TextEmbossDraftShape | null>(null);
  const draftRef = useRef<TextEmbossDraftShape | null>(null);
  draftRef.current = draft;
  const { mod, ensureLoaded, faceTarget, setFaceTarget, onUseSelectedFace, outlines } =
    useTextEmbossModAndFace(host, draft, bridge);

  const cancel = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    setDraft(null);
    return true;
  }, []);

  const openInSketch = useCallback(() => {
    if (!isFeatureEnabled('textEmboss')) return;
    if (doc.activeSketchId === null) {
      host.toast.show('Open a sketch before adding sketch text.', 'warn');
      return;
    }
    onBeforeOpen();
    ensureLoaded();
    setFaceTarget(null);
    setDraft(defaultTextDraft('sketch'));
  }, [doc.activeSketchId, ensureLoaded, host.toast, onBeforeOpen, setFaceTarget]);

  const openInPart = useCallback(() => {
    if (!isFeatureEnabled('textEmboss')) return;
    onBeforeOpen();
    ensureLoaded();
    setFaceTarget(bridge.resolveFaceTarget());
    setDraft(defaultTextDraft('part'));
  }, [bridge, ensureLoaded, onBeforeOpen, setFaceTarget]);

  const apply = useCallback(() => {
    const cur = draftRef.current;
    if (!cur || !mod) return;
    commitTextDraft({
      host,
      mod,
      draft: cur,
      faceTarget,
      bridge,
      close: () => {
        setDraft(null);
      },
    });
  }, [bridge, faceTarget, host, mod]);

  return {
    open: draft !== null,
    draft,
    outlines,
    faceTarget,
    onChange: (patch: Partial<TextEmbossDraftShape>) => {
      setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    onUseSelectedFace: draft?.context === 'part' ? onUseSelectedFace : undefined,
    openInSketch,
    openInPart,
    apply,
    cancel,
  };
}

/** Injects Shapes -> Text (Sketch) and More -> Text / Emboss (Part) when `textEmboss` is enabled. */
export function withTextEmbossScreenProps<
  T extends {
    readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
    readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
    readonly viewChrome: ReactNode;
    readonly canvasUnderlay?: ReactNode | undefined;
  },
>(
  screen: T,
  session: {
    readonly open: boolean;
    readonly openInSketch: () => void;
    readonly openInPart: () => void;
    readonly panel: ReactNode;
    readonly preview: ReactNode;
  },
  uiMode: string,
): T {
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
