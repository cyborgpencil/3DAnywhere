import { useRef, type ReactElement } from 'react';
import { useMoveGizmoNativePointer } from './useMoveGizmoNativePointer';
import './model-chrome.css';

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
}: {
  readonly readout: MoveReadoutOverlay;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement {
  const pos = clampReadoutPos(readout.x, readout.y, viewport);
  return (
    <div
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

/** Interactive pointer overlay, axis labels, and live delta readout chip for the 3D Transform gizmo. */
export function MoveGizmoOverlay(props: MoveGizmoOverlayProps): ReactElement | null {
  const mode = props.mode ?? 'move';
  const layerRef = useRef<HTMLDivElement | null>(null);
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
        label.visible ? (
          <span
            key={label.axis}
            className={`move-gizmo-label move-gizmo-label--${label.axis}${label.highlighted ? ' move-gizmo-label--hi' : ''}`}
            style={{ left: label.x, top: label.y }}
            aria-hidden="true"
          >
            {label.axis.toUpperCase()}
          </span>
        ) : null,
      )}
      {props.readout ? <ReadoutChip readout={props.readout} viewport={props.viewport} /> : null}
    </div>
  );
}
