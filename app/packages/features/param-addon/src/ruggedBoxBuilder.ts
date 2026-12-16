import type {
  HoleFeature,
  IdGenerator,
  NodeId,
  ParametricBasePlane,
  ParametricChamferedRectBuildSpec,
  ParametricContourBuildSpec,
  ParametricFeatureBuildSpec,
  ParametricPlaneBuildSpec,
  ParametricPlaneFrameSpec,
  ParametricSketchBuildSpec,
  ParametricValues,
  RevolveAxis,
  SweepHelixSpec,
  Vec2Mm,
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
  readonly axisLine?: { readonly start: Vec2Mm; readonly end: Vec2Mm } | undefined;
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
  readonly midProfiles?: readonly LoftProfileSpec[] | undefined;
  readonly profileB: LoftProfileSpec;
  readonly ruled?: boolean | undefined;
};

export type HelixSweepStepSpec = {
  readonly body: string;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly contour: ParametricContourBuildSpec;
  readonly originMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly xAxis: { readonly x: number; readonly y: number; readonly z: number };
  readonly normal: { readonly x: number; readonly y: number; readonly z: number };
  readonly helix: SweepHelixSpec;
};

export type HoleStepSpec = {
  readonly body: string;
  readonly name: string;
  readonly throughDepthMm: number;
  readonly hole: Omit<HoleFeature, 'id' | 'name' | 'suppressed' | 'kind'>;
};

export type RevolveStepSpec = ProfileShapes & {
  readonly body: string;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly base: ParametricBasePlane;
  readonly planeId?: NodeId | undefined;
  readonly axis?: 'x' | 'y' | 'z' | 'contour-first-line' | undefined;
  readonly axisLine?: { readonly start: Vec2Mm; readonly end: Vec2Mm } | undefined;
};

export type CircularPatternStepSpec = {
  readonly body: string;
  readonly name: string;
  readonly count: number;
  readonly axis?: 'x' | 'y' | 'z' | undefined;
  readonly result?: 'new-bodies' | 'join' | undefined;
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
    ...(s.axisLine ? { axisLine: s.axisLine } : {}),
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

  customPlane(name: string, frame: ParametricPlaneFrameSpec): NodeId {
    const id = this.idGen();
    this.planes.push({ id, name, offsetMm: 0, frame });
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
    const ordered = [s.profileA, ...(s.midProfiles ?? []), s.profileB];
    const sketchIds = ordered.map((prof) => {
      const id = this.idGen();
      this.sketches.push(buildSketchSpec(id, `${prof.name} Sketch`, prof.base, prof.planeId, prof));
      return id;
    });
    const firstSketchId = sketchIds[0];
    if (!firstSketchId) return;
    const featureId = this.idGen();
    const target = s.op === 'new' ? undefined : this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'loft',
      op: s.op,
      sketchId: firstSketchId,
      profileSketchIds: sketchIds,
      ruled: s.ruled ?? true,
      distanceMm: 0,
      ...(target ? { targetFeatureId: target } : {}),
    });
    if (s.op === 'new') {
      this.tips.set(s.body, featureId);
    }
  }

  helixSweepStep(s: HelixSweepStepSpec): void {
    const planeId = this.idGen();
    this.planes.push({
      id: planeId,
      name: `${s.name} Plane`,
      offsetMm: 0,
      frame: {
        originMm: { x: r3(s.originMm.x), y: r3(s.originMm.y), z: r3(s.originMm.z) },
        xAxis: s.xAxis,
        normal: s.normal,
      },
    });
    const sketchId = this.idGen();
    this.sketches.push({
      id: sketchId,
      name: `${s.name} Tooth`,
      planeId,
      rects: [],
      contours: [s.contour],
    });
    const featureId = this.idGen();
    const target = s.op === 'new' ? undefined : this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'sweep',
      op: s.op,
      sketchId,
      pathSketchId: sketchId,
      helix: s.helix,
      distanceMm: 0,
      ...(target ? { targetFeatureId: target } : {}),
    });
    if (s.op === 'new') {
      this.tips.set(s.body, featureId);
    }
  }

  holeStep(s: HoleStepSpec): void {
    const featureId = this.idGen();
    const target = this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'hole',
      op: 'cut',
      sketchId: '',
      distanceMm: r3(s.throughDepthMm),
      ...(target ? { targetFeatureId: target } : {}),
      hole: {
        ...s.hole,
        face: target ? { ...s.hole.face, featureId: target } : s.hole.face,
        ...(target ? { targetBodyId: target } : {}),
      },
    });
  }

  revolveStep(s: RevolveStepSpec): NodeId {
    const sketchId = this.idGen();
    this.sketches.push(buildSketchSpec(sketchId, `${s.name} Sketch`, s.base, s.planeId, s));
    const featureId = this.idGen();
    const target = s.op === 'new' ? undefined : this.tips.get(s.body);
    const revolveAxis: RevolveAxis = s.axisLine
      ? { kind: 'line', entityId: `${sketchId}-axis` }
      : s.axis === 'contour-first-line'
        ? { kind: 'line', entityId: `${sketchId}-ct0-s0` }
        : { kind: 'base', axis: s.axis ?? 'z' };
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'revolve',
      op: s.op,
      sketchId,
      revolveAxis,
      distanceMm: 0,
      ...(target ? { targetFeatureId: target } : {}),
    });
    if (s.op === 'new' || s.op === 'cut') this.tips.set(s.body, featureId);
    return featureId;
  }

  circularPatternStep(s: CircularPatternStepSpec): NodeId {
    const featureId = this.idGen();
    const target = this.tips.get(s.body);
    this.features.push({
      id: featureId,
      name: s.name,
      kind: 'circular-pattern',
      op: 'new',
      sketchId: '',
      distanceMm: 0,
      patternBodyId: target,
      patternCount: s.count,
      patternAxis: s.axis ?? 'z',
      patternResult: s.result ?? 'new-bodies',
    });
    return featureId;
  }
}
