import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { SplitDraft, SplitToolKind } from '../../../features/split/src/manifest';
import type { SplitBodyOption } from '../../../features/split/src/index';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import { getLoadedWorldView, subscribeWorldViewLoaded } from '../world/worldViewLoader';
import { resolveSplitPlaneVisual } from './splitPlaneVisual';
import { resolveSplitFacePick, type SplittableBody } from './splitSessionHelpers';

function useSplitToolKindSelect(args: {
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly meshes: readonly BodyMeshView[];
  readonly sketches: readonly SplitBodyOption[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly draftRef: { readonly current: SplitDraft | null };
  readonly updateDraft: (patch: Partial<SplitDraft>) => void;
}) {
  const { doc, rebuild, meshes, sketches, selectedSolids, draftRef, updateDraft } = args;
  return useCallback(
    (toolKind: SplitToolKind) => {
      const current = draftRef.current;
      if (!current) return;
      if (toolKind === 'face' && current.face === null) {
        const faceHit = selectedSolids.find(
          (ref) => ref.kind === 'face' && ref.faceId !== undefined,
        );
        if (faceHit) {
          const picked = resolveSplitFacePick(doc, rebuild.getLastResult(), meshes, faceHit);
          if (picked.status === 'ok') {
            updateDraft({
              toolKind: 'face',
              face: picked.face,
              faceLabel: picked.faceLabel,
              offsetMm: 0,
              tiltUDeg: 0,
              tiltVDeg: 0,
            });
            return;
          }
        }
      }
      updateDraft({
        toolKind,
        ...(toolKind === 'sketch' && !current.sketchId && sketches[0]
          ? { sketchId: sketches[0].id }
          : {}),
      });
    },
    [doc, draftRef, meshes, rebuild, selectedSolids, sketches, updateDraft],
  );
}

/** Manages the cutting-plane 3D visual, OFFS slider sync, and Center/Flip/Reset transforms. */
export function useSplitTransformControls(args: {
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly bodies: readonly SplittableBody[];
  readonly sketches: readonly SplitBodyOption[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly draft: SplitDraft | null;
  readonly draftRef: { readonly current: SplitDraft | null };
  readonly previewOk: boolean;
  readonly updateDraft: (patch: Partial<SplitDraft>) => void;
}) {
  const {
    doc,
    rebuild,
    bodies,
    sketches,
    meshes,
    selectedSolids,
    draft,
    draftRef,
    previewOk,
    updateDraft,
  } = args;
  useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView, getLoadedWorldView);
  const lastRebuild = rebuild.getLastResult();
  const visual = useMemo(
    () => resolveSplitPlaneVisual({ doc, lastRebuild, bodies, draft, previewOk }),
    [bodies, doc, draft, lastRebuild, previewOk],
  );
  const hasOffsetControl =
    draft !== null &&
    (draft.toolKind === 'plane' || (draft.toolKind === 'face' && draft.face !== null));
  const offsetMm = hasOffsetControl ? draft.offsetMm : null;

  const updateOffsetMm = useCallback(
    (mm: number) => {
      if (draftRef.current) updateDraft({ offsetMm: Math.round(mm * 100) / 100 });
    },
    [draftRef, updateDraft],
  );
  const onSelectToolKind = useSplitToolKindSelect({
    doc,
    rebuild,
    meshes,
    sketches,
    selectedSolids,
    draftRef,
    updateDraft,
  });
  const onCenter = useCallback(() => {
    if (visual) updateDraft({ offsetMm: Math.round(visual.midpointOffsetMm * 10) / 10 });
  }, [updateDraft, visual]);
  const onFlip = useCallback(() => {
    const cur = draftRef.current;
    if (!cur) return;
    updateDraft({
      offsetMm: cur.offsetMm === 0 ? 0 : -cur.offsetMm,
      tiltUDeg: cur.tiltUDeg === 0 ? 0 : -cur.tiltUDeg,
      tiltVDeg: cur.tiltVDeg === 0 ? 0 : -cur.tiltVDeg,
    });
  }, [draftRef, updateDraft]);
  const onReset = useCallback(() => {
    updateDraft({ offsetMm: 0, tiltUDeg: 0, tiltVDeg: 0 });
  }, [updateDraft]);

  return {
    visual,
    previewPlanes: visual?.previewPlanes ?? [],
    hasOffsetControl,
    offsetMm,
    updateOffsetMm,
    onSelectToolKind,
    onCenter,
    onFlip,
    onReset,
  };
}
