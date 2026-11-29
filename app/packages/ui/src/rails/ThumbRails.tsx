import type { ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';

export type RailToolItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly active: boolean;
};

export type ThumbRailsProps = {
  readonly upperTools: readonly RailToolItem[];
  readonly lowerTools: readonly RailToolItem[];
  readonly snapEnabled: boolean;
  readonly snapMenuOpen: boolean;
  readonly moreMenuOpen: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly hasClosedProfile: boolean;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleSnapMenu: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleMoreMenu: () => void;
  readonly onExtrudeTap: () => void;
};

function LeftUpperRail(): ReactElement {
  return (
    <nav className="rail rail--left rail--upper" aria-label="Construction tools">
      <button
        type="button"
        className="rb rb--inert"
        disabled
        title="Construct (coming later)"
        data-testid="rail-construct"
      >
        <UiIcon name="construct" size={22} />
        <span>Construct</span>
      </button>
    </nav>
  );
}

type LeftLowerRailProps = Pick<
  ThumbRailsProps,
  | 'snapEnabled'
  | 'snapMenuOpen'
  | 'moreMenuOpen'
  | 'canUndo'
  | 'canRedo'
  | 'onToggleSnapMenu'
  | 'onUndo'
  | 'onRedo'
  | 'onToggleMoreMenu'
>;

function LeftLowerRail({
  snapEnabled,
  snapMenuOpen,
  moreMenuOpen,
  canUndo,
  canRedo,
  onToggleSnapMenu,
  onUndo,
  onRedo,
  onToggleMoreMenu,
}: LeftLowerRailProps): ReactElement {
  return (
    <nav className="rail rail--left rail--lower" aria-label="Sketch actions">
      <button
        type="button"
        className="rb rb--fin rb--inert"
        disabled
        title="Finish sketch (Step 3)"
        data-testid="rail-finish-sketch"
      >
        <UiIcon name="check" size={22} />
        <span>Finish sketch</span>
      </button>
      <button
        type="button"
        className={`rb${snapMenuOpen ? ' rb--active' : ''}`}
        aria-expanded={snapMenuOpen}
        onClick={onToggleSnapMenu}
        data-testid="rail-snap"
      >
        <UiIcon name="grid" size={22} />
        <span>Snap</span>
        {snapEnabled ? <i className="rb__dot" data-testid="snap-active-dot" /> : null}
      </button>
      <button
        type="button"
        className="rb"
        disabled={!canUndo}
        onClick={onUndo}
        data-testid="rail-undo"
      >
        <UiIcon name="undo" size={22} />
        <span>Undo</span>
      </button>
      <button
        type="button"
        className="rb"
        disabled={!canRedo}
        onClick={onRedo}
        data-testid="rail-redo"
      >
        <UiIcon name="redo" size={22} />
        <span>Redo</span>
      </button>
      <button
        type="button"
        className={`rb${moreMenuOpen ? ' rb--active' : ''}`}
        aria-expanded={moreMenuOpen}
        onClick={onToggleMoreMenu}
        data-testid="rail-more"
      >
        <UiIcon name="menu" size={22} />
        <span>More</span>
      </button>
    </nav>
  );
}

function LeftThumbRails(props: LeftLowerRailProps): ReactElement {
  return (
    <>
      <LeftUpperRail />
      <LeftLowerRail {...props} />
    </>
  );
}

function RightThumbRails({
  upperTools,
  lowerTools,
  hasClosedProfile,
  onSelectTool,
  onExtrudeTap,
}: Pick<
  ThumbRailsProps,
  'upperTools' | 'lowerTools' | 'hasClosedProfile' | 'onSelectTool' | 'onExtrudeTap'
>): ReactElement {
  const renderToolBtn = (tool: RailToolItem) => (
    <button
      key={tool.id}
      type="button"
      className={`rb${tool.active ? ' rb--active' : ''}`}
      aria-pressed={tool.active}
      onClick={() => {
        onSelectTool(tool.id);
      }}
      data-testid={`rail-tool-${tool.id}`}
    >
      <UiIcon name={tool.icon} size={22} />
      <span>{tool.label}</span>
    </button>
  );

  return (
    <>
      <nav className="rail rail--right rail--upper" aria-label="Primary sketch tools">
        {upperTools.map(renderToolBtn)}
      </nav>
      <nav className="rail rail--right rail--lower" aria-label="Secondary sketch tools">
        {lowerTools.map(renderToolBtn)}
        <button
          type="button"
          className="rb rb--inert"
          disabled
          title="Spline (coming later)"
          data-testid="rail-spline"
        >
          <UiIcon name="spline" size={22} />
          <span>Spline</span>
        </button>
        <button
          type="button"
          className="rb rb--inert"
          disabled
          title="Dimension (Step 2)"
          data-testid="rail-dimension"
        >
          <UiIcon name="dim" size={22} />
          <span>Dimension</span>
        </button>
        <button
          type="button"
          className="rb rb--inert"
          disabled
          title="Constrain (Step 2)"
          data-testid="rail-constrain"
        >
          <UiIcon name="constraint" size={22} />
          <span>Constrain</span>
        </button>
        {hasClosedProfile ? (
          <>
            <div className="rail-sep" />
            <button
              type="button"
              className="rb rb--extrude"
              onClick={onExtrudeTap}
              data-testid="rail-extrude"
            >
              <UiIcon name="extrude" size={22} />
              <span>Extrude</span>
            </button>
          </>
        ) : null}
      </nav>
    </>
  );
}

/** Left and right M1 thumb rails matching design/DESIGN.md §4 and sketch.py. */
export function ThumbRails(props: ThumbRailsProps): ReactElement {
  return (
    <>
      <LeftThumbRails
        snapEnabled={props.snapEnabled}
        snapMenuOpen={props.snapMenuOpen}
        moreMenuOpen={props.moreMenuOpen}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        onToggleSnapMenu={props.onToggleSnapMenu}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
        onToggleMoreMenu={props.onToggleMoreMenu}
      />
      <RightThumbRails
        upperTools={props.upperTools}
        lowerTools={props.lowerTools}
        hasClosedProfile={props.hasClosedProfile}
        onSelectTool={props.onSelectTool}
        onExtrudeTap={props.onExtrudeTap}
      />
    </>
  );
}
