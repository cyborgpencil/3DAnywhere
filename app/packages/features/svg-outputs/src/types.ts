import type {
  CncOperation,
  CncToolId,
  CncToolSpec,
  MachineController,
  MachineFileExtension,
  MachineLayerSetting,
  NodeId,
  Vec2Mm,
} from '@3da/core';

export type MachinePathSegment =
  | { readonly kind: 'line'; readonly endMm: Vec2Mm }
  | {
      readonly kind: 'arc';
      readonly startMm: Vec2Mm;
      readonly midMm: Vec2Mm;
      readonly endMm: Vec2Mm;
      readonly centerMm: Vec2Mm;
      readonly radiusMm: number;
      readonly ccw: boolean;
    }
  | { readonly kind: 'circle'; readonly centerMm: Vec2Mm; readonly radiusMm: number };

export type PlannedCutPath = {
  readonly id: string;
  readonly kind: 'circle' | 'closed-loop' | 'open-path' | 'spline';
  readonly closed: boolean;
  readonly layerId: NodeId;
  readonly layerName: string;
  readonly layerColor: string;
  readonly layerSetting: MachineLayerSetting;
  readonly nestingDepth: number;
  readonly drawOrder: number;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly labelPosMm: Vec2Mm;
  readonly segments: readonly MachinePathSegment[];
  readonly kerfOffset?: boolean | undefined;
  readonly swivelLoops?: readonly (readonly Vec2Mm[])[] | undefined;
};

export type TravelMove = {
  readonly fromMm: Vec2Mm;
  readonly toMm: Vec2Mm;
};

export type CncStockBounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly thicknessMm: number;
};

export type CncTabSpan = {
  readonly startDistMm: number;
  readonly endDistMm: number;
  readonly centerMm: Vec2Mm;
};

export type CncToolpathOperation = {
  readonly id: string;
  readonly layerId: NodeId;
  readonly layerName: string;
  readonly operation: Exclude<CncOperation, 'off'>;
  readonly toolId: CncToolId;
  readonly depthMm: number;
  readonly closed: boolean;
  readonly isHole: boolean;
  readonly nestingDepth: number;
  readonly rings: readonly (readonly Vec2Mm[])[];
  readonly tabs: readonly CncTabSpan[];
};

export type CncToolGroup = {
  readonly toolId: CncToolId;
  readonly toolNumber: number;
  readonly toolLabel: string;
  readonly toolSpec?: CncToolSpec | undefined;
  readonly operations: readonly CncToolpathOperation[];
};

export type CncPlan = {
  readonly stock: CncStockBounds | null;
  readonly toolGroups: readonly CncToolGroup[];
  readonly allPaths: readonly {
    readonly id: string;
    readonly closed: boolean;
    readonly pointsMm: readonly Vec2Mm[];
  }[];
  readonly tabs: readonly CncTabSpan[];
  readonly totalPaths: number;
  readonly droppedCount: number;
  readonly stockExceedsWorkArea: boolean;
  readonly depthExceedsStockBottom: boolean;
  readonly warnings: readonly string[];
};

export type MachineExportPlan = {
  readonly paths: readonly PlannedCutPath[];
  readonly travels: readonly TravelMove[];
  readonly totalPaths: number;
  readonly activeLayerCount: number;
  readonly collapsedHoleCount: number;
  readonly cnc?: CncPlan | undefined;
};

export type GcodePostConfig = {
  readonly id: MachineController;
  readonly label: string;
  readonly maxPowerS: number;
  readonly supportsArcs: boolean;
  readonly includeG17: boolean;
  readonly formatComment: (text: string) => string;
  readonly servoCommand: (sValue: number) => string;
};

export type GcodeWriteResult = {
  readonly gcode: string;
  readonly plan: MachineExportPlan;
};

export type MachineOutputResult = {
  readonly content: string;
  readonly extension: MachineFileExtension;
  readonly plan: MachineExportPlan;
};
