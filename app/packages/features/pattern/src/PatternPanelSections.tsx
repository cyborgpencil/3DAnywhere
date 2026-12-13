import type { ReactElement } from 'react';
import type { NodeId, PatternBaseAxis } from '@3da/core';
import { OptionHelpBadge } from '@3da/ui';
import type { PatternCustomDirection } from './manifest';
import { PATTERN_DIRECTION_HELP } from './patternHelp';

export type PatternBodyOption = {
  readonly id: NodeId;
  readonly name: string;
};

const AXIS_OPTIONS: readonly {
  readonly value: PatternBaseAxis;
  readonly label: string;
  readonly testId: string;
}[] = [
  { value: 'x', label: 'X', testId: 'pattern-axis-x' },
  { value: 'y', label: 'Y', testId: 'pattern-axis-y' },
  { value: 'z', label: 'Z', testId: 'pattern-axis-z' },
];

export function PatternBodyRow({
  bodies,
  bodyId,
  locked,
  onSelectBody,
}: {
  readonly bodies: readonly PatternBodyOption[];
  readonly bodyId: NodeId;
  readonly locked: boolean;
  readonly onSelectBody: (bodyId: NodeId) => void;
}): ReactElement {
  return (
    <div>
      <div className="pattern-blk">Objects</div>
      <div className="pattern-body-list" role="group" aria-label="Body to pattern">
        {bodies.map((body) => {
          const selected = body.id === bodyId;
          return (
            <button
              key={body.id}
              type="button"
              disabled={locked}
              title={locked ? 'Objects: locked while editing' : undefined}
              className={`pattern-pk${selected ? ' pattern-pk--sel' : ''}`}
              aria-pressed={selected}
              data-testid={`pattern-body-${body.id}`}
              onClick={() => {
                onSelectBody(body.id);
              }}
            >
              <i className="pattern-pk__dot" aria-hidden="true" />
              <span>{body.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatternAxisSelector({
  axis,
  customDir,
  onAxis,
  onClearCustomDir,
}: {
  readonly axis: PatternBaseAxis;
  readonly customDir: PatternCustomDirection | null;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
}): ReactElement {
  if (customDir) {
    return (
      <span className="pattern-dir-chip" data-testid="pattern-dir-custom">
        <span>{customDir.label}</span>
        <button
          type="button"
          className="pattern-dir-clear"
          aria-label="Clear picked direction"
          data-testid="pattern-dir-clear"
          onClick={onClearCustomDir}
        >
          ×
        </button>
      </span>
    );
  }
  return (
    <div className="dlg-seg" role="group" aria-label="Pattern axis" data-testid="pattern-axis">
      {AXIS_OPTIONS.map((opt) => {
        const selected = opt.value === axis;
        return (
          <button
            key={opt.value}
            type="button"
            className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
            aria-pressed={selected}
            data-testid={opt.testId}
            onClick={() => {
              onAxis(opt.value);
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function PatternDirectionRow({
  axis,
  flip,
  customDir,
  helpActiveKey,
  onToggleHelp,
  onAxis,
  onClearCustomDir,
  onFlip,
}: {
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly helpActiveKey: string | null;
  readonly onToggleHelp: (key: string) => void;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
  readonly onFlip: () => void;
}): ReactElement {
  return (
    <div className="pattern-dir-row" data-tooltip={PATTERN_DIRECTION_HELP}>
      <span className="pattern-dir-label dlg-row__label--with-help">
        <span>Direction</span>
        <OptionHelpBadge
          label="Direction"
          helpText={PATTERN_DIRECTION_HELP}
          active={helpActiveKey === 'pattern-direction'}
          testId="pattern-help-direction"
          onToggle={() => {
            onToggleHelp('pattern-direction');
          }}
        />
      </span>
      <div className="pattern-dir-controls">
        <PatternAxisSelector
          axis={axis}
          customDir={customDir}
          onAxis={onAxis}
          onClearCustomDir={onClearCustomDir}
        />
        <button
          type="button"
          className={`pattern-flip${flip ? ' pattern-flip--on' : ''}`}
          aria-pressed={flip}
          aria-label="Flip direction"
          data-tooltip="Flip direction"
          data-testid="pattern-flip"
          onClick={onFlip}
        >
          ⇅
        </button>
      </div>
    </div>
  );
}
