import { useEffect, useState, type ReactElement } from 'react';
import { displayToMm, mmToDisplay, parseLengthInput, type DisplayUnit } from '@3da/core';
import { OptionHelpBadge, OptionHelpPopover, type OptionHelpEntry } from '@3da/ui';
import type {
  AlignAxisSlot,
  AlignComputeResult,
  AlignEntityRef,
  AlignMode,
  AlignOptions,
} from './types';
import './alignPanel.css';

export type AlignPanelProps = {
  readonly open: boolean;
  readonly pickingSlot: 'from' | 'to' | null;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMovingCount?: number | undefined;
  readonly mode: AlignMode | null;
  readonly options: AlignOptions;
  readonly result: AlignComputeResult;
  readonly sameBodyHint: string | null;
  readonly displayUnit: DisplayUnit;
  readonly onSelectSlot: (slot: 'from' | 'to') => void;
  readonly onUpdateOptions: (patch: Partial<AlignOptions>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const MODE_LABELS: Readonly<Record<AlignMode, string>> = {
  'edge-to-edge': 'Edge to Edge',
  'face-to-face': 'Face to Face',
  'vertex-to-target': 'Point Align',
  'body-to-body': 'Body to Body',
};

const ALIGN_HELP_ENTRY: OptionHelpEntry = {
  key: 'align-help',
  title: 'Align bodies & features',
  text: 'Pick a source body, face, edge, or vertex (From — moves) and a fixed target (To — stays put). A cyan ghost previews the result before Apply.',
};

function EdgeModeControls(props: {
  readonly options: AlignOptions;
  readonly onUpdateOptions: (patch: Partial<AlignOptions>) => void;
}): ReactElement {
  const { options, onUpdateOptions } = props;
  return (
    <>
      <div className="align-seg">
        <button
          type="button"
          data-testid="align-edge-keep-rot"
          data-tooltip="Translate only so the moving body keeps its orientation"
          className={`align-chip${!options.matchAngle ? ' align-chip--on' : ''}`}
          onClick={() => {
            onUpdateOptions({ matchAngle: false });
          }}
        >
          Keep rotation
        </button>
        <button
          type="button"
          data-testid="align-edge-match-angle"
          data-tooltip="Rotate the moving body so the edges run in the same direction"
          className={`align-chip${options.matchAngle ? ' align-chip--on' : ''}`}
          onClick={() => {
            onUpdateOptions({ matchAngle: true });
          }}
        >
          Match angle
        </button>
      </div>
      <div className="align-seg">
        <button
          type="button"
          data-testid="align-flip"
          data-tooltip="Reverse alignment direction"
          className={`align-chip${options.flip ? ' align-chip--on' : ''}`}
          onClick={() => {
            onUpdateOptions({ flip: !options.flip });
          }}
        >
          Flip direction
        </button>
      </div>
    </>
  );
}

function BodyAxisControls(props: {
  readonly options: AlignOptions;
  readonly onUpdateOptions: (patch: Partial<AlignOptions>) => void;
}): ReactElement {
  const { options, onUpdateOptions } = props;
  const toggle = (axisKey: 'bodyX' | 'bodyY' | 'bodyZ', slot: AlignAxisSlot) => {
    onUpdateOptions({ [axisKey]: options[axisKey] === slot ? 'none' : slot });
  };
  const rows: readonly {
    readonly axis: string;
    readonly key: 'bodyX' | 'bodyY' | 'bodyZ';
    readonly labels: readonly [string, string, string];
  }[] = [
    { axis: 'X', key: 'bodyX', labels: ['Left', 'Center', 'Right'] },
    { axis: 'Y', key: 'bodyY', labels: ['Front', 'Center', 'Back'] },
    { axis: 'Z', key: 'bodyZ', labels: ['Bottom', 'Center', 'Top'] },
  ];
  const slots: readonly AlignAxisSlot[] = ['min', 'center', 'max'];
  return (
    <>
      {rows.map((row) => (
        <div key={row.key} className="align-ax-row">
          <span className="align-ax-label">{row.axis}</span>
          <div className="align-seg" style={{ flex: 1 }}>
            {slots.map((slot, i) => (
              <button
                key={slot}
                type="button"
                data-testid={`align-body-${row.axis.toLowerCase()}-${slot}`}
                data-tooltip={`Align ${row.axis} ${row.labels[i]?.toLowerCase() ?? slot} to target body`}
                className={`align-chip${options[row.key] === slot ? ' align-chip--on' : ''}`}
                onClick={() => {
                  toggle(row.key, slot);
                }}
              >
                {row.labels[i]}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function ModeControls(props: {
  readonly mode: AlignMode;
  readonly options: AlignOptions;
  readonly onUpdateOptions: (patch: Partial<AlignOptions>) => void;
}): ReactElement | null {
  const { mode, options, onUpdateOptions } = props;
  if (mode === 'edge-to-edge') {
    return <EdgeModeControls options={options} onUpdateOptions={onUpdateOptions} />;
  }
  if (mode === 'face-to-face') {
    return (
      <div className="align-seg">
        <button
          type="button"
          data-testid="align-face-mate"
          data-tooltip="Mate faces with opposing normals (touching face-to-face)"
          className={`align-chip${!options.flip ? ' align-chip--on' : ''}`}
          onClick={() => {
            onUpdateOptions({ flip: false });
          }}
        >
          Mate
        </button>
        <button
          type="button"
          data-testid="align-face-flush"
          data-tooltip="Flush faces pointing the same direction"
          className={`align-chip${options.flip ? ' align-chip--on' : ''}`}
          onClick={() => {
            onUpdateOptions({ flip: true });
          }}
        >
          Flush
        </button>
      </div>
    );
  }
  if (mode === 'body-to-body') {
    return <BodyAxisControls options={options} onUpdateOptions={onUpdateOptions} />;
  }
  return null;
}

function AlignSlotCards(props: {
  readonly pickingSlot: 'from' | 'to' | null;
  readonly fromText: string;
  readonly toText: string;
  readonly onSelectSlot: (slot: 'from' | 'to') => void;
}): ReactElement {
  return (
    <div className="align-slots">
      <button
        type="button"
        data-testid="align-slot-from"
        data-tooltip="Moving body, face, edge, or vertex (click to re-pick)"
        className={`align-slot${props.pickingSlot === 'from' ? ' align-slot--pick' : ''}`}
        onClick={() => {
          props.onSelectSlot('from');
        }}
      >
        <span className="align-slot-kicker">From (moves)</span>
        <span className="align-slot-value">{props.fromText}</span>
      </button>
      <button
        type="button"
        data-testid="align-slot-to"
        data-tooltip="Fixed target body, face, edge, or vertex (click to re-pick)"
        className={`align-slot${props.pickingSlot === 'to' ? ' align-slot--pick' : ''}`}
        onClick={() => {
          props.onSelectSlot('to');
        }}
      >
        <span className="align-slot-kicker">To (fixed)</span>
        <span className="align-slot-value">{props.toText}</span>
      </button>
    </div>
  );
}

function AlignOffsetField(props: {
  readonly offsetMm: number;
  readonly displayUnit: DisplayUnit;
  readonly onUpdateOffsetMm: (offsetMm: number) => void;
}): ReactElement {
  const { offsetMm, displayUnit, onUpdateOffsetMm } = props;
  const [offsetText, setOffsetText] = useState('0');
  useEffect(() => {
    const val = mmToDisplay(offsetMm, displayUnit);
    setOffsetText(String(Math.round(val * 1000) / 1000));
  }, [offsetMm, displayUnit]);

  const unitTag = displayUnit === 'in' ? 'in' : 'mm';
  const commit = (raw: string): void => {
    setOffsetText(raw);
    const num = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(num)) {
      onUpdateOffsetMm(displayToMm(num, displayUnit));
      return;
    }
    const parsed = parseLengthInput(raw, displayUnit);
    if (parsed !== null) onUpdateOffsetMm(parsed);
  };

  return (
    <label
      className="align-offset-row"
      data-tooltip={`Offset along the alignment direction (${unitTag})`}
    >
      <span className="align-offset-label">Offset</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Align offset (${unitTag})`}
        data-testid="align-offset-input"
        className="align-offset-input"
        value={offsetText}
        onChange={(e) => {
          commit(e.target.value);
        }}
      />
      <span className="align-offset-unit" data-testid="align-offset-unit">
        {unitTag}
      </span>
    </label>
  );
}

function AlignPanelHeader(props: {
  readonly badgeText: string;
  readonly helpOpen: boolean;
  readonly onToggleHelp: () => void;
}): ReactElement {
  return (
    <div className="align-hd">
      <span className="align-hd-title">Align</span>
      <div className="align-hd-right">
        <span className="align-badge" data-testid="align-mode-badge">
          {props.badgeText}
        </span>
        <OptionHelpBadge
          label="Align tool"
          helpText={ALIGN_HELP_ENTRY.text}
          active={props.helpOpen}
          testId="align-help-toggle"
          onToggle={props.onToggleHelp}
        />
      </div>
    </div>
  );
}

function AlignPanelActions(props: {
  readonly canApply: boolean;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="align-actions">
      <button
        type="button"
        data-testid="align-apply"
        className="align-btn align-btn--apply"
        disabled={!props.canApply}
        onClick={props.onApply}
      >
        Apply
      </button>
      <button
        type="button"
        data-testid="align-cancel"
        className="align-btn"
        onClick={props.onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

export function AlignPanel(props: AlignPanelProps): ReactElement | null {
  const { open, fromRef, toRef, options, result, displayUnit } = props;
  const [helpOpen, setHelpOpen] = useState(false);
  if (!open) return null;

  const badgeText = props.mode ? MODE_LABELS[props.mode] : 'Pick 2 items';
  const fromText = fromRef
    ? props.extraMovingCount && props.extraMovingCount > 0
      ? `${fromRef.bodyLabel} +${String(props.extraMovingCount)}`
      : fromRef.elementLabel
    : 'Tap body / face / edge';
  const toText = toRef ? toRef.elementLabel : 'Tap fixed target';

  return (
    <>
      <section className="align-panel" data-testid="align-panel" aria-label="Alignment tools">
        <AlignPanelHeader
          badgeText={badgeText}
          helpOpen={helpOpen}
          onToggleHelp={() => {
            setHelpOpen((prev) => !prev);
          }}
        />
        <AlignSlotCards
          pickingSlot={props.pickingSlot}
          fromText={fromText}
          toText={toText}
          onSelectSlot={props.onSelectSlot}
        />
        {props.sameBodyHint ? (
          <div className="align-hint" data-testid="align-same-body-hint" role="status">
            {props.sameBodyHint}
          </div>
        ) : null}
        {props.mode ? (
          <ModeControls
            mode={props.mode}
            options={options}
            onUpdateOptions={props.onUpdateOptions}
          />
        ) : null}
        <AlignOffsetField
          offsetMm={options.offsetMm}
          displayUnit={displayUnit}
          onUpdateOffsetMm={(offsetMm) => {
            props.onUpdateOptions({ offsetMm });
          }}
        />
        {result.ok ? <div className="align-summary">{result.summary}</div> : null}
        <AlignPanelActions canApply={result.ok} onApply={props.onApply} onCancel={props.onCancel} />
      </section>
      <OptionHelpPopover
        entry={helpOpen ? ALIGN_HELP_ENTRY : null}
        onDismiss={() => {
          setHelpOpen(false);
        }}
      />
    </>
  );
}
