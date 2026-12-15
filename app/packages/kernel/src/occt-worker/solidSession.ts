import { measureVolume, type Shape3D } from 'replicad';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type {
  BooleanOpKind,
  BooleanRequest,
  BooleanResult,
  BoundingBoxMm,
  ExtrudeRequest,
  ExtrudeResult,
  FeatureRebuildReport,
  KernelHandleId,
  KernelShapeSummary,
  RebuildResult,
} from '../protocol/types';
import { createKeepLastGoodState, type KeepLastGoodState } from '../rebuild/helpers';
import { classifyBrokenRef } from '../rebuild/topoNaming';
import { countUniqueTopo } from './fastTopoCounts';
import { createExtrudedSolid } from './solidGeometry';

export type CachedRebuildShape = {
  readonly handleId: KernelHandleId;
  readonly summary: KernelShapeSummary;
  readonly warningMessage?: string | undefined;
};

export type SolidSession = {
  nextId: number;
  readonly shapes: Map<KernelHandleId, Shape3D>;
  readonly summaries: Map<KernelHandleId, KernelShapeSummary>;
  readonly rebuildCache: Map<string, CachedRebuildShape>;
  readonly lastGoodRebuild: KeepLastGoodState<RebuildResult>;
  lastGoodHandles: readonly KernelHandleId[];
};

export function createSolidSession(): SolidSession {
  return {
    nextId: 0,
    shapes: new Map(),
    summaries: new Map(),
    rebuildCache: new Map(),
    lastGoodRebuild: createKeepLastGoodState<RebuildResult>(),
    lastGoodHandles: [],
  };
}

export function disposeSolidSession(session: SolidSession): void {
  for (const shape of session.shapes.values()) {
    shape.delete();
  }
  session.shapes.clear();
  session.summaries.clear();
  session.rebuildCache.clear();
  session.lastGoodHandles = [];
}

function allocHandleId(session: SolidSession): KernelHandleId {
  session.nextId += 1;
  return `occt-${String(session.nextId)}`;
}

export function boxFromShape(shape: Shape3D): BoundingBoxMm {
  const [min, max] = shape.boundingBox.bounds;
  return {
    min: { x: min[0], y: min[1], z: min[2] },
    max: { x: max[0], y: max[1], z: max[2] },
  };
}

export function summarizeShape(
  session: SolidSession,
  shape: Shape3D,
  featureId: KernelShapeSummary['featureId'],
  handleId?: KernelHandleId,
): KernelShapeSummary {
  const id = handleId ?? allocHandleId(session);
  const summary: KernelShapeSummary = {
    handleId: id,
    featureId,
    volumeMm3: measureVolume(shape),
    boundingBoxMm: boxFromShape(shape),
    faceCount: countUniqueTopo(shape, 'face'),
    edgeCount: countUniqueTopo(shape, 'edge'),
  };
  session.shapes.set(id, shape);
  session.summaries.set(id, summary);
  return summary;
}

export function requireShape(
  session: SolidSession,
  handleId: KernelHandleId,
  context: string,
): Shape3D {
  const shape = session.shapes.get(handleId);
  if (shape === undefined) {
    throw new KernelError('not-found', `Shape "${handleId}" not found ${context}.`);
  }
  return shape;
}

function dropShape(session: SolidSession, handleId: KernelHandleId, shape: Shape3D): void {
  session.shapes.delete(handleId);
  session.summaries.delete(handleId);
  shape.delete();
}

export function runExtrude(session: SolidSession, request: ExtrudeRequest): ExtrudeResult {
  if (!(request.distanceMm > 0) || !Number.isFinite(request.distanceMm)) {
    throw new KernelError(
      'invalid-input',
      'Extrude distance must be a positive finite number.',
      request.featureId,
    );
  }
  const shape = createExtrudedSolid(request);
  const summary = summarizeShape(session, shape, request.featureId ?? null);
  const check = defaultVolumeSanityCheck({
    op: 'extrude',
    featureId: request.featureId ?? null,
    volumeBeforeMm3: 0,
    volumeAfterMm3: summary.volumeMm3,
  });
  if (!check.ok) {
    dropShape(session, summary.handleId, shape);
    throw new KernelError('volume-check-failed', check.reason, request.featureId);
  }
  return { shape: summary };
}

function applyBooleanOp(op: BooleanOpKind, target: Shape3D, tool: Shape3D): Shape3D {
  if (op === 'cut') {
    return target.cut(tool);
  }
  if (op === 'union') {
    return target.fuse(tool);
  }
  return target.intersect(tool);
}

export function runBoolean(session: SolidSession, request: BooleanRequest): BooleanResult {
  const target = requireShape(session, request.targetHandleId, 'for the boolean target');
  const tool = requireShape(session, request.toolHandleId, 'for the boolean tool');
  const volumeBeforeMm3 = measureVolume(target);
  const resultShape = applyBooleanOp(request.op, target, tool);
  const summary = summarizeShape(session, resultShape, request.featureId ?? null);
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: request.op,
    featureId: request.featureId ?? null,
    volumeBeforeMm3,
    volumeAfterMm3: summary.volumeMm3,
  });
  if (!check.ok) {
    dropShape(session, summary.handleId, resultShape);
    throw new KernelError('volume-check-failed', check.reason, request.featureId);
  }
  return { shape: summary, volumeBeforeMm3, volumeAfterMm3: summary.volumeMm3 };
}

export function rollbackRebuildResult(session: SolidSession, error: KernelError): RebuildResult {
  const lastGood = session.lastGoodRebuild.get();
  const brokenRef = classifyBrokenRef(error);
  const failedReport: FeatureRebuildReport | null =
    error.featureId !== undefined
      ? {
          featureId: error.featureId,
          status: 'failed',
          skipped: false,
          cached: false,
          handleId: null,
          volumeMm3: null,
          message: error.message,
          ...(brokenRef ? { brokenRef } : {}),
        }
      : null;
  if (lastGood === null) {
    return {
      status: 'rolled-back',
      shapes: [],
      featureReports: failedReport ? [failedReport] : [],
      rolledBackToLastGood: false,
      error: error.toPayload(),
    };
  }
  const featureReports = failedReport
    ? [
        ...lastGood.featureReports.filter((r) => r.featureId !== failedReport.featureId),
        failedReport,
      ]
    : lastGood.featureReports;
  return {
    ...lastGood,
    status: 'rolled-back',
    featureReports,
    rolledBackToLastGood: true,
    error: error.toPayload(),
  };
}
