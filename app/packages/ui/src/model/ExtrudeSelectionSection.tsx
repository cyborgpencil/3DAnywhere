import type { ReactElement } from 'react';
import { DialogSegmentedRow, type DialogSegmentedOption } from '../popups/DialogControls';

export type ExtrudeSelectionFilterKind = 'profiles' | 'curves' | 'faces' | 'bodies';

export type ExtrudeSketchOption = {
  readonly id: string;
  readonly label: string;
};

export type ExtrudePickedChip = {
  readonly id: string;
  readonly label: string;
};

export type ExtrudeFilterOptionAvailability = {
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
};

export type ExtrudeSelectionSectionProps = {
  readonly sketchId?: string | undefined;
  readonly sketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch?: ((sketchId: string) => void) | undefined;
  readonly pickFilter?: ExtrudeSelectionFilterKind | undefined;
  readonly filterAvailability?:
    | Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>>
    | undefined;
  readonly onPickFilter?: ((filter: ExtrudeSelectionFilterKind) => void) | undefined;
  readonly pickedSummary?: string | undefined;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
};

const FILTER_DEFS: readonly {
  readonly value: ExtrudeSelectionFilterKind;
  readonly label: string;
}[] = [
  { value: 'profiles', label: 'Profiles' },
  { value: 'curves', label: 'Curves' },
  { value: 'faces', label: 'Faces' },
  { value: 'bodies', label: 'Bodies' },
];

function ExtrudeSketchSelectRow(props: {
  readonly sketchId?: string | undefined;
  readonly sketchOptions: readonly ExtrudeSketchOption[];
  readonly onSelectSketch: (sketchId: string) => void;
}): ReactElement {
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor="extrude-sketch-select">
        Sketch
      </label>
      <select
        id="extrude-sketch-select"
        className="dlg-select"
        data-testid="extrude-sketch-select"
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

function ExtrudePickedList(props: {
  readonly pickedSummary?: string | undefined;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
}): ReactElement {
  return (
    <div className="extrude-selection-list">
      {props.pickedSummary !== undefined ? (
        <div className="extrude-picked-count" data-testid="extrude-picked-count">
          {props.pickedSummary}
        </div>
      ) : null}
      {props.pickedChips && props.pickedChips.length > 0 ? (
        <div className="extrude-chips" data-testid="extrude-picked-chips">
          {props.pickedChips.map((chip) => (
            <span
              key={chip.id}
              className="extrude-chip"
              data-testid={`extrude-picked-chip-${chip.id}`}
            >
              <span className="extrude-chip__label">{chip.label}</span>
              {props.onRemovePickedChip ? (
                <button
                  type="button"
                  className="extrude-chip__remove"
                  aria-label={`Remove ${chip.label}`}
                  data-testid={`extrude-picked-remove-${chip.id}`}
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
      ) : null}
    </div>
  );
}

/**
 * Fusion-style Extrude selection controls: source sketch chooser, Profiles/Curves/Faces/Bodies
 * filter bar, selected count summary, and removable picked-item chips.
 */
export function ExtrudeSelectionSection(props: ExtrudeSelectionSectionProps): ReactElement | null {
  const showSketch = Boolean(
    props.sketchOptions && props.sketchOptions.length > 0 && props.onSelectSketch,
  );
  const showFilter = Boolean(props.pickFilter && props.onPickFilter);
  const showChips = Boolean(
    props.pickedSummary !== undefined || (props.pickedChips && props.pickedChips.length > 0),
  );
  if (!showSketch && !showFilter && !showChips) {
    return null;
  }

  const filterOptions: DialogSegmentedOption[] = FILTER_DEFS.map((item) => {
    const avail = props.filterAvailability?.[item.value];
    return {
      value: item.value,
      label: item.label,
      testId: `extrude-filter-${item.value}`,
      disabled: avail?.disabled,
      tooltip: avail?.tooltip ?? item.label,
    };
  });

  return (
    <>
      {showSketch && props.sketchOptions && props.onSelectSketch ? (
        <ExtrudeSketchSelectRow
          sketchId={props.sketchId}
          sketchOptions={props.sketchOptions}
          onSelectSketch={props.onSelectSketch}
        />
      ) : null}
      {showFilter && props.pickFilter && props.onPickFilter ? (
        <div className="extrude-filter">
          <DialogSegmentedRow
            label="Filter"
            testId="extrude-pick-filter"
            options={filterOptions}
            selectedValue={props.pickFilter}
            onSelect={(val) => {
              props.onPickFilter?.(val as ExtrudeSelectionFilterKind);
            }}
          />
        </div>
      ) : null}
      {showChips ? (
        <ExtrudePickedList
          pickedSummary={props.pickedSummary}
          pickedChips={props.pickedChips}
          onRemovePickedChip={props.onRemovePickedChip}
        />
      ) : null}
    </>
  );
}
