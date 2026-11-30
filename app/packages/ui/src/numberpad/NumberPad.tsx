import { useEffect, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import {
  evaluateNumberPadExpression,
  formatNumericValue,
  isNumberPadExpression,
  mapKeyboardKeyToPadKey,
  type NumberPadKey,
  type NumberPadState,
} from './numberPadLogic';
import './numberpad.css';

export type NumberPadProps = {
  readonly state: NumberPadState;
  readonly hasNextField: boolean;
  readonly onKey: (key: NumberPadKey) => void;
  readonly onNext: () => void;
  readonly onDone: () => void;
};

function DigitRow({
  digits,
  onKey,
}: {
  readonly digits: readonly ('0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9')[];
  readonly onKey: (key: NumberPadKey) => void;
}): ReactElement {
  return (
    <>
      {digits.map((digit) => (
        <button
          key={digit}
          type="button"
          className="numpad__key"
          onClick={() => {
            onKey(digit);
          }}
          data-testid={`numpad-key-${digit}`}
        >
          {digit}
        </button>
      ))}
    </>
  );
}

const MATH_KEYS: readonly {
  readonly key: NumberPadKey;
  readonly id: string;
  readonly label: string;
  readonly aria: string;
}[] = [
  { key: '+', id: 'plus', label: '+', aria: 'Plus' },
  { key: 'sub', id: 'minus', label: '−', aria: 'Minus' },
  { key: '*', id: 'times', label: '×', aria: 'Times' },
  { key: '/', id: 'divide', label: '÷', aria: 'Divide' },
];

/** + − × ÷ row above the digits (DESIGN.md §8 number pad math). */
function OperatorRow({ onKey }: { readonly onKey: (key: NumberPadKey) => void }): ReactElement {
  return (
    <>
      {MATH_KEYS.map((op) => (
        <button
          key={op.key}
          type="button"
          className="numpad__key numpad__key--op"
          aria-label={op.aria}
          onClick={() => {
            onKey(op.key);
          }}
          data-testid={`numpad-op-${op.id}`}
        >
          {op.label}
        </button>
      ))}
    </>
  );
}

function NumberPadGrid({
  allowNegative,
  hasNextField,
  onKey,
  onNext,
  onDone,
}: {
  readonly allowNegative: boolean;
  readonly hasNextField: boolean;
  readonly onKey: (key: NumberPadKey) => void;
  readonly onNext: () => void;
  readonly onDone: () => void;
}): ReactElement {
  return (
    <>
      <OperatorRow onKey={onKey} />
      <DigitRow digits={['7', '8', '9']} onKey={onKey} />
      <button
        type="button"
        className="numpad__key"
        aria-label="Backspace"
        onClick={() => {
          onKey('backspace');
        }}
        data-testid="numpad-backspace"
      >
        <UiIcon name="backspace" size={16} />
      </button>
      <DigitRow digits={['4', '5', '6']} onKey={onKey} />
      <button
        type="button"
        className="numpad__key numpad__key--next"
        disabled={!hasNextField}
        onClick={onNext}
        data-testid="numpad-next"
      >
        Next ⇥
      </button>
      <DigitRow digits={['1', '2', '3']} onKey={onKey} />
      <button
        type="button"
        className="numpad__key"
        disabled={!allowNegative}
        aria-label="Toggle minus sign"
        onClick={() => {
          onKey('-');
        }}
        data-testid="numpad-minus"
      >
        ±
      </button>
      <button
        type="button"
        className="numpad__key"
        aria-label="Decimal point"
        onClick={() => {
          onKey('.');
        }}
        data-testid="numpad-dot"
      >
        .
      </button>
      <DigitRow digits={['0']} onKey={onKey} />
      <button
        type="button"
        className="numpad__key numpad__key--done"
        onClick={onDone}
        data-testid="numpad-done"
      >
        Done
      </button>
    </>
  );
}

function capResult(state: NumberPadState): string {
  if (!isNumberPadExpression(state.buffer)) return state.unit;
  const value = evaluateNumberPadExpression(state.buffer);
  return value === null
    ? `… ${state.unit}`
    : `= ${formatNumericValue(value, state.precision ?? 0.01)} ${state.unit}`;
}

/** Lower-right app number pad matching design/DESIGN.md §4/§5 and sketch.py. */
export function NumberPad({
  state,
  hasNextField,
  onKey,
  onNext,
  onDone,
}: NumberPadProps): ReactElement {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const mapped = mapKeyboardKeyToPadKey(e.key);
      if (mapped) {
        e.preventDefault();
        onKey(mapped);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        onNext();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onDone, onKey, onNext]);

  return (
    <section
      className="numpad"
      role="group"
      aria-label={`Number pad editing ${state.fieldLabel}`}
      data-testid="number-pad"
    >
      <div className="numpad__cap">
        <span>
          Editing <strong>{state.fieldLabel}</strong>
        </span>
        <span data-testid="numpad-result">{capResult(state)}</span>
      </div>
      <NumberPadGrid
        allowNegative={state.allowNegative}
        hasNextField={hasNextField}
        onKey={onKey}
        onNext={onNext}
        onDone={onDone}
      />
    </section>
  );
}
