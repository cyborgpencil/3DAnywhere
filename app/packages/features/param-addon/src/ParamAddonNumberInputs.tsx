import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { DisplayUnit, ParamFieldSpec } from '@3da/core';
import { mmToParamDisplay, paramDisplayToMm } from './paramUnits';

function clampParamNumber(num: number, field: ParamFieldSpec): number {
  const normalized = field.kind === 'integer' ? Math.round(num) : num;
  const lo = field.min !== undefined ? Math.max(field.min, normalized) : normalized;
  return field.max !== undefined ? Math.min(field.max, lo) : lo;
}

function useParamNumberDraft(args: {
  readonly field: ParamFieldSpec;
  readonly storedVal: number;
  readonly toStored: (parsed: number) => number;
  readonly toDisplay: (stored: number) => string;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}) {
  const { field, storedVal, toStored, toDisplay, onChangeField } = args;
  const [editingText, setEditingText] = useState<string | null>(null);
  const lastEmittedRef = useRef<number>(storedVal);

  useEffect(() => {
    if (Math.abs(storedVal - lastEmittedRef.current) > 1e-6) {
      lastEmittedRef.current = storedVal;
      setEditingText(null);
    }
  }, [storedVal]);

  const commitEdit = (): void => {
    if (editingText === null) return;
    const raw = editingText.trim();
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num)) {
      setEditingText(null);
      return;
    }
    const clamped = clampParamNumber(toStored(num), field);
    lastEmittedRef.current = clamped;
    if (Math.abs(clamped - storedVal) > 1e-6) onChangeField(field.key, clamped);
    setEditingText(null);
  };

  return {
    editingText,
    setEditingText,
    lastEmittedRef,
    shown: editingText !== null ? editingText : toDisplay(storedVal),
    onFocus: () => {
      lastEmittedRef.current = storedVal;
      setEditingText(toDisplay(storedVal));
    },
    onBlur: commitEdit,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      commitEdit();
    },
    onChangeText: (raw: string) => {
      setEditingText(raw);
      if (raw.trim() === '') return;
      const num = Number(raw);
      if (!Number.isFinite(num)) return;
      const stored = toStored(num);
      const rounded = field.kind === 'integer' ? Math.round(stored) : stored;
      if (field.kind === 'integer' && Math.abs(stored - rounded) > 1e-6) return;
      lastEmittedRef.current = rounded;
      onChangeField(field.key, rounded);
    },
  };
}

function ParamSliderRow(props: {
  readonly label: string;
  readonly testId: string;
  readonly step: number;
  readonly min: number;
  readonly max: number;
  readonly disabled: boolean;
  readonly value: number;
  readonly onRange: (n: number) => void;
  readonly numEl: ReactElement;
}): ReactElement {
  return (
    <div className="paddon-slider-row">
      <input
        type="range"
        aria-label={props.label}
        data-testid={props.testId}
        step={props.step}
        min={props.min}
        max={props.max}
        disabled={props.disabled}
        value={props.value}
        onChange={(e) => {
          const num = Number(e.target.value);
          if (Number.isFinite(num)) props.onRange(num);
        }}
      />
      {props.numEl}
    </div>
  );
}

export function ParamAddonLengthInput(props: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly valMm: number;
  readonly displayUnit: DisplayUnit;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const { inputId, field, valMm, displayUnit, disabled, onChangeField } = props;
  const prevUnitRef = useRef<DisplayUnit>(displayUnit);
  const draft = useParamNumberDraft({
    field,
    storedVal: valMm,
    toStored: (n) => paramDisplayToMm(n, displayUnit),
    toDisplay: (mm) => String(mmToParamDisplay(mm, displayUnit)),
    onChangeField,
  });

  const { editingText, setEditingText } = draft;
  useEffect(() => {
    const prevUnit = prevUnitRef.current;
    if (prevUnit === displayUnit) return;
    prevUnitRef.current = displayUnit;
    if (editingText !== null) {
      const parsed = Number(editingText);
      if (Number.isFinite(parsed)) {
        const mm = paramDisplayToMm(parsed, prevUnit);
        setEditingText(String(mmToParamDisplay(mm, displayUnit)));
      }
    }
  }, [displayUnit, editingText, setEditingText]);

  const minVal = field.min !== undefined ? mmToParamDisplay(field.min, displayUnit) : undefined;
  const maxVal = field.max !== undefined ? mmToParamDisplay(field.max, displayUnit) : undefined;
  const baseStep = field.step ?? 0.2;
  const stepVal =
    displayUnit === 'in' ? Math.max(0.005, Math.round((baseStep / 25.4) * 1000) / 1000) : baseStep;
  const numEl = (
    <input
      id={inputId}
      type="number"
      step={stepVal}
      min={minVal}
      max={maxVal}
      data-testid={`param-addon-field-${field.key}`}
      disabled={disabled}
      value={draft.shown}
      onFocus={draft.onFocus}
      onBlur={draft.onBlur}
      onKeyDown={draft.onKeyDown}
      onChange={(e) => {
        draft.onChangeText(e.target.value);
      }}
    />
  );
  if (field.slider && minVal !== undefined && maxVal !== undefined) {
    return (
      <ParamSliderRow
        label={field.label}
        testId={`param-addon-slider-${field.key}`}
        step={stepVal}
        min={minVal}
        max={maxVal}
        disabled={disabled}
        value={mmToParamDisplay(valMm, displayUnit)}
        onRange={(n) => {
          const clamped = clampParamNumber(paramDisplayToMm(n, displayUnit), field);
          draft.lastEmittedRef.current = clamped;
          draft.setEditingText(null);
          onChangeField(field.key, clamped);
        }}
        numEl={numEl}
      />
    );
  }
  return numEl;
}

export function ParamAddonSliderNumberInput({
  inputId,
  field,
  val,
  disabled,
  onChangeField,
}: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const numericVal = typeof val === 'number' && Number.isFinite(val) ? val : (field.min ?? 0);
  const draft = useParamNumberDraft({
    field,
    storedVal: numericVal,
    toStored: (n) => n,
    toDisplay: () => String(val),
    onChangeField,
  });
  const step = field.step ?? (field.kind === 'integer' ? 1 : 0.2);
  const numEl = (
    <input
      id={inputId}
      type="number"
      step={step}
      min={field.min}
      max={field.max}
      disabled={disabled}
      data-testid={`param-addon-field-${field.key}`}
      value={draft.shown}
      onFocus={draft.onFocus}
      onBlur={draft.onBlur}
      onKeyDown={draft.onKeyDown}
      onChange={(e) => {
        draft.onChangeText(e.target.value);
      }}
    />
  );
  if (field.slider && field.min !== undefined && field.max !== undefined) {
    return (
      <ParamSliderRow
        label={field.label}
        testId={`param-addon-slider-${field.key}`}
        step={step}
        min={field.min}
        max={field.max}
        disabled={disabled}
        value={numericVal}
        onRange={(num) => {
          const next = clampParamNumber(num, field);
          draft.lastEmittedRef.current = next;
          draft.setEditingText(null);
          onChangeField(field.key, next);
        }}
        numEl={numEl}
      />
    );
  }
  return numEl;
}
