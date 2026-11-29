import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';

export type TopRailProps = {
  readonly projectName: string;
  readonly sketchName: string;
  readonly activeToolLabel: string | null;
  readonly viewLabel: string;
  readonly modeOpen: boolean;
  readonly inputStatusLabel: string;
  readonly onToggleModeMenu: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onStripTap?: (() => void) | undefined;
};

function ModeMenuDropdown({
  onSelectModeSketch,
}: {
  readonly onSelectModeSketch: () => void;
}): ReactElement {
  return (
    <div className="mode-menu" role="menu" aria-label="App modes" data-testid="mode-menu">
      <button
        type="button"
        role="menuitemradio"
        aria-checked="true"
        className="mode-menu__item mode-menu__item--active"
        onClick={onSelectModeSketch}
        data-testid="mode-option-sketch"
      >
        <UiIcon name="line" size={14} />
        <span>Sketch</span>
        <span className="mode-menu__sub">active</span>
      </button>
      <button type="button" role="menuitem" className="mode-menu__item" disabled>
        <UiIcon name="eye" size={14} />
        <span>3D view</span>
        <span className="mode-menu__sub">Step 3</span>
      </button>
      <button type="button" role="menuitem" className="mode-menu__item" disabled>
        <UiIcon name="extrude" size={14} />
        <span>Model</span>
        <span className="mode-menu__sub">Step 4</span>
      </button>
      <button type="button" role="menuitem" className="mode-menu__item" disabled>
        <UiIcon name="layers" size={14} />
        <span>Assembly</span>
        <span className="mode-menu__sub">Step 5</span>
      </button>
    </div>
  );
}

function TopRailRightControls({
  viewLabel,
  modeOpen,
  inputStatusLabel,
  onToggleModeMenu,
}: Pick<
  TopRailProps,
  'viewLabel' | 'modeOpen' | 'inputStatusLabel' | 'onToggleModeMenu'
>): ReactElement {
  return (
    <div className="top-rail__right">
      <button
        type="button"
        className="top-pill top-pill--icon top-pill--inert"
        aria-label="Outliner (coming in Step 5)"
        title="Outliner (Step 5)"
        disabled
        data-testid="top-rail-outliner"
      >
        <UiIcon name="layers" size={13} />
      </button>
      <button
        type="button"
        className="top-pill top-pill--icon top-pill--on top-pill--inert"
        aria-label="Constraint icons toggle (coming in Step 2)"
        title="Constraint icons (Step 2)"
        disabled
        data-testid="top-rail-constraints"
      >
        <UiIcon name="constraint" size={13} />
      </button>
      <span className="top-pill" data-testid="view-status">
        <UiIcon name="eye" size={12} />
        <span>View: {viewLabel}</span>
      </span>
      <button
        type="button"
        className={`top-pill top-pill--mode${modeOpen ? ' top-pill--mode-open' : ''}`}
        aria-expanded={modeOpen}
        aria-haspopup="menu"
        onClick={onToggleModeMenu}
        data-testid="mode-menu-button"
      >
        <span>SKETCH</span>
        <span className="top-pill__chev">▾</span>
      </button>
      <span
        className="top-pill top-pill--icon"
        title="S Pen draws with hover preview and palm rejection"
        aria-label="S Pen draws"
        data-testid="input-chip-pen"
      >
        <UiIcon name="pen" size={12} />
      </span>
      <span
        className="top-pill top-pill--icon"
        title={inputStatusLabel}
        aria-label={inputStatusLabel}
        data-testid="input-chip-hand"
      >
        <UiIcon name="hand" size={12} />
      </span>
    </div>
  );
}

/** Slim 40 px tappable top rail matching design/DESIGN.md §8 and chrome.py. */
export function TopRail({
  projectName,
  sketchName,
  activeToolLabel,
  viewLabel,
  modeOpen,
  inputStatusLabel,
  onToggleModeMenu,
  onSelectModeSketch,
  onStripTap,
}: TopRailProps): ReactElement {
  return (
    <>
      <header
        className="top-rail"
        data-testid="top-rail"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onStripTap?.();
          }
        }}
      >
        <div className="top-rail__crumb" data-testid="top-rail-breadcrumb">
          <strong>{projectName}</strong>
          {' › '}
          {activeToolLabel ? (
            <>
              {sketchName}
              {' › '}
              <strong>{activeToolLabel}</strong>
            </>
          ) : (
            <strong>{sketchName}</strong>
          )}
        </div>
        <TopRailRightControls
          viewLabel={viewLabel}
          modeOpen={modeOpen}
          inputStatusLabel={inputStatusLabel}
          onToggleModeMenu={onToggleModeMenu}
        />
      </header>
      {modeOpen ? <ModeMenuDropdown onSelectModeSketch={onSelectModeSketch} /> : null}
    </>
  );
}
