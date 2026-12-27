import type { ReactElement } from 'react';
import type { ScanSurfaceChromeProps, ScanSurfaceTab } from '../scanSurfaceTypes';
import { FitPatchTab, ThickenSurfaceTab, TrimSurfaceTab } from './ScanSurfaceTabs';
import './scanPanels.css';

/** Lazy Scan Mode F4.2 / F4.3 / F5.2 panel for fitting, trimming, and thickening organic surfaces. */
export function ScanSurfacePanel(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-surface-panel"
      aria-label="Scan Surface"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Surface</h3>
        <span className="scan-panel__sub">Patch · Trim · Thicken</span>
      </div>
      <div className="scan-panel__row">
        <span>Tab</span>
        <div className="scan-panel__seg">
          {(['fit', 'trim', 'thicken'] as readonly ScanSurfaceTab[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`scan-panel__segbtn${props.tab === t ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-surface-tab-${t}`}
              onClick={() => {
                props.onChangeTab(t);
              }}
            >
              {t === 'fit' ? 'Fit' : t === 'trim' ? 'Trim' : 'Thicken'}
            </button>
          ))}
        </div>
      </div>
      {props.tab === 'fit' ? (
        <FitPatchTab {...props} />
      ) : props.tab === 'trim' ? (
        <TrimSurfaceTab {...props} />
      ) : (
        <ThickenSurfaceTab {...props} />
      )}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-surface-open-parts"
          onClick={props.onOpenInParts}
        >
          Open in Parts
        </button>
      </div>
    </section>
  );
}
