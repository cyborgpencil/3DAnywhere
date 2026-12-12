import { createElement, lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { AddPlaneDraft } from '../../../features/add-plane/src/index';
import type { AddAxisDraft, AddPointDraft } from '../../../features/construct/src/index';
import type { SelectedFaceEvaluation } from '../../../features/sketch-on-face/src/index';
import {
  buildAddPlaneFromOptions,
  buildAxisSelectOptions,
  buildCircleCenterOptions,
  buildHingeOptions,
  buildPlaneSelectOptions,
  buildSketchLineOptions,
} from './constructHelpers';
import {
  getLoadedConstructFeature,
  loadConstructFeature,
  type ConstructFeatureModule,
} from './constructLoader';

export type ActiveConstructKind = 'none' | 'plane' | 'axis' | 'point';

const LazyAddPlane = lazy(async () => ({
  default: (await loadConstructFeature()).AddPlanePanel as ComponentType<object>,
}));
const LazyAddAxis = lazy(async () => ({
  default: (await loadConstructFeature()).AddAxisPanel as ComponentType<object>,
}));
const LazyAddPoint = lazy(async () => ({
  default: (await loadConstructFeature()).AddPointPanel as ComponentType<object>,
}));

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

function withEditingBadge(
  editingName: string | null | undefined,
  panel: ReactElement,
): ReactElement {
  if (!editingName) return panel;
  return (
    <>
      <div className="stplus-editing-badge" data-testid="construct-editing-badge">
        Editing {editingName}
      </div>
      {panel}
    </>
  );
}

/** Lazy-loaded Construct dialog renderer (Add Plane / Add Axis / Add Point). */
export function ConstructPanelsChrome(props: {
  readonly doc: ProjectDocument;
  readonly active: ActiveConstructKind;
  readonly editingName?: string | null | undefined;
  readonly faceEval: SelectedFaceEvaluation | null;
  readonly planeDraft: AddPlaneDraft | null;
  readonly planeError: string | null;
  readonly axisDraft: AddAxisDraft | null;
  readonly axisError: string | null;
  readonly pointDraft: AddPointDraft | null;
  readonly pointError: string | null;
  readonly setPlaneDraft: (fn: (cur: AddPlaneDraft | null) => AddPlaneDraft | null) => void;
  readonly setAxisDraft: (fn: (cur: AddAxisDraft | null) => AddAxisDraft | null) => void;
  readonly setPointDraft: (fn: (cur: AddPointDraft | null) => AddPointDraft | null) => void;
  readonly onApplyPlane: () => void;
  readonly onApplyAxis: () => void;
  readonly onApplyPoint: () => void;
  readonly onCancel: () => void;
}): ReactElement | null {
  const eagerMod: ConstructFeatureModule | null = getLoadedConstructFeature();
  if (props.active === 'plane' && props.planeDraft) {
    return withEditingBadge(
      props.editingName,
      renderPanel(eagerMod?.AddPlanePanel ?? null, LazyAddPlane, {
        draft: props.planeDraft,
        fromOptions: buildAddPlaneFromOptions(props.doc, props.faceEval),
        hingeOptions: buildHingeOptions(props.doc),
        displayUnit: props.doc.units.displayUnit,
        errorMessage: props.planeError,
        onChangeDraft: (patch: Partial<AddPlaneDraft>) => {
          props.setPlaneDraft((cur) => (cur ? { ...cur, ...patch } : cur));
        },
        onFlip: () => {
          props.setPlaneDraft((cur) =>
            cur ? { ...cur, offsetMm: -cur.offsetMm, angleDeg: -cur.angleDeg } : cur,
          );
        },
        onApply: props.onApplyPlane,
        onCancel: props.onCancel,
      }),
    );
  }
  if (props.active === 'axis' && props.axisDraft) {
    return withEditingBadge(
      props.editingName,
      renderPanel(eagerMod?.AddAxisPanel ?? null, LazyAddAxis, {
        draft: props.axisDraft,
        lineOptions: buildSketchLineOptions(props.doc),
        planeOptions: buildPlaneSelectOptions(props.doc),
        errorMessage: props.axisError,
        onChangeDraft: (patch: Partial<AddAxisDraft>) => {
          props.setAxisDraft((cur) => (cur ? { ...cur, ...patch } : cur));
        },
        onApply: props.onApplyAxis,
        onCancel: props.onCancel,
      }),
    );
  }
  if (props.active === 'point' && props.pointDraft) {
    return withEditingBadge(
      props.editingName,
      renderPanel(eagerMod?.AddPointPanel ?? null, LazyAddPoint, {
        draft: props.pointDraft,
        centerOptions: buildCircleCenterOptions(props.doc),
        planeOptions: buildPlaneSelectOptions(props.doc),
        axisOptions: buildAxisSelectOptions(props.doc),
        displayUnit: props.doc.units.displayUnit,
        errorMessage: props.pointError,
        onChangeDraft: (patch: Partial<AddPointDraft>) => {
          props.setPointDraft((cur) => (cur ? { ...cur, ...patch } : cur));
        },
        onApply: props.onApplyPoint,
        onCancel: props.onCancel,
      }),
    );
  }
  return null;
}
