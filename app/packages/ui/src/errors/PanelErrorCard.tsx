import type { ReactElement } from 'react';
import './PanelErrorCard.css';

export type PanelErrorPlacement = 'panel' | 'workspace' | 'overlay' | 'root';

export type PanelErrorCardProps = {
  readonly boundaryId: string;
  readonly panelLabel: string;
  readonly errorMessage: string;
  readonly placement?: PanelErrorPlacement | undefined;
  readonly reloading?: boolean | undefined;
  readonly copyStatus?: string | null | undefined;
  readonly onReload: () => void;
  readonly onCopyReport?: (() => void) | undefined;
};

/** Small recovery card shown when an isolated panel or mode workspace boundary catches an error. */
export function PanelErrorCard(props: PanelErrorCardProps): ReactElement {
  const placement = props.placement ?? 'panel';
  const reloading = Boolean(props.reloading);
  const reloadLabel = placement === 'root' ? 'Reload app' : 'Reload this panel';
  const copyLabel = props.copyStatus ? props.copyStatus : 'Copy error report';
  return (
    <section
      role="alert"
      aria-live="assertive"
      className={`panel-err-card panel-err-card--${placement}`}
      data-testid="panel-error-card"
      data-boundary-id={props.boundaryId}
      data-placement={placement}
    >
      <div className="panel-err-card__hd">
        <h3 className="panel-err-card__title">{props.panelLabel} ran into a problem</h3>
        {placement !== 'root' ? <span className="panel-err-card__badge">Isolated</span> : null}
      </div>
      <p className="panel-err-card__msg" data-testid="panel-error-message">
        {props.errorMessage || 'An unexpected rendering error occurred.'}
      </p>
      <p className="panel-err-card__hint">
        {reloading
          ? 'Saving your work before reloading…'
          : placement === 'root'
            ? 'Reloading saves your work first.'
            : 'Other tools and the 3D view stay usable. Reloading saves your work first.'}
      </p>
      <div className="panel-err-card__actions">
        <button
          type="button"
          className="panel-err-card__btn panel-err-card__btn--primary"
          data-testid="panel-error-reload"
          disabled={reloading}
          onClick={props.onReload}
        >
          {reloading ? 'Saving…' : reloadLabel}
        </button>
        {props.onCopyReport ? (
          <button
            type="button"
            className="panel-err-card__btn"
            data-testid="panel-error-copy-report"
            onClick={props.onCopyReport}
          >
            {copyLabel}
          </button>
        ) : null}
      </div>
    </section>
  );
}
