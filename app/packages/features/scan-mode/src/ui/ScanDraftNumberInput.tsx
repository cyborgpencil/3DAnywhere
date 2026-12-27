import { useEffect, useState, type ReactElement } from 'react';

export type ScanDraftNumberInputProps = {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number | undefined;
  readonly ariaLabel: string;
  readonly testId: string;
  readonly className?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onCommit: (val: number) => void;
};

/**
 * String-draft numeric input: allows empty/in-progress typing while focused,
 * validates and clamps only on blur or Enter.
 */
export function ScanDraftNumberInput(props: ScanDraftNumberInputProps): ReactElement {
  const { value, min, max, step, ariaLabel, testId, className, disabled, onCommit } = props;
  const [draft, setDraft] = useState(() => String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const commit = (): void => {
    const parsed = Number(draft.trim());
    if (!Number.isFinite(parsed) || draft.trim() === '') {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className ?? 'scan-panel__input'}
      aria-label={ariaLabel}
      data-testid={testId}
      data-step={step !== undefined ? String(step) : undefined}
      disabled={disabled}
      value={draft}
      onFocus={() => {
        setFocused(true);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}
