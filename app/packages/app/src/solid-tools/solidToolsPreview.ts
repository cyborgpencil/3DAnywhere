import { useEffect, useMemo, useRef } from 'react';
import { getComponentNode, type Feature, type NodeId, type ProjectDocument } from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';
import type { AppRuntime } from '../runtime';
import {
  buildSolidExtraFeature,
  validateAnySolidToolsDraft,
  type AnySolidToolsDraft,
} from './solidToolsDraftBuilders';

/** Builds the preview feature list for an active solid-tools draft (replacing when editing). */
export function buildSolidToolPreviewFeatures(
  features: readonly Feature[],
  draft: AnySolidToolsDraft,
): Feature[] | null {
  const editId = draft.data.editingFeatureId ?? null;
  const previewFeature = buildSolidExtraFeature(editId ?? 'preview-solid-tool', features, draft);
  if (!previewFeature) return null;
  if (!editId) return [...features, previewFeature];
  return features.map((f) =>
    f.id === editId ? { ...previewFeature, id: f.id, name: f.name, suppressed: f.suppressed } : f,
  );
}

/** Display tone for the solid-tools preview overlay (`remove` for shell or cut boolean ops). */
export function solidToolPreviewTone(draft: AnySolidToolsDraft | null): ToolPreviewTone | null {
  if (!draft || validateAnySolidToolsDraft(draft) !== null) return null;
  if (draft.kind === 'shell') return 'remove';
  if ((draft.kind === 'sweep' || draft.kind === 'loft') && draft.data.operation === 'cut') {
    return 'remove';
  }
  return 'add';
}

/** Publishes live rebuild & overlay preview while any solid-tools dialog is open. */
export function useSolidToolsPreview(
  runtime: AppRuntime,
  doc: ProjectDocument,
  draft: AnySolidToolsDraft | null,
): void {
  const ownedPreviewRef = useRef(false);
  const features = useMemo(
    () => getComponentNode(doc, doc.activeComponentId)?.features ?? [],
    [doc],
  );
  const editingFeatureId: NodeId | null = draft?.data.editingFeatureId ?? null;
  const tone = solidToolPreviewTone(draft);

  useEffect(() => {
    if (!draft || tone === null) {
      if (ownedPreviewRef.current) {
        ownedPreviewRef.current = false;
        runtime.model.externalToolPreview.set(null);
        runtime.model.rebuild.clearPreview();
      }
      return;
    }
    const nextFeatures = buildSolidToolPreviewFeatures(features, draft);
    if (!nextFeatures) return;
    ownedPreviewRef.current = true;
    runtime.model.externalToolPreview.set({
      editingFeatureId,
      tone,
    });
    void runtime.model.rebuild.preview(nextFeatures, 'preview').catch(() => undefined);
  }, [draft, editingFeatureId, features, runtime, tone]);

  useEffect(
    () => () => {
      if (ownedPreviewRef.current) {
        ownedPreviewRef.current = false;
        runtime.model.externalToolPreview.set(null);
        runtime.model.rebuild.clearPreview();
      }
    },
    [runtime],
  );
}
