import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import './measure.css';

export type MeasureCardMode = 'auto' | 'two-point';

export type MeasureCardChip = 'vertex' | 'midpoint' | 'edge' | 'grid';

export type MeasureCardRow = {
  readonly id: string;
  /** Row text, for example `M1 - 80.62 mm`. */
  readonly label: string;
  readonly visible: boolean;
};

export type MeasureCardReadout = {
  readonly distance: string;
  readonly dx: string;
  readonly dy: string;
  readonly dz: string;
};

export type MeasureCardHoverTarget = {
  readonly label: string;
  readonly coords?: string | undefined;
};

export type MeasureCardProps = {
  readonly mode: MeasureCardMode;
  readonly snap: {
    readonly enabled: boolean;
    readonly vertex: boolean;
    readonly midpoint: boolean;
    readonly edge: boolean;
    readonly grid: boolean;
  };
  /** Distance and per-axis deltas of the current pair; null before point B is picked. */
  readonly readout: MeasureCardReadout | null;
  /** Shown in the readout box until a pair exists, for example `Click point A`. */
  readonly prompt: string;
  /** Live universal snap target under the pointer, or null when nothing is hovered. */
  readonly hoverTarget?: MeasureCardHoverTarget | null | undefined;
  readonly canSave: boolean;
  readonly rows: readonly MeasureCardRow[];
  readonly onMode: (mode: MeasureCardMode) => void;
  readonly onToggleSnap: () => void;
  readonly onToggleChip: (chip: MeasureCardChip) => void;
  readonly onSave: () => void;
  readonly onToggleRow: (id: string) => void;
  readonly onDeleteRow: (id: string) => void;
  readonly onClearAll: () => void;
};

const CHIPS: readonly { readonly key: MeasureCardChip; readonly label: string }[] = [
  { key: 'vertex', label: 'Vertex' },
  { key: 'midpoint', label: 'Midpoint' },
  { key: 'edge', label: 'Edge' },
  { key: 'grid', label: 'Grid' },
];

function ModeRow(props: Pick<MeasureCardProps, 'mode' | 'onMode'>): ReactElement {
  return (
    <div className="mcard__row">
      <span className="mcard__label">Mode</span>
      <div className="mcard__seg" role="group" aria-label="Measure mode">
        <button
          type="button"
          className={`mcard__seg-btn${props.mode === 'auto' ? ' mcard__seg-btn--on' : ''}`}
          aria-pressed={props.mode === 'auto'}
          data-tooltip="Click an edge or face"
          data-testid="measure-mode-auto"
          onClick={() => {
            props.onMode('auto');
          }}
        >
          Auto
        </button>
        <button
          type="button"
          className={`mcard__seg-btn${props.mode === 'two-point' ? ' mcard__seg-btn--on' : ''}`}
          aria-pressed={props.mode === 'two-point'}
          data-tooltip="Click point A, then point B"
          data-testid="measure-mode-two-point"
          onClick={() => {
            props.onMode('two-point');
          }}
        >
          2 points
        </button>
      </div>
    </div>
  );
}

function SnapSection(
  props: Pick<MeasureCardProps, 'snap' | 'onToggleSnap' | 'onToggleChip'>,
): ReactElement {
  const { snap } = props;
  return (
    <>
      <div className="mcard__row">
        <span className="mcard__label">Snap</span>
        <span className="mcard__status">{snap.enabled ? 'On' : 'Off'}</span>
        <button
          type="button"
          role="switch"
          aria-checked={snap.enabled}
          aria-label="Snap"
          data-tooltip={snap.enabled ? 'Turn measure snapping off' : 'Turn measure snapping on'}
          className={`mcard__switch${snap.enabled ? '' : ' mcard__switch--off'}`}
          data-testid="measure-snap-toggle"
          onClick={props.onToggleSnap}
        />
      </div>
      <div className="mcard__chips">
        {CHIPS.map((chip) => {
          const on = snap[chip.key];
          return (
            <button
              key={chip.key}
              type="button"
              className={`mcard__chip${on ? ' mcard__chip--on' : ''}`}
              aria-pressed={on}
              disabled={!snap.enabled}
              data-tooltip={snap.enabled ? chip.label : 'Snap is off'}
              data-testid={`measure-snap-${chip.key}`}
              onClick={() => {
                props.onToggleChip(chip.key);
              }}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </>
  );
}

function HoverTargetRow(props: {
  readonly hoverTarget?: MeasureCardHoverTarget | null | undefined;
}): ReactElement {
  const { hoverTarget } = props;
  return (
    <div
      className={`mcard__hover-target${hoverTarget ? ' mcard__hover-target--active' : ''}`}
      data-testid="measure-hover-target"
      data-active={hoverTarget ? 'true' : 'false'}
    >
      <div className="mcard__hover-top">
        <span className="mcard__hover-k">Hover Target</span>
        <strong className="mcard__hover-v" data-testid="measure-hover-target-value">
          {hoverTarget ? hoverTarget.label : 'None'}
        </strong>
      </div>
      {hoverTarget?.coords ? (
        <div className="mcard__hover-coords" data-testid="measure-hover-target-coords">
          {hoverTarget.coords}
        </div>
      ) : null}
    </div>
  );
}

function ReadoutBox(props: Pick<MeasureCardProps, 'readout' | 'prompt'>): ReactElement {
  const { readout } = props;
  return (
    <div className="mcard__readout" data-testid="measure-card-readout">
      {readout ? (
        <>
          <div className="mcard__distance" data-testid="measure-card-distance">
            {readout.distance}
          </div>
          <div className="mcard__deltas" data-testid="measure-card-deltas">
            dX {readout.dx} {'\u00b7'} dY {readout.dy} {'\u00b7'} dZ {readout.dz}
          </div>
        </>
      ) : (
        <div className="mcard__prompt">{props.prompt}</div>
      )}
    </div>
  );
}

function SavedList(
  props: Pick<MeasureCardProps, 'rows' | 'onToggleRow' | 'onDeleteRow' | 'onClearAll'>,
): ReactElement {
  const { rows } = props;
  return (
    <div className="mcard__saved">
      <div className="mcard__saved-hd">
        <span>Saved measurements</span>
        <span data-testid="measure-list-count">{rows.length}</span>
      </div>
      <ul className="mcard__list" data-testid="measure-list">
        {rows.length === 0 ? <li className="mcard__empty">None saved yet</li> : null}
        {rows.map((row) => (
          <li
            key={row.id}
            className={`mcard__item${row.visible ? '' : ' mcard__item--hidden'}`}
            data-testid={`measure-row-${row.id}`}
            data-visible={row.visible ? 'true' : 'false'}
          >
            <button
              type="button"
              className="mcard__icon-btn"
              aria-label={row.visible ? `Hide ${row.label}` : `Show ${row.label}`}
              aria-pressed={row.visible}
              data-tooltip={row.visible ? 'Hide this measurement' : 'Show this measurement'}
              data-testid={`measure-row-eye-${row.id}`}
              onClick={() => {
                props.onToggleRow(row.id);
              }}
            >
              <UiIcon name={row.visible ? 'eye' : 'eyeOff'} size={16} />
            </button>
            <span className="mcard__item-name" data-testid={`measure-row-name-${row.id}`}>
              {row.label}
            </span>
            <button
              type="button"
              className="mcard__icon-btn mcard__icon-btn--danger"
              aria-label={`Delete ${row.label}`}
              data-tooltip="Delete this measurement"
              data-testid={`measure-row-delete-${row.id}`}
              onClick={() => {
                props.onDeleteRow(row.id);
              }}
            >
              <UiIcon name="trash" size={16} />
            </button>
          </li>
        ))}
      </ul>
      {rows.length > 0 ? (
        <button
          type="button"
          className="mcard__clear"
          data-testid="measure-clear-all"
          onClick={props.onClearAll}
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}

/**
 * Part-mode Measure card (frame `spb2-09`): Auto / 2 points, snap chips, the live distance and
 * deltas, Save, and the saved measurements list. Presentational; the app keeps the state.
 */
export function MeasureCard(props: MeasureCardProps): ReactElement {
  const twoPoint = props.mode === 'two-point';
  return (
    <section
      className="mcard"
      aria-label="Measure"
      data-testid="measure-card"
      data-mode={props.mode}
    >
      <ModeRow mode={props.mode} onMode={props.onMode} />
      {twoPoint ? (
        <>
          <SnapSection
            snap={props.snap}
            onToggleSnap={props.onToggleSnap}
            onToggleChip={props.onToggleChip}
          />
          <HoverTargetRow hoverTarget={props.hoverTarget} />
          <ReadoutBox readout={props.readout} prompt={props.prompt} />
          <button
            type="button"
            className="mcard__save"
            disabled={!props.canSave}
            data-tooltip={
              props.canSave ? 'Save this measurement' : 'Pick point A and point B first'
            }
            data-testid="measure-save"
            onClick={props.onSave}
          >
            Save
          </button>
        </>
      ) : props.hoverTarget ? (
        <HoverTargetRow hoverTarget={props.hoverTarget} />
      ) : null}
      <SavedList
        rows={props.rows}
        onToggleRow={props.onToggleRow}
        onDeleteRow={props.onDeleteRow}
        onClearAll={props.onClearAll}
      />
    </section>
  );
}

export type TwoPointLineUi = {
  readonly id: string;
  readonly a: { readonly x: number; readonly y: number };
  readonly b: { readonly x: number; readonly y: number };
  readonly label: string;
  readonly kind: 'live' | 'saved';
};

export type TwoPointOverlayProps = {
  /** Pending point A (and a node for B when it is set) drawn even without a full line. */
  readonly nodes: readonly { readonly x: number; readonly y: number }[];
  readonly lines: readonly TwoPointLineUi[];
};

/**
 * Draws the live 2-point pair (solid line, round amber end nodes, distance chip) and the visible
 * saved measurements (thinner dashed amber lines with their `M<n>` label). Positions are canvas
 * pixels; `pointer-events: none` keeps the 3D view interactive.
 */
export function TwoPointOverlay(props: TwoPointOverlayProps): ReactElement {
  const live = props.lines.find((line) => line.kind === 'live');
  const saved = props.lines.filter((line) => line.kind === 'saved');
  return (
    <div
      className="measure-two-point-layer"
      data-testid="measure-two-point-overlay"
      data-live={live ? 'true' : 'false'}
      data-saved-count={saved.length}
    >
      <svg className="tpm-svg" aria-hidden="true">
        {saved.map((line) => (
          <g key={line.id} data-testid={`measure-two-point-saved-${line.id}`}>
            <line className="tpm-saved" x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} />
            <circle className="tpm-saved-node" cx={line.a.x} cy={line.a.y} r={3} />
            <circle className="tpm-saved-node" cx={line.b.x} cy={line.b.y} r={3} />
          </g>
        ))}
        {live ? (
          <line
            className="tpm-live"
            data-testid="measure-two-point-live-line"
            x1={live.a.x}
            y1={live.a.y}
            x2={live.b.x}
            y2={live.b.y}
          />
        ) : null}
        {props.nodes.map((node, index) => (
          <circle
            key={index}
            className="tpm-node"
            data-testid="measure-two-point-node"
            cx={node.x}
            cy={node.y}
            r={5.5}
          />
        ))}
      </svg>
      {saved.map((line) => (
        <div
          key={line.id}
          className="tpm-label tpm-label--saved"
          data-testid={`measure-two-point-saved-label-${line.id}`}
          style={{ left: (line.a.x + line.b.x) / 2, top: (line.a.y + line.b.y) / 2 }}
        >
          {line.label}
        </div>
      ))}
      {live ? (
        <div
          className="tpm-label tpm-label--live"
          data-testid="measure-two-point-live-label"
          style={{ left: (live.a.x + live.b.x) / 2, top: (live.a.y + live.b.y) / 2 }}
        >
          {live.label}
        </div>
      ) : null}
    </div>
  );
}
