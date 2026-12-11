import type {
  IdGenerator,
  NodeId,
  ParametricBasePlane,
  ParametricChamferedRectBuildSpec,
  ParametricContourBuildSpec,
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

export type ProfileShapes = {
  readonly rects?: readonly Rect[] | undefined;
  readonly roundedRects?: readonly (Rect & { readonly r: number })[] | undefined;
  readonly chamferedRects?: readonly ParametricChamferedRectBuildSpec[] | undefined;
  readonly contours?: readonly ParametricContourBuildSpec[] | undefined;
  readonly circles?: readonly { readonly x: number; readonly y: number; readonly d: number }[];
  readonly polygons?: readonly {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly sides: number;
  }[];
};

export type StepSpec = ProfileShapes & {
  readonly body: string;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly base: ParametricBasePlane;
  readonly planeId?: NodeId | undefined;
  readonly distance: number;
  readonly direction: 'positive' | 'negative';
};

export type LoftProfileSpec = ProfileShapes & {
  readonly name: string;
  readonly base: ParametricBasePlane;
  readonly planeId?: NodeId | undefined;
};

export type LoftStepSpec = {
  readonly body: string;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly profileSketchIds?: readonly NodeId[] | undefined;
  readonly profileA: LoftProfileSpec;
  readonly profileB: LoftProfileSpec;
  readonly ruled?: boolean | undefined;
};

const rect3 = (r: Rect): Rect => ({ x: r3(r.x), y: r3(r.y), w: r3(r.w), h: r3(r.h) });

function buildSketchSpec(
  id: NodeId,
  name: string,
  base: ParametricBasePlane,
  planeId: NodeId | undefined,
  s: ProfileShapes,
): ParametricSketchBuildSpec {
  return {
    id,
    name,
    planeId: planeId ?? null,
    base,
    rects: (s.rects ?? []).map(rect3),
    roundedRects: (s.roundedRects ?? []).map((r) => ({ ...rect3(r), r: r3(r.r) })),
    chamferedRects: (s.chamferedRects ?? []).map((c) => ({ ...rect3(c), c: r3(c.c) })),
    contours: s.contours,
    circles: (s.circles ?? []).map((c) => ({ x: r3(c.x), y: r3(c.y), d: r3(c.d) })),
    polygons: (s.polygons ?? []).map((p) => ({
      x: r3(p.x),
      y: r3(p.y),
      r: r3(p.r),
      sides: p.sides,
    })),
  };
}

/**
 * Collects planes, sketches and features for one generated object. Each body keeps a chain:
 * `new` and `cut` update the live body feature id in the kernel, whereas `add` (join) keeps the
 * target body's existing `featureId`, so subsequent joins/cuts target the exact live body.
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
    this.sketches.push(buildSketchSpec(sketchId, `${s.name} Sketch`, s.base, s.planeId, s));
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
    if (s.op === 'new' || s.op === 'cut') {
      this.tips.set(s.body, featureId);
    }
  }

  loftStep(s: LoftStepSpec): void {
    const sketchA = this.idGen();
    const sketchB = this.idGen();
    this.sketches.push(
      buildSketchSpec(
        sketchA,
        `${s.profileA.name} Sketch`,
        s.profileA.base,
        s.profileA.planeId,
        s.profileA,
      ),
      buildSketchSpec(
        sketchB,
        `${s.profileB.name} Sketch`,
        s.profileB.base,
        s.profileB.planeId,
        s.profileB,
      ),
    );
    const featureId = this.idGen();
    const target = s.op === 'new' ? undefined : this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'loft',
      op: s.op,
      sketchId: sketchA,
      profileSketchIds: [sketchA, sketchB],
      ruled: s.ruled ?? true,
      distanceMm: 0,
      ...(target ? { targetFeatureId: target } : {}),
    });
    if (s.op === 'new') {
      this.tips.set(s.body, featureId);
    }
  }
}
