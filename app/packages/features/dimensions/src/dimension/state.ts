import type {
  IdGenerator,
  NodeId,
  ParamFieldState,
  PreviewDimension,
  PreviewGeometry,
  PreviewOverConstraint,
  SketchDimension,
  SketchDimensionKind,
  SketchNode,
  ToolSolverFacade,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  computeDimensionGeometry,
  evaluateCandidateDimensions,
  formatDimensionDisplayValue,
  getEntityDisplayName,
  measureDimensionValue,
  roundCoordMm,
  type OverConstraintEvaluation,
} from '@3da/sketch';
import type { ArcShowOption, DimensionTypeOption } from './params';
import {
  buildReferenceParamFields,
  buildReferencePreviewSegments,
  isReferenceDimensionPair,
  normalizeReferencePickOrder,
} from './referenceTarget';

export type DimensionSessionState = {
  readonly pick1Id: NodeId | null;
  readonly pick2Id: NodeId | null;
  readonly arcShow: ArcShowOption;
  readonly dimType: DimensionTypeOption;
  readonly typedValueMm: number | null;
  readonly typedSweepDeg: number | null;
  readonly labelOffsetMm: Vec2Mm | null;
  readonly labelPlaced: boolean;
  readonly swapConflictDimId: NodeId | null;
};

export type ResolvedDimensionTarget = {
  readonly mode: 'single' | 'arc' | 'two-pick';
  readonly kind: SketchDimensionKind;
  readonly entityIds: readonly NodeId[];
  readonly measuredPrimary: number;
  readonly measuredSweepDeg: number | null;
  readonly defaultOffsetMm: Vec2Mm;
};

export function createInitialDimensionState(): DimensionSessionState {
  return {
    pick1Id: null,
    pick2Id: null,
    arcShow: 'both',
    dimType: 'driving',
    typedValueMm: null,
    typedSweepDeg: null,
    labelOffsetMm: null,
    labelPlaced: false,
    swapConflictDimId: null,
  };
}

function resolveSinglePickTarget(
  sketch: SketchNode,
  e1: SketchNode['entities'][string],
): ResolvedDimensionTarget | null {
  if (e1.reference === true) {
    return null;
  }
  if (e1.kind === 'line') {
    const val = measureDimensionValue(sketch, { kind: 'length', entityIds: [e1.id] });
    const geom = computeDimensionGeometry(sketch, {
      kind: 'length',
      entityIds: [e1.id],
      labelOffsetMm: { x: 0, y: 0 },
    });
    return val !== null && geom
      ? {
          mode: 'single',
          kind: 'length',
          entityIds: [e1.id],
          measuredPrimary: val,
          measuredSweepDeg: null,
          defaultOffsetMm: geom.labelPosMm,
        }
      : null;
  }
  if (e1.kind === 'circle') {
    const val = measureDimensionValue(sketch, { kind: 'diameter', entityIds: [e1.id] });
    const geom = computeDimensionGeometry(sketch, {
      kind: 'diameter',
      entityIds: [e1.id],
      labelOffsetMm: { x: 0, y: 0 },
    });
    return val !== null && geom
      ? {
          mode: 'single',
          kind: 'diameter',
          entityIds: [e1.id],
          measuredPrimary: val,
          measuredSweepDeg: null,
          defaultOffsetMm: geom.labelPosMm,
        }
      : null;
  }
  if (e1.kind === 'arc') {
    const r = measureDimensionValue(sketch, { kind: 'radius', entityIds: [e1.id] });
    const sweep = measureDimensionValue(sketch, { kind: 'angle', entityIds: [e1.id] });
    const geom = computeDimensionGeometry(sketch, {
      kind: 'radius',
      entityIds: [e1.id],
      labelOffsetMm: { x: 0, y: 0 },
    });
    return r !== null && sweep !== null && geom
      ? {
          mode: 'arc',
          kind: 'radius',
          entityIds: [e1.id],
          measuredPrimary: r,
          measuredSweepDeg: sweep,
          defaultOffsetMm: geom.labelPosMm,
        }
      : null;
  }
  return null;
}

/** Resolves the current pick(s) into a measurable dimension target, if complete. */
export function resolveDimensionTarget(
  sketch: SketchNode | null,
  pick1Id: NodeId | null,
  pick2Id: NodeId | null,
): ResolvedDimensionTarget | null {
  if (!sketch || !pick1Id) return null;
  const e1 = sketch.entities[pick1Id];
  if (!e1) return null;
  if (!pick2Id) {
    return resolveSinglePickTarget(sketch, e1);
  }
  const e2 = sketch.entities[pick2Id];
  if (!e2 || pick1Id === pick2Id) return null;
  if (e1.reference === true && e2.reference === true) return null;
  const isP2P = e1.kind === 'point' && e2.kind === 'point';
  const isP2L =
    (e1.kind === 'point' && e2.kind === 'line') || (e1.kind === 'line' && e2.kind === 'point');
  const isL2L = isReferenceDimensionPair(e1, e2);
  if (!isP2P && !isP2L && !isL2L) return null;
  const entityIds = isL2L
    ? normalizeReferencePickOrder(e1, e2)
    : e1.kind === 'line' && e2.kind === 'point'
      ? [e2.id, e1.id]
      : [e1.id, e2.id];
  const val = measureDimensionValue(sketch, { kind: 'distance', entityIds });
  const geom = computeDimensionGeometry(sketch, {
    kind: 'distance',
    entityIds,
    labelOffsetMm: { x: 0, y: 0 },
  });
  return val !== null && geom
    ? {
        mode: 'two-pick',
        kind: 'distance',
        entityIds,
        measuredPrimary: val,
        measuredSweepDeg: null,
        defaultOffsetMm: geom.labelPosMm,
      }
    : null;
}

/** Updates picks when the user taps an entity on the sketch. */
export function applyDimensionPick(
  sketch: SketchNode | null,
  state: DimensionSessionState,
  entityId: NodeId,
): DimensionSessionState {
  if (!sketch) return state;
  const picked = sketch.entities[entityId];
  if (!picked || picked.kind === 'spline') return state;

  const existingFirst = state.pick1Id ? sketch.entities[state.pick1Id] : undefined;
  const bothReference = existingFirst?.reference === true && picked.reference === true;
  if (existingFirst && !state.pick2Id && !bothReference && entityId !== state.pick1Id) {
    if (existingFirst.kind === 'point' && (picked.kind === 'point' || picked.kind === 'line')) {
      return {
        ...state,
        pick2Id: entityId,
        typedValueMm: null,
        typedSweepDeg: null,
        labelOffsetMm: null,
        labelPlaced: false,
        swapConflictDimId: null,
      };
    }
    if (existingFirst.kind === 'line' && !state.labelPlaced && picked.kind === 'point') {
      return {
        ...state,
        pick1Id: entityId,
        pick2Id: existingFirst.id,
        typedValueMm: null,
        typedSweepDeg: null,
        labelOffsetMm: null,
        labelPlaced: false,
        swapConflictDimId: null,
      };
    }
    if (!state.labelPlaced && isReferenceDimensionPair(existingFirst, picked)) {
      const [normPick1, normPick2] = normalizeReferencePickOrder(existingFirst, picked);
      return {
        ...state,
        pick1Id: normPick1,
        pick2Id: normPick2,
        typedValueMm: null,
        typedSweepDeg: null,
        labelOffsetMm: null,
        labelPlaced: false,
        swapConflictDimId: null,
      };
    }
  }
  return {
    ...createInitialDimensionState(),
    dimType: state.dimType,
    arcShow: state.arcShow,
    pick1Id: entityId,
  };
}

/** Builds candidate SketchDimension record(s) for the current Dimension session state. */
export function buildCandidateDimensions(
  sketch: SketchNode | null,
  state: DimensionSessionState,
  nextId: IdGenerator,
  forceReference = false,
): readonly SketchDimension[] {
  const target = resolveDimensionTarget(sketch, state.pick1Id, state.pick2Id);
  if (!target) return [];
  const isRef = forceReference || state.dimType === 'reference';
  const offset = state.labelOffsetMm ?? target.defaultOffsetMm;

  if (target.mode === 'arc') {
    const dims: SketchDimension[] = [];
    if (state.arcShow === 'both' || state.arcShow === 'radius') {
      dims.push({
        id: nextId(),
        kind: 'radius',
        entityIds: target.entityIds,
        value: roundCoordMm(state.typedValueMm ?? target.measuredPrimary),
        locked: !isRef,
        reference: isRef,
        labelOffsetMm: offset,
      });
    }
    if (
      (state.arcShow === 'both' || state.arcShow === 'angle') &&
      target.measuredSweepDeg !== null
    ) {
      dims.push({
        id: nextId(),
        kind: 'angle',
        entityIds: target.entityIds,
        value: roundCoordMm(state.typedSweepDeg ?? target.measuredSweepDeg),
        locked: !isRef,
        reference: isRef,
        labelOffsetMm: { x: offset.x, y: roundCoordMm(offset.y - 14) },
      });
    }
    return dims;
  }

  return [
    {
      id: nextId(),
      kind: target.kind,
      entityIds: target.entityIds,
      value: roundCoordMm(
        isRef ? target.measuredPrimary : (state.typedValueMm ?? target.measuredPrimary),
      ),
      locked: !isRef,
      reference: isRef,
      labelOffsetMm: offset,
    },
  ];
}

/** Evaluates candidate dimensions against the solver to detect over-constraint. */
export function evaluateDimensionSession(
  sketch: SketchNode | null,
  state: DimensionSessionState,
  solver: ToolSolverFacade | undefined,
  units: UnitSettings,
): OverConstraintEvaluation | null {
  if (!sketch || !solver?.solveInput || state.dimType === 'reference') return null;
  let seq = 0;
  const candidates = buildCandidateDimensions(sketch, state, () => {
    seq += 1;
    return `__dim_trial_${String(seq)}`;
  });
  if (candidates.length === 0) return null;

  const swapDim = state.swapConflictDimId ? sketch.dimensions[state.swapConflictDimId] : undefined;
  const baseSketch: SketchNode = swapDim
    ? {
        ...sketch,
        dimensions: {
          ...sketch.dimensions,
          [swapDim.id]: { ...swapDim, locked: false },
        },
      }
    : sketch;

  return evaluateCandidateDimensions(baseSketch, candidates, solver.solveInput, units);
}

export function buildDimensionParamValues(
  sketch: SketchNode | null,
  state: DimensionSessionState,
  units: UnitSettings,
): Readonly<Record<string, ParamFieldState>> {
  const target = resolveDimensionTarget(sketch, state.pick1Id, state.pick2Id);
  const pick1Name = state.pick1Id ? getEntityDisplayName(sketch, state.pick1Id) : '—';
  const pick2Name = state.pick2Id ? getEntityDisplayName(sketch, state.pick2Id) : '—';
  const primaryVal = target
    ? roundCoordMm(
        state.dimType === 'reference'
          ? target.measuredPrimary
          : (state.typedValueMm ?? target.measuredPrimary),
      )
    : null;
  const sweepVal =
    target?.mode === 'arc' && target.measuredSweepDeg !== null
      ? roundCoordMm(
          state.dimType === 'reference'
            ? target.measuredSweepDeg
            : (state.typedSweepDeg ?? target.measuredSweepDeg),
        )
      : null;

  return {
    value: {
      value: target && target.mode !== 'arc' ? primaryVal : null,
      locked: state.dimType === 'driving' && state.typedValueMm !== null,
    },
    radius: {
      value: target?.mode === 'arc' ? primaryVal : null,
      locked: state.dimType === 'driving' && state.typedValueMm !== null,
    },
    sweep: {
      value: sweepVal,
      locked: state.dimType === 'driving' && state.typedSweepDeg !== null,
    },
    precision: { value: units.precision, locked: false },
    arcShow: { value: state.arcShow, locked: false },
    dimType: { value: state.dimType, locked: false },
    pick1: { value: pick1Name, locked: false },
    pick2: { value: pick2Name, locked: false },
    mode: { value: target ? target.mode : 'none', locked: false },
    ...buildReferenceParamFields(sketch, state.pick1Id, state.pick2Id, target?.entityIds ?? null),
  };
}

function buildPreviewDimensionsForTarget(
  sketch: SketchNode,
  state: DimensionSessionState,
  target: ResolvedDimensionTarget,
  overConstraint: PreviewOverConstraint | undefined,
  units: UnitSettings,
): PreviewDimension[] {
  const offset = state.labelOffsetMm ?? target.defaultOffsetMm;
  const style = overConstraint
    ? 'conflict'
    : state.dimType === 'reference'
      ? 'reference'
      : state.typedValueMm !== null
        ? 'locked'
        : 'live';
  const dimensions: PreviewDimension[] = [];

  if (target.mode === 'arc') {
    if (state.arcShow === 'both' || state.arcShow === 'radius') {
      const val = state.typedValueMm ?? target.measuredPrimary;
      dimensions.push({
        label: 'R',
        value: formatDimensionDisplayValue('radius', val, units),
        unit: units.displayUnit,
        locked: style === 'locked',
        positionMm: offset,
        style,
        dimKind: 'radius',
        paramKey: 'radius',
      });
    }
    if (
      (state.arcShow === 'both' || state.arcShow === 'angle') &&
      target.measuredSweepDeg !== null
    ) {
      const sweep = state.typedSweepDeg ?? target.measuredSweepDeg;
      dimensions.push({
        label: '∠',
        value: formatDimensionDisplayValue('angle', sweep, units),
        unit: '°',
        locked: state.typedSweepDeg !== null && style !== 'reference' && style !== 'conflict',
        positionMm: { x: offset.x, y: roundCoordMm(offset.y - 14) },
        style: state.typedSweepDeg !== null && !overConstraint ? 'locked' : style,
        dimKind: 'angle',
        paramKey: 'sweep',
      });
    }
    return dimensions;
  }

  const val =
    state.dimType === 'reference'
      ? target.measuredPrimary
      : (state.typedValueMm ?? target.measuredPrimary);
  const geom = computeDimensionGeometry(sketch, {
    kind: target.kind,
    entityIds: target.entityIds,
    labelOffsetMm: offset,
  });
  dimensions.push({
    label: target.kind === 'diameter' ? 'Ø' : '',
    value: formatDimensionDisplayValue(target.kind, val, units),
    unit: units.displayUnit,
    locked: style === 'locked',
    positionMm: geom?.labelPosMm ?? offset,
    style,
    dimKind: target.kind,
    anchorStartMm: geom?.kind === 'linear' ? geom.lineStartMm : undefined,
    anchorEndMm: geom?.kind === 'linear' ? geom.lineEndMm : undefined,
    paramKey: 'value',
  });
  return dimensions;
}

export function buildDimensionPreview(
  sketch: SketchNode | null,
  state: DimensionSessionState,
  evalResult: OverConstraintEvaluation | null,
  units: UnitSettings,
): PreviewGeometry | null {
  const highlightedEntityIds = [state.pick1Id, state.pick2Id].filter(
    (id): id is NodeId => id !== null,
  );
  if (highlightedEntityIds.length === 0) return null;
  const target = resolveDimensionTarget(sketch, state.pick1Id, state.pick2Id);
  const overConstraint =
    evalResult?.overConstrained && evalResult.overConstraint
      ? evalResult.overConstraint
      : undefined;
  const dimensions =
    target && sketch
      ? buildPreviewDimensionsForTarget(sketch, state, target, overConstraint, units)
      : [];
  const segments =
    state.dimType === 'driving' && state.typedValueMm !== null
      ? buildReferencePreviewSegments(sketch, target?.entityIds ?? null, evalResult)
      : [];
  return { points: [], segments, dimensions, highlightedEntityIds, overConstraint };
}
