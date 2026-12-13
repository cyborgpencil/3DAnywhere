import type { Command } from '../commands/types';
import type { IdGenerator, NodeId } from '../document/ids';
import type { ProjectDocument, SketchDimensionKind, SketchNode, Vec2Mm } from '../document/types';
import type { SessionUndoHandler } from '../store/sessionUndo';
import type { UnitSettings } from '../units/units';
import type { AppActionId, Point2D, ToolEvent } from './events';

export type AppMode = 'sketch' | '3d-view' | 'model' | 'assembly';

export type RailGroup = 'left-upper' | 'left-lower' | 'right-upper' | 'right-lower' | 'hidden';

export type IconId = string;

export type ParamFieldSchema =
  | {
      readonly key: string;
      readonly label: string;
      readonly kind: 'length' | 'angle' | 'number';
      readonly defaultValue: number;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly kind: 'boolean';
      readonly defaultValue: boolean;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly kind: 'enum';
      readonly defaultValue: string;
      readonly options: readonly { readonly value: string; readonly label: string }[];
    };

export type ParamSchema = readonly ParamFieldSchema[];

export type PreviewTone = 'accent' | 'remove' | 'extend' | 'muted';

export type PreviewPoint = {
  readonly id?: string | undefined;
  readonly positionMm: Vec2Mm;
  readonly style: 'active' | 'hover' | 'snap';
  readonly tone?: PreviewTone | undefined;
};

export type PreviewSegment = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly tone?: PreviewTone | undefined;
};

export type PreviewCircle = {
  readonly centerMm: Vec2Mm;
  readonly diameterMm: number;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly tone?: PreviewTone | undefined;
};

export type PreviewArc = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly midMm: Vec2Mm;
  readonly centerMm: Vec2Mm;
  readonly radiusMm: number;
  readonly sweepDeg: number;
  readonly construction?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly tone?: PreviewTone | undefined;
};

export type PreviewDimensionStyle =
  'live' | 'locked' | 'unlocked' | 'reference' | 'editing' | 'conflict';

export type PreviewDimension = {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly locked: boolean;
  readonly positionMm: Vec2Mm;
  readonly style?: PreviewDimensionStyle | undefined;
  readonly dimKind?: SketchDimensionKind | undefined;
  readonly anchorStartMm?: Vec2Mm | undefined;
  readonly anchorEndMm?: Vec2Mm | undefined;
  readonly paramKey?: string | undefined;
};

export type PreviewOverConstraint = {
  readonly message: string;
  readonly conflictDimensionId: NodeId | null;
  readonly conflictValueText: string | null;
};

export type PreviewGeometry = {
  readonly points: readonly PreviewPoint[];
  readonly segments: readonly PreviewSegment[];
  readonly circles?: readonly PreviewCircle[] | undefined;
  readonly arcs?: readonly PreviewArc[] | undefined;
  readonly dimensions?: readonly PreviewDimension[] | undefined;
  readonly snap?: SnapResult | undefined;
  readonly closedPolygonMm?: readonly Vec2Mm[] | undefined;
  readonly highlightedEntityIds?: readonly NodeId[] | undefined;
  readonly overConstraint?: PreviewOverConstraint | undefined;
  readonly label?: string | undefined;
};

export type SnapKind =
  | 'none'
  | 'grid'
  | 'point'
  | 'midpoint'
  | 'center'
  | 'quadrant'
  | 'face-center'
  | 'intersection'
  | 'on-curve'
  | 'perpendicular'
  | 'tangent'
  | 'alignment';

export type SnapCrossSection2D = {
  readonly shape: 'circle' | 'rect';
  readonly centerMm: Vec2Mm;
  readonly topMm: Vec2Mm;
  readonly rightMm: Vec2Mm;
  readonly bottomMm: Vec2Mm;
  readonly leftMm: Vec2Mm;
};

export type SnapResult = {
  readonly positionMm: Vec2Mm;
  readonly kind: SnapKind;
  readonly targetId?: NodeId | undefined;
  readonly label?: string | undefined;
  readonly quadrant?: 'top' | 'right' | 'bottom' | 'left' | undefined;
  readonly crossSection?: SnapCrossSection2D | undefined;
  readonly closesLoop?: boolean | undefined;
  readonly alignmentAxis?: 'horizontal' | 'vertical' | undefined;
  readonly alignmentFromRef?: boolean | undefined;
};

export type SnapExtraPoint = {
  readonly positionMm: Vec2Mm;
  readonly targetId?: NodeId | undefined;
  readonly label?: string | undefined;
  readonly closesLoop?: boolean | undefined;
};

export type SnapQueryOptions = {
  readonly excludeEntityIds?: ReadonlySet<NodeId> | readonly NodeId[] | undefined;
  readonly extraPoints?: readonly SnapExtraPoint[] | undefined;
  readonly referencePointMm?: Vec2Mm | undefined;
  readonly openEndIds?: ReadonlySet<NodeId> | undefined;
  readonly closingTargetIds?: ReadonlySet<NodeId> | undefined;
  readonly closingBadge?: string | undefined;
};

export type PickResult = {
  readonly nodeId: NodeId | null;
  readonly entityId: NodeId | null;
};

export type ToolSolvePreviewResult = {
  readonly status: 'solved' | 'under-constrained' | 'over-constrained' | 'failed';
  readonly ok: boolean;
  readonly dof: number;
  readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  readonly circleDiameters?: Readonly<Record<NodeId, number>> | undefined;
  readonly conflictingIds: readonly NodeId[];
  readonly redundantIds: readonly NodeId[];
};

export type ToolSolverFacade = {
  readonly solveSketch: (sketchId: NodeId) => { readonly dof: number; readonly valid: boolean };
  readonly solveInput?: ((sketch: SketchNode) => ToolSolvePreviewResult) | undefined;
};

export type ToolLeaveState = 'ok' | 'needs-apply-or-discard';

export type ParamValue = number | boolean | string;

export type ParamFieldState = {
  readonly value: ParamValue | null;
  readonly locked: boolean;
};

export type ToolContext = {
  readonly getDocument: () => ProjectDocument;
  readonly getUnits: () => UnitSettings;
  readonly nextId: IdGenerator;
  readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
  readonly snap: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult;
  readonly pick: (point: Point2D) => PickResult;
  readonly emit: (command: Command) => void;
  readonly solver?: ToolSolverFacade | undefined;
  readonly getSelectedSketchEntityIds?: (() => readonly NodeId[]) | undefined;
};

export type ToolSession = {
  readonly onInput: (event: ToolEvent) => void;
  readonly preview: () => PreviewGeometry | null;
  readonly apply: () => readonly Command[];
  readonly cancel: () => void;
  readonly canLeave: () => ToolLeaveState;
  readonly setParam?: ((key: string, value: ParamValue) => void) | undefined;
  readonly unlockParam?: ((key: string) => void) | undefined;
  readonly getParamValues?: (() => Readonly<Record<string, ParamFieldState>>) | undefined;
  readonly undoHandler?: SessionUndoHandler | undefined;
  /** Tells the tool manager to commit the session after handling the current input event. */
  readonly consumeAutoApply?: (() => boolean) | undefined;
  /** Tells the tool manager the session changed outside `onInput` (for example a lazily loaded tool caught up). */
  readonly subscribe?: ((listener: () => void) => () => void) | undefined;
};

export type Tool = {
  readonly id: string;
  readonly label: string;
  readonly modes: readonly AppMode[];
  readonly rail: {
    readonly group: RailGroup;
    readonly icon: IconId;
    readonly order: number;
  };
  readonly params: ParamSchema;
  readonly start: (ctx: ToolContext) => ToolSession;
};

export type PartRailKeyBinding = {
  readonly key: string;
  readonly ctrlOrMeta: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly action: AppActionId;
  readonly label: string;
};

export type PartRailDescriptor = {
  readonly id: string;
  readonly actionId: AppActionId;
  readonly railId: string;
  readonly label: string;
  readonly tooltipLabel?: string | undefined;
  readonly modes: readonly AppMode[];
  readonly rail: {
    readonly group: 'left-part' | 'left-lower';
    readonly icon: IconId;
    readonly order: number;
  };
  readonly key?: PartRailKeyBinding | undefined;
  readonly shortcut?: string | undefined;
  readonly disabledReason: string;
};
