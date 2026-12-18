import type { Cam25dDraft, DrillingDraft, FinishingDraft, RoughingDraft } from './camFeature';
import type { CamFeatureModule } from './camLoader';

export function resolveFinishingDraft(
  mod: CamFeatureModule,
  data: ReturnType<CamFeatureModule['resolveCamProject']>,
  cur?: FinishingDraft | null,
): FinishingDraft {
  if (cur) return cur;
  const op = data.operations[0] ?? mod.DEFAULT_FINISHING_OP;
  const kind =
    op.kind === 'waterline-finishing' ||
    op.kind === 'scallop-finishing' ||
    op.kind === 'pencil-finishing' ||
    op.kind === 'steep-shallow-finishing' ||
    op.kind === 'flowline-finishing'
      ? op.kind
      : 'parallel-finishing';
  return {
    kind,
    toolId: op.toolId,
    stepoverMm: op.stepoverMm,
    stepdownMm: op.stepdownMm,
    stockToLeaveMm: op.stockToLeaveMm,
    angleDeg: op.angleDeg ?? 0,
    steepShallowDeg: op.steepShallowDeg ?? 45,
    scallopCuspMm: op.scallopCuspMm ?? 0.015,
    flowlineFaceIds: op.flowlineFaceIds ?? [],
    flowlineGuideAId: op.flowlineGuideAId,
    flowlineGuideBId: op.flowlineGuideBId,
    flowlineDirection: op.flowlineDirection ?? 'along',
    climb: op.climb,
  };
}

export function defaultRoughingDraft(mod: CamFeatureModule): RoughingDraft {
  return {
    kind: 'pocket-roughing',
    toolId: mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
    stepoverMm: 2.5,
    stepdownMm: 2.5,
    stockToLeaveMm: 0.3,
    climb: true,
    rampLeadIn: true,
  };
}

export function defaultDrillingDraft(mod: CamFeatureModule): DrillingDraft {
  const drill = mod.DEFAULT_CAM_TOOLS.find((t) => t.kind === 'drill') ?? mod.DEFAULT_CAM_TOOLS[0];
  return {
    toolId: drill?.id ?? 'tool-drill-3',
    cycleMode: 'peck',
    peckDepthMm: 3,
    customXMm: 0,
    customYMm: 0,
    customDepthMm: 8,
  };
}

export function default25dDraft(mod: CamFeatureModule): Cam25dDraft {
  return {
    kind: 'contour-2d',
    toolId: mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
    cutDepthMm: 3,
    startZMm: 0,
    stepdownMm: 1.5,
    stepoverMm: 2,
    side: 'outside',
    climb: true,
    pocketStrategy: 'offset-in',
    leadInArcMm: 1,
    rampAngleDeg: 5,
    tabsEnabled: false,
    tabCount: 4,
    tabWidthMm: 4,
    tabHeightMm: 1.5,
    targetSketchId: '',
    pcbTraceWidthMm: 0.8,
    pcbIsolationPasses: 2,
    threadKind: 'internal',
    threadMajorDiaMm: 10,
    threadPitchMm: 1.5,
    threadDepthMm: 9,
    threadEndZMm: -9,
    threadPasses: 2,
    threadCenterXMm: 0,
    threadCenterYMm: 0,
    customGcode: '(Custom G-code)',
  };
}
