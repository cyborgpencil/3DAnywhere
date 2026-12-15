import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addFeatureCommand,
  setNodeVisibilityCommand,
  updateFeatureCommand,
  type Command,
  type FacePlaneSource,
  type FeatureHostContext,
  type NodeId,
} from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import {
  resolveLoftProfileIds,
  type CircularPatternDraft,
  type DirectEditDraft,
  type DraftToolDraft,
  type LoftDraft,
  type MirrorBodyDraft,
  type ShellDraft,
  type SolidExtraToolKind,
  type SweepDraft,
} from './solidToolsMath';

export type PickedSolidFace = {
  readonly bodyId: NodeId;
  readonly face: FacePlaneSource;
  readonly faceLabel: string;
};

export type AnySolidToolsDraftShape =
  | { readonly kind: 'shell'; readonly data: ShellDraft }
  | { readonly kind: 'draft'; readonly data: DraftToolDraft }
  | { readonly kind: 'sweep'; readonly data: SweepDraft }
  | { readonly kind: 'loft'; readonly data: LoftDraft }
  | { readonly kind: 'circular-pattern'; readonly data: CircularPatternDraft }
  | { readonly kind: 'mirror-body'; readonly data: MirrorBodyDraft }
  | { readonly kind: 'direct-edit'; readonly data: DirectEditDraft };

export type SolidExtraFeatureShape = {
  readonly id: NodeId;
  readonly kind: string;
  readonly name: string;
};

export type SolidToolsSessionBridge<
  TDraft extends AnySolidToolsDraftShape,
  TFeature extends SolidExtraFeatureShape,
> = {
  readonly preloadFeature: () => void;
  readonly createInitialDraft: (kind: SolidExtraToolKind) => TDraft;
  readonly draftFromFeature: (feature: TFeature) => TDraft;
  readonly resolvePickedFace: () => PickedSolidFace | null;
  readonly pickedFaceKey: string | null;
  readonly validateDraft: (draft: TDraft) => string | null;
  readonly buildFeature: (nextId: NodeId, draft: TDraft) => TFeature | null;
  readonly buildBodyCommands: (feat: TFeature, isEdit: boolean) => readonly Command[];
  readonly sketchCount: number;
  readonly hasBodies: boolean;
  readonly onClearPickedAfterConsume: () => void;
};

/** Type guard for extra solid-tool feature kinds (`shell`, `draft`, `sweep`, `loft`, etc.). */
export function isSolidExtraFeature(feature: { readonly kind: string } | undefined): boolean {
  return (
    feature?.kind === 'shell' ||
    feature?.kind === 'draft' ||
    feature?.kind === 'sweep' ||
    feature?.kind === 'loft' ||
    feature?.kind === 'circular-pattern' ||
    feature?.kind === 'mirror-body' ||
    feature?.kind === 'direct-edit'
  );
}

/** Toggles a picked face inside a Shell/Draft face list, resetting when switching bodies. */
export function toggleFaceList(
  existing: readonly FacePlaneSource[],
  sameBody: boolean,
  picked: PickedSolidFace,
  emptyLabel: string,
): { readonly faces: readonly FacePlaneSource[]; readonly faceLabel: string } {
  const base = sameBody ? existing : [];
  const exists = base.some(
    (f) => f.featureId === picked.face.featureId && f.role === picked.face.role,
  );
  const faces = exists
    ? base.filter((f) => !(f.featureId === picked.face.featureId && f.role === picked.face.role))
    : [...base, picked.face];
  const faceLabel =
    faces.length === 0
      ? emptyLabel
      : faces.length === 1
        ? picked.faceLabel
        : `${String(faces.length)} faces`;
  return { faces, faceLabel };
}

function patchDraftFields<TDraft extends AnySolidToolsDraftShape>(
  cur: TDraft,
  patch: Record<string, unknown>,
): TDraft {
  return { ...cur, data: { ...cur.data, ...patch } };
}

function applyFaceSelectionToDraft<TDraft extends AnySolidToolsDraftShape>(
  cur: TDraft,
  picked: PickedSolidFace,
): TDraft {
  if (cur.kind === 'shell') {
    const toggled = toggleFaceList(
      cur.data.openFaces,
      cur.data.bodyId === picked.bodyId,
      picked,
      'Closed (or tap face)',
    );
    return {
      kind: 'shell',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        openFaces: toggled.faces,
        faceLabel: toggled.faceLabel,
      },
    } as TDraft;
  }
  if (cur.kind === 'draft') {
    const toggled = toggleFaceList(
      cur.data.faces,
      cur.data.bodyId === picked.bodyId,
      picked,
      'Side walls (auto)',
    );
    return {
      kind: 'draft',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        faces: toggled.faces,
        faceLabel: toggled.faceLabel,
      },
    } as TDraft;
  }
  if (cur.kind === 'direct-edit') {
    return {
      kind: 'direct-edit',
      data: {
        ...cur.data,
        bodyId: picked.bodyId,
        face: picked.face,
        faceLabel: picked.faceLabel,
        broken: false,
      },
    } as TDraft;
  }
  return cur;
}

function commitSolidToolsDraft<
  TDraft extends AnySolidToolsDraftShape,
  TFeature extends SolidExtraFeatureShape,
>(
  host: FeatureHostContext,
  draft: TDraft,
  bridge: SolidToolsSessionBridge<TDraft, TFeature>,
): boolean {
  const err = bridge.validateDraft(draft);
  if (err) {
    host.toast.show(err, 'warn');
    return false;
  }
  const doc = host.document.getDocument();
  const editingId = draft.data.editingFeatureId;
  const nextId = editingId ?? host.document.nextId();
  const feat = bridge.buildFeature(nextId, draft);
  if (!feat) {
    host.toast.show('Unable to build solid feature.', 'warn');
    return false;
  }
  const bodyCmds = bridge.buildBodyCommands(feat, Boolean(editingId));
  if (editingId) {
    const patch = Object.fromEntries(
      Object.entries(feat).filter(([k]) => k !== 'id' && k !== 'kind'),
    );
    const updateCmd = updateFeatureCommand(doc.activeComponentId, nextId, patch);
    if (bodyCmds.length > 0) {
      host.document.store.dispatchBatch(`Update ${feat.name}`, [updateCmd, ...bodyCmds]);
    } else {
      host.document.store.dispatch(updateCmd);
    }
    host.toast.show(`${feat.kind} updated`, 'success');
    return true;
  }
  const candidates =
    draft.kind === 'sweep'
      ? [draft.data.profileSketchId, draft.data.pathSketchId]
      : draft.kind === 'loft'
        ? [...resolveLoftProfileIds(draft.data)]
        : [];
  const consumedIds = candidates.filter(
    (id, i) => Boolean(id) && candidates.indexOf(id) === i && doc.nodes[id]?.visible,
  );
  if (consumedIds.length > 0 || bodyCmds.length > 0) {
    host.document.store.dispatchBatch(`Add ${feat.name}`, [
      addFeatureCommand(doc.activeComponentId, feat as never),
      ...bodyCmds,
      ...consumedIds.map((id) => setNodeVisibilityCommand(id, false)),
    ]);
    if (consumedIds.length > 0) bridge.onClearPickedAfterConsume();
  } else {
    host.document.store.dispatch(addFeatureCommand(doc.activeComponentId, feat as never));
  }
  host.toast.show(`${feat.name} added`, 'success');
  return true;
}

function buildPartMoreItems(
  activeKind: SolidExtraToolKind | null,
  hasBodies: boolean,
  sketchCount: number,
  openTool: (kind: SolidExtraToolKind) => void,
): readonly RailFlyoutItem[] {
  const mk = (
    id: SolidExtraToolKind,
    label: string,
    icon: RailFlyoutItem['icon'],
    disabled: boolean,
  ): RailFlyoutItem => ({
    id,
    label,
    icon,
    testId: `part-more-${id}`,
    active: activeKind === id,
    disabled,
    onChoose: () => {
      openTool(id);
    },
  });
  return [
    mk('draft', 'Draft', 'modify', !hasBodies),
    mk('sweep', 'Sweep', 'extrude', sketchCount < 2),
    mk('loft', 'Loft', 'modify', sketchCount < 2),
    mk('circular-pattern', 'Circular pattern', 'pattern', !hasBodies),
    mk('mirror-body', 'Mirror body', 'mirror', !hasBodies),
    { ...mk('direct-edit', 'Push / Pull', 'extrude', !hasBodies), label: 'Push / Pull' },
  ];
}

function useSyncPickedFaceEffect<
  TDraft extends AnySolidToolsDraftShape,
  TFeature extends SolidExtraFeatureShape,
>(
  activeKind: SolidExtraToolKind | null,
  bridge: SolidToolsSessionBridge<TDraft, TFeature>,
  setDraft: React.Dispatch<React.SetStateAction<TDraft | null>>,
): void {
  const lastKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeKind !== 'shell' && activeKind !== 'draft' && activeKind !== 'direct-edit') {
      lastKeyRef.current = null;
      return;
    }
    if (!bridge.pickedFaceKey || lastKeyRef.current === bridge.pickedFaceKey) {
      if (!bridge.pickedFaceKey) lastKeyRef.current = null;
      return;
    }
    const picked = bridge.resolvePickedFace();
    if (!picked) {
      lastKeyRef.current = null;
      return;
    }
    lastKeyRef.current = bridge.pickedFaceKey;
    setDraft((cur) => (cur ? applyFaceSelectionToDraft(cur, picked) : cur));
  }, [activeKind, bridge, setDraft]);
}

/** Feature-owned Solid Tools session hook consuming `FeatureHostContext`. */
export function useSolidToolsSession<
  TDraft extends AnySolidToolsDraftShape,
  TFeature extends SolidExtraFeatureShape,
>(args: {
  readonly host: FeatureHostContext;
  readonly onBeforeOpen: () => void;
  readonly bridge: SolidToolsSessionBridge<TDraft, TFeature>;
}) {
  const { host, onBeforeOpen, bridge } = args;
  const [draft, setDraft] = useState<TDraft | null>(null);
  const activeKind = draft?.kind ?? null;
  const cancel = useCallback((): boolean => {
    if (draft === null) return false;
    setDraft(null);
    return true;
  }, [draft]);
  const openTool = useCallback(
    (kind: SolidExtraToolKind) => {
      onBeforeOpen();
      bridge.preloadFeature();
      setDraft(bridge.createInitialDraft(kind));
    },
    [bridge, onBeforeOpen],
  );
  const openFeature = useCallback(
    (feature: TFeature) => {
      onBeforeOpen();
      bridge.preloadFeature();
      setDraft(bridge.draftFromFeature(feature));
    },
    [bridge, onBeforeOpen],
  );
  const onUseSelectedFace = useCallback(() => {
    const picked = bridge.resolvePickedFace();
    if (!picked) {
      host.toast.show('Select a planar face on a solid body to re-pick.', 'warn');
      return;
    }
    setDraft((cur) => (cur ? applyFaceSelectionToDraft(cur, picked) : cur));
  }, [bridge, host.toast]);
  useSyncPickedFaceEffect(activeKind, bridge, setDraft);
  const apply = useCallback((): boolean => {
    if (!draft || !commitSolidToolsDraft(host, draft, bridge)) return false;
    setDraft(null);
    return true;
  }, [bridge, draft, host]);
  const patchDraft = useCallback((patch: Record<string, unknown>) => {
    setDraft((cur) => (cur ? patchDraftFields(cur, patch) : cur));
  }, []);
  return {
    open: draft !== null,
    draft,
    editingFeatureId: draft?.data.editingFeatureId ?? null,
    activeKind,
    canShell: bridge.hasBodies,
    shellActive: activeKind === 'shell',
    openTool,
    openFeature,
    patchDraft,
    onUseSelectedFace,
    apply,
    cancel,
    partMoreItems: buildPartMoreItems(activeKind, bridge.hasBodies, bridge.sketchCount, openTool),
  };
}
