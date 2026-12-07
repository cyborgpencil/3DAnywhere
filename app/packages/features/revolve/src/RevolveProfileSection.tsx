import type { ReactElement } from 'react';
import type { ExtrudePickedChip, ExtrudeSketchOption } from '@3da/ui';

export type RevolveProfileSectionProps = {
  readonly sketchId?: string | null | undefined;
  readonly sketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch?: ((sketchId: string) => void) | undefined;
  readonly profileLabel: string | null;
  readonly profileSubLabel: string | null;
  readonly canPickProfile: boolean;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
  readonly onClearProfile: () => void;
  readonly onCycleProfile: () => void;
};

function RevolveSketchSelect(props: {
  readonly sketchId?: string | null | undefined;
  readonly sketchOptions: readonly ExtrudeSketchOption[];
  readonly onSelectSketch: (sketchId: string) => void;
}): ReactElement {
  return (
    <div className="dlg-row" style={{ marginBottom: 4 }}>
      <label className="dlg-row__label" htmlFor="revolve-sketch-select">
        Sketch
      </label>
      <select
        id="revolve-sketch-select"
        className="dlg-select"
        data-testid="revolve-sketch-select"
        value={props.sketchId ?? props.sketchOptions[0]?.id ?? ''}
        onChange={(e) => {
          props.onSelectSketch(e.target.value);
        }}
      >
        {props.sketchOptions.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function RevolvePickedChips(props: {
  readonly pickedChips: readonly ExtrudePickedChip[];
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
}): ReactElement {
  return (
    <div className="revolve-chips" data-testid="revolve-picked-chips">
      {props.pickedChips.map((chip) => (
        <span key={chip.id} className="revolve-pk" data-testid={`revolve-picked-chip-${chip.id}`}>
          <span>{chip.label}</span>
          {props.onRemovePickedChip ? (
            <button
              type="button"
              className="revolve-pk__clear"
              aria-label={`Remove ${chip.label}`}
              data-testid={`revolve-picked-remove-${chip.id}`}
              onClick={() => {
                props.onRemovePickedChip?.(chip.id);
              }}
            >
              ✕
            </button>
          ) : null}
        </span>
      ))}
    </div>
  );
}

/** Revolve profile selector: optional Sketch dropdown, summary chip, + removable profile chips. */
export function RevolveProfileSection(props: RevolveProfileSectionProps): ReactElement {
  const showSketchSelect = Boolean(
    props.sketchOptions && props.sketchOptions.length > 1 && props.onSelectSketch,
  );
  return (
    <>
      {showSketchSelect && props.sketchOptions && props.onSelectSketch ? (
        <RevolveSketchSelect
          sketchId={props.sketchId}
          sketchOptions={props.sketchOptions}
          onSelectSketch={props.onSelectSketch}
        />
      ) : null}
      <div className="revolve-blk">Profile</div>
      <div className="revolve-chips">
        {props.profileLabel ? (
          <span className="revolve-pk" data-testid="revolve-profile-chip">
            <i className="revolve-pk__dot revolve-pk__dot--tq" aria-hidden="true" />
            <span>{props.profileLabel}</span>
            {props.profileSubLabel ? (
              <span className="revolve-pk__sub">{props.profileSubLabel}</span>
            ) : null}
            <button
              type="button"
              className="revolve-pk__clear"
              aria-label="Clear profile"
              data-testid="revolve-profile-clear"
              onClick={props.onClearProfile}
            >
              ✕
            </button>
          </span>
        ) : null}
        <button
          type="button"
          className="revolve-pk revolve-pk--add"
          data-testid="revolve-profile-pick"
          disabled={!props.canPickProfile}
          onClick={props.onCycleProfile}
        >
          + pick
        </button>
      </div>
      {props.pickedChips && props.pickedChips.length > 0 ? (
        <RevolvePickedChips
          pickedChips={props.pickedChips}
          onRemovePickedChip={props.onRemovePickedChip}
        />
      ) : null}
    </>
  );
}
