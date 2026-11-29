import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';

export type TopRailProps = {
  readonly projectName: string;
  readonly sketchName: string;
  readonly activeToolLabel: string | null;
  readonly viewLabel: string;
  readonly viewMode: 'sketch' | '3d-view';
  readonly modeOpen: boolean;
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly inputStatusLabel: string;
  readonly onToggleConstraintIcons: () => void;
  readonly onToggleModeMenu: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onSelectMode3dView: () => void;
  readonly onSelectModeModel?: (() => void) | undefined;
  readonly appMode?: 'sketch' | '3d-view' | 'model' | undefined;
  readonly onStripTap?: (() => void) | undefined;
  readonly onToggleOutliner?: (() => void) | undefined;
  readonly outlinerOpen?: boolean | undefined;
  readonly onProjectNameTap?: (() => void) | undefined;
};

function ModeMenuDropdown({
  viewMode,
  appMode,
  onSelectModeSketch,
  onSelectMode3dView,
  onSelectModeModel,
}: {
  readonly viewMode: 'sketch' | '3d-view';
  readonly appMode?: 'sketch' | '3d-view' | 'model' | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectMode3dView: () => void;
  readonly onSelectModeModel?: (() => void) | undefined;
}): ReactElement {
  const sketchActive = viewMode === 'sketch';
  const modelActive = !sketchActive && appMode === 'model';
  const view3dActive = !sketchActive && !modelActive;
  return (
    <div className="mode-menu" role="menu" aria-label="App modes" data-testid="mode-menu">
      <button
        type="button"
        role="menuitemradio"
        aria-checked={sketchActive}
        className={`mode-menu__item${sketchActive ? ' mode-menu__item--active' : ''}`}
        onClick={onSelectModeSketch}
        data-testid="mode-option-sketch"
      >
        <UiIcon name="line" size={14} />
        <span>Sketch</span>
        <span className="mode-menu__sub">{sketchActive ? 'active' : 'look at plane'}</span>
      </button>
      <button
        type="button"
        role="menuitemradio"
        className={`mode-menu__item${view3dActive ? ' mode-menu__item--active' : ''}`}
        onClick={onSelectMode3dView}
        data-testid="mode-option-3d-view"
        aria-checked={view3dActive}
      >
        <UiIcon name="eye" size={14} />
        <span>3D view</span>
        <span className="mode-menu__sub">
          {sketchActive ? 'orbit / iso' : view3dActive ? 'active' : 'orbit / iso'}
        </span>
      </button>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={modelActive}
        className={`mode-menu__item${modelActive ? ' mode-menu__item--active' : ''}`}
        onClick={onSelectModeModel}
        data-testid="mode-option-model"
      >
        <UiIcon name="extrude" size={14} />
        <span>Model</span>
        <span className="mode-menu__sub">{modelActive ? 'active' : '3D + select'}</span>
      </button>
      <button type="button" role="menuitem" className="mode-menu__item" disabled>
        <UiIcon name="layers" size={14} />
        <span>Assembly</span>
        <span className="mode-menu__sub">Step 5</span>
      </button>
    </div>
  );
}

function ConstraintTogglePill({
  visible,
  forcedOn,
  onToggle,
}: {
  readonly visible: boolean;
  readonly forcedOn?: boolean | undefined;
  readonly onToggle: () => void;
}): ReactElement {
  const title = forcedOn
    ? 'Constraint icons (always shown while Constrain is active)'
    : visible
      ? 'Hide constraint icons'
      : 'Show constraint icons';
  return (
    <button
      type="button"
      className={`top-pill top-pill--icon${visible ? ' top-pill--on' : ''}`}
      aria-label="Toggle constraint icons"
      aria-pressed={visible}
      title={title}
      onClick={onToggle}
      data-testid="top-rail-constraints"
    >
      <UiIcon name="constraint" size={13} />
    </button>
  );
}

function TopRailRightControls({
  viewLabel,
  viewMode,
  appMode,
  modeOpen,
  constraintIconsVisible,
  constraintIconsForcedOn,
  inputStatusLabel,
  onToggleConstraintIcons,
  onToggleModeMenu,
  onToggleOutliner,
  outlinerOpen,
}: Pick<
  TopRailProps,
  | 'viewLabel'
  | 'viewMode'
  | 'appMode'
  | 'modeOpen'
  | 'constraintIconsVisible'
  | 'constraintIconsForcedOn'
  | 'inputStatusLabel'
  | 'onToggleConstraintIcons'
  | 'onToggleModeMenu'
  | 'onToggleOutliner'
  | 'outlinerOpen'
>): ReactElement {
  return (
    <div className="top-rail__right">
      <button
        type="button"
        className={`top-pill top-pill--icon${outlinerOpen ? ' is-on' : ''}`}
        aria-label="Outliner"
        aria-pressed={outlinerOpen ?? false}
        title="Outliner"
        onClick={onToggleOutliner}
        data-testid="top-rail-outliner"
      >
        <UiIcon name="layers" size={13} />
      </button>
      <ConstraintTogglePill
        visible={constraintIconsVisible}
        forcedOn={constraintIconsForcedOn}
        onToggle={onToggleConstraintIcons}
      />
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
        <span>{viewMode === 'sketch' ? 'SKETCH' : appMode === 'model' ? 'MODEL' : '3D VIEW'}</span>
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
  viewMode,
  modeOpen,
  constraintIconsVisible,
  constraintIconsForcedOn,
  inputStatusLabel,
  onToggleConstraintIcons,
  onToggleModeMenu,
  onSelectModeSketch,
  onSelectMode3dView,
  onSelectModeModel,
  appMode,
  onStripTap,
  onToggleOutliner,
  outlinerOpen,
  onProjectNameTap,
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
          <button
            type="button"
            className="top-rail__project"
            data-testid="top-rail-project-name"
            onClick={onProjectNameTap}
          >
            {projectName}
          </button>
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
          viewMode={viewMode}
          modeOpen={modeOpen}
          constraintIconsVisible={constraintIconsVisible}
          constraintIconsForcedOn={constraintIconsForcedOn}
          inputStatusLabel={inputStatusLabel}
          onToggleConstraintIcons={onToggleConstraintIcons}
          onToggleModeMenu={onToggleModeMenu}
          onToggleOutliner={onToggleOutliner}
          outlinerOpen={outlinerOpen}
          appMode={appMode}
        />
      </header>
      {modeOpen ? (
        <ModeMenuDropdown
          viewMode={viewMode}
          appMode={appMode}
          onSelectModeSketch={onSelectModeSketch}
          onSelectMode3dView={onSelectMode3dView}
          onSelectModeModel={onSelectModeModel}
        />
      ) : null}
    </>
  );
}
