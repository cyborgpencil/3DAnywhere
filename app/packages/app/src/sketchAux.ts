import { useCallback, useRef, useState } from 'react';
import {
  formatLength,
  getSketchNode,
  setEntityConstructionCommand,
  type AppActionId,
  type Point2D,
  type ToolEvent,
  type UnitSettings,
  type Vec2Mm,
} from '@3da/core';
import { pickSketchEntity } from '@3da/sketch';
import { computeLineAngle2D, type MeasuredLine2D } from './measure/measureAngle';
import { triggerConvertActiveSketchToMesh } from './draw/drawConvertLoader';
import { openDocumentSettingsPanel, openDrawLayersPanel } from './draw/drawLayersState';
import { measureAngleDeg, type MeasureView } from './measure/measureGeometry';
import type { AppRuntime } from './runtime';
import { CANVAS_PX_PER_MM } from './sketchProjection';

type MeasureArm = {
  readonly first: Vec2Mm | null;
  readonly firstLine?: MeasuredLine2D | undefined;
};

/** Hint-pill copy for the two-click measure tool, including ΔX and ΔY once both points exist. */
export function formatMeasureHint(
  step: 'first' | 'second' | 'done',
  units?: UnitSettings,
  a?: Vec2Mm,
  b?: Vec2Mm,
): string {
  if (step === 'first') return 'Measure: click the first point';
  if (step === 'second') return 'Measure: click the second point';
  const dx = (b?.x ?? 0) - (a?.x ?? 0);
  const dy = (b?.y ?? 0) - (a?.y ?? 0);
  const unit = units?.displayUnit ?? 'mm';
  const precision = units?.precision;
  const fmt = (mm: number): string =>
    formatLength(mm, unit, precision === undefined ? undefined : { precision });
  const angle = a && b ? measureAngleDeg(a, b) : 0;
  return `Distance: ${fmt(Math.hypot(dx, dy))} · ΔX ${fmt(dx)} · ΔY ${fmt(dy)} · ∠ ${angle.toFixed(1)}°`;
}

function toggleEntity(
  runtime: AppRuntime,
  sketchId: string,
  entityId: string,
): 'ok' | 'locked' | 'missing' {
  const sketch = getSketchNode(runtime.store.getDocument(), sketchId);
  const entity = sketch?.entities[entityId];
  if (!sketch || !entity) return 'missing';
  if (entity.reference === true) return 'locked';
  runtime.store.dispatch(setEntityConstructionCommand(sketchId, entityId, !entity.construction));
  return 'ok';
}

function toggleSelection(runtime: AppRuntime): 'ok' | 'locked' | 'empty' {
  const doc = runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (!sketchId) return 'empty';
  const selected = runtime.sketchSelection.getSnapshot().entityIds;
  const pointId = runtime.idleNodeController.getSnapshot().selectedPointId;
  const targets = selected.length > 0 ? selected : pointId ? [pointId] : [];
  if (targets.length === 0) return 'empty';
  let changed = false;
  let sawLocked = false;
  for (const entityId of targets) {
    const res = toggleEntity(runtime, sketchId, entityId);
    if (res === 'ok') changed = true;
    else if (res === 'locked') sawLocked = true;
  }
  if (changed) return 'ok';
  return sawLocked ? 'locked' : 'empty';
}

function pickAt(
  runtime: AppRuntime,
  position: Point2D,
): { sketchId: string; entityId: string } | null {
  const doc = runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (!sketchId) return null;
  const sketch = getSketchNode(doc, sketchId) ?? null;
  const scale = CANVAS_PX_PER_MM * runtime.store.getCamera().zoom;
  const picked = pickSketchEntity(sketch, runtime.projectToSketch(position), scale);
  if (!picked.entityId) return null;
  return { sketchId, entityId: picked.entityId };
}

type AuxTapRefs = {
  readonly measureRef: { current: MeasureArm | null };
  readonly constructRef: { current: boolean };
  readonly setHint: (hint: string | null) => void;
  readonly setMeasureArmed: (armed: boolean) => void;
  readonly setMeasureView: (view: MeasureView | null) => void;
  readonly setConstructArmed: (armed: boolean) => void;
};

function finishMeasure(
  runtime: AppRuntime,
  refs: AuxTapRefs,
  first: Vec2Mm,
  point: Vec2Mm,
): boolean {
  refs.setHint(formatMeasureHint('done', runtime.store.getDocument().units, first, point));
  refs.setMeasureView({ a: first, b: point });
  refs.measureRef.current = null;
  refs.setMeasureArmed(false);
  return true;
}

function pickLineAt(runtime: AppRuntime, position: Point2D): MeasuredLine2D | null {
  const doc = runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (!sketchId) return null;
  const sketch = getSketchNode(doc, sketchId) ?? null;
  if (!sketch) return null;
  const scale = CANVAS_PX_PER_MM * runtime.store.getCamera().zoom;
  const picked = pickSketchEntity(sketch, runtime.projectToSketch(position), scale);
  if (!picked.entityId) return null;
  const ent = sketch.entities[picked.entityId];
  if (ent?.kind !== 'line') return null;
  const a = sketch.entities[ent.startPointId];
  const b = sketch.entities[ent.endPointId];
  if (a?.kind !== 'point' || b?.kind !== 'point') return null;
  return { id: ent.id, a: { x: a.xMm, y: a.yMm }, b: { x: b.xMm, y: b.yMm } };
}

function applyMeasurePointAt(runtime: AppRuntime, position: Point2D, refs: AuxTapRefs): boolean {
  const arm = refs.measureRef.current;
  const pickedLine = arm?.first ? null : pickLineAt(runtime, position);
  if (pickedLine) {
    if (!arm?.firstLine) {
      refs.measureRef.current = { first: null, firstLine: pickedLine };
      refs.setMeasureView({ kind: 'lines', line1: pickedLine, line2: null });
      refs.setHint('Measure angle: click the second line');
      return true;
    }
    if (arm.firstLine.id === pickedLine.id) {
      return true;
    }
    const ang = computeLineAngle2D(arm.firstLine, pickedLine);
    refs.setHint(
      ang
        ? ang.parallel
          ? 'Angle: 0.0° · Parallel lines'
          : `Angle: ${ang.acuteDeg.toFixed(1)}° (Supp. ${ang.obtuseDeg.toFixed(1)}°)`
        : null,
    );
    refs.setMeasureView({ kind: 'lines', line1: arm.firstLine, line2: pickedLine });
    refs.measureRef.current = null;
    refs.setMeasureArmed(false);
    return true;
  }
  const point = runtime.projectToSketch(position);
  const first = arm?.first ?? null;
  if (!first) {
    refs.measureRef.current = { first: point };
    refs.setMeasureView({ a: point, b: null });
    refs.setHint(formatMeasureHint('second'));
    return true;
  }
  return finishMeasure(runtime, refs, first, point);
}

function applyMeasureTap(runtime: AppRuntime, position: Point2D, refs: AuxTapRefs): boolean {
  if (!refs.measureRef.current) return false;
  return applyMeasurePointAt(runtime, position, refs);
}

function applyConstructTap(runtime: AppRuntime, position: Point2D, refs: AuxTapRefs): boolean {
  if (!refs.constructRef.current) return false;
  const picked = pickAt(runtime, position);
  refs.constructRef.current = false;
  refs.setConstructArmed(false);
  if (!picked) {
    refs.setHint('Construct: nothing under the pointer');
    return true;
  }
  const res = toggleEntity(runtime, picked.sketchId, picked.entityId);
  if (res === 'locked') {
    refs.setHint('Reference geometry is locked');
    return true;
  }
  if (res === 'missing') {
    refs.setHint('Construct: nothing under the pointer');
    return true;
  }
  refs.setHint(null);
  return true;
}

function applyAuxTap(runtime: AppRuntime, event: ToolEvent, refs: AuxTapRefs): boolean {
  if (event.kind !== 'tap') return false;
  if (applyMeasureTap(runtime, event.position, refs)) return true;
  return applyConstructTap(runtime, event.position, refs);
}

/** The measured points drawn by the measure overlay (kept until Esc or a new measure). */
function useMeasureViewState() {
  const [measureView, setMeasureView] = useState<MeasureView | null>(null);
  const measureViewRef = useRef<MeasureView | null>(null);
  const showMeasure = useCallback((view: MeasureView | null) => {
    measureViewRef.current = view;
    setMeasureView(view);
  }, []);
  return { measureView, measureViewRef, showMeasure };
}

function useAuxCommandRunner(
  runtime: AppRuntime,
  startConstruct: () => void,
  startMeasure: () => void,
  onSendSketch?: () => void,
  onEnterElectronicsMode?: () => void,
) {
  const [recentIds, setRecentIds] = useState<readonly string[]>([]);
  const recordRecent = useCallback((id: string) => {
    setRecentIds((cur) => [id, ...cur.filter((item) => item !== id)].slice(0, 3));
  }, []);
  const runCommand = useCallback(
    (id: string) => {
      recordRecent(id);
      if (id === 'sketch.construct') startConstruct();
      else if (id === 'tool.measure') startMeasure();
      else if (id === 'sketch.send') onSendSketch?.();
      else if (id === 'mode.electronics') onEnterElectronicsMode?.();
      else if (id === 'draw.layers') openDrawLayersPanel();
      else if (id === 'draw.document') openDocumentSettingsPanel();
      else if (id === 'draw.toMesh') void triggerConvertActiveSketchToMesh(runtime);
      else runtime.runAction(id as AppActionId);
    },
    [onEnterElectronicsMode, onSendSketch, recordRecent, runtime, startConstruct, startMeasure],
  );
  return { runCommand, recentIds };
}

/** Measure (two sketch-plane clicks) and construction toggle, armed from the rails or command search. */
export function useSketchAuxTools(
  runtime: AppRuntime,
  onSendSketch?: () => void,
  onEnterElectronicsMode?: () => void,
) {
  const measureRef = useRef<MeasureArm | null>(null);
  const constructRef = useRef(false);
  const [hint, setHint] = useState<string | null>(null);
  const [measureArmed, setMeasureArmed] = useState(false);
  const { measureView, measureViewRef, showMeasure } = useMeasureViewState();
  const [constructArmed, setConstructArmed] = useState(false);

  const cancel = useCallback((): boolean => {
    const armed =
      measureRef.current !== null || constructRef.current || measureViewRef.current !== null;
    measureRef.current = null;
    showMeasure(null);
    constructRef.current = false;
    setMeasureArmed(false);
    setConstructArmed(false);
    setHint(null);
    return armed;
  }, [measureViewRef, showMeasure]);

  const startMeasure = useCallback(() => {
    measureRef.current = { first: null };
    showMeasure(null);
    constructRef.current = false;
    setConstructArmed(false);
    setMeasureArmed(true);
    setHint(formatMeasureHint('first'));
  }, [showMeasure]);

  const startConstruct = useCallback(() => {
    const selResult = toggleSelection(runtime);
    measureRef.current = null;
    setMeasureArmed(false);
    if (selResult !== 'empty') {
      constructRef.current = false;
      setConstructArmed(false);
      setHint(selResult === 'locked' ? 'Reference geometry is locked' : null);
      return;
    }
    constructRef.current = true;
    setConstructArmed(true);
    setHint('Construct: click a sketch entity');
  }, [runtime]);

  const refs = {
    measureRef,
    constructRef,
    setHint,
    setMeasureArmed,
    setMeasureView: showMeasure,
    setConstructArmed,
  };
  const onTap = (event: ToolEvent): boolean => applyAuxTap(runtime, event, refs);
  const measurePointTap = (position: Point2D): void => {
    applyMeasurePointAt(runtime, position, refs);
  };
  const { runCommand, recentIds } = useAuxCommandRunner(
    runtime,
    startConstruct,
    startMeasure,
    onSendSketch,
    onEnterElectronicsMode,
  );

  return {
    hint,
    measureArmed,
    measureView,
    constructArmed,
    startMeasure,
    startConstruct,
    measurePointTap,
    onTap,
    runCommand,
    recentIds,
    cancel,
  };
}
