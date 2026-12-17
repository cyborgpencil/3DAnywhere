import type { NodeId } from './ids';
import type { EdgeRef } from './topoTypes';
import type { Vec3, Vec3Mm } from './types';

export type ConstructionAxisSource =
  | { readonly kind: 'two-points'; readonly pointA: Vec3Mm; readonly pointB: Vec3Mm }
  | { readonly kind: 'line'; readonly sketchId: NodeId; readonly entityId: NodeId }
  | { readonly kind: 'edge'; readonly edge: EdgeRef }
  | { readonly kind: 'cylinder'; readonly featureId: NodeId; readonly role: string }
  | { readonly kind: 'plane-intersection'; readonly planeAId: NodeId; readonly planeBId: NodeId };

export type ConstructionPointSource =
  | { readonly kind: 'coordinates'; readonly positionMm: Vec3Mm }
  | { readonly kind: 'midpoint'; readonly pointA: Vec3Mm; readonly pointB: Vec3Mm }
  | { readonly kind: 'center'; readonly positionMm: Vec3Mm }
  | { readonly kind: 'intersection'; readonly planeId: NodeId; readonly axisId: NodeId };

export type ConstructionAxisFields = {
  readonly kind: 'axis';
  readonly originMm: Vec3Mm;
  readonly direction: Vec3;
  readonly source?: ConstructionAxisSource | undefined;
};

export type ConstructionPointFields = {
  readonly kind: 'point';
  readonly positionMm: Vec3Mm;
  readonly source?: ConstructionPointSource | undefined;
};
