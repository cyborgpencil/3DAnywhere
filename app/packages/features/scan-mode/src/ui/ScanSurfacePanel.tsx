import type { ReactElement } from 'react';
import type { ScanSurfaceChromeProps, ScanSurfaceTab } from '../scanSurfaceTypes';
import { ScanAutoSurfaceTab } from './ScanAutoSurfaceTab';
import { ScanQuadSurfaceTab } from './ScanQuadSurfaceTab';
import { ScanSurfaceOpsTab } from './ScanSurfaceOpsTab';
import { FitPatchTab, ThickenSurfaceTab, TrimSurfaceTab } from './ScanSurfaceTabs';
import './scanPanels.css';

const SURFACE_TABS: readonly { readonly id: ScanSurfaceTab; readonly label: string }[] = [
  { id: 'fit', label: 'Fit' },
  { id: 'trim', label: 'Trim' },
  { id: 'thicken', label: 'Thk' },
  { id: 'quad', label: 'Quad' },
  { id: 'auto', label: 'Auto' },
  { id: 'ops', label: 'Ops' },
];

/** Lazy Scan Mode F4.2–F4.6 / F5.2 panel for fit, trim, thicken, quad, auto, and fill/extend/blend. */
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
        <span className="scan-panel__sub">Patch · Quad · Auto · Ops</span>
      </div>
      <div className="scan-panel__row">
        <div className="scan-panel__seg" style={{ width: '100%', justifyContent: 'space-between' }}>
          {SURFACE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`scan-panel__segbtn${props.tab === t.id ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-surface-tab-${t.id}`}
              style={{ flex: 1, padding: '4px 4px' }}
              onClick={() => {
                props.onChangeTab(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {props.tab === 'fit' ? (
        <FitPatchTab {...props} />
      ) : props.tab === 'trim' ? (
        <TrimSurfaceTab {...props} />
      ) : props.tab === 'thicken' ? (
        <ThickenSurfaceTab {...props} />
      ) : props.tab === 'quad' && props.p1 ? (
        <ScanQuadSurfaceTab
          p1={props.p1}
          activeScanHasMesh={props.activeScanHasMesh}
          busy={props.busy}
        />
      ) : props.tab === 'auto' && props.p1 ? (
        <ScanAutoSurfaceTab
          p1={props.p1}
          activeScanHasMesh={props.activeScanHasMesh}
          selectionCount={props.selectionCount}
          busy={props.busy}
        />
      ) : props.tab === 'ops' && props.p1 ? (
        <ScanSurfaceOpsTab
          p1={props.p1}
          surfaceChoices={props.surfaceChoices}
          sketch3dChoices={props.sketch3dChoices}
          selectedSurfaceId={props.selectedSurfaceId}
          busy={props.busy}
        />
      ) : null}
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
