import { useEffect, useRef, type ReactElement, type Ref } from 'react';
import { isFeatureEnabled, type CameraState, type ImperativeCameraHost } from '@3da/core';
import { useMoveGizmoNativePointer } from './useMoveGizmoNativePointer';
import './model-chrome.css';

export type ImperativeMoveGizmoProjection = {
  readonly labels: readonly MoveAxisLabelOverlay[];
  readonly anchors: MoveGizmoHandleAnchors | null;
  readonly readoutPos: { readonly x: number; readonly y: number } | null;
};

export type ImperativeMoveGizmoSync = {
  readonly host: ImperativeCameraHost;
  readonly project: (camera: CameraState) => ImperativeMoveGizmoProjection | null;
};

export type MoveAxisLabelOverlay = {
  readonly axis: 'x' | 'y' | 'z';
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly highlighted: boolean;
};

export type MoveReadoutOverlay = {
  readonly x: number;
  readonly y: number;
  readonly badge: string;
  readonly valueText: string;
  readonly snapText?: string | undefined;
  readonly ctrlHintText?: string | undefined;
};

export type MoveGizmoHandleAnchors = {
  readonly centerX: number;
  readonly centerY: number;
  readonly xTipX: number;
  readonly xTipY: number;
  readonly yTipX: number;
  readonly yTipY: number;
  readonly zTipX: number;
  readonly zTipY: number;
  readonly planeXyX: number;
  readonly planeXyY: number;
  readonly rotXX?: number | undefined;
  readonly rotXY?: number | undefined;
  readonly rotYX?: number | undefined;
  readonly rotYY?: number | undefined;
  readonly rotZX?: number | undefined;
  readonly rotZY?: number | undefined;
};

export type MoveGizmoOverlayProps = {
  readonly active: boolean;
  readonly mode?: 'move' | 'rotate' | 'scale' | undefined;
  readonly hoveredHandle: string | null;
  readonly activeHandle: string | null;
  readonly customOrigin?: boolean | undefined;
  readonly pickOriginActive?: boolean | undefined;
  readonly pivotMm?:
    { readonly x: number; readonly y: number; readonly z: number } | null | undefined;
  readonly labels: readonly MoveAxisLabelOverlay[];
  readonly readout: MoveReadoutOverlay | null;
  readonly anchors?: MoveGizmoHandleAnchors | null | undefined;
  readonly deltaMm?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly rotationDeg?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly scale?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly onHoverPointer: (point: { x: number; y: number }) => void;
  readonly onHoverEnd: () => void;
  readonly onDragStart: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => boolean;
  readonly onDragMove: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => void;
  readonly onDragEnd: () => void;
  readonly onRightClickCancel: () => void;
  readonly onCanvasTap?:
    ((point: { x: number; y: number }, mode: 'replace' | 'add' | 'toggle') => void) | undefined;
  readonly imperativeSync?: ImperativeMoveGizmoSync | undefined;
};

function clampReadoutPos(
  x: number,
  y: number,
  viewport: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } {
  const top = Math.max(54, Math.min(y, Math.max(54, viewport.height - 96)));
  // Keep the readout chip clear of the bottom-right view cube & fan cluster.
  const rightMargin = top >= viewport.height - 310 ? 570 : 280;
  const maxLeft = Math.max(108, viewport.width - rightMargin);
  const left = Math.max(108, Math.min(x, maxLeft));
  return { left, top };
}

function buildAnchorDataAttrs(
  mode: 'move' | 'rotate' | 'scale',
  anchors: MoveGizmoHandleAnchors | null | undefined,
  deltaMm: MoveGizmoOverlayProps['deltaMm'],
  rotationDeg: MoveGizmoOverlayProps['rotationDeg'],
  scale: MoveGizmoOverlayProps['scale'],
): Record<string, string> {
  const r = (v: number | undefined): string => (v === undefined ? '' : String(Math.round(v)));
  const isMoveOrScale = mode === 'move' || mode === 'scale';
  return {
    'data-delta-x': deltaMm ? String(deltaMm.x) : '0',
    'data-delta-y': deltaMm ? String(deltaMm.y) : '0',
    'data-delta-z': deltaMm ? String(deltaMm.z) : '0',
    'data-rot-x': rotationDeg ? String(rotationDeg.x) : '0',
    'data-rot-y': rotationDeg ? String(rotationDeg.y) : '0',
    'data-rot-z': rotationDeg ? String(rotationDeg.z) : '0',
    'data-scale-x': scale ? String(scale.x) : '1',
    'data-scale-y': scale ? String(scale.y) : '1',
    'data-scale-z': scale ? String(scale.z) : '1',
    'data-center-x': r(anchors?.centerX),
    'data-center-y': r(anchors?.centerY),
    'data-x-tip-x': isMoveOrScale ? r(anchors?.xTipX) : '',
    'data-x-tip-y': isMoveOrScale ? r(anchors?.xTipY) : '',
    'data-y-tip-x': isMoveOrScale ? r(anchors?.yTipX) : '',
    'data-y-tip-y': isMoveOrScale ? r(anchors?.yTipY) : '',
    'data-z-tip-x': isMoveOrScale ? r(anchors?.zTipX) : '',
    'data-z-tip-y': isMoveOrScale ? r(anchors?.zTipY) : '',
    'data-plane-xy-x': mode === 'move' ? r(anchors?.planeXyX) : '',
    'data-plane-xy-y': mode === 'move' ? r(anchors?.planeXyY) : '',
    'data-rot-x-x': mode === 'rotate' ? r(anchors?.rotXX) : '',
    'data-rot-x-y': mode === 'rotate' ? r(anchors?.rotXY) : '',
    'data-rot-y-x': mode === 'rotate' ? r(anchors?.rotYX) : '',
    'data-rot-y-y': mode === 'rotate' ? r(anchors?.rotYY) : '',
    'data-rot-z-x': mode === 'rotate' ? r(anchors?.rotZX) : '',
    'data-rot-z-y': mode === 'rotate' ? r(anchors?.rotZY) : '',
  };
}

function ReadoutChip({
  readout,
  viewport,
  chipRef,
}: {
  readonly readout: MoveReadoutOverlay;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly chipRef?: Ref<HTMLDivElement>;
}): ReactElement {
  const pos = clampReadoutPos(readout.x, readout.y, viewport);
  return (
    <div
      ref={chipRef}
      className="move-readout-chip"
      data-testid="move-readout-chip"
      style={{ left: pos.left, top: pos.top }}
    >
      <span className="move-readout-chip__axis">{readout.badge}</span>
      <span>{readout.valueText}</span>
      {readout.snapText ? (
        <span className="move-readout-chip__meta">· {readout.snapText}</span>
      ) : null}
      {readout.ctrlHintText ? (
        <>
          <kbd className="move-readout-chip__kbd">Ctrl</kbd>
          <span className="move-readout-chip__meta">{readout.ctrlHintText}</span>
        </>
      ) : null}
    </div>
  );
}

function applyImperativeGizmoProjection(args: {
  readonly layerEl: HTMLDivElement | null;
  readonly labelEls: Readonly<Record<'x' | 'y' | 'z', HTMLSpanElement | null>>;
  readonly readoutEl: HTMLDivElement | null;
  readonly mode: 'move' | 'rotate' | 'scale';
  readonly props: MoveGizmoOverlayProps;
  readonly projected: ImperativeMoveGizmoProjection;
}): void {
  const { layerEl, labelEls, readoutEl, mode, props, projected } = args;
  if (layerEl) {
    const attrs = buildAnchorDataAttrs(
      mode,
      projected.anchors,
      props.deltaMm,
      props.rotationDeg,
      props.scale,
    );
    for (const [k, v] of Object.entries(attrs)) {
      layerEl.setAttribute(k, v);
    }
  }
  for (const label of projected.labels) {
    const span = labelEls[label.axis];
    if (!span) continue;
    span.style.left = `${String(label.x)}px`;
    span.style.top = `${String(label.y)}px`;
    span.style.display = label.visible ? '' : 'none';
  }
  if (readoutEl && projected.readoutPos) {
    const pos = clampReadoutPos(projected.readoutPos.x, projected.readoutPos.y, props.viewport);
    readoutEl.style.left = `${String(pos.left)}px`;
    readoutEl.style.top = `${String(pos.top)}px`;
  }
}

function useImperativeMoveGizmoSync(args: {
  readonly active: boolean;
  readonly imperativeSync: MoveGizmoOverlayProps['imperativeSync'];
  readonly layerRef: { readonly current: HTMLDivElement | null };
  readonly labelRefs: { readonly current: Record<'x' | 'y' | 'z', HTMLSpanElement | null> };
  readonly readoutRef: { readonly current: HTMLDivElement | null };
  readonly propsRef: { readonly current: MoveGizmoOverlayProps };
}): void {
  const { active, imperativeSync, layerRef, labelRefs, readoutRef, propsRef } = args;
  useEffect(() => {
    if (!active || !imperativeSync || !isFeatureEnabled('imperativeCameraOverlays')) {
      return undefined;
    }
    const sync = (cam: CameraState): void => {
      const projected = imperativeSync.project(cam);
      if (!projected) return;
      applyImperativeGizmoProjection({
        layerEl: layerRef.current,
        labelEls: labelRefs.current,
        readoutEl: readoutRef.current,
        mode: propsRef.current.mode ?? 'move',
        props: propsRef.current,
        projected,
      });
    };
    sync(imperativeSync.host.getCamera());
    return imperativeSync.host.subscribeFrame(sync, 'overlay');
  }, [active, imperativeSync, labelRefs, layerRef, propsRef, readoutRef]);
}

/** Interactive pointer overlay, axis labels, and live delta readout chip for the 3D Transform gizmo. */
export function MoveGizmoOverlay(props: MoveGizmoOverlayProps): ReactElement | null {
  const mode = props.mode ?? 'move';
  const layerRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<'x' | 'y' | 'z', HTMLSpanElement | null>>({
    x: null,
    y: null,
    z: null,
  });
  const readoutRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  useMoveGizmoNativePointer({
    layerRef,
    active: props.active,
    pickOriginActive: props.pickOriginActive,
    activeHandle: props.activeHandle,
    onHoverPointer: props.onHoverPointer,
    onHoverEnd: props.onHoverEnd,
    onDragStart: props.onDragStart,
    onDragMove: props.onDragMove,
    onDragEnd: props.onDragEnd,
    onRightClickCancel: props.onRightClickCancel,
    onCanvasTap: props.onCanvasTap,
  });

  useImperativeMoveGizmoSync({
    active: props.active,
    imperativeSync: props.imperativeSync,
    layerRef,
    labelRefs,
    readoutRef,
    propsRef,
  });

  if (!props.active) return null;
  const cursorClass = props.pickOriginActive
    ? ' move-gizmo-layer--pick-origin'
    : props.activeHandle !== null
      ? ' move-gizmo-layer--grabbing'
      : props.hoveredHandle !== null
        ? ' move-gizmo-layer--grab'
        : '';

  return (
    <div
      ref={layerRef}
      className={`move-gizmo-layer${cursorClass}`}
      data-testid="move-gizmo-layer"
      data-gizmo-mode={mode}
      data-gizmo-hovered={props.hoveredHandle ?? ''}
      data-gizmo-dragging={props.activeHandle ?? ''}
      data-origin-custom={props.customOrigin ? 'true' : 'false'}
      data-origin-pick-active={props.pickOriginActive ? 'true' : 'false'}
      data-pivot-x={props.pivotMm ? String(props.pivotMm.x) : ''}
      data-pivot-y={props.pivotMm ? String(props.pivotMm.y) : ''}
      data-pivot-z={props.pivotMm ? String(props.pivotMm.z) : ''}
      {...buildAnchorDataAttrs(mode, props.anchors, props.deltaMm, props.rotationDeg, props.scale)}
    >
      {props.labels.map((label) =>
        label.visible || props.imperativeSync ? (
          <span
            key={label.axis}
            ref={(el) => {
              labelRefs.current[label.axis] = el;
            }}
            className={`move-gizmo-label move-gizmo-label--${label.axis}${label.highlighted ? ' move-gizmo-label--hi' : ''}`}
            style={{
              left: label.x,
              top: label.y,
              display: label.visible ? undefined : 'none',
            }}
            aria-hidden="true"
          >
            {label.axis.toUpperCase()}
          </span>
        ) : null,
      )}
      {props.readout ? (
        <ReadoutChip chipRef={readoutRef} readout={props.readout} viewport={props.viewport} />
      ) : null}
    </div>
  );
}
