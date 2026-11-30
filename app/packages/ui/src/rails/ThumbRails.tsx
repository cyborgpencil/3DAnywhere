import type { ReactElement, ReactNode } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import { ClosedProfileExtrudeButton, SketchLeftRail, SketchRightRail } from './SketchRails';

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
  readonly hasActiveSketch?: boolean | undefined;
  readonly onSelectTool: (toolId: string) => void;
  readonly onFinishSketch?: (() => void) | undefined;
  readonly onOpenNewSketch?: (() => void) | undefined;
  readonly newSketchOpen?: boolean | undefined;
  readonly onToggleSnapMenu: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleMoreMenu: () => void;
  readonly onExtrudeTap: () => void;
  readonly selectionFilters?: ReactNode | undefined;
  /** Show constraints toggle on the sketch rail (DESIGN.md §4, confirmed 2026-11-29). */
  readonly constraintIconsVisible?: boolean | undefined;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly onToggleConstraintIcons?: (() => void) | undefined;
  /** True when the sketch has any geometry Extrude can use: closed profiles or open chains (DESIGN.md §8). */
  readonly hasExtrudableGeometry?: boolean | undefined;
  readonly appMode?: 'sketch' | '3d-view' | 'model' | undefined;
  readonly onSelectModeSketch?: (() => void) | undefined;
  readonly onSelectModeModel?: (() => void) | undefined;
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
  | 'hasActiveSketch'
  | 'onFinishSketch'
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
  hasActiveSketch,
  onFinishSketch,
}: LeftLowerRailProps): ReactElement {
  return (
    <nav className="rail rail--left rail--lower" aria-label="Sketch actions">
      <button
        type="button"
        className={`rb rb--fin${hasActiveSketch === false ? ' rb--inert' : ''}`}
        disabled={hasActiveSketch === false}
        title="Finish sketch"
        onClick={onFinishSketch}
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

function NoSketchRightRail(props: {
  readonly newSketchOpen?: boolean | undefined;
  readonly onOpenNewSketch?: (() => void) | undefined;
  readonly onExtrudeTap?: (() => void) | undefined;
  readonly selectionFilters?: ReactNode | undefined;
}): ReactElement {
  return (
    <nav className="rail rail--right rail--upper" aria-label="Model tools">
      <button
        type="button"
        className={`rb${props.newSketchOpen ? ' rb--active' : ''}`}
        onClick={props.onOpenNewSketch}
        data-testid="rail-new-sketch"
      >
        <UiIcon name="rect" size={22} />
        <span>New sketch</span>
      </button>
      <button
        type="button"
        className="rb rb--inert"
        disabled
        title="Add plane (later)"
        data-testid="rail-plane"
      >
        <UiIcon name="layers" size={22} />
        <span>Plane</span>
      </button>
      <button
        type="button"
        className="rb rb--inert"
        disabled
        title="Axis (coming later)"
        data-testid="rail-axis"
      >
        <UiIcon name="line" size={22} />
        <span>Axis</span>
      </button>
      <button
        type="button"
        className="rb"
        title="Extrude"
        data-testid="rail-extrude"
        onClick={props.onExtrudeTap}
      >
        <UiIcon name="extrude" size={22} />
        <span>Extrude</span>
      </button>
      <button
        type="button"
        className="rb rb--inert"
        disabled
        title="Measure (coming later)"
        data-testid="rail-measure"
      >
        <UiIcon name="dim" size={22} />
        <span>Measure</span>
      </button>
      <button
        type="button"
        className="rb rb--inert"
        disabled
        title="Move (coming later)"
        data-testid="rail-move"
      >
        <UiIcon name="hand" size={22} />
        <span>Move</span>
      </button>
      {props.selectionFilters}
    </nav>
  );
}

function RightThumbRails({
  upperTools,
  lowerTools,
  hasClosedProfile,
  hasActiveSketch,
  onSelectTool,
  onExtrudeTap,
  onOpenNewSketch,
  newSketchOpen,
  selectionFilters,
}: Pick<
  ThumbRailsProps,
  | 'upperTools'
  | 'lowerTools'
  | 'hasClosedProfile'
  | 'hasActiveSketch'
  | 'onSelectTool'
  | 'onExtrudeTap'
  | 'onOpenNewSketch'
  | 'newSketchOpen'
  | 'selectionFilters'
>): ReactElement {
  if (hasActiveSketch === false) {
    return (
      <NoSketchRightRail
        newSketchOpen={newSketchOpen}
        onOpenNewSketch={onOpenNewSketch}
        onExtrudeTap={onExtrudeTap}
        selectionFilters={selectionFilters}
      />
    );
  }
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

  const lowerBeforeSpline = lowerTools.filter(
    (t) => t.id === 'sketch.node' || t.id === 'sketch.arc',
  );
  const lowerAfterSpline = lowerTools.filter(
    (t) => t.id !== 'sketch.node' && t.id !== 'sketch.arc',
  );

  return (
    <>
      <nav className="rail rail--right rail--upper" aria-label="Primary sketch tools">
        {upperTools.map(renderToolBtn)}
      </nav>
      <nav className="rail rail--right rail--lower" aria-label="Secondary sketch tools">
        {lowerBeforeSpline.map(renderToolBtn)}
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
        {lowerAfterSpline.map(renderToolBtn)}
        {hasClosedProfile ? <ClosedProfileExtrudeButton onExtrudeTap={onExtrudeTap} /> : null}
      </nav>
    </>
  );
}

/** Left and right thumb rails: main UI v2 side rails while a sketch is open (DESIGN.md §4); the no-sketch rails are unchanged. */
export function ThumbRails(props: ThumbRailsProps): ReactElement {
  if (props.hasActiveSketch !== false) {
    return (
      <>
        <SketchLeftRail {...props} />
        <SketchRightRail {...props} />
      </>
    );
  }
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
        hasActiveSketch={props.hasActiveSketch}
        onFinishSketch={props.onFinishSketch}
      />
      <RightThumbRails
        upperTools={props.upperTools}
        lowerTools={props.lowerTools}
        hasClosedProfile={props.hasClosedProfile}
        hasActiveSketch={props.hasActiveSketch}
        onSelectTool={props.onSelectTool}
        onExtrudeTap={props.onExtrudeTap}
        onOpenNewSketch={props.onOpenNewSketch}
        selectionFilters={props.selectionFilters}
        newSketchOpen={props.newSketchOpen}
      />
    </>
  );
}
