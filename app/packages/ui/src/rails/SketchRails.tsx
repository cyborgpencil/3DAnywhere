import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import type { RailToolItem, ThumbRailsProps } from './ThumbRails';

/** Sketch-mode left rail order (main UI v2): Line, Arc, Circle, Rectangle, Dimension, Constrain. */
const SKETCH_RAIL_ORDER: readonly string[] = [
  'sketch.line',
  'sketch.arc',
  'sketch.circle',
  'sketch.rect',
  'dimensions.dimension',
  '3d-view.constrain',
];

function ToolButton(props: {
  readonly tool: RailToolItem;
  readonly onSelectTool: (toolId: string) => void;
}): ReactElement {
  const { tool } = props;
  return (
    <button
      type="button"
      className={`rb${tool.active ? ' rb--active' : ''}`}
      aria-pressed={tool.active}
      onClick={() => {
        props.onSelectTool(tool.id);
      }}
      data-testid={`rail-tool-${tool.id}`}
    >
      <UiIcon name={tool.icon} size={22} />
      <span>{tool.label}</span>
    </button>
  );
}

function ModeToggle(
  props: Pick<ThumbRailsProps, 'appMode' | 'onSelectModeSketch' | 'onSelectModeModel'>,
): ReactElement {
  const sketchOn = props.appMode === undefined || props.appMode === 'sketch';
  return (
    <div className="rail-mode" role="radiogroup" aria-label="Mode">
      <button
        type="button"
        role="radio"
        aria-checked={sketchOn}
        className={`rail-mode__opt${sketchOn ? ' rail-mode__opt--on' : ''}`}
        onClick={props.onSelectModeSketch}
        data-testid="rail-mode-sketch"
      >
        Sketch
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={!sketchOn}
        className={`rail-mode__opt${!sketchOn ? ' rail-mode__opt--on' : ''}`}
        onClick={props.onSelectModeModel}
        disabled={props.onSelectModeModel === undefined}
        data-testid="rail-mode-part"
      >
        Part
      </button>
    </div>
  );
}

/** Main UI v2 sketch-mode left rail: mode toggle, the six sketch tools, Construct, Show constraints. */
export function SketchLeftRail(props: ThumbRailsProps): ReactElement {
  const all = [...props.upperTools, ...props.lowerTools];
  const ordered = SKETCH_RAIL_ORDER.map((id) => all.find((t) => t.id === id)).filter(
    (t): t is RailToolItem => t !== undefined,
  );
  const shown = props.constraintIconsVisible !== false;
  const forced = props.constraintIconsForcedOn === true;
  return (
    <nav className="rail rail--left rail--full" aria-label="Sketch tools">
      <ModeToggle
        appMode={props.appMode}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModeModel={props.onSelectModeModel}
      />
      {ordered.map((tool) => (
        <ToolButton key={tool.id} tool={tool} onSelectTool={props.onSelectTool} />
      ))}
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
      <button
        type="button"
        className={`rb${shown ? ' rb--active' : ''}`}
        aria-pressed={shown}
        aria-label="Show constraints"
        title={
          forced
            ? 'Constraints always show while Constrain is active'
            : shown
              ? 'Hide constraint glyphs'
              : 'Show constraint glyphs'
        }
        onClick={props.onToggleConstraintIcons}
        data-testid="rail-show-constraints"
      >
        <UiIcon name="constraint" size={22} />
        <span>Show cons.</span>
      </button>
    </nav>
  );
}

/** Main UI v2 sketch-mode right rail: Node, Spline (later), Snap, Finish sketch, Extrude; Undo, Redo, More low. */
export function SketchRightRail(props: ThumbRailsProps): ReactElement {
  const all = [...props.upperTools, ...props.lowerTools];
  const others = all.filter((t) => !SKETCH_RAIL_ORDER.includes(t.id));
  const extrudable = props.hasExtrudableGeometry ?? props.hasClosedProfile;
  return (
    <nav className="rail rail--right rail--full" aria-label="Sketch actions">
      {others.map((tool) => (
        <ToolButton key={tool.id} tool={tool} onSelectTool={props.onSelectTool} />
      ))}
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
        className={`rb${props.snapMenuOpen ? ' rb--active' : ''}`}
        aria-expanded={props.snapMenuOpen}
        onClick={props.onToggleSnapMenu}
        data-testid="rail-snap"
      >
        <UiIcon name="grid" size={22} />
        <span>Snap</span>
        {props.snapEnabled ? <i className="rb__dot" data-testid="snap-active-dot" /> : null}
      </button>
      <button
        type="button"
        className="rb rb--fin"
        title="Finish sketch"
        onClick={props.onFinishSketch}
        data-testid="rail-finish-sketch"
      >
        <UiIcon name="check" size={22} />
        <span>Finish sketch</span>
      </button>
      {extrudable ? <ClosedProfileExtrudeButton onExtrudeTap={props.onExtrudeTap} /> : null}
      <div className="rail-spacer" />
      <div className="rail-sep" />
      <button
        type="button"
        className="rb"
        disabled={!props.canUndo}
        onClick={props.onUndo}
        data-testid="rail-undo"
      >
        <UiIcon name="undo" size={22} />
        <span>Undo</span>
      </button>
      <button
        type="button"
        className="rb"
        disabled={!props.canRedo}
        onClick={props.onRedo}
        data-testid="rail-redo"
      >
        <UiIcon name="redo" size={22} />
        <span>Redo</span>
      </button>
      <button
        type="button"
        className={`rb${props.moreMenuOpen ? ' rb--active' : ''}`}
        aria-expanded={props.moreMenuOpen}
        onClick={props.onToggleMoreMenu}
        data-testid="rail-more"
      >
        <UiIcon name="menu" size={22} />
        <span>More</span>
      </button>
    </nav>
  );
}

export function ClosedProfileExtrudeButton(props: {
  readonly onExtrudeTap: () => void;
}): ReactElement {
  return (
    <>
      <div className="rail-sep" />
      <button
        type="button"
        className="rb rb--extrude"
        onClick={props.onExtrudeTap}
        data-testid="rail-extrude"
      >
        <UiIcon name="extrude" size={22} />
        <span>Extrude</span>
      </button>
    </>
  );
}
