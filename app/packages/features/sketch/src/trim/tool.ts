import {
  applySketchTrimCommand,
  type ParamValue,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import {
  applyTrimPatchToSketch,
  findSketchTrimTarget,
  planSketchDragTrim,
  type TrimCandidate,
  type TrimMode,
} from '@3da/sketch';
import { getActiveSketch } from '../shared/helpers';
import { TRIM_TOOL_DESCRIPTOR } from './manifest';
import {
  buildTrimParamValues,
  buildTrimPreview,
  clearTrimDrag,
  clearTrimHover,
  createInitialTrimState,
  type TrimSessionState,
} from './state';

export { TRIM_TOOL_ID } from './manifest';

function resolvePointMm(
  ctx: ToolContext,
  event: Extract<ToolEvent, { position: unknown }>,
): Vec2Mm | null {
  return ctx.projectToSketch(event.position);
}

function resolveCandidate(
  ctx: ToolContext,
  state: TrimSessionState,
  event: Extract<ToolEvent, { position: unknown }>,
): { readonly mode: TrimMode; readonly candidate: TrimCandidate } | null {
  const sketch = getActiveSketch(ctx);
  if (!sketch) return null;
  const posMm = resolvePointMm(ctx, event);
  if (!posMm) return null;
  const mode: TrimMode = event.modifiers.shift ? 'extend' : state.mode;
  const hit = ctx.pick(event.position);
  const candidate = findSketchTrimTarget(
    sketch,
    posMm,
    {
      mode,
      cleanUp: state.cleanUp,
      preferredTargetId: hit.entityId,
    },
    ctx.nextId,
  );
  return candidate ? { mode, candidate } : null;
}

function updateDragAcrossPreview(ctx: ToolContext, state: TrimSessionState, mode: TrimMode): void {
  const sketch = getActiveSketch(ctx);
  if (!sketch || state.dragPointerPathMm.length === 0) return;

  let seq = 0;
  const previewId = (prefix = 'pv') => {
    seq += 1;
    return `${prefix}-${String(seq)}`;
  };
  let working = sketch;
  const segments: typeof state.dragPreviewSegments = [];
  const circles: typeof state.dragPreviewCircles = [];
  const arcs: typeof state.dragPreviewArcs = [];
  const points: typeof state.dragPreviewPoints = [];
  let count = 0;

  for (const sample of state.dragPointerPathMm) {
    const cand = findSketchTrimTarget(working, sample, { mode, cleanUp: state.cleanUp }, previewId);
    if (!cand) continue;
    segments.push(...cand.previewSegments);
    circles.push(...cand.previewCircles);
    arcs.push(...cand.previewArcs);
    points.push(...cand.previewPoints);
    working = applyTrimPatchToSketch(working, cand.patch);
    count += 1;
  }

  state.dragPreviewSegments = segments;
  state.dragPreviewCircles = circles;
  state.dragPreviewArcs = arcs;
  state.dragPreviewPoints = points;
  state.dragPieceCount = count;
}

function applyTrimParam(state: TrimSessionState, key: string, value: ParamValue): void {
  if (key === 'mode' && (value === 'trim' || value === 'extend')) {
    state.mode = value;
  } else if (key === 'remove' && (value === 'one-piece' || value === 'drag-across')) {
    state.remove = value;
  } else if (key === 'cleanUp' && (value === 'merge-nodes' || value === 'keep-nodes')) {
    state.cleanUp = value;
  }
}

function handleDragEvent(
  ctx: ToolContext,
  state: TrimSessionState,
  event: Extract<ToolEvent, { kind: 'dragStart' | 'dragMove' | 'dragEnd' }>,
): void {
  if (state.remove !== 'drag-across') return;
  const posMm = resolvePointMm(ctx, event);
  if (!posMm) return;
  const mode: TrimMode = event.modifiers.shift ? 'extend' : state.mode;
  state.shiftExtendActive = event.modifiers.shift;

  if (event.kind === 'dragStart') {
    clearTrimHover(state);
    clearTrimDrag(state);
    state.dragPointerPathMm.push(posMm);
    updateDragAcrossPreview(ctx, state, mode);
    return;
  }
  if (event.kind === 'dragMove') {
    state.dragPointerPathMm.push(posMm);
    updateDragAcrossPreview(ctx, state, mode);
    return;
  }
  state.dragPointerPathMm.push(posMm);
  const sketch = getActiveSketch(ctx);
  if (sketch) {
    const plan = planSketchDragTrim(
      sketch,
      state.dragPointerPathMm,
      { mode, cleanUp: state.cleanUp },
      ctx.nextId,
    );
    if (plan) {
      const label =
        mode === 'extend'
          ? `Extend ${String(plan.removedCount)} end${plan.removedCount === 1 ? '' : 's'}`
          : `Trim ${String(plan.removedCount)} piece${plan.removedCount === 1 ? '' : 's'}`;
      ctx.emit(applySketchTrimCommand(sketch.id, plan.patch, label));
    }
  }
  clearTrimDrag(state);
  clearTrimHover(state);
}

function createTrimSession(ctx: ToolContext): ToolSession {
  const state = createInitialTrimState();

  return {
    onInput: (event: ToolEvent) => {
      if (event.kind === 'hoverEnd') {
        clearTrimHover(state);
        return;
      }
      if (event.kind === 'dragCancel') {
        clearTrimDrag(state);
        clearTrimHover(state);
        return;
      }
      if (event.kind === 'hover') {
        const res = resolveCandidate(ctx, state, event);
        state.shiftExtendActive = event.modifiers.shift;
        state.hoverCandidate = res?.candidate ?? null;
        return;
      }
      if (event.kind === 'tap') {
        const res = resolveCandidate(ctx, state, event);
        const sketch = res ? getActiveSketch(ctx) : null;
        if (res && sketch) {
          ctx.emit(
            applySketchTrimCommand(
              sketch.id,
              res.candidate.patch,
              res.mode === 'extend' ? 'Extend' : 'Trim',
            ),
          );
        }
        clearTrimHover(state);
        return;
      }
      if (event.kind === 'dragStart' || event.kind === 'dragMove' || event.kind === 'dragEnd') {
        handleDragEvent(ctx, state, event);
      }
    },
    setParam: (key: string, value: ParamValue) => {
      applyTrimParam(state, key, value);
    },
    getParamValues: () => buildTrimParamValues(state),
    preview: () => buildTrimPreview(state),
    apply: () => [],
    cancel: () => {
      clearTrimDrag(state);
      clearTrimHover(state);
    },
    canLeave: () => 'ok',
  };
}

/** Creates the sketch.trim tool definition (Modify › Trim). */
export function createTrimTool(): Tool {
  return {
    ...TRIM_TOOL_DESCRIPTOR,
    start: (ctx) => createTrimSession(ctx),
  };
}
