import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { ViewToolsStrip, type ViewToolsProps } from './ViewToolsStrip';

export type TopRailProps = {
  readonly projectName: string;
  readonly sketchName: string;
  readonly activeToolLabel: string | null;
  readonly viewLabel: string;
  readonly viewMode: 'sketch' | '3d-view';
  readonly modeOpen: boolean;
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly showSketchDimensions?: boolean | undefined;
  readonly inputStatusLabel: string;
  readonly onToggleConstraintIcons: () => void;
  readonly onToggleShowSketchDimensions?: (() => void) | undefined;
  readonly onToggleModeMenu: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onSelectMode3dView: () => void;
  readonly onSelectModeModel?: (() => void) | undefined;
  readonly appMode?: 'sketch' | '3d-view' | 'model' | undefined;
  readonly onStripTap?: (() => void) | undefined;
  readonly onToggleOutliner?: (() => void) | undefined;
  readonly outlinerOpen?: boolean | undefined;
  readonly onProjectNameTap?: (() => void) | undefined;
  readonly viewTools?: ViewToolsProps | undefined;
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
      <button
        type="button"
        role="menuitem"
        className="mode-menu__item"
        disabled
        title="Assembly (later)"
        data-testid="mode-option-assembly"
      >
        <UiIcon name="layers" size={14} />
        <span>Assembly</span>
        <span className="mode-menu__sub">Later</span>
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

function DimensionTogglePill({
  visible,
  onToggle,
}: {
  readonly visible: boolean;
  readonly onToggle?: (() => void) | undefined;
}): ReactElement {
  const title = visible
    ? 'Hide sketch dimensions outside sketch editing'
    : 'Show sketch dimensions outside sketch editing';
  return (
    <button
      type="button"
      className={`top-pill top-pill--icon${visible ? ' top-pill--on' : ''}`}
      aria-label="Toggle sketch dimensions"
      aria-pressed={visible}
      title={title}
      onClick={onToggle}
      data-testid="top-rail-sketch-dimensions"
    >
      <UiIcon name="dim" size={13} />
    </button>
  );
}

function InputStatusChips(props: { readonly inputStatusLabel: string }): ReactElement {
  return (
    <>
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
        title={props.inputStatusLabel}
        aria-label={props.inputStatusLabel}
        data-testid="input-chip-hand"
      >
        <UiIcon name="hand" size={12} />
      </span>
    </>
  );
}

function TopRailRightControls({
  viewLabel,
  viewMode,
  appMode,
  modeOpen,
  constraintIconsVisible,
  constraintIconsForcedOn,
  showSketchDimensions,
  inputStatusLabel,
  onToggleConstraintIcons,
  onToggleShowSketchDimensions,
  onToggleModeMenu,
  onToggleOutliner,
  outlinerOpen,
  viewTools,
}: Pick<
  TopRailProps,
  | 'viewLabel'
  | 'viewMode'
  | 'appMode'
  | 'modeOpen'
  | 'constraintIconsVisible'
  | 'constraintIconsForcedOn'
  | 'showSketchDimensions'
  | 'inputStatusLabel'
  | 'onToggleConstraintIcons'
  | 'onToggleShowSketchDimensions'
  | 'onToggleModeMenu'
  | 'onToggleOutliner'
  | 'outlinerOpen'
  | 'viewTools'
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
      <DimensionTogglePill
        visible={showSketchDimensions ?? false}
        onToggle={onToggleShowSketchDimensions}
      />
      {viewTools ? <ViewToolsStrip {...viewTools} /> : null}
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
      <InputStatusChips inputStatusLabel={inputStatusLabel} />
    </div>
  );
}

/** Slim 40 px tappable top rail matching design/DESIGN.md §8 and chrome.py. */

function TopRailBreadcrumb(props: {
  readonly projectName: string;
  readonly sketchName: string;
  readonly activeToolLabel: string | null;
  readonly onProjectNameTap?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="top-rail__crumb" data-testid="top-rail-breadcrumb">
      <button
        type="button"
        className="top-rail__project"
        data-testid="top-rail-project-name"
        onClick={props.onProjectNameTap}
      >
        {props.projectName}
      </button>
      {' › '}
      {props.activeToolLabel ? (
        <>
          {props.sketchName}
          {' › '}
          <strong>{props.activeToolLabel}</strong>
        </>
      ) : (
        <strong>{props.sketchName}</strong>
      )}
    </div>
  );
}

export function TopRail({
  projectName,
  sketchName,
  activeToolLabel,
  viewLabel,
  viewMode,
  modeOpen,
  constraintIconsVisible,
  constraintIconsForcedOn,
  showSketchDimensions,
  inputStatusLabel,
  onToggleConstraintIcons,
  onToggleShowSketchDimensions,
  onToggleModeMenu,
  onSelectModeSketch,
  onSelectMode3dView,
  onSelectModeModel,
  appMode,
  onStripTap,
  onToggleOutliner,
  outlinerOpen,
  onProjectNameTap,
  viewTools,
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
        <TopRailBreadcrumb
          projectName={projectName}
          sketchName={sketchName}
          activeToolLabel={activeToolLabel}
          onProjectNameTap={onProjectNameTap}
        />
        <TopRailRightControls
          viewLabel={viewLabel}
          viewMode={viewMode}
          modeOpen={modeOpen}
          constraintIconsVisible={constraintIconsVisible}
          constraintIconsForcedOn={constraintIconsForcedOn}
          showSketchDimensions={showSketchDimensions}
          inputStatusLabel={inputStatusLabel}
          onToggleConstraintIcons={onToggleConstraintIcons}
          onToggleShowSketchDimensions={onToggleShowSketchDimensions}
          onToggleModeMenu={onToggleModeMenu}
          onToggleOutliner={onToggleOutliner}
          outlinerOpen={outlinerOpen}
          appMode={appMode}
          viewTools={viewTools}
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
