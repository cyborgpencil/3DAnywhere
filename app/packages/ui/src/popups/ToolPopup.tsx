import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import type { ParamFieldState, ParamSchema } from '@3da/core';
import { UiIcon, type UiIconName } from '../components/Icons';
import { formatNumericValue, mapKeyboardKeyToPadKey, type NumberPadKey } from '../numberpad';
import { clampPopupPosition, type ViewportSize } from '../shell/layout';
import {
  PopupConstrainGrid,
  PopupOverConstraintBanner,
  PopupPicksSection,
  type ConstrainGridProps,
  type OverConstraintBannerProps,
  type PopupPickItem,
} from './PopupExtraSections';
import './popups.css';

export type PopupPosition = {
  readonly x: number;
  readonly y: number;
};

export type ToolPopupProps = {
  readonly title: string;
  readonly icon: UiIconName;
  readonly params: ParamSchema;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly readyToApply: boolean;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly displayUnit: string;
  readonly displayPrecision?: number | undefined;
  readonly picks?: readonly PopupPickItem[] | undefined;
  readonly constrainGrid?: ConstrainGridProps | undefined;
  readonly overConstraint?: OverConstraintBannerProps | undefined;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly note?: string | undefined;
  readonly position: PopupPosition | null;
  readonly defaultPosition: PopupPosition;
  readonly viewport: ViewportSize;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCollapse: () => void;
  readonly onMove: (pos: PopupPosition) => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

const SIZE_KEYS = new Set([
  'value',
  'precision',
  'length',
  'angle',
  'width',
  'height',
  'diameter',
  'radius',
  'sweep',
]);
const LOCATION_KEYS = new Set(['x', 'y', 'startX', 'startY', 'centerX', 'centerY']);

function getFieldUnit(
  key: string,
  kind: 'length' | 'angle' | 'number',
  displayUnit: string,
): string {
  if (kind === 'angle') {
    return '°';
  }
  if (key === 'precision') {
    return displayUnit;
  }
  return kind === 'length' ? displayUnit : '';
}

function handleFieldKeyDown(
  e: KeyboardEvent<HTMLInputElement>,
  onPadKey: (key: NumberPadKey) => void,
  onPadNext: () => void,
  onPadDone: () => void,
): void {
  const mapped = mapKeyboardKeyToPadKey(e.key);
  if (mapped) {
    e.preventDefault();
    onPadKey(mapped);
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    onPadNext();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    onPadDone();
  }
}

function PopupFieldRow({
  fieldKey,
  label,
  unit,
  precision,
  readOnly,
  state,
  isEditing,
  editingBuffer,
  onOpenField,
  onPadKey,
  onPadNext,
  onPadDone,
}: {
  readonly fieldKey: string;
  readonly label: string;
  readonly unit: string;
  readonly precision: number;
  readonly readOnly: boolean;
  readonly state: ParamFieldState | undefined;
  readonly isEditing: boolean;
  readonly editingBuffer: string;
  readonly onOpenField: (key: string) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
}): ReactElement {
  const numericVal = typeof state?.value === 'number' ? state.value : null;
  const locked = Boolean(state?.locked);
  const formatted =
    fieldKey === 'precision' && numericVal !== null
      ? String(numericVal)
      : formatNumericValue(numericVal, precision);
  const isEmpty = !isEditing && numericVal === null;
  const className = `inp${isEditing ? ' inp--active' : ''}${locked && !isEditing ? ' inp--locked' : ''}${isEmpty ? ' inp--empty' : ''}${readOnly ? ' inp--readonly' : ''}`;

  if (isEditing && !readOnly) {
    return (
      <div className="fld">
        <label className="fld__label">{label}</label>
        <div className={className} data-testid={`popup-field-${fieldKey}`}>
          <input
            type="text"
            inputMode="none"
            className="inp__text-input"
            aria-label={label}
            value={editingBuffer}
            autoFocus
            onChange={() => undefined}
            onKeyDown={(e) => {
              handleFieldKeyDown(e, onPadKey, onPadNext, onPadDone);
            }}
            data-testid={`popup-input-${fieldKey}`}
          />
          <span className="inp__unit">{unit}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="fld">
      <span className="fld__label">{label}</span>
      <button
        type="button"
        className={className}
        disabled={readOnly}
        onClick={() => {
          onOpenField(fieldKey);
        }}
        data-testid={`popup-field-${fieldKey}`}
      >
        <span>{formatted}</span>
        {locked ? <UiIcon name="lock" size={11} color="#ff9145" strokeWidth={2.2} /> : null}
        <span className="inp__unit">{unit}</span>
      </button>
    </div>
  );
}

function PopupActions({
  readyToApply,
  applyBlocked,
  onApply,
  onCancel,
}: {
  readonly readyToApply: boolean;
  readonly applyBlocked: boolean;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="pop-act">
      <button
        type="button"
        className={`pop-act__btn pop-act__btn--ok${readyToApply && !applyBlocked ? ' pop-act__btn--ok-glow' : ''}`}
        onClick={onApply}
        disabled={applyBlocked}
        aria-disabled={applyBlocked}
        data-testid="tool-popup-apply"
      >
        <UiIcon name="check" size={18} color="#ffffff" strokeWidth={2.6} />
        <span>Apply</span>
      </button>
      <button
        type="button"
        className="pop-act__btn pop-act__btn--no"
        onClick={onCancel}
        data-testid="tool-popup-cancel"
      >
        <UiIcon name="x" size={18} color="#ffffff" strokeWidth={2.6} />
        <span>Cancel</span>
      </button>
    </div>
  );
}

function usePopupDrag(
  popupRef: React.RefObject<HTMLElement | null>,
  effectivePos: PopupPosition,
  viewport: ViewportSize,
  onMove: (pos: PopupPosition) => void,
) {
  const [dragStart, setDragStart] = useState<{
    readonly pointerId: number;
    readonly startClientX: number;
    readonly startClientY: number;
    readonly originX: number;
    readonly originY: number;
  } | null>(null);

  return {
    onGripDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragStart({
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: effectivePos.x,
        originY: effectivePos.y,
      });
    },
    onGripMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (!dragStart || dragStart.pointerId !== e.pointerId) {
        return;
      }
      const rect = popupRef.current?.getBoundingClientRect();
      onMove(
        clampPopupPosition(
          {
            x: dragStart.originX + (e.clientX - dragStart.startClientX),
            y: dragStart.originY + (e.clientY - dragStart.startClientY),
          },
          { width: rect?.width ?? 212, height: rect?.height ?? 320 },
          viewport,
        ),
      );
    },
    onGripUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (dragStart?.pointerId === e.pointerId) {
        setDragStart(null);
      }
    },
  };
}

function PopupFieldSection({
  heading,
  items,
  paramValues,
  editingFieldKey,
  editingBuffer,
  displayUnit,
  displayPrecision,
  readOnlyFieldKeys,
  onOpenField,
  onPadKey,
  onPadNext,
  onPadDone,
}: {
  readonly heading: string;
  readonly items: readonly Extract<ParamSchema[number], { kind: 'length' | 'angle' | 'number' }>[];
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly displayUnit: string;
  readonly displayPrecision: number;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly onOpenField: (key: string) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
}): ReactElement | null {
  if (items.length === 0) {
    return null;
  }
  return (
    <>
      <div className="pop-sec">{heading}</div>
      {items.map((p) => (
        <PopupFieldRow
          key={p.key}
          fieldKey={p.key}
          label={p.label}
          unit={getFieldUnit(p.key, p.kind, displayUnit)}
          precision={p.kind === 'angle' ? 0.01 : displayPrecision}
          readOnly={Boolean(readOnlyFieldKeys?.has(p.key))}
          state={paramValues[p.key]}
          isEditing={editingFieldKey === p.key}
          editingBuffer={editingBuffer}
          onOpenField={onOpenField}
          onPadKey={onPadKey}
          onPadNext={onPadNext}
          onPadDone={onPadDone}
        />
      ))}
    </>
  );
}

function PopupEnumSection({
  params,
  paramValues,
  onSelectOption,
}: {
  readonly params: readonly Extract<ParamSchema[number], { kind: 'enum' }>[];
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
}): ReactElement {
  return (
    <>
      {params.map((p) => {
        const selectedVal =
          typeof paramValues[p.key]?.value === 'string'
            ? String(paramValues[p.key]?.value)
            : p.defaultValue;
        return (
          <div key={p.key} className="seg">
            <span className="seg__label">{p.label}</span>
            <div className="seg__opts">
              {p.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`seg__opt${opt.value === selectedVal ? ' seg__opt--sel' : ''}`}
                  aria-pressed={opt.value === selectedVal}
                  onClick={() => {
                    onSelectOption?.(p.key, opt.value);
                  }}
                  data-testid={`popup-option-${p.key}-${opt.value}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

function PopupHeader({
  icon,
  title,
  drag,
  onCollapse,
}: {
  readonly icon: UiIconName;
  readonly title: string;
  readonly drag: ReturnType<typeof usePopupDrag>;
  readonly onCollapse: () => void;
}): ReactElement {
  return (
    <div className="pop-h">
      <button
        type="button"
        className="pop-h__grip"
        aria-label="Drag popup"
        onPointerDown={drag.onGripDown}
        onPointerMove={drag.onGripMove}
        onPointerUp={drag.onGripUp}
        onPointerCancel={drag.onGripUp}
        data-testid="tool-popup-grip"
      >
        ⋮⋮
      </button>
      <UiIcon name={icon} size={16} />
      <span className="pop-h__title">{title}</span>
      <span className="pop-h__tools">
        <button
          type="button"
          className="pop-h__icon-btn"
          aria-label="Collapse to pill"
          onClick={onCollapse}
          data-testid="tool-popup-collapse"
        >
          <UiIcon name="chevd" size={15} />
        </button>
      </span>
    </div>
  );
}

/** Lower-left floating tool popup matching design/DESIGN.md §4/§5 and sketch.py. */
export function ToolPopup(props: ToolPopupProps): ReactElement {
  const popupRef = useRef<HTMLElement>(null);
  const effectivePos = props.position ?? props.defaultPosition;
  const drag = usePopupDrag(popupRef, effectivePos, props.viewport, props.onMove);
  const sizeParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'length' | 'angle' | 'number' }> =>
      p.kind !== 'boolean' && p.kind !== 'enum' && SIZE_KEYS.has(p.key),
  );
  const locationParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'length' | 'angle' | 'number' }> =>
      p.kind !== 'boolean' && p.kind !== 'enum' && LOCATION_KEYS.has(p.key),
  );
  const enumParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'enum' }> => p.kind === 'enum',
  );

  return (
    <section
      ref={popupRef}
      className="pop"
      style={{ left: `${String(effectivePos.x)}px`, top: `${String(effectivePos.y)}px` }}
      aria-label={`${props.title} options`}
      data-testid="tool-popup"
    >
      <PopupActions
        readyToApply={props.readyToApply}
        applyBlocked={props.overConstraint !== undefined}
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
      <PopupHeader
        icon={props.icon}
        title={props.title}
        drag={drag}
        onCollapse={props.onCollapse}
      />
      <PopupFieldSection
        heading="SIZE"
        items={sizeParams}
        paramValues={props.paramValues}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        displayUnit={props.displayUnit}
        displayPrecision={props.displayPrecision ?? 0.01}
        readOnlyFieldKeys={props.readOnlyFieldKeys}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <PopupFieldSection
        heading="LOCATION"
        items={locationParams}
        paramValues={props.paramValues}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        displayUnit={props.displayUnit}
        displayPrecision={props.displayPrecision ?? 0.01}
        readOnlyFieldKeys={props.readOnlyFieldKeys}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <PopupPicksSection picks={props.picks} />
      <PopupConstrainGrid grid={props.constrainGrid} />
      <PopupEnumSection
        params={enumParams}
        paramValues={props.paramValues}
        onSelectOption={props.onSelectOption}
      />
      <PopupOverConstraintBanner banner={props.overConstraint} />
      {props.note ? <div className="pnote">{props.note}</div> : null}
    </section>
  );
}
