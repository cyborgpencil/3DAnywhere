import type {
  Command,
  DocumentStore,
  IdGenerator,
  MoveTargetKind,
  NodeId,
  Vec2Mm,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import type { SketchSolver } from '@3da/sketch';

/**
 * What the Move tool moves. Every field is optional-empty; one selection can mix types and still
 * lands as one undo step. `solids` are shape feature ids (what the Features list and the 3D view
 * select), `sketches` and `planes` are node ids, `entities` are entity ids inside one sketch.
 */
export type MoveSelection = {
  readonly solids: readonly NodeId[];
  readonly sketches: readonly NodeId[];
  readonly planes: readonly NodeId[];
  readonly entities: {
    readonly sketchId: NodeId;
    readonly entityIds: readonly NodeId[];
  } | null;
};

/** Everything `applyMoveDelta` needs from the app: the store, the sketch solver and ids. */
export type MoveEnv = {
  readonly store: DocumentStore;
  readonly solver: SketchSolver;
  readonly nextId: IdGenerator;
};

export type MoveFailureReason = 'empty' | 'locked' | 'blocked' | 'missing' | 'rejected';

export type MoveFailure = {
  readonly ok: false;
  readonly reason: MoveFailureReason;
  /** One plain sentence for the status pill. */
  readonly message: string;
  /** Sketch holding the blocked entity move (for the existing blocked-move wording). */
  readonly sketchId?: NodeId | undefined;
  /** Locked dimensions or constraints that stop an entity move (best first). */
  readonly blockerIds: readonly NodeId[];
};

export type MoveSuccess = {
  readonly ok: true;
  /** Ids of the new Move timeline rows (one per moved kind). */
  readonly featureIds: readonly NodeId[];
  readonly label: string;
  /** Position constraints a drawn circle or arc move removed because they no longer hold. */
  readonly note?: string | undefined;
};

export type MoveResult = MoveSuccess | MoveFailure;

/** Resolved live plane frame for detaching a face-bound plane from its current position. */
export type ResolvedPlaneFrameInput = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

/** Optional 3D move parameters (rotation + scale + custom world pivot + whole-sketch Z/3D plane unlock). */
export type MoveOptions = {
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | null | undefined;
  readonly unlockPlane?: boolean | undefined;
  readonly resolvedPlaneFrames?: Readonly<Record<NodeId, ResolvedPlaneFrameInput>> | undefined;
};

/** One planned per-type move: the document commands and the timeline record that go with it. */
export type MoveStep = {
  readonly targetKind: MoveTargetKind;
  readonly targetIds: readonly NodeId[];
  readonly sketchId?: NodeId | undefined;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | undefined;
  readonly commands: readonly Command[];
  readonly solvedPositions?: Readonly<Record<NodeId, Vec2Mm>> | undefined;
  /** Name of what moved ("Sketch 2", "4 entities") for the timeline row and the pill. */
  readonly description: string;
  /** Position constraints removed because a drawn circle or arc left them. */
  readonly note?: string | undefined;
};

export type MovePlan = { readonly ok: true; readonly step: MoveStep } | MoveFailure;

export function failure(
  reason: MoveFailureReason,
  message: string,
  extra?: { readonly sketchId?: NodeId; readonly blockerIds?: readonly NodeId[] },
): MoveFailure {
  return {
    ok: false,
    reason,
    message,
    sketchId: extra?.sketchId,
    blockerIds: extra?.blockerIds ?? [],
  };
}
