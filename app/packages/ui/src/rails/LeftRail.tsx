import type { ModeId } from '@3da/core';
import type { ReactElement } from 'react';
import type { UiIconName } from '../components/Icons';
import { ModeDropdown } from './ModeDropdown';
import type { ModeOption } from './modeDropdownModel';
import { ModifyFlyout } from './ModifyFlyout';
import { RailButton } from './RailButton';
import { RailFlyout, type RailFlyoutItem } from './RailFlyout';
import { SketchPlaneFlyout, type SketchPlaneMenuState } from './SketchPlaneFlyout';

export type RailToolItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly active: boolean;
  readonly shortcut?: string | undefined;
};

export type LeftRailPartAction = {
  readonly id: string;
  readonly testId?: string | undefined;
  readonly label: string;
  readonly tooltipLabel?: string | undefined;
  readonly icon: UiIconName;
  readonly shortcut?: string | undefined;
  readonly disabledReason: string;
  readonly enabled: boolean;
  readonly active: boolean;
  readonly onTap?: (() => void) | undefined;
};

/** Part Mode Blueprints entry: a rail button, and (while the sheet is open) its own rail actions. */
export type BlueprintsRailProps = {
  readonly active: boolean;
  readonly onToggle: () => void;
  readonly actions: readonly LeftRailPartAction[];
};

export type LeftRailProps = {
  readonly uiMode: ModeId;
  readonly modes?: readonly ModeOption[] | undefined;
  readonly tools: readonly RailToolItem[];
  readonly partActions: readonly LeftRailPartAction[];
  readonly partSketchItems?: readonly RailFlyoutItem[] | undefined;
  readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
  readonly blueprints?: BlueprintsRailProps | undefined;
  readonly meshActions?: readonly LeftRailPartAction[] | undefined;
  readonly modeActions?: readonly LeftRailPartAction[] | undefined;
  readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
  readonly drawConvertItems?: readonly RailFlyoutItem[] | undefined;
  readonly constraintIconsVisible: boolean;
  readonly constraintIconsForcedOn?: boolean | undefined;
  readonly featuresOpen: boolean;
  readonly newSketchOpen?: boolean | undefined;
  readonly onNewSketch?: (() => void) | undefined;
  readonly sketchPlaneMenu?: SketchPlaneMenuState | undefined;
  readonly onSelectMode?: ((id: ModeId) => void) | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onToggleFeatures: () => void;
  readonly onConstruct?: (() => void) | undefined;
  readonly constructActive?: boolean | undefined;
  readonly projectOpen?: boolean | undefined;
  readonly onOpenProject?: (() => void) | undefined;
  readonly offsetOpen?: boolean | undefined;
  readonly onOpenOffset?: (() => void) | undefined;
  readonly trimOpen?: boolean | undefined;
  readonly onOpenTrim?: (() => void) | undefined;
  readonly mirrorOpen?: boolean | undefined;
  readonly onOpenMirror?: (() => void) | undefined;
  readonly hatchOpen?: boolean | undefined;
  readonly onOpenHatch?: (() => void) | undefined;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly onOpenStrokeOutline?: (() => void) | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly onOpenCombineRegions?: (() => void) | undefined;
  readonly sendSketchOpen?: boolean | undefined;
  readonly onOpenSendSketch?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const SKETCH_RAIL_ORDER: readonly string[] = [
  'sketch.node',
  'sketch.line',
  'sketch.arc',
  'sketch.circle',
  'sketch.rect',
  'dimensions.dimension',
  '3d-view.constrain',
];

const SKETCH_SHORTCUTS: Readonly<Record<string, string>> = {
  'sketch.node': 'N',
  'sketch.line': 'L',
  'sketch.arc': 'A',
  'sketch.circle': 'C',
  'sketch.rect': 'R',
  'dimensions.dimension': 'D',
};

function SketchDrawButtons(props: LeftRailProps): ReactElement {
  const ordered = SKETCH_RAIL_ORDER.map((id) => props.tools.find((t) => t.id === id)).filter(
    (t): t is RailToolItem => t !== undefined,
  );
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
    </>
  );
}

function NewSketchRailButton(props: LeftRailProps): ReactElement | null {
  if (!props.onNewSketch) return null;
  return (
    <RailButton
      testId="rail-new-sketch"
      icon="plus"
      label="New sketch"
      tooltip="New sketch"
      active={props.newSketchOpen}
      ariaPressed={props.newSketchOpen}
      onClick={props.onNewSketch}
      onButtonHint={props.onButtonHint}
    />
  );
}

function SketchModifyAndConvert(props: LeftRailProps): ReactElement {
  const showModify =
    props.onOpenOffset ||
    props.onOpenTrim ||
    props.onOpenMirror ||
    props.onOpenHatch ||
    props.onOpenStrokeOutline ||
    props.onOpenCombineRegions ||
    props.onOpenSendSketch;
  return (
    <>
      {showModify ? (
        <ModifyFlyout
          offsetOpen={Boolean(props.offsetOpen)}
          trimOpen={Boolean(props.trimOpen)}
          mirrorOpen={Boolean(props.mirrorOpen)}
          hatchOpen={Boolean(props.hatchOpen)}
          strokeOutlineOpen={Boolean(props.strokeOutlineOpen)}
          combineRegionsOpen={Boolean(props.combineRegionsOpen)}
          sendSketchOpen={Boolean(props.sendSketchOpen)}
          onSelectOffset={props.onOpenOffset}
          onSelectTrim={props.onOpenTrim}
          onSelectMirror={props.onOpenMirror}
          onSelectHatch={props.onOpenHatch}
          onSelectStrokeOutline={props.onOpenStrokeOutline}
          onSelectCombineRegions={props.onOpenCombineRegions}
          onSelectSendSketch={props.onOpenSendSketch}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      {props.drawConvertItems && props.drawConvertItems.length > 0 ? (
        <RailFlyout
          testId="rail-draw-convert"
          menuTestId="draw-convert-flyout"
          label="Convert"
          tooltip="Document, Layers, Trace & Convert to Solid/Mesh/SVG/Machine"
          icon="cube"
          items={props.drawConvertItems}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
    </>
  );
}

function SketchModeTools(props: LeftRailProps): ReactElement {
  const showConsTooltip = props.constraintIconsForcedOn
    ? 'Constraints always show in Constrain'
    : props.constraintIconsVisible
      ? 'Hide constraints'
      : 'Show constraints';

  return (
    <>
      <NewSketchRailButton {...props} />
      {props.sketchPlaneMenu ? (
        <SketchPlaneFlyout menu={props.sketchPlaneMenu} onButtonHint={props.onButtonHint} />
      ) : null}
      <SketchDrawButtons {...props} />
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
      <RailFlyout
        testId="rail-shapes"
        menuTestId="shapes-flyout"
        label="Shapes"
        tooltip="Shapes"
        icon="polygon"
        items={props.shapesItems ?? []}
        onButtonHint={props.onButtonHint}
      />
      <SketchModifyAndConvert {...props} />
    </>
  );
}

function RailActionList(props: {
  readonly actions: readonly LeftRailPartAction[];
  readonly prefix: string;
  readonly onButtonHint: LeftRailProps['onButtonHint'];
}): ReactElement {
  return (
    <>
      {props.actions.map((action) => {
        const disabled = !action.enabled && !action.active;
        const baseLabel = action.tooltipLabel ?? action.label;
        const activeTip = action.shortcut ? `${baseLabel} (${action.shortcut})` : baseLabel;
        const tooltip = disabled ? action.disabledReason : activeTip;
        return (
          <RailButton
            key={action.id}
            testId={action.testId ?? `${props.prefix}-${action.id}`}
            icon={action.icon}
            label={action.label}
            tooltip={tooltip}
            active={action.active}
            ariaPressed={action.active}
            disabled={disabled}
            onClick={action.onTap}
            onButtonHint={props.onButtonHint}
          />
        );
      })}
    </>
  );
}

function PartModeTools(props: LeftRailProps): ReactElement {
  if (props.blueprints?.active) {
    return (
      <RailActionList
        actions={props.blueprints.actions}
        prefix="rail-blueprints"
        onButtonHint={props.onButtonHint}
      />
    );
  }
  return (
    <>
      <RailActionList
        actions={props.partActions}
        prefix="rail-part"
        onButtonHint={props.onButtonHint}
      />
      {props.partSketchItems && props.partSketchItems.length > 0 ? (
        <RailFlyout
          testId="rail-part-sketch"
          menuTestId="part-sketch-flyout"
          label="Sketch"
          tooltip="Start sketching on any surface"
          icon="line"
          items={props.partSketchItems}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      {props.partMoreItems && props.partMoreItems.length > 0 ? (
        <RailFlyout
          testId="rail-part-more"
          menuTestId="part-more-flyout"
          label="More"
          tooltip="More solid & direct-edit tools"
          icon="modify"
          items={props.partMoreItems}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
      {props.blueprints ? (
        <RailButton
          testId="rail-blueprints"
          icon="layers"
          label="Blueprints"
          tooltip="Blueprints: line-drawing sheets of your models"
          active={false}
          ariaPressed={false}
          onClick={props.blueprints.onToggle}
          onButtonHint={props.onButtonHint}
        />
      ) : null}
    </>
  );
}

/** Main UI v2 left rail: Mode drop-down, mode tools, and Features button. */
export function LeftRail(props: LeftRailProps): ReactElement {
  return (
    <nav className="rail rail--left" aria-label="Mode and creation tools">
      <ModeDropdown
        uiMode={props.uiMode}
        modes={props.modes}
        onSelectMode={props.onSelectMode}
        onSelectModeSketch={props.onSelectModeSketch}
        onSelectModePart={props.onSelectModePart}
        onButtonHint={props.onButtonHint}
      />
      {props.uiMode === 'sketch' || props.uiMode === 'draw' ? (
        <SketchModeTools {...props} />
      ) : props.uiMode === 'mesh' ? (
        <RailActionList
          actions={props.meshActions ?? props.modeActions ?? []}
          prefix="rail-mesh"
          onButtonHint={props.onButtonHint}
        />
      ) : props.uiMode === 'part' ? (
        <PartModeTools {...props} />
      ) : (
        <RailActionList
          actions={props.modeActions ?? []}
          prefix={`rail-${props.uiMode}`}
          onButtonHint={props.onButtonHint}
        />
      )}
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
