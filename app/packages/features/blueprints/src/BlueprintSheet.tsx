import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  MAX_BLUEPRINT_BOXES,
  autoArrangeBlueprintBoxes,
  type DocumentBlueprint,
  type DocumentBlueprintBox,
} from '@3da/core';
import './blueprints.css';

/** Request handed to the injected line-drawing renderer for one box. */
export type BlueprintBoxDrawRequest = {
  readonly boxId: string;
  readonly widthPx: number;
  readonly heightPx: number;
};

export type BlueprintSheetProps = {
  readonly blueprint: DocumentBlueprint | null;
  readonly selectedBoxId: string | null;
  /** Bumps whenever any box view, mesh or placed model changed, so canvases redraw. */
  readonly drawVersion: string;
  /** Shows the small 3-model cap notice. */
  readonly capNotice: boolean;
  /** Draws the box's model (black on white) into `canvas`; returns false when nothing was drawn. */
  readonly drawBox: (canvas: HTMLCanvasElement, request: BlueprintBoxDrawRequest) => boolean;
  /** Display label of a placed model (live name; falls back to the saved one). */
  readonly modelLabel: (box: DocumentBlueprintBox) => string | null;
  /** True when the placed model no longer resolves to a solid in the document. */
  readonly modelMissing: (box: DocumentBlueprintBox) => boolean;
  readonly onSelectBox: (boxId: string) => void;
  readonly onRemoveBox: (boxId: string) => void;
};

function useBoxDraw(
  drawBox: BlueprintSheetProps['drawBox'],
  boxId: string,
  drawVersion: string,
): {
  readonly ref: (el: HTMLCanvasElement | null) => void;
  readonly frameRef: (el: HTMLDivElement | null) => void;
} {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const rafRef = useRef<number | null>(null);

  const setFrame = useCallback((el: HTMLDivElement | null) => {
    frameRef.current = el;
  }, []);
  const setCanvas = useCallback((el: HTMLCanvasElement | null) => {
    canvasRef.current = el;
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const measure = (): void => {
      const rect = frame.getBoundingClientRect();
      setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w < 2 || size.h < 2) return undefined;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      drawBox(canvas, {
        boxId,
        widthPx: Math.round(size.w * dpr),
        heightPx: Math.round(size.h * dpr),
      });
    });
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [drawBox, boxId, drawVersion, size.w, size.h]);

  return { ref: setCanvas, frameRef: setFrame };
}

function BlueprintBoxHeader(props: {
  readonly boxId: string;
  readonly index: number;
  readonly label: string | null;
  readonly onRemoveBox: (boxId: string) => void;
}): ReactElement {
  return (
    <>
      <span className="blueprint-box__tag" data-testid={`blueprint-box-tag-${props.boxId}`}>
        {`Box ${String(props.index + 1)}`}
        {props.label ? ` · ${props.label}` : ''}
      </span>
      <button
        type="button"
        className="blueprint-box__remove"
        data-testid={`blueprint-box-remove-${props.boxId}`}
        aria-label={`Remove model box ${String(props.index + 1)}`}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.stopPropagation();
          props.onRemoveBox(props.boxId);
        }}
      >
        ×
      </button>
    </>
  );
}

function BlueprintBoxView(props: {
  readonly box: DocumentBlueprintBox;
  readonly index: number;
  readonly rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly selected: boolean;
  readonly sheet: BlueprintSheetProps;
}): ReactElement {
  const { box, rect, selected, sheet } = props;
  const label = sheet.modelLabel(box);
  const missing = box.modelRowId !== null && sheet.modelMissing(box);
  const draw = useBoxDraw(sheet.drawBox, box.id, sheet.drawVersion);
  const empty = box.modelRowId === null;
  return (
    <div
      className={`blueprint-box${selected ? ' is-selected' : ''}${empty ? ' is-empty' : ''}`}
      data-testid={`blueprint-box-${box.id}`}
      data-box-index={props.index}
      data-selected={selected ? 'true' : 'false'}
      data-empty={empty ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Model box ${String(props.index + 1)}${label ? `, ${label}` : ', empty'}`}
      style={{
        left: `${String(rect.x * 100)}%`,
        top: `${String(rect.y * 100)}%`,
        width: `${String(rect.w * 100)}%`,
        height: `${String(rect.h * 100)}%`,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        sheet.onSelectBox(box.id);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          sheet.onSelectBox(box.id);
        }
      }}
    >
      <BlueprintBoxHeader
        boxId={box.id}
        index={props.index}
        label={label}
        onRemoveBox={sheet.onRemoveBox}
      />
      <div className="blueprint-box__frame" ref={draw.frameRef}>
        {empty ? (
          <span className="blueprint-box__empty" data-testid={`blueprint-box-empty-${box.id}`}>
            <strong>Empty box</strong>
            Hold a model in the Outliner to add it
          </span>
        ) : (
          <canvas
            ref={draw.ref}
            className="blueprint-box__canvas"
            data-testid={`blueprint-box-canvas-${box.id}`}
          />
        )}
        {missing ? (
          <span className="blueprint-box__missing" data-testid={`blueprint-box-missing-${box.id}`}>
            Model not found
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Part Mode Blueprints sheet: a plain white page that auto-arranges up to three model boxes, each
 * drawing its model as a black-on-white technical line drawing with its own independent 3D view.
 */
export function BlueprintSheet(props: BlueprintSheetProps): ReactElement {
  const boxes = props.blueprint?.boxes ?? [];
  const rects = autoArrangeBlueprintBoxes(boxes.length);
  return (
    <div
      className="blueprint-sheet"
      data-testid="blueprint-sheet"
      data-blueprint-id={props.blueprint?.id ?? ''}
      data-box-count={boxes.length}
      role="region"
      aria-label={props.blueprint ? `Blueprint ${props.blueprint.name}` : 'Blueprints'}
    >
      <div className="blueprint-sheet__title" data-testid="blueprint-sheet-title">
        {props.blueprint ? props.blueprint.name : 'No blueprint yet'}
      </div>
      {props.blueprint === null ? (
        <div className="blueprint-sheet__hint" data-testid="blueprint-sheet-hint">
          Press + to add a blueprint
        </div>
      ) : boxes.length === 0 ? (
        <div className="blueprint-sheet__hint" data-testid="blueprint-sheet-hint">
          Press the Add box button, or hold a model in the Outliner
        </div>
      ) : null}
      <div className="blueprint-sheet__area">
        {boxes.map((box, index) => {
          const rect = rects[index];
          if (!rect) return null;
          return (
            <BlueprintBoxView
              key={box.id}
              box={box}
              index={index}
              rect={rect}
              selected={props.selectedBoxId === box.id}
              sheet={props}
            />
          );
        })}
      </div>
      {props.capNotice ? (
        <div className="blueprint-sheet__cap" data-testid="blueprint-cap-notice" role="status">
          {`A blueprint shows ${String(MAX_BLUEPRINT_BOXES)} models at most`}
        </div>
      ) : null}
    </div>
  );
}
