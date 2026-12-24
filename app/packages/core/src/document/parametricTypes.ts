import type { FeatureFlagKey } from '../featureFlags';
import type { NodeId } from './ids';

export const PARAM_MAX_INSTANCES = 100;

export type ParamFieldKind = 'length' | 'integer' | 'boolean' | 'choice';

export type ParamChoiceOption = {
  readonly value: string;
  readonly label: string;
  readonly featureFlag?: FeatureFlagKey | undefined;
  readonly disabledWhenFlagOff?: FeatureFlagKey | undefined;
  readonly disabledNote?: string | undefined;
};

export type ParamDisabledWhen = {
  readonly key: string;
  readonly equals?: string | number | boolean | undefined;
  readonly notEquals?: string | number | boolean | undefined;
  readonly reason: string;
};

export type ParamShowWhen = {
  readonly key: string;
  readonly in: readonly (string | number | boolean)[];
};

export type ParamFieldSpec = {
  readonly key: string;
  readonly label: string;
  readonly kind: ParamFieldKind;
  readonly defaultValue: number | string | boolean;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly slider?: boolean | undefined;
  readonly options?: readonly ParamChoiceOption[] | undefined;
  readonly helpText?: string | undefined;
  readonly section?: string | undefined;
  readonly disabledWhen?: ParamDisabledWhen | undefined;
  readonly disabledWhenAny?: readonly ParamDisabledWhen[] | undefined;
  readonly showWhen?: ParamShowWhen | readonly ParamShowWhen[] | undefined;
  readonly featureFlag?: FeatureFlagKey | undefined;
  readonly hideWhenFeatureFlag?: FeatureFlagKey | undefined;
};

export type ParametricValues = Readonly<Record<string, number | string | boolean>>;

export type ParametricPreset = {
  readonly id: string;
  readonly label: string;
  readonly values: ParametricValues;
  readonly featureFlag?: FeatureFlagKey | undefined;
};

export type ParametricRectExpr = {
  readonly xExpr: string;
  readonly yExpr: string;
  readonly wExpr: string;
  readonly hExpr: string;
};

export type ParametricRecipeOp = {
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly planeOffsetExpr: string;
  readonly negative?: boolean | undefined;
  readonly depthExpr: string;
  readonly rects: readonly ParametricRectExpr[];
};

export type ParametricGeneratorKind =
  | 'case-with-inserts'
  | 'organizer-bin'
  | 'rugged-box'
  | 'bolt'
  | 'l-bracket'
  | 'hose-connector'
  | 'vevor-hose-adapter-6in'
  | 'tophat-bracket'
  | 'clamp'
  | 'track-slide'
  | 't-track'
  | 't-track-insert'
  | 'clip'
  | 'hook'
  | 'grip-cylinder'
  | 'rugged-jar'
  | 'bearing'
  | 'gear'
  | 'parametric-enclosure'
  | 'declarative';

export type ParametricObjectDefinition = {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly bodyCountEstimate?: number | undefined;
  readonly builtin?: boolean | undefined;
  readonly generator: ParametricGeneratorKind;
  readonly fields: readonly ParamFieldSpec[];
  readonly presets?: readonly ParametricPreset[] | undefined;
  readonly ops?: readonly ParametricRecipeOp[] | undefined;
};

export type ParametricObjectInstance = {
  readonly id: NodeId;
  readonly definitionId: string;
  readonly name: string;
  readonly values: ParametricValues;
  readonly componentId: NodeId;
  readonly ownedPlaneIds: readonly NodeId[];
  readonly ownedSketchIds: readonly NodeId[];
  readonly ownedFeatureIds: readonly NodeId[];
  readonly updatedAt: number;
};

export type ParametricPlanRect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type ParametricPlanStep = {
  readonly idSeed: string;
  readonly sketchName: string;
  readonly featureName: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly planeOffsetMm: number;
  readonly planeName?: string | undefined;
  readonly distanceMm: number;
  readonly negative?: boolean | undefined;
  readonly rects: readonly ParametricRectExpr[] | readonly ParametricPlanRect[];
};
