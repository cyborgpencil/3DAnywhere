import {
  addFeatureCommand,
  addNodeCommand,
  addSketchEntitiesCommand,
  createSketchCommand,
  findBasePlaneId,
  getSketchLayers,
  getSketchNode,
  setActiveSketchCommand,
  setNodeVisibilityCommand,
  type BodyNode,
  type Command,
  type CutFeature,
  type ExtrudeFeature,
  type FacePlaneSource,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchEntity,
  type SketchLineEntity,
  type SketchPointEntity,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  generateTextOutlines,
  type TextEmbossMode,
  type TextOutlineOptions,
} from './textOutlineMath';

export type TextPlaneFrameInput = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type TextApplyResult = {
  readonly commands: readonly Command[];
  readonly label: string;
  readonly sketchId: NodeId | null;
  readonly featureId: NodeId | null;
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
};

function clampDepthMm(depthMm: number): number {
  if (!Number.isFinite(depthMm) || depthMm <= 0) return 1.2;
  return Math.max(0.1, Math.min(500, depthMm));
}

function nextBodyName(doc: ProjectDocument): string {
  const count = Object.values(doc.nodes).filter((n) => n.kind === 'body').length;
  return `Body ${String(count + 1)}`;
}

/** Converts closed 2D outline loops into closed non-construction point + line chains. */
export function buildTextLoopEntities(
  loops: readonly (readonly Vec2Mm[])[],
  layerId: NodeId | undefined,
  nextId: IdGenerator,
): SketchEntity[] {
  const entities: SketchEntity[] = [];
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const pointIds: NodeId[] = [];
    for (const pt of loop) {
      const pid = nextId();
      pointIds.push(pid);
      const pointEntity: SketchPointEntity = {
        id: pid,
        kind: 'point',
        xMm: pt.x,
        yMm: pt.y,
        construction: false,
        ...(layerId ? { layerId } : {}),
      };
      entities.push(pointEntity);
    }
    for (let i = 0; i < pointIds.length; i += 1) {
      const startPointId = pointIds[i];
      const endPointId = pointIds[(i + 1) % pointIds.length];
      if (!startPointId || !endPointId) continue;
      const lineEntity: SketchLineEntity = {
        id: nextId(),
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
        ...(layerId ? { layerId } : {}),
      };
      entities.push(lineEntity);
    }
  }
  return entities;
}

function buildSolidTextCommands(args: {
  readonly doc: ProjectDocument;
  readonly sketchId: NodeId;
  readonly mode: Exclude<TextEmbossMode, 'sketch'>;
  readonly depthMm: number;
  readonly targetBodyId: NodeId | null;
  readonly nextId: IdGenerator;
}): {
  readonly commands: readonly Command[];
  readonly featureId: NodeId;
  readonly batchLabel: string;
} {
  const { doc, sketchId, mode, targetBodyId, nextId } = args;
  const depth = clampDepthMm(args.depthMm);
  const featId = nextId();
  const commands: Command[] = [setNodeVisibilityCommand(sketchId, false)];
  if (mode === 'deboss') {
    const feat: CutFeature = {
      id: featId,
      kind: 'cut',
      name: 'Text Deboss',
      suppressed: false,
      sketchId,
      profileId: null,
      distanceMm: depth,
      direction: 'negative',
      targetBodyIds: targetBodyId ? [targetBodyId] : [],
    };
    commands.push(addFeatureCommand(doc.activeComponentId, feat));
    return { commands, featureId: featId, batchLabel: 'Deboss text' };
  }
  const operation = mode === 'new-body' ? 'new-body' : 'join';
  const feat: ExtrudeFeature = {
    id: featId,
    kind: 'extrude',
    name: operation === 'join' ? 'Text Emboss' : 'Text Extrude',
    suppressed: false,
    sketchId,
    profileId: null,
    distanceMm: depth,
    direction: 'positive',
    operation,
    ...(operation === 'join' && targetBodyId ? { targetBodyIds: [targetBodyId] } : {}),
  };
  commands.push(addFeatureCommand(doc.activeComponentId, feat));
  if (operation === 'new-body') {
    const body: BodyNode = {
      id: nextId(),
      kind: 'body',
      name: nextBodyName(doc),
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: featId,
    };
    commands.push(addNodeCommand(body));
  }
  return {
    commands,
    featureId: featId,
    batchLabel: operation === 'join' ? 'Emboss text' : 'Extrude text',
  };
}

function emptyApplyResult(exceededCap: boolean, segmentCount: number): TextApplyResult {
  return {
    commands: [],
    label: 'Add text',
    sketchId: null,
    featureId: null,
    loopCount: 0,
    segmentCount,
    exceededCap,
  };
}

/** Builds a single-undoable command batch adding text outlines (and optional Emboss/Deboss/New body) in a sketch. */
export function buildSketchTextApplyCommands(args: {
  readonly doc: ProjectDocument;
  readonly sketchId: NodeId;
  readonly options: TextOutlineOptions;
  readonly mode: TextEmbossMode;
  readonly depthMm: number;
  readonly targetBodyId: NodeId | null;
  readonly nextId: IdGenerator;
}): TextApplyResult {
  const { doc, sketchId, options, mode, depthMm, targetBodyId, nextId } = args;
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) return emptyApplyResult(false, 0);
  const outlines = generateTextOutlines(options);
  if (outlines.exceededCap || outlines.loops.length === 0) {
    return emptyApplyResult(outlines.exceededCap, outlines.segmentCount);
  }
  const defaultLayerId = getSketchLayers(sketch)[0]?.id;
  const entities = buildTextLoopEntities(outlines.loops, defaultLayerId, nextId);
  if (entities.length === 0) return emptyApplyResult(false, 0);
  const commands: Command[] = [addSketchEntitiesCommand(sketchId, entities)];
  if (mode === 'sketch') {
    return {
      commands,
      label: 'Add text outlines',
      sketchId,
      featureId: null,
      loopCount: outlines.loopCount,
      segmentCount: outlines.segmentCount,
      exceededCap: false,
    };
  }
  const solid = buildSolidTextCommands({ doc, sketchId, mode, depthMm, targetBodyId, nextId });
  commands.push(...solid.commands, setActiveSketchCommand(null));
  return {
    commands,
    label: solid.batchLabel,
    sketchId,
    featureId: solid.featureId,
    loopCount: outlines.loopCount,
    segmentCount: outlines.segmentCount,
    exceededCap: false,
  };
}

/** Builds a single-undoable command batch creating a planar-face text sketch + Emboss/Deboss/New body feature. */
export function buildPartFaceTextApplyCommands(args: {
  readonly doc: ProjectDocument;
  readonly face: FacePlaneSource | null;
  readonly planeFrame: TextPlaneFrameInput | null;
  readonly hostBodyId: NodeId | null;
  readonly faceLabel: string | null;
  readonly options: TextOutlineOptions;
  readonly mode: Exclude<TextEmbossMode, 'sketch'>;
  readonly depthMm: number;
  readonly nextId: IdGenerator;
}): TextApplyResult {
  const { doc, face, planeFrame, hostBodyId, faceLabel, options, mode, depthMm, nextId } = args;
  if (mode !== 'new-body' && (!face || !planeFrame || !hostBodyId)) {
    return emptyApplyResult(false, 0);
  }
  const outlines = generateTextOutlines(options);
  if (outlines.exceededCap || outlines.loops.length === 0) {
    return emptyApplyResult(outlines.exceededCap, outlines.segmentCount);
  }
  const commands: Command[] = [];
  let planeId: NodeId;
  if (face && planeFrame) {
    planeId = nextId();
    const planeNode: PlaneNode = {
      id: planeId,
      kind: 'plane',
      name: faceLabel ?? 'Text face plane',
      parentId: doc.activeComponentId,
      visible: false,
      locked: false,
      originMm: planeFrame.originMm,
      normal: planeFrame.normal,
      xAxis: planeFrame.xAxis,
      source: face,
    };
    commands.push(addNodeCommand(planeNode));
  } else {
    const xyId = findBasePlaneId(doc, 'XY');
    if (!xyId) return emptyApplyResult(false, 0);
    planeId = xyId;
  }
  const sketchId = nextId();
  commands.push(
    createSketchCommand({
      id: sketchId,
      name: face ? `Text on ${faceLabel ?? 'face'}` : 'Text sketch',
      planeId,
      activate: false,
    }),
  );
  const entities = buildTextLoopEntities(outlines.loops, undefined, nextId);
  commands.push(addSketchEntitiesCommand(sketchId, entities));
  const solid = buildSolidTextCommands({
    doc,
    sketchId,
    mode,
    depthMm,
    targetBodyId: hostBodyId,
    nextId,
  });
  commands.push(...solid.commands);
  return {
    commands,
    label: solid.batchLabel,
    sketchId,
    featureId: solid.featureId,
    loopCount: outlines.loopCount,
    segmentCount: outlines.segmentCount,
    exceededCap: false,
  };
}
