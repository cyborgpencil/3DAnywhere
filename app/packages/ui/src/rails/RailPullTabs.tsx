import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';

export type RailPullTabsProps = {
  readonly featuresOpen: boolean;
  readonly outlinerOpen: boolean;
  readonly hideRight?: boolean | undefined;
  readonly onToggleFeatures: () => void;
  readonly onToggleOutliner: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

/** Small pull tabs on the inner edge of each rail to slide out Features (left) and Outliner (right). */
export function RailPullTabs(props: RailPullTabsProps): ReactElement {
  return (
    <>
      {!props.featuresOpen ? (
        <button
          type="button"
          className="rail-pull rail-pull--left"
          aria-label="Features panel"
          aria-expanded={false}
          data-tooltip="Features"
          data-testid="rail-pull-left"
          onClick={() => {
            props.onButtonHint?.(null);
            props.onToggleFeatures();
          }}
          onPointerEnter={() => {
            props.onButtonHint?.('Features');
          }}
          onPointerLeave={() => {
            props.onButtonHint?.(null);
          }}
          onPointerDown={() => {
            props.onButtonHint?.('Features');
          }}
          onPointerUp={() => {
            props.onButtonHint?.(null);
          }}
          onFocus={() => {
            props.onButtonHint?.('Features');
          }}
          onBlur={() => {
            props.onButtonHint?.(null);
          }}
        >
          <UiIcon name="chevr" size={13} />
        </button>
      ) : null}
      {!props.outlinerOpen && !props.hideRight ? (
        <button
          type="button"
          className="rail-pull rail-pull--right"
          aria-label="Outliner panel"
          aria-expanded={false}
          data-tooltip="Outliner"
          data-testid="rail-pull-right"
          onClick={() => {
            props.onButtonHint?.(null);
            props.onToggleOutliner();
          }}
          onPointerEnter={() => {
            props.onButtonHint?.('Outliner');
          }}
          onPointerLeave={() => {
            props.onButtonHint?.(null);
          }}
          onPointerDown={() => {
            props.onButtonHint?.('Outliner');
          }}
          onPointerUp={() => {
            props.onButtonHint?.(null);
          }}
          onFocus={() => {
            props.onButtonHint?.('Outliner');
          }}
          onBlur={() => {
            props.onButtonHint?.(null);
          }}
        >
          <UiIcon name="chevl" size={13} />
        </button>
      ) : null}
    </>
  );
}
