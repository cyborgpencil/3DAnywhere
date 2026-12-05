import type { MachineController, MachineLayerSetting, NodeId, Vec2Mm } from '@3da/core';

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

export type MachineExportPlan = {
  readonly paths: readonly PlannedCutPath[];
  readonly travels: readonly TravelMove[];
  readonly totalPaths: number;
  readonly activeLayerCount: number;
  readonly collapsedHoleCount: number;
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
  readonly extension: '.gcode' | '.plt' | '.dxf';
  readonly plan: MachineExportPlan;
};
