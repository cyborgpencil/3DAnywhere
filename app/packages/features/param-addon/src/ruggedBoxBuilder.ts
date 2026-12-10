import type {
  IdGenerator,
  NodeId,
  ParametricBasePlane,
  ParametricFeatureBuildSpec,
  ParametricPlaneBuildSpec,
  ParametricSketchBuildSpec,
  ParametricValues,
} from '@3da/core';
import { r3 } from './ruggedBoxDims';

export type PlanMeta = {
  readonly instanceId: NodeId;
  readonly definitionId: string;
  readonly name: string;
  readonly componentId: NodeId;
  readonly values: ParametricValues;
  readonly idGen: IdGenerator;
};

export type Rect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type StepSpec = {
  readonly body: string;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly base: ParametricBasePlane;
  readonly planeId?: NodeId | undefined;
  readonly rects?: readonly Rect[] | undefined;
  readonly roundedRects?: readonly (Rect & { readonly r: number })[] | undefined;
  readonly circles?: readonly { readonly x: number; readonly y: number; readonly d: number }[];
  readonly polygons?: readonly {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly sides: number;
  }[];
  readonly distance: number;
  readonly direction: 'positive' | 'negative';
};

const rect3 = (r: Rect): Rect => ({ x: r3(r.x), y: r3(r.y), w: r3(r.w), h: r3(r.h) });

/**
 * Collects planes, sketches and features for one generated object. Each body keeps a chain: a
 * join or cut targets the feature that last changed that body, so it never lands on another body.
 */
export class RuggedPlanBuilder {
  readonly planes: ParametricPlaneBuildSpec[] = [];
  readonly sketches: ParametricSketchBuildSpec[] = [];
  readonly features: ParametricFeatureBuildSpec[] = [];
  private readonly planeCache = new Map<string, NodeId>();
  private readonly tips = new Map<string, NodeId>();

  constructor(private readonly idGen: IdGenerator) {}

  plane(base: ParametricBasePlane, offsetMm: number, name: string): NodeId {
    const key = `${base}:${String(r3(offsetMm))}`;
    const cached = this.planeCache.get(key);
    if (cached) return cached;
    const id = this.idGen();
    this.planes.push({ id, name, offsetMm: r3(offsetMm), base });
    this.planeCache.set(key, id);
    return id;
  }

  step(s: StepSpec): void {
    const sketchId = this.idGen();
    this.sketches.push({
      id: sketchId,
      name: `${s.name} Sketch`,
      planeId: s.planeId ?? null,
      base: s.base,
      rects: (s.rects ?? []).map(rect3),
      roundedRects: (s.roundedRects ?? []).map((r) => ({ ...rect3(r), r: r3(r.r) })),
      circles: (s.circles ?? []).map((c) => ({ x: r3(c.x), y: r3(c.y), d: r3(c.d) })),
      polygons: (s.polygons ?? []).map((p) => ({
        x: r3(p.x),
        y: r3(p.y),
        r: r3(p.r),
        sides: p.sides,
      })),
    });
    const featureId = this.idGen();
    const target = s.op === 'new' ? undefined : this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      op: s.op,
      sketchId,
      distanceMm: r3(s.distance),
      direction: s.direction,
      ...(target ? { targetFeatureId: target } : {}),
    });
    this.tips.set(s.body, featureId);
  }
}
