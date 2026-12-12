import type { ReactElement, RefObject } from 'react';
import {
  mmToDisplay,
  type BasePlaneName,
  type DisplayUnit,
  type NodeId,
  type SplitKeep,
} from '@3da/core';
import { DialogNumericRow, type NumberPadKey } from '@3da/ui';
import type { SplitToolKind } from './manifest';

export type SplitBodyOption = {
  readonly id: NodeId;
  readonly name: string;
};

export type SplitVolumesSummary = {
  readonly a: number | null;
  readonly b: number | null;
};

const TOOL_OPTIONS: readonly {
  readonly value: SplitToolKind;
  readonly label: string;
  readonly testId: string;
}[] = [
  { value: 'plane', label: 'Axis', testId: 'split-tool-plane' },
  { value: 'face', label: 'Face', testId: 'split-tool-face' },
  { value: 'sketch', label: 'Sketch', testId: 'split-tool-sketch' },
  { value: 'body', label: 'Body', testId: 'split-tool-body' },
];

function formatVolMm3(volumeMm3: number | null, displayUnit: DisplayUnit = 'mm'): string {
  if (volumeMm3 === null || !Number.isFinite(volumeMm3)) return '—';
  if (displayUnit === 'in') {
    const cuIn = volumeMm3 / 16387.064;
    return `${cuIn.toFixed(2)} in³`;
  }
  return `${Math.round(volumeMm3).toLocaleString('en-US')} mm³`;
}

export function BodyPickerRow({
  bodies,
  bodyId,
  unlockedBadge,
  onSelectBody,
}: {
  readonly bodies: readonly SplitBodyOption[];
  readonly bodyId: NodeId;
  readonly unlockedBadge?: boolean | undefined;
  readonly onSelectBody: (id: NodeId) => void;
}): ReactElement {
  return (
    <div data-testid="split-body-row">
      <div className="split-blk split-blk-row">
        <span>Body to split</span>
        {unlockedBadge ? (
          <span className="split-unlocked" data-testid="split-body-unlocked">
            Unlocked
          </span>
        ) : null}
      </div>
      <div className="split-body-list" role="group" aria-label="Body to split">
        {bodies.map((body) => {
          const selected = body.id === bodyId;
          return (
            <button
              key={body.id}
              type="button"
              className={`split-pk${selected ? ' split-pk--sel' : ''}`}
              aria-pressed={selected}
              data-testid={`split-body-${body.id}`}
              onClick={() => {
                onSelectBody(body.id);
              }}
            >
              <i className="split-pk__dot" aria-hidden="true" />
              <span>{body.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SplitResultBox({
  toolKind,
  keep,
  volumes,
  displayUnit = 'mm',
  errorMessage,
  editing,
}: {
  readonly toolKind: SplitToolKind;
  readonly keep: SplitKeep;
  readonly volumes: SplitVolumesSummary;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly errorMessage: string | null;
  readonly editing?: boolean | undefined;
}): ReactElement {
  if (errorMessage) {
    return (
      <div className="split-res split-res--err" role="status" data-testid="split-result">
        {errorMessage}
      </div>
    );
  }
  const outCount = keep === 'both' ? 2 : 1;
  const labelA = toolKind === 'body' || toolKind === 'sketch' ? 'Outside' : 'A';
  const labelB = toolKind === 'body' || toolKind === 'sketch' ? 'Inside' : 'B';
  return (
    <div className="split-res" data-testid="split-result">
      <div>
        Bodies <b>1 → {outCount}</b>
      </div>
      <div>
        {keep !== 'b' ? (
          <>
            <span className="split-vol-a">{labelA}</span> {formatVolMm3(volumes.a, displayUnit)}
          </>
        ) : null}
        {keep === 'both' ? ' · ' : null}
        {keep !== 'a' ? (
          <>
            <span className="split-vol-b">{labelB}</span> {formatVolMm3(volumes.b, displayUnit)}
          </>
        ) : null}
      </div>
      {editing && keep !== 'both' ? (
        <div className="split-res__note" data-testid="split-edit-drop-note">
          Side {keep === 'a' ? labelB : labelA} dropped on re-apply; downstream features rebuild.
        </div>
      ) : null}
    </div>
  );
}

export function SplitToolSegRow({
  toolKind,
  onToolKind,
}: {
  readonly toolKind: SplitToolKind;
  readonly onToolKind: (toolKind: SplitToolKind) => void;
}): ReactElement {
  return (
    <div className="split-seg-full">
      <div className="dlg-seg" role="group" aria-label="Splitting tool" data-testid="split-tool">
        {TOOL_OPTIONS.map((opt) => {
          const selected = opt.value === toolKind;
          return (
            <button
              key={opt.value}
              type="button"
              className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
              aria-pressed={selected}
              data-testid={opt.testId}
              onClick={() => {
                onToolKind(opt.value);
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SplitFacePickerRow({
  faceLabel,
  onClearFace,
}: {
  readonly faceLabel: string | null;
  readonly onClearFace: () => void;
}): ReactElement {
  return (
    <div data-testid="split-face-row">
      <div className="split-blk">Splitting face</div>
      <div className="split-face-chip" data-testid="split-face-value">
        {faceLabel ? (
          <>
            <span className="split-face-chip__txt">{faceLabel}</span>
            <button
              type="button"
              className="split-face-clear"
              data-testid="split-face-clear"
              aria-label="Clear splitting face"
              onClick={onClearFace}
            >
              ×
            </button>
          </>
        ) : (
          <span className="split-empty-hint">Click a planar face on a body</span>
        )}
      </div>
    </div>
  );
}

export function SplitSketchPickerRow({
  sketches,
  sketchId,
  onSelectSketch,
}: {
  readonly sketches: readonly SplitBodyOption[];
  readonly sketchId: NodeId | null | undefined;
  readonly onSelectSketch?: ((sketchId: NodeId) => void) | undefined;
}): ReactElement {
  return (
    <div data-testid="split-sketch-row">
      <div className="split-blk">Cutting sketch</div>
      {sketches.length === 0 ? (
        <div className="split-empty-hint">Draw a closed sketch to split with</div>
      ) : (
        <div className="split-body-list" role="group" aria-label="Cutting sketch">
          {sketches.map((sk) => {
            const selected = sk.id === sketchId;
            return (
              <button
                key={sk.id}
                type="button"
                className={`split-pk${selected ? ' split-pk--sel' : ''}`}
                aria-pressed={selected}
                data-testid={`split-sketch-${sk.id}`}
                onClick={() => {
                  onSelectSketch?.(sk.id);
                }}
              >
                <i className="split-pk__dot split-pk__dot--tool" aria-hidden="true" />
                <span>{sk.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SplitToolBodyRow({
  bodies,
  targetBodyId,
  toolBodyId,
  onSelectToolBody,
}: {
  readonly bodies: readonly SplitBodyOption[];
  readonly targetBodyId: NodeId;
  readonly toolBodyId: NodeId | null;
  readonly onSelectToolBody: (bodyId: NodeId) => void;
}): ReactElement {
  const candidates = bodies.filter((b) => b.id !== targetBodyId);
  return (
    <div data-testid="split-tool-body-row">
      <div className="split-blk">Cutting body</div>
      {candidates.length === 0 ? (
        <div className="split-empty-hint">Needs another body to split with</div>
      ) : (
        <div className="split-body-list" role="group" aria-label="Cutting body">
          {candidates.map((body) => {
            const selected = body.id === toolBodyId;
            return (
              <button
                key={body.id}
                type="button"
                className={`split-pk${selected ? ' split-pk--sel' : ''}`}
                aria-pressed={selected}
                data-testid={`split-tool-body-${body.id}`}
                onClick={() => {
                  onSelectToolBody(body.id);
                }}
              >
                <i className="split-pk__dot split-pk__dot--tool" aria-hidden="true" />
                <span>{body.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type SplitNumericFieldKey = 'split-offset' | 'split-tilt-u' | 'split-tilt-v';

export type SplitOffsetRowProps = {
  readonly offsetMm: number;
  readonly displayUnit: DisplayUnit;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: SplitNumericFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly offsetBtnRef: RefObject<HTMLButtonElement | null>;
  readonly precision: number;
  readonly applyDisabled: boolean;
  readonly plane?: BasePlaneName;
};

export function SplitOffsetRow(props: SplitOffsetRowProps): ReactElement {
  return (
    <DialogNumericRow
      fieldKey="split-offset"
      label="Offset"
      testId="split-offset"
      inputTestId="split-offset-input"
      buttonRef={props.offsetBtnRef}
      value={mmToDisplay(props.offsetMm, props.displayUnit)}
      unit={props.displayUnit}
      precision={props.precision}
      fallbackZero
      isEditing={props.editingFieldKey === 'split-offset'}
      editingBuffer={props.editingBuffer}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      dialogRef={props.dialogRef}
      applyDisabled={props.applyDisabled}
      onApply={props.onApply}
      onTogglePad={props.onTogglePad}
      onOpenField={(key) => {
        if (key === 'split-offset') props.onOpenField(key);
      }}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
    />
  );
}

export function SplitQuickActionsRow({
  canCenter,
  hasNonZeroTransform,
  onCenter,
  onFlip,
  onReset,
}: {
  readonly canCenter: boolean;
  readonly hasNonZeroTransform: boolean;
  readonly onCenter: () => void;
  readonly onFlip: () => void;
  readonly onReset: () => void;
}): ReactElement {
  return (
    <div className="split-quick-row" role="group" aria-label="Cutting plane quick actions">
      <button
        type="button"
        className="split-quick-btn"
        data-testid="split-center-btn"
        disabled={!canCenter}
        data-tooltip={
          canCenter ? 'Move cutting plane to body center' : 'Center: pick a face or body first'
        }
        onClick={onCenter}
      >
        Center
      </button>
      <button
        type="button"
        className="split-quick-btn"
        data-testid="split-flip-btn"
        disabled={!hasNonZeroTransform}
        data-tooltip={
          hasNonZeroTransform ? 'Flip offset and tilt sign' : 'Flip: offset and tilt are 0'
        }
        onClick={onFlip}
      >
        Flip
      </button>
      <button
        type="button"
        className="split-quick-btn"
        data-testid="split-reset-btn"
        disabled={!hasNonZeroTransform}
        data-tooltip={hasNonZeroTransform ? 'Reset offset and tilt to 0' : 'Reset: already at 0'}
        onClick={onReset}
      >
        Reset
      </button>
    </div>
  );
}

export type SplitAngleRowProps = {
  readonly fieldKey: 'split-tilt-u' | 'split-tilt-v';
  readonly label: 'Tilt U' | 'Tilt V';
  readonly testId: 'split-tilt-u' | 'split-tilt-v';
  readonly inputTestId: 'split-tilt-u-input' | 'split-tilt-v-input';
  readonly angleDeg: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: SplitNumericFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
};

export function SplitAngleRow(props: SplitAngleRowProps): ReactElement {
  return (
    <DialogNumericRow
      fieldKey={props.fieldKey}
      label={props.label}
      testId={props.testId}
      inputTestId={props.inputTestId}
      value={props.angleDeg}
      unit="°"
      precision={0.1}
      fallbackZero
      isEditing={props.editingFieldKey === props.fieldKey}
      editingBuffer={props.editingBuffer}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      dialogRef={props.dialogRef}
      applyDisabled={props.applyDisabled}
      onApply={props.onApply}
      onTogglePad={props.onTogglePad}
      onOpenField={(key) => {
        if (key === 'split-tilt-u' || key === 'split-tilt-v') props.onOpenField(key);
      }}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
    />
  );
}
