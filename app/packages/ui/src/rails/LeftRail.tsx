import type { ReactElement } from 'react';
import type { UiIconName } from '../components/Icons';
import { RailButton } from './RailButton';

export type RailToolItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly active: boolean;
  readonly shortcut?: string | undefined;
};

export type LeftRailProps = {
  readonly uiMode: 'sketch' | 'part';
  readonly tools: readonly RailToolItem[];
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly canExtrude: boolean;
  readonly extrudeOpen: boolean;
  readonly featuresOpen: boolean;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onExtrudeTap: () => void;
  readonly onToggleFeatures: () => void;
  readonly onConstruct?: (() => void) | undefined;
  readonly constructActive?: boolean | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const SKETCH_RAIL_ORDER: readonly string[] = [
  'sketch.line',
  'sketch.arc',
  'sketch.circle',
  'sketch.rect',
  'dimensions.dimension',
  '3d-view.constrain',
];

const SKETCH_SHORTCUTS: Readonly<Record<string, string>> = {
  'sketch.line': 'L',
  'sketch.arc': 'A',
  'sketch.circle': 'C',
  'sketch.rect': 'R',
  'dimensions.dimension': 'D',
};

const PART_COMING_LATER: readonly {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
}[] = [
  { id: 'revolve', label: 'Revolve', icon: 'revolve' },
  { id: 'fillet', label: 'Fillet', icon: 'fillet' },
  { id: 'chamfer', label: 'Chamfer', icon: 'chamfer' },
  { id: 'hole', label: 'Hole', icon: 'hole' },
  { id: 'shell', label: 'Shell', icon: 'shell' },
  { id: 'boolean', label: 'Boolean', icon: 'boolean' },
  { id: 'pattern', label: 'Pattern', icon: 'pattern' },
];

function ModeSegmentedToggle(props: {
  readonly uiMode: 'sketch' | 'part';
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): ReactElement {
  return (
    <div className="rail-mode" role="group" aria-label="Mode">
      <button
        type="button"
        className={`rail-mode__opt${props.uiMode === 'sketch' ? ' rail-mode__opt--on' : ''}`}
        aria-pressed={props.uiMode === 'sketch'}
        data-tooltip="Sketch mode"
        onClick={() => {
          props.onButtonHint?.(null);
          props.onSelectModeSketch();
        }}
        onPointerEnter={() => {
          props.onButtonHint?.('Sketch mode');
        }}
        onPointerLeave={() => {
          props.onButtonHint?.(null);
        }}
        onPointerDown={() => {
          props.onButtonHint?.('Sketch mode');
        }}
        onPointerUp={() => {
          props.onButtonHint?.(null);
        }}
        data-testid="mode-sketch"
      >
        Sketch
      </button>
      <button
        type="button"
        className={`rail-mode__opt${props.uiMode === 'part' ? ' rail-mode__opt--on' : ''}`}
        aria-pressed={props.uiMode === 'part'}
        data-tooltip="Part mode"
        onClick={() => {
          props.onButtonHint?.(null);
          props.onSelectModePart();
        }}
        onPointerEnter={() => {
          props.onButtonHint?.('Part mode');
        }}
        onPointerLeave={() => {
          props.onButtonHint?.(null);
        }}
        onPointerDown={() => {
          props.onButtonHint?.('Part mode');
        }}
        onPointerUp={() => {
          props.onButtonHint?.(null);
        }}
        data-testid="mode-part"
      >
        Part
      </button>
    </div>
  );
}

function SketchModeTools(props: LeftRailProps): ReactElement {
  const ordered = SKETCH_RAIL_ORDER.map((id) => props.tools.find((t) => t.id === id)).filter(
    (t): t is RailToolItem => t !== undefined,
  );
  const showConsTooltip = props.constraintIconsForcedOn
    ? 'Constraints always show in Constrain'
    : props.constraintIconsVisible
      ? 'Hide constraints'
      : 'Show constraints';

  return (
    <>
      {ordered.map((tool) => {
        const displayLabel = tool.label === 'Rect' ? 'Rectangle' : tool.label;
        const shortcut = tool.shortcut ?? SKETCH_SHORTCUTS[tool.id];
        const tooltip = shortcut ? `${displayLabel} (${shortcut})` : displayLabel;
        return (
          <RailButton
            key={tool.id}
            testId={`rail-tool-${tool.id}`}
            icon={tool.icon}
            label={displayLabel}
            tooltip={tooltip}
            active={tool.active}
            ariaPressed={tool.active}
            onClick={() => {
              props.onSelectTool(tool.id);
            }}
            onButtonHint={props.onButtonHint}
          />
        );
      })}
      <RailButton
        testId="rail-construct"
        icon="construct"
        label="Construct"
        tooltip={props.onConstruct ? 'Construction geometry (K)' : 'Construct: coming later'}
        active={props.constructActive}
        ariaPressed={props.constructActive}
        disabled={!props.onConstruct}
        onClick={props.onConstruct}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-show-constraints"
        icon="glyph"
        label="Show cons."
        tooltip={showConsTooltip}
        active={props.constraintIconsVisible}
        ariaPressed={props.constraintIconsVisible}
        onClick={props.onToggleConstraintIcons}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

function PartModeTools(props: LeftRailProps): ReactElement {
  const extrudeTip = props.canExtrude ? 'Extrude (E)' : 'Extrude: draw a sketch first';
  return (
    <>
      <RailButton
        testId="rail-part-extrude"
        icon="extrude"
        label="Extrude"
        tooltip={extrudeTip}
        active={props.extrudeOpen}
        ariaPressed={props.extrudeOpen}
        disabled={!props.canExtrude}
        onClick={props.onExtrudeTap}
        onButtonHint={props.onButtonHint}
      />
      {PART_COMING_LATER.map((item) => (
        <RailButton
          key={item.id}
          testId={`rail-part-${item.id}`}
          icon={item.icon}
          label={item.label}
          tooltip={`${item.label}: coming later`}
          disabled
          onButtonHint={props.onButtonHint}
        />
      ))}
    </>
  );
}

/** Main UI v2 left rail: Sketch/Part toggle, mode tools, and Features button. */
export function LeftRail(props: LeftRailProps): ReactElement {
  return (
    <nav className="rail rail--left" aria-label="Mode and creation tools">
      <ModeSegmentedToggle
        uiMode={props.uiMode}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModePart={props.onSelectModePart}
        onButtonHint={props.onButtonHint}
      />
      {props.uiMode === 'sketch' ? <SketchModeTools {...props} /> : <PartModeTools {...props} />}
      <div className="rail-spacer" />
      <div className="rail-sep" />
      <RailButton
        testId="rail-features"
        icon="features"
        label="Features"
        tooltip="Features"
        active={props.featuresOpen}
        ariaExpanded={props.featuresOpen}
        onClick={props.onToggleFeatures}
        onButtonHint={props.onButtonHint}
      />
    </nav>
  );
}
