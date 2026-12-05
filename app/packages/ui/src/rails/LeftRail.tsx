import type { ReactElement } from 'react';
import type { UiIconName } from '../components/Icons';
import { ModeDropdown } from './ModeDropdown';
import { ModifyFlyout } from './ModifyFlyout';
import { RailButton } from './RailButton';

export type RailToolItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly active: boolean;
  readonly shortcut?: string | undefined;
};

export type LeftRailPartAction = {
  readonly label: string;
  readonly icon: UiIconName;
  readonly shortcut: string;
  readonly disabledReason: string;
  readonly enabled: boolean;
  readonly active: boolean;
  readonly onTap: () => void;
};

export type LeftRailProps = {
  readonly uiMode: 'sketch' | 'part';
  readonly tools: readonly RailToolItem[];
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly canExtrude: boolean;
  readonly extrudeOpen: boolean;
  readonly canRevolve?: boolean | undefined;
  readonly revolveOpen?: boolean | undefined;
  readonly booleanAction?: LeftRailPartAction | undefined;
  readonly canSplit?: boolean | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly canHole?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly canFillet?: boolean | undefined;
  readonly filletMode?: 'fillet' | 'chamfer' | null | undefined;
  readonly featuresOpen: boolean;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onExtrudeTap: () => void;
  readonly onRevolveTap?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly onToggleFeatures: () => void;
  readonly onConstruct?: (() => void) | undefined;
  readonly constructActive?: boolean | undefined;
  readonly projectOpen?: boolean | undefined;
  readonly onOpenProject?: (() => void) | undefined;
  readonly offsetOpen?: boolean | undefined;
  readonly onOpenOffset?: (() => void) | undefined;
  readonly hatchOpen?: boolean | undefined;
  readonly onOpenHatch?: (() => void) | undefined;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly onOpenStrokeOutline?: (() => void) | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly onOpenCombineRegions?: (() => void) | undefined;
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

const PART_COMING_LATER_BOTTOM: readonly {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
}[] = [
  { id: 'hole', label: 'Hole', icon: 'hole' },
  { id: 'shell', label: 'Shell', icon: 'shell' },
  { id: 'boolean', label: 'Boolean', icon: 'boolean' },
  { id: 'pattern', label: 'Pattern', icon: 'pattern' },
];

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
      {props.onOpenProject ? (
        <RailButton
          testId="rail-project"
          icon="project"
          label="Project"
          tooltip="Project body edges onto the sketch (Shift+P)"
          active={props.projectOpen}
          ariaPressed={props.projectOpen}
          onClick={props.onOpenProject}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      {props.onOpenHatch ? (
        <ModifyFlyout
          offsetOpen={Boolean(props.offsetOpen)}
          hatchOpen={Boolean(props.hatchOpen)}
          strokeOutlineOpen={Boolean(props.strokeOutlineOpen)}
          combineRegionsOpen={Boolean(props.combineRegionsOpen)}
          onSelectOffset={props.onOpenOffset}
          onSelectHatch={props.onOpenHatch}
          onSelectStrokeOutline={props.onOpenStrokeOutline}
          onSelectCombineRegions={props.onOpenCombineRegions}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
    </>
  );
}

function renderPartBooleanButton(
  bool: LeftRailPartAction,
  onButtonHint: LeftRailProps['onButtonHint'],
): ReactElement {
  const disabled = !bool.enabled && !bool.active;
  const tip = disabled ? bool.disabledReason : `${bool.label} (${bool.shortcut})`;
  return (
    <RailButton
      key="boolean"
      testId="rail-part-boolean"
      icon={bool.icon}
      label={bool.label}
      tooltip={tip}
      active={bool.active}
      ariaPressed={bool.active}
      disabled={disabled}
      onClick={bool.onTap}
      onButtonHint={onButtonHint}
    />
  );
}

function renderPartBottomItem(
  item: { readonly id: string; readonly label: string; readonly icon: UiIconName },
  props: LeftRailProps,
): ReactElement {
  if (item.id === 'boolean' && props.booleanAction) {
    return renderPartBooleanButton(props.booleanAction, props.onButtonHint);
  }
  if (item.id === 'hole') {
    const holeEnabled = Boolean(props.canHole && props.onHoleTap);
    const holeTip = holeEnabled ? 'Hole' : 'Hole: create a body first';
    return (
      <RailButton
        key={item.id}
        testId="rail-part-hole"
        icon={item.icon}
        label={item.label}
        tooltip={holeTip}
        active={props.holeOpen}
        ariaPressed={props.holeOpen}
        disabled={!holeEnabled}
        onClick={props.onHoleTap}
        onButtonHint={props.onButtonHint}
      />
    );
  }
  return (
    <RailButton
      key={item.id}
      testId={`rail-part-${item.id}`}
      icon={item.icon}
      label={item.label}
      tooltip={`${item.label}: coming later`}
      disabled
      onButtonHint={props.onButtonHint}
    />
  );
}

function PartModeTools(props: LeftRailProps): ReactElement {
  const extrudeTip = props.canExtrude ? 'Extrude (E)' : 'Extrude: draw a sketch first';
  const revolveEnabled = Boolean(props.canRevolve) && Boolean(props.onRevolveTap);
  const revolveTip = revolveEnabled ? 'Revolve' : 'Revolve: draw a closed sketch first';
  const splitTip = props.canSplit ? 'Split body (X)' : 'Split body: needs a body';
  const canFillet = Boolean(props.canFillet);
  const filletTip = canFillet ? 'Fillet (Shift+F)' : 'Fillet: create a solid first';
  const chamferTip = canFillet ? 'Chamfer (Shift+C)' : 'Chamfer: create a solid first';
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
      <RailButton
        testId="rail-part-revolve"
        icon="revolve"
        label="Revolve"
        tooltip={revolveTip}
        active={props.revolveOpen}
        ariaPressed={props.revolveOpen}
        disabled={!revolveEnabled}
        onClick={props.onRevolveTap}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-part-fillet"
        icon="fillet"
        label="Fillet"
        tooltip={filletTip}
        active={props.filletMode === 'fillet'}
        ariaPressed={props.filletMode === 'fillet'}
        disabled={!canFillet || !props.onFilletTap}
        onClick={props.onFilletTap}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-part-chamfer"
        icon="chamfer"
        label="Chamfer"
        tooltip={chamferTip}
        active={props.filletMode === 'chamfer'}
        ariaPressed={props.filletMode === 'chamfer'}
        disabled={!canFillet || !props.onChamferTap}
        onClick={props.onChamferTap}
        onButtonHint={props.onButtonHint}
      />
      {PART_COMING_LATER_BOTTOM.flatMap((item) => {
        const button = renderPartBottomItem(item, props);
        if (item.id !== 'pattern') return [button];
        return [
          <RailButton
            key="split"
            testId="rail-part-split"
            icon="split"
            label="Split"
            tooltip={splitTip}
            active={props.splitOpen}
            ariaPressed={props.splitOpen}
            disabled={!props.canSplit}
            onClick={props.onSplitTap}
            onButtonHint={props.onButtonHint}
          />,
          button,
        ];
      })}
    </>
  );
}

/** Main UI v2 left rail: Mode drop-down, mode tools, and Features button. */
export function LeftRail(props: LeftRailProps): ReactElement {
  return (
    <nav className="rail rail--left" aria-label="Mode and creation tools">
      <ModeDropdown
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
