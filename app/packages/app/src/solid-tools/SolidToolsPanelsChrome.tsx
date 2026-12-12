import { createElement, lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { getComponentNode, type ProjectDocument } from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import {
  listAllDraftPlaneOptions,
  listSketchSelectOptions,
  listSolidBodyOptions,
  listUserAxisOptions,
  listUserPlaneOptions,
  validateAnySolidToolsDraft,
  type AnySolidToolsDraft,
} from './solidToolsHelpers';
import {
  getLoadedSolidToolsFeature,
  loadSolidToolsFeature,
  type SolidToolsFeatureModule,
} from './solidToolsLoader';

function lazyPanel(
  pick: (m: SolidToolsFeatureModule) => ComponentType<object>,
): ComponentType<object> {
  return lazy(async () => ({ default: pick(await loadSolidToolsFeature()) }));
}

const LazyShell = lazyPanel((m) => m.ShellPanel as ComponentType<object>);
const LazyDraft = lazyPanel((m) => m.DraftPanel as ComponentType<object>);
const LazySweep = lazyPanel((m) => m.SweepPanel as ComponentType<object>);
const LazyLoft = lazyPanel((m) => m.LoftPanel as ComponentType<object>);
const LazyCirc = lazyPanel((m) => m.CircularPatternPanel as ComponentType<object>);
const LazyMirror = lazyPanel((m) => m.MirrorBodyPanel as ComponentType<object>);
const LazyDirectEdit = lazyPanel((m) => m.DirectEditPanel as ComponentType<object>);

function renderPanel<TProps extends object>(
  eagerComp: ComponentType<TProps> | null,
  lazyComp: ComponentType<object>,
  props: TProps,
): ReactElement {
  return eagerComp ? (
    createElement(eagerComp, props)
  ) : (
    <Suspense fallback={null}>{createElement(lazyComp, props)}</Suspense>
  );
}

function renderSecondHalfPanels(props: {
  readonly doc: ProjectDocument;
  readonly draft: Extract<
    AnySolidToolsDraft,
    { readonly kind: 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit' }
  >;
  readonly bodies: ReturnType<typeof listSolidBodyOptions>;
  readonly errorMessage: string | null;
  readonly eager: SolidToolsFeatureModule | null;
  readonly onChangeDraft: (patch: Record<string, unknown>) => void;
  readonly onUseSelectedFace: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { draft, doc, bodies, errorMessage, eager } = props;
  if (draft.kind === 'loft') {
    return renderPanel(eager?.LoftPanel ?? null, LazyLoft, {
      draft: draft.data,
      sketchOptions: listSketchSelectOptions(doc),
      errorMessage,
      onChange: props.onChangeDraft,
      onApply: props.onApply,
      onCancel: props.onCancel,
    });
  }
  if (draft.kind === 'circular-pattern') {
    return renderPanel(eager?.CircularPatternPanel ?? null, LazyCirc, {
      draft: draft.data,
      bodyOptions: bodies,
      axisOptions: listUserAxisOptions(doc),
      errorMessage,
      onChange: props.onChangeDraft,
      onApply: props.onApply,
      onCancel: props.onCancel,
    });
  }
  if (draft.kind === 'mirror-body') {
    return renderPanel(eager?.MirrorBodyPanel ?? null, LazyMirror, {
      draft: draft.data,
      bodyOptions: bodies,
      planeOptions: listUserPlaneOptions(doc),
      onChange: props.onChangeDraft,
      onApply: props.onApply,
      onCancel: props.onCancel,
    });
  }
  return renderPanel(eager?.DirectEditPanel ?? null, LazyDirectEdit, {
    draft: draft.data,
    displayUnit: doc.units.displayUnit,
    errorMessage,
    onChange: props.onChangeDraft,
    onUseSelectedFace: props.onUseSelectedFace,
    onApply: props.onApply,
    onCancel: props.onCancel,
  });
}

function resolveEditingFeatureName(doc: ProjectDocument, editingId: string | null): string | null {
  if (!editingId) return null;
  return (
    getComponentNode(doc, doc.activeComponentId)?.features.find((f) => f.id === editingId)?.name ??
    editingId
  );
}

function wrapEditingBadge(editingName: string | null, panel: ReactElement): ReactElement {
  if (editingName === null) return panel;
  return (
    <>
      <div className="stplus-editing-badge" data-testid="solid-tool-editing-badge">
        Editing {editingName}
      </div>
      {panel}
    </>
  );
}

/** Lazy-loaded Chrome for C28-C30 & C32 solid tools (Shell, Draft, Sweep, Loft, CircPattern, MirrorBody, DirectEdit). */
export function SolidToolsPanelsChrome(props: {
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly draft: AnySolidToolsDraft | null;
  readonly onChangeDraft: (patch: Record<string, unknown>) => void;
  readonly onUseSelectedFace: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement | null {
  const { draft, doc, meshes } = props;
  if (!draft) return null;
  const eager: SolidToolsFeatureModule | null = getLoadedSolidToolsFeature();
  const errorMessage = validateAnySolidToolsDraft(draft);
  const bodies = listSolidBodyOptions(doc, meshes);
  const editingName = resolveEditingFeatureName(doc, draft.data.editingFeatureId ?? null);
  if (draft.kind === 'shell') {
    return wrapEditingBadge(
      editingName,
      renderPanel(eager?.ShellPanel ?? null, LazyShell, {
        draft: draft.data,
        bodyOptions: bodies,
        displayUnit: doc.units.displayUnit,
        errorMessage,
        onChange: props.onChangeDraft,
        onApply: props.onApply,
        onCancel: props.onCancel,
      }),
    );
  }
  if (draft.kind === 'draft') {
    return wrapEditingBadge(
      editingName,
      renderPanel(eager?.DraftPanel ?? null, LazyDraft, {
        draft: draft.data,
        bodyOptions: bodies,
        planeOptions: listAllDraftPlaneOptions(doc),
        errorMessage,
        onChange: props.onChangeDraft,
        onApply: props.onApply,
        onCancel: props.onCancel,
      }),
    );
  }
  if (draft.kind === 'sweep') {
    return wrapEditingBadge(
      editingName,
      renderPanel(eager?.SweepPanel ?? null, LazySweep, {
        draft: draft.data,
        sketchOptions: listSketchSelectOptions(doc),
        errorMessage,
        onChange: props.onChangeDraft,
        onApply: props.onApply,
        onCancel: props.onCancel,
      }),
    );
  }
  return wrapEditingBadge(
    editingName,
    renderSecondHalfPanels({
      doc,
      draft,
      bodies,
      errorMessage,
      eager,
      onChangeDraft: props.onChangeDraft,
      onUseSelectedFace: props.onUseSelectedFace,
      onApply: props.onApply,
      onCancel: props.onCancel,
    }),
  );
}
