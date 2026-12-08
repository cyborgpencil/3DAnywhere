import type { ModeId } from '@3da/core';
import type { ReactElement, RefObject } from 'react';
import { useSnapButtonAnchor } from '../popups/snapMenuAnchor';
import { RailButton } from './RailButton';

export type RightRailProps = {
  readonly uiMode: ModeId;
  readonly activeToolId: string | null;
  readonly toolPanelOpen?: boolean | undefined;
  readonly snapEnabled: boolean;
  readonly snapMenuOpen: boolean;
  readonly showMenuOpen: boolean;
  readonly settingsMenuOpen: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onSelectIdle: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onToggleSnapMenu: () => void;
  readonly onToggleShowMenu: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToggleSettingsMenu: () => void;
  readonly onMeasure?: (() => void) | undefined;
  readonly measureActive?: boolean | undefined;
  readonly measureTooltip?: string | undefined;
  readonly onMove?: (() => void) | undefined;
  readonly moveActive?: boolean | undefined;
  readonly canMove?: boolean | undefined;
  readonly onSpline?: (() => void) | undefined;
  readonly splineActive?: boolean | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function RightRailTransformButtons(props: RightRailProps): ReactElement {
  return (
    <>
      <RailButton
        testId="rail-move"
        icon="move"
        label="Move"
        tooltip={
          props.onMove
            ? props.canMove
              ? 'Move (G)'
              : 'Move (G): select a solid first'
            : 'Move: coming later'
        }
        active={props.moveActive}
        ariaPressed={props.moveActive}
        disabled={!props.onMove || !props.canMove}
        onClick={props.onMove}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-rotate"
        icon="rotate"
        label="Rotate"
        tooltip="Rotate: coming later"
        disabled
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-scale"
        icon="scale"
        label="Scale"
        tooltip="Scale: coming later"
        disabled
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-measure"
        icon="measure"
        label="Measure"
        tooltip={
          props.measureTooltip ?? (props.onMeasure ? 'Measure (M)' : 'Measure: coming later')
        }
        active={props.measureActive}
        ariaPressed={props.measureActive}
        disabled={!props.onMeasure}
        onClick={props.onMeasure}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

function RightRailTopGroup(props: RightRailProps): ReactElement {
  const otherRightActive =
    Boolean(props.moveActive) || Boolean(props.measureActive) || Boolean(props.splineActive);
  const selectActive = !otherRightActive && !props.toolPanelOpen && props.activeToolId === null;
  return (
    <>
      <RailButton
        testId="rail-select"
        icon="select"
        label="Select"
        tooltip="Select (Esc)"
        active={selectActive}
        ariaPressed={selectActive}
        onClick={props.onSelectIdle}
        onButtonHint={props.onButtonHint}
      />
      {props.uiMode === 'sketch' ? (
        <>
          <RailButton
            testId="rail-node"
            icon="node"
            label="Node"
            tooltip="Node (N)"
            active={props.activeToolId === 'sketch.node'}
            ariaPressed={props.activeToolId === 'sketch.node'}
            onClick={() => {
              props.onSelectTool('sketch.node');
            }}
            onButtonHint={props.onButtonHint}
          />
          <RailButton
            testId="rail-spline"
            icon="spline"
            label="Spline"
            tooltip={props.onSpline ? 'Spline (S)' : 'Spline: coming later'}
            active={props.splineActive}
            ariaPressed={props.splineActive}
            disabled={!props.onSpline}
            onClick={props.onSpline}
            onButtonHint={props.onButtonHint}
          />
        </>
      ) : null}
      <RightRailTransformButtons {...props} />
    </>
  );
}

function RightRailBottomGroup(
  props: RightRailProps & { readonly snapButtonRef: RefObject<HTMLButtonElement | null> },
): ReactElement {
  return (
    <>
      <RailButton
        buttonRef={props.snapButtonRef}
        testId="rail-snap"
        icon="snap"
        label="Snap"
        tooltip="Snapping"
        active={props.snapMenuOpen}
        ariaExpanded={props.snapMenuOpen}
        dot={props.snapEnabled}
        dotTestId="snap-active-dot"
        onClick={props.onToggleSnapMenu}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-show"
        icon="eye"
        label="Show"
        tooltip="Show options"
        active={props.showMenuOpen}
        ariaExpanded={props.showMenuOpen}
        onClick={props.onToggleShowMenu}
        onButtonHint={props.onButtonHint}
      />
      <div className="rail-spacer" />
      <div className="rail-sep" />
      <RailButton
        testId="rail-undo"
        icon="undo"
        label="Undo"
        tooltip={props.canUndo ? 'Undo (Ctrl+Z)' : 'Undo (Ctrl+Z): nothing to undo'}
        disabled={!props.canUndo}
        onClick={props.onUndo}
        onButtonHint={props.onButtonHint}
      />
      <RailButton
        testId="rail-redo"
        icon="redo"
        label="Redo"
        tooltip={props.canRedo ? 'Redo (Ctrl+Y)' : 'Redo (Ctrl+Y): nothing to redo'}
        disabled={!props.canRedo}
        onClick={props.onRedo}
        onButtonHint={props.onButtonHint}
      />
      <div className="rail-sep" />
      <RailButton
        testId="rail-settings"
        icon="settings"
        label="Settings"
        tooltip="Settings"
        active={props.settingsMenuOpen}
        ariaExpanded={props.settingsMenuOpen}
        onClick={props.onToggleSettingsMenu}
        onButtonHint={props.onButtonHint}
      />
    </>
  );
}

/** Main UI v2 right rail: Select/Node/Spline/transforms, Snap/Show, Undo/Redo, Settings. */
export function RightRail(props: RightRailProps): ReactElement {
  const snapButtonRef = useSnapButtonAnchor(props.snapMenuOpen);
  return (
    <nav className="rail rail--right" aria-label="Edit, view, and settings">
      <RightRailTopGroup {...props} />
      <div className="rail-sep" />
      <RightRailBottomGroup {...props} snapButtonRef={snapButtonRef} />
    </nav>
  );
}
