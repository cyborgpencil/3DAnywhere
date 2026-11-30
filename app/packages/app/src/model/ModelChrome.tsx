import type { Feature, NodeId, RollbackTarget } from '@3da/core';
import {
  boxSelectWorldSolids,
  pickWorldSolid,
  type ModelSelectionRef,
  type WorldSolidMesh,
} from '@3da/render';
import {
  ExtrudePanel,
  ModelSelectLayer,
  SelectionFilters,
  TimelineStrip,
  type SelectionFilterState,
} from '@3da/ui';
import type { CameraState } from '@3da/core';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';

export function KernelStatusBadge(props: {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly error: string | null;
}): ReactElement {
  if (props.status === 'idle') {
    return <div data-testid="kernel-status" data-status="idle" hidden />;
  }
  const label =
    props.status === 'ready'
      ? 'Kernel ready'
      : props.status === 'error'
        ? (props.error ?? 'Kernel error')
        : 'Loading kernel';
  return (
    <div
      className={`kernel-status${props.status === 'error' ? ' kernel-status--error' : ''}`}
      data-testid="kernel-status"
      data-status={props.status}
    >
      {label}
    </div>
  );
}

export function ModelFilterRail(props: {
  readonly visible: boolean;
  readonly filters: SelectionFilterState;
  readonly multi: boolean;
  readonly onToggle: (key: keyof SelectionFilterState) => void;
  readonly onToggleMulti: () => void;
}): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  return (
    <SelectionFilters
      filters={props.filters}
      multi={props.multi}
      onToggle={props.onToggle}
      onToggleMulti={props.onToggleMulti}
    />
  );
}

export type ModelWorkspaceChromeProps = {
  readonly openSketch?: boolean | undefined;
  readonly onThickness?: ((value: number) => void) | undefined;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly draft: ExtrudeDraft | null;
  readonly editingName?: string | undefined;
  readonly canApply: boolean;
  readonly onDistance: (value: number) => void;
  readonly onDirection: (value: ExtrudeDraft['direction']) => void;
  readonly onOperation: (value: 'add' | 'cut') => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly features: readonly Feature[];
  readonly rollback: RollbackTarget;
  readonly selectedFeatureId: NodeId | null;
  readonly onSelectFeature: (id: NodeId) => void;
  readonly onEditFeature: (id: NodeId) => void;
  readonly onSuppress: (id: NodeId, suppressed: boolean) => void;
  readonly onRollbackAfter: (id: NodeId | null) => void;
  readonly onMove: (id: NodeId, direction: -1 | 1) => void;
  readonly selectEnabled: boolean;
  readonly multi: boolean;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SelectionFilterState;
  readonly onSelectHits: (hits: readonly ModelSelectionRef[], additive: boolean) => void;
};

function hitsForTap(
  props: ModelWorkspaceChromeProps,
  point: { x: number; y: number },
): ModelSelectionRef[] {
  const hit = pickWorldSolid({
    camera: props.camera,
    viewport: props.viewport,
    pointerPx: point,
    solids: props.solids,
    filters: props.filters,
  });
  return hit === null ? [] : [hit];
}

export function ModelWorkspaceChrome(props: ModelWorkspaceChromeProps): ReactElement {
  return (
    <>
      <KernelStatusBadge status={props.kernelStatus} error={props.kernelError} />
      {props.draft !== null ? (
        <ExtrudePanel
          distanceMm={props.draft.distanceMm}
          direction={props.draft.direction}
          operation={props.draft.operation}
          openSketch={props.openSketch}
          thicknessMm={props.draft.thicknessMm ?? 0}
          onThickness={props.onThickness}
          canApply={props.canApply}
          editingName={props.editingName}
          onDistance={props.onDistance}
          onDirection={props.onDirection}
          onOperation={props.onOperation}
          onApply={props.onApply}
          onCancel={props.onCancel}
        />
      ) : null}
      <TimelineStrip
        features={props.features}
        rollback={props.rollback}
        selectedFeatureId={props.selectedFeatureId}
        onSelect={props.onSelectFeature}
        onEdit={props.onEditFeature}
        onSuppress={props.onSuppress}
        onRollbackAfter={props.onRollbackAfter}
        onMove={props.onMove}
      />
      <ModelSelectLayer
        enabled={props.selectEnabled}
        multi={props.multi}
        onTap={(point, additive) => {
          props.onSelectHits(hitsForTap(props, point), additive);
        }}
        onBox={(box, additive) => {
          props.onSelectHits(
            boxSelectWorldSolids({
              camera: props.camera,
              viewport: props.viewport,
              box,
              solids: props.solids,
              filters: props.filters,
            }),
            additive,
          );
        }}
      />
    </>
  );
}
