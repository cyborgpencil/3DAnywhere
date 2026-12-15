import type { NodeId } from '../document/ids';
import type { EdgeRef, Vec3, Vec3Mm } from '../document/types';
import type { Unsubscribe } from '../events/emitter';
import type { ToolEvent } from '../tools/events';
import type { ModelSelectionRef } from './viewportPort';

export type ModelSelectModeKind = 'replace' | 'add' | 'toggle' | 'subtract';
export type SelectionFilterKind = 'auto' | 'body' | 'vertex' | 'edge' | 'face';

export type PickChipView = {
  readonly x: number;
  readonly y: number;
  readonly text: string;
};

export type PickStateView = {
  readonly hoverSketchId: string | null;
  readonly pickedSketchIds: ReadonlySet<string>;
  readonly chip: PickChipView | null;
};

export type EdgePickHit =
  | {
      readonly kind: 'pickable';
      readonly handleId: string;
      readonly featureId: NodeId | null;
      readonly edgeId: number;
      readonly ref: EdgeRef;
      readonly tangentChainRefs: readonly EdgeRef[];
    }
  | {
      readonly kind: 'unpickable';
      readonly handleId: string;
      readonly edgeId: number;
      readonly reason: 'Edge has no stable reference yet';
    };

export type FacePickHit = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly faceId: number;
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly role?: string | undefined;
};

/** Host port for solid/sub-element selection, ghost sketch pick state, and pointer interceptors. */
export type PickingPort = {
  readonly getSelectedSolids: () => readonly ModelSelectionRef[];
  readonly setSelectedSolids: (
    updater: (current: ModelSelectionRef[]) => ModelSelectionRef[],
  ) => void;
  readonly getSelectMode: () => SelectionFilterKind;
  readonly setSelectMode: (mode: SelectionFilterKind) => void;
  readonly getPickState: () => PickStateView;
  readonly subscribePickState: (listener: () => void) => Unsubscribe;
  readonly clearPickedGhosts: () => void;
  readonly setTapInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  readonly setToolEventInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  readonly setHoverObserver: (handler: ((event: ToolEvent) => void) | null) => void;
};
