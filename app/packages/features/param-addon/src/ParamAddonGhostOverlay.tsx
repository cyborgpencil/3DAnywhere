import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { resolveDefinitionValues } from './builtinDefinitions';
import { HookGhostCalloutOverlay } from './HookGhostCalloutOverlay';
import { HoseAdapterGhostCalloutOverlay } from './HoseAdapterGhostCalloutOverlay';
import { LBracketGhostOverlay, type WorldToScreenProjector } from './LBracketGhostOverlay';
import { TophatGhostOverlay } from './TophatGhostOverlay';

export type LiveOverlayProjectorWrapper = (
  render: (projectWorldToScreen: WorldToScreenProjector) => ReactElement | null,
) => ReactElement | null;

export type ParamAddonGhostOverlayProps = {
  readonly tab: 'library' | 'configure' | 'project';
  readonly selectedDef: ParametricObjectDefinition;
  readonly values: ParametricValues;
  readonly valid: boolean;
  readonly lastValidLBracketValues: ParametricValues | null;
  readonly lastValidHookValues: ParametricValues | null;
  readonly lastValidHoseAdapterValues: ParametricValues | null;
  readonly lastValidTophatValues?: ParametricValues | null | undefined;
  readonly showHookCallouts: boolean;
  readonly activeHookFieldKey: string | null;
  readonly displayUnit: DisplayUnit;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly projectWorldToScreen?: WorldToScreenProjector | undefined;
  readonly renderOverlayWithProjector?: LiveOverlayProjectorWrapper | undefined;
};

function renderTophatOverlay(
  props: ParamAddonGhostOverlayProps,
  viewport: { readonly width: number; readonly height: number },
  renderWithProjector: (
    render: (project: WorldToScreenProjector) => ReactElement | null,
  ) => ReactElement | null,
): ReactElement | null {
  const overlayValues = props.valid ? props.values : (props.lastValidTophatValues ?? null);
  const activeFieldKey = props.activeHookFieldKey;
  if (!overlayValues || !activeFieldKey) return null;
  return renderWithProjector((project) => (
    <TophatGhostOverlay
      values={overlayValues}
      definition={props.selectedDef}
      displayUnit={props.displayUnit}
      activeFieldKey={activeFieldKey}
      viewport={viewport}
      projectWorldToScreen={project}
    />
  ));
}
/** Renders the active live-ghost overlay (L-Bracket hole rings or Parametric Hook callouts). */
export function ParamAddonGhostOverlay(props: ParamAddonGhostOverlayProps): ReactElement | null {
  const { viewport, projectWorldToScreen, renderOverlayWithProjector, selectedDef, tab } = props;
  if (!viewport || (!projectWorldToScreen && !renderOverlayWithProjector) || tab === 'project') {
    return null;
  }

  const renderWithProjector = (
    render: (project: WorldToScreenProjector) => ReactElement | null,
  ): ReactElement | null =>
    renderOverlayWithProjector
      ? renderOverlayWithProjector(render)
      : projectWorldToScreen
        ? render(projectWorldToScreen)
        : null;

  if (selectedDef.generator === 'l-bracket') {
    const overlayValues =
      tab === 'library'
        ? resolveDefinitionValues(selectedDef)
        : props.valid
          ? props.values
          : props.lastValidLBracketValues;
    if (!overlayValues) return null;
    return renderWithProjector((project) => (
      <LBracketGhostOverlay
        values={overlayValues}
        displayUnit={props.displayUnit}
        viewport={viewport}
        projectWorldToScreen={project}
      />
    ));
  }

  if (selectedDef.generator === 'tophat-bracket' && tab === 'configure') {
    return renderTophatOverlay(props, viewport, renderWithProjector);
  }

  if (selectedDef.generator === 'hook' && props.showHookCallouts && tab === 'configure') {
    const overlayValues = props.valid ? props.values : props.lastValidHookValues;
    if (!overlayValues) return null;
    return renderWithProjector((project) => (
      <HookGhostCalloutOverlay
        values={overlayValues}
        displayUnit={props.displayUnit}
        activeFieldKey={props.activeHookFieldKey}
        viewport={viewport}
        projectWorldToScreen={project}
      />
    ));
  }

  if (
    selectedDef.generator === 'vevor-hose-adapter-6in' &&
    props.showHookCallouts &&
    tab === 'configure'
  ) {
    const overlayValues = props.valid ? props.values : props.lastValidHoseAdapterValues;
    if (!overlayValues) return null;
    return renderWithProjector((project) => (
      <HoseAdapterGhostCalloutOverlay
        values={overlayValues}
        displayUnit={props.displayUnit}
        activeFieldKey={props.activeHookFieldKey}
        viewport={viewport}
        projectWorldToScreen={project}
      />
    ));
  }

  return null;
}
