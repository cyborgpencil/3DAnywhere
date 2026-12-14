import { useEffect, useMemo, useState } from 'react';
import { isFeatureEnabled } from '@3da/core';
import type { CamGuideCurveVisual, ModelSelectionRef } from '@3da/render';
import type { BodyMeshView } from '../model/rebuildController';
import type { FinishingDraft, FlowlineGuideOption, FlowlinePickTarget } from './camFeature';
import type { CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './CamPanelsChrome';

function applyFlowlinePickSelection(args: {
  readonly flowlinePickTarget: Exclude<FlowlinePickTarget, null>;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly guides: readonly FlowlineGuideOption[];
  readonly setFinishingDraft: (fn: (cur: FinishingDraft | null) => FinishingDraft | null) => void;
}): void {
  const { flowlinePickTarget, selectedSolids, guides, setFinishingDraft } = args;
  if (flowlinePickTarget === 'faces') {
    const picked = selectedSolids
      .filter((s) => s.kind === 'face' && s.faceId !== undefined)
      .map((s) => s.faceId as number);
    if (picked.length > 0) setFinishingDraft((c) => (c ? { ...c, flowlineFaceIds: picked } : c));
    return;
  }
  const edgeRef = selectedSolids.find((s) => s.kind === 'edge' && s.edgeId !== undefined);
  const match = edgeRef
    ? guides.find((g) => g.handleId === edgeRef.handleId && g.edgeId === edgeRef.edgeId)
    : undefined;
  if (!match) return;
  setFinishingDraft((c) =>
    c
      ? {
          ...c,
          ...(flowlinePickTarget === 'guideA'
            ? { flowlineGuideAId: match.id }
            : { flowlineGuideBId: match.id }),
        }
      : c,
  );
}

function buildFlowlineGuideCurves(args: {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly feature: CamFeatureModule | null;
  readonly guides: readonly FlowlineGuideOption[];
  readonly finishingDraft: FinishingDraft | null;
  readonly hasResultSegments: boolean;
}): CamGuideCurveVisual[] {
  const { active, panel, feature, guides, finishingDraft, hasResultSegments } = args;
  if (
    !active ||
    !feature ||
    !isFeatureEnabled('camFlowline') ||
    finishingDraft?.kind !== 'flowline-finishing' ||
    (panel !== 'finishing' && !hasResultSegments)
  ) {
    return [];
  }
  const [defA, defB] = feature.pickDefaultFlowlineGuides(guides);
  const guideA = guides.find((g) => g.id === finishingDraft.flowlineGuideAId) ?? defA;
  const guideB = guides.find((g) => g.id === finishingDraft.flowlineGuideBId) ?? defB;
  const curves: CamGuideCurveVisual[] = [];
  if (guideA && guideA.points.length >= 2) curves.push({ points: guideA.points, role: 'guide-a' });
  if (guideB && guideB.points.length >= 2) curves.push({ points: guideB.points, role: 'guide-b' });
  return curves;
}

/** Coordinates Flowline face-set / boundary-guide picking and viewport guide curve overlays. */
export function useCamFlowlineState(args: {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly feature: CamFeatureModule | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[] | undefined;
  readonly finishingDraft: FinishingDraft | null;
  readonly setFinishingDraft: (fn: (cur: FinishingDraft | null) => FinishingDraft | null) => void;
  readonly hasResultSegments: boolean;
}) {
  const { active, panel, feature, meshes, selectedSolids, finishingDraft, setFinishingDraft } =
    args;
  const [flowlinePickTarget, setFlowlinePickTarget] = useState<FlowlinePickTarget>(null);
  useEffect(() => {
    if (!active || panel !== 'finishing' || finishingDraft?.kind !== 'flowline-finishing') {
      setFlowlinePickTarget(null);
    }
  }, [active, finishingDraft?.kind, panel]);
  const flowOpts = useMemo(
    () =>
      active && feature && isFeatureEnabled('camFlowline')
        ? feature.extractFlowlineOptions(meshes.map((m) => m.mesh))
        : { faces: [], guides: [] },
    [active, feature, meshes],
  );

  useEffect(() => {
    if (
      !active ||
      panel !== 'finishing' ||
      finishingDraft?.kind !== 'flowline-finishing' ||
      !flowlinePickTarget ||
      !selectedSolids?.length
    ) {
      return;
    }
    applyFlowlinePickSelection({
      flowlinePickTarget,
      selectedSolids,
      guides: flowOpts.guides,
      setFinishingDraft,
    });
  }, [
    active,
    finishingDraft?.kind,
    flowOpts.guides,
    flowlinePickTarget,
    panel,
    selectedSolids,
    setFinishingDraft,
  ]);

  const flowlineGuideCurves = useMemo<CamGuideCurveVisual[]>(
    () =>
      buildFlowlineGuideCurves({
        active,
        panel,
        feature,
        guides: flowOpts.guides,
        finishingDraft,
        hasResultSegments: args.hasResultSegments,
      }),
    [active, args.hasResultSegments, feature, finishingDraft, flowOpts.guides, panel],
  );

  return { flowOpts, flowlinePickTarget, setFlowlinePickTarget, flowlineGuideCurves };
}

/** Resolves Flowline worker inputs and operation persistence fields when active. */
export function buildFlowlineJobFields(
  mod: CamFeatureModule,
  meshes: readonly BodyMeshView[],
  draft: FinishingDraft,
) {
  if (draft.kind !== 'flowline-finishing') {
    return { workerInput: {}, opFields: {} };
  }
  const flowOpts = mod.extractFlowlineOptions(meshes.map((m) => m.mesh));
  const [defGuideA, defGuideB] = mod.pickDefaultFlowlineGuides(flowOpts.guides);
  const guideA = flowOpts.guides.find((g) => g.id === draft.flowlineGuideAId) ?? defGuideA ?? null;
  const guideB = flowOpts.guides.find((g) => g.id === draft.flowlineGuideBId) ?? defGuideB ?? null;
  return {
    workerInput: {
      meshesWithFaces: meshes.map((m) => ({
        positions: new Float32Array(m.mesh.positionsMm),
        indices: new Uint32Array(m.mesh.indices),
        faceGroups: m.mesh.faceGroups,
      })),
      flowlineGuideA: guideA?.points,
      flowlineGuideB: guideB?.points,
      flowlineFaceIds: draft.flowlineFaceIds,
      flowlineDirection: draft.flowlineDirection ?? ('along' as const),
      climb: draft.climb ?? true,
    },
    opFields: {
      flowlineFaceIds: draft.flowlineFaceIds,
      flowlineGuideAId: guideA?.id ?? draft.flowlineGuideAId,
      flowlineGuideBId: guideB?.id ?? draft.flowlineGuideBId,
      flowlineDirection: draft.flowlineDirection ?? ('along' as const),
    },
  };
}
