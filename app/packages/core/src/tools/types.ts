import type { Command } from '../commands/types';
import type { IdGenerator, NodeId } from '../document/ids';
import type { ProjectDocument, Vec2Mm } from '../document/types';
import type { SessionUndoHandler } from '../store/sessionUndo';
import type { UnitSettings } from '../units/units';
import type { Point2D, ToolEvent } from './events';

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

export type PreviewPoint = {
  readonly id?: string | undefined;
  readonly positionMm: Vec2Mm;
  readonly style: 'active' | 'hover' | 'snap';
};

export type PreviewSegment = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly construction?: boolean | undefined;
};

export type PreviewGeometry = {
  readonly points: readonly PreviewPoint[];
  readonly segments: readonly PreviewSegment[];
  readonly label?: string | undefined;
};

export type SnapResult = {
  readonly positionMm: Vec2Mm;
  readonly kind: 'none' | 'grid' | 'point' | 'midpoint' | 'center' | 'intersection';
  readonly targetId?: NodeId | undefined;
  readonly label?: string | undefined;
};

export type PickResult = {
  readonly nodeId: NodeId | null;
  readonly entityId: NodeId | null;
};

export type ToolSolverFacade = {
  readonly solveSketch: (sketchId: NodeId) => { readonly dof: number; readonly valid: boolean };
};

export type ToolLeaveState = 'ok' | 'needs-apply-or-discard';

export type ToolContext = {
  readonly getDocument: () => ProjectDocument;
  readonly getUnits: () => UnitSettings;
  readonly nextId: IdGenerator;
  readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
  readonly snap: (pointMm: Vec2Mm) => SnapResult;
  readonly pick: (point: Point2D) => PickResult;
  readonly emit: (command: Command) => void;
  readonly solver?: ToolSolverFacade | undefined;
};

export type ToolSession = {
  readonly onInput: (event: ToolEvent) => void;
  readonly preview: () => PreviewGeometry | null;
  readonly apply: () => readonly Command[];
  readonly cancel: () => void;
  readonly canLeave: () => ToolLeaveState;
  readonly undoHandler?: SessionUndoHandler | undefined;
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
