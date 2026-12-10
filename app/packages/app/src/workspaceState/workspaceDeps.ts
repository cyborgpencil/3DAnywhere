import type { ModeId } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { ArtworkSessions } from '../machine/artworkSessions';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { MoveSession } from '../move/useMoveSession';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { useRuntimeSubscriptions } from '../sketchControllerHelpers';
import type { ProjectImageSessions } from '../images/useProjectImageSessions';
import type { PatternSession } from '../pattern/usePatternSession';
import type { SolidToolsSession } from '../solid-tools/useSolidToolsSession';
import type { SplitSession } from '../split/useSplitSession';
import { buildExtraToolAdapters } from './extraToolAdapters';
import {
  buildToolPanelAdapters,
  type ToolPanelAdapter,
  type ToolPanelSessions,
} from './toolPanelState';

export type WorkspacePersistenceDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly split: SplitSession;
  readonly pattern?: PatternSession | undefined;
  readonly solidTools?: SolidToolsSession | undefined;
  readonly move: MoveSession;
  readonly artwork: ArtworkSessions;
  readonly projectImages?: ProjectImageSessions | undefined;
  readonly machineExportOpen: boolean;
  readonly uiMode: ModeId;
  readonly extraToolPanelAdapters?: readonly ToolPanelAdapter[] | undefined;
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly switchSketchTool: (toolId: string | null) => void;
  readonly showToast: ShowToast;
};

export function toolPanelSessionsFor(
  modelUi: ModelWorkspace,
  split: SplitSession,
  pattern?: PatternSession,
  solidTools?: SolidToolsSession,
): ToolPanelSessions {
  return {
    extrude: modelUi.toolSessions.extrude,
    revolve: modelUi.toolSessions.revolve,
    hole: modelUi.hole,
    fillet: modelUi.fillet,
    bridge: modelUi.bridge,
    solidTools,
    booleanSession: modelUi.booleanSession,
    split,
    pattern,
  };
}

/** The adapters of every Part, Move and artwork tool panel for the live sessions. */
export function toolPanelAdaptersFor(
  deps: Pick<
    WorkspacePersistenceDeps,
    | 'modelUi'
    | 'split'
    | 'pattern'
    | 'solidTools'
    | 'move'
    | 'artwork'
    | 'projectImages'
    | 'extraToolPanelAdapters'
  >,
): readonly ToolPanelAdapter[] {
  return [
    ...buildToolPanelAdapters(
      toolPanelSessionsFor(deps.modelUi, deps.split, deps.pattern, deps.solidTools),
    ),
    ...buildExtraToolAdapters({
      move: deps.move,
      moveGizmo: deps.modelUi.moveGizmo,
      offset: deps.artwork.offset,
      hatch: deps.artwork.hatch,
      strokeOutline: deps.artwork.strokeOutline,
      combineRegions: deps.artwork.combineRegions,
      project: deps.artwork.project,
      projectImages: deps.projectImages,
    }),
    ...(deps.extraToolPanelAdapters ?? []),
  ];
}
