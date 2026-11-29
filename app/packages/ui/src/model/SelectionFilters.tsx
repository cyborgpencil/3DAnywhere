import type { ReactElement } from 'react';
import './model-chrome.css';

export type SelectionFilterState = {
  readonly body: boolean;
  readonly face: boolean;
  readonly edge: boolean;
};

export type SelectionFiltersProps = {
  readonly filters: SelectionFilterState;
  readonly multi: boolean;
  readonly onToggle: (key: keyof SelectionFilterState) => void;
  readonly onToggleMulti: () => void;
};

/** Face / Edge / Body filter row and Multi toggle for model selection. */
export function SelectionFilters(props: SelectionFiltersProps): ReactElement {
  const btn = (key: keyof SelectionFilterState, label: string, testId: string): ReactElement => (
    <button
      type="button"
      className={props.filters[key] ? 'is-on' : ''}
      data-testid={testId}
      aria-pressed={props.filters[key]}
      onClick={() => {
        props.onToggle(key);
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="selection-filters-wrap" data-testid="selection-filters">
      <div className="selection-filters">
        {btn('face', 'Face', 'select-filter-face')}
        {btn('edge', 'Edge', 'select-filter-edge')}
        {btn('body', 'Body', 'select-filter-body')}
      </div>
      <button
        type="button"
        className={`selection-filters__multi${props.multi ? ' is-on' : ''}`}
        data-testid="select-filter-multi"
        aria-pressed={props.multi}
        onClick={props.onToggleMulti}
      >
        Multi
      </button>
    </div>
  );
}
