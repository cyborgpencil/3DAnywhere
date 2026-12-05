import { createElement, Fragment, useRef, type ReactNode } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { isEditingHatchPad } from './hatchWiring';
import { useCombineRegionsSession, type CombineRegionsSession } from './useCombineRegionsSession';
import { useHatchSession, type HatchSession } from './useHatchSession';
import { useProjectSession, type ProjectModel, type ProjectSession } from './useProjectSession';
import { useOffsetSession, type OffsetSession } from './useOffsetSession';
import { useStrokeOutlineSession, type StrokeOutlineSession } from './useStrokeOutlineSession';

export type ArtworkToolActionId =
  'tool.offset' | 'tool.hatch' | 'tool.strokeOutline' | 'tool.combineRegions' | 'tool.project';
export type ArtworkScopeKey = 'offset' | 'hatch' | 'stroke-outline' | 'combine-regions' | 'project';

export type ArtworkSessions = {
  readonly offset: OffsetSession;
  readonly hatch: HatchSession;
  readonly strokeOutline: StrokeOutlineSession;
  readonly combineRegions: CombineRegionsSession;
  readonly project: ProjectSession;
  readonly anyOpen: boolean;
  readonly activeScopeKey: ArtworkScopeKey | null;
  readonly canApplyActive: boolean;
  readonly bridges: readonly CustomNumberPadBridge[];
  readonly openTool: (action: ArtworkToolActionId) => void;
  readonly applyActive: () => void;
  readonly cancelAll: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
};

type ArtworkEntry = {
  readonly key: ArtworkScopeKey;
  readonly toolId: ArtworkToolActionId;
  readonly open: boolean;
  readonly canApply: boolean;
  readonly cancel: () => boolean;
  readonly apply: () => void;
  readonly openTool: () => void;
  readonly onTap: (event: ToolEvent) => boolean;
};

function artworkEntries(a: {
  readonly offset: OffsetSession;
  readonly hatch: HatchSession;
  readonly strokeOutline: StrokeOutlineSession;
  readonly combineRegions: CombineRegionsSession;
  readonly project: ProjectSession;
}): readonly ArtworkEntry[] {
  const { offset, hatch, strokeOutline, combineRegions, project } = a;
  return [
    {
      key: 'offset',
      toolId: 'tool.offset',
      open: offset.open,
      canApply: offset.canApply,
      cancel: offset.cancelOffset,
      apply: offset.applyOffset,
      openTool: offset.openOffset,
      onTap: offset.onTap,
    },
    {
      key: 'hatch',
      toolId: 'tool.hatch',
      open: hatch.open,
      canApply: hatch.canApply,
      cancel: hatch.cancelHatch,
      apply: hatch.applyHatch,
      openTool: hatch.openHatch,
      onTap: hatch.onTap,
    },
    {
      key: 'stroke-outline',
      toolId: 'tool.strokeOutline',
      open: strokeOutline.open,
      canApply: strokeOutline.canApply,
      cancel: strokeOutline.cancelStrokeOutline,
      apply: strokeOutline.applyStrokeOutline,
      openTool: strokeOutline.openStrokeOutline,
      onTap: strokeOutline.onTap,
    },
    {
      key: 'combine-regions',
      toolId: 'tool.combineRegions',
      open: combineRegions.open,
      canApply: combineRegions.canApply,
      cancel: combineRegions.cancelCombineRegions,
      apply: combineRegions.applyCombineRegions,
      openTool: combineRegions.openCombineRegions,
      onTap: combineRegions.onTap,
    },
    {
      key: 'project',
      toolId: 'tool.project',
      open: project.open,
      canApply: project.canApply,
      cancel: project.cancelProject,
      apply: project.applyProject,
      openTool: project.openProject,
      onTap: project.onTap,
    },
  ];
}

/** Coordinates mutually exclusive artwork sessions (Offset, Hatch fill, Stroke to outline, Combine regions, Project). */
export function useArtworkSessions(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly model: ProjectModel;
}): ArtworkSessions {
  const cancels = useRef<Record<ArtworkScopeKey, () => boolean>>({
    offset: () => false,
    hatch: () => false,
    'stroke-outline': () => false,
    'combine-regions': () => false,
    project: () => false,
  });
  const before = (key: ArtworkScopeKey) => () => {
    for (const other of Object.keys(cancels.current) as ArtworkScopeKey[]) {
      if (other !== key) cancels.current[other]();
    }
    deps.onBeforeOpen();
  };
  const offset = useOffsetSession({ ...deps, onBeforeOpen: before('offset') });
  const hatch = useHatchSession({ ...deps, onBeforeOpen: before('hatch') });
  const strokeOutline = useStrokeOutlineSession({
    ...deps,
    onBeforeOpen: before('stroke-outline'),
  });
  const combineRegions = useCombineRegionsSession({
    ...deps,
    onBeforeOpen: before('combine-regions'),
  });
  const project = useProjectSession({ ...deps, onBeforeOpen: before('project') });
  const all = { offset, hatch, strokeOutline, combineRegions, project };
  const entries = artworkEntries(all);
  cancels.current.offset = offset.cancelOffset;
  cancels.current.hatch = hatch.cancelHatch;
  cancels.current['stroke-outline'] = strokeOutline.cancelStrokeOutline;
  cancels.current['combine-regions'] = combineRegions.cancelCombineRegions;
  cancels.current.project = project.cancelProject;
  const active = entries.find((e) => e.open) ?? null;
  const cancelAll = (): boolean => entries.map((e) => e.cancel()).some(Boolean);
  const openTool = (action: ArtworkToolActionId): void => {
    entries.find((e) => e.toolId === action)?.openTool();
  };
  return {
    ...all,
    anyOpen: active !== null,
    activeScopeKey: active?.key ?? null,
    canApplyActive: active?.canApply ?? false,
    bridges: [offset.bridge, hatch.bridge, strokeOutline.bridge],
    openTool,
    applyActive: () => {
      active?.apply();
    },
    cancelAll,
    onTap: (event) => entries.some((e) => e.onTap(event)),
  };
}

/** Attaches artwork tool rail callbacks, chromes, and NumberPad next-field flag onto screen props. */
export function withArtworkScreenProps<
  T extends {
    readonly viewChrome: ReactNode;
    readonly numberPad: { readonly hasNextField: boolean; readonly showToggleButton: boolean };
  },
>(
  assembled: T,
  artwork: ArtworkSessions,
  pad: ReturnType<typeof useNumberPadControls>,
): T & {
  readonly offsetOpen: boolean;
  readonly onOpenOffset: () => void;
  readonly hatchOpen: boolean;
  readonly onOpenHatch: () => void;
  readonly strokeOutlineOpen: boolean;
  readonly onOpenStrokeOutline: () => void;
  readonly combineRegionsOpen: boolean;
  readonly onOpenCombineRegions: () => void;
  readonly projectOpen: boolean;
  readonly onOpenProject: () => void;
} {
  const offsetChrome = artwork.offset.renderChrome(pad, assembled.numberPad.showToggleButton);
  const hatchChrome = artwork.hatch.renderChrome(pad, assembled.numberPad.showToggleButton);
  const strokeChrome = artwork.strokeOutline.renderChrome(
    pad,
    assembled.numberPad.showToggleButton,
  );
  const combineChrome = artwork.combineRegions.renderChrome(assembled.numberPad.showToggleButton);
  const projectChrome = artwork.project.renderChrome();
  const viewChrome =
    offsetChrome || hatchChrome || strokeChrome || combineChrome || projectChrome
      ? createElement(
          Fragment,
          null,
          assembled.viewChrome,
          offsetChrome,
          hatchChrome,
          strokeChrome,
          combineChrome,
          projectChrome,
        )
      : assembled.viewChrome;
  return {
    ...assembled,
    offsetOpen: artwork.offset.open,
    onOpenOffset: artwork.offset.openOffset,
    hatchOpen: artwork.hatch.open,
    onOpenHatch: artwork.hatch.openHatch,
    strokeOutlineOpen: artwork.strokeOutline.open,
    onOpenStrokeOutline: artwork.strokeOutline.openStrokeOutline,
    combineRegionsOpen: artwork.combineRegions.open,
    onOpenCombineRegions: artwork.combineRegions.openCombineRegions,
    projectOpen: artwork.project.open,
    onOpenProject: artwork.project.openProject,
    numberPad: {
      ...assembled.numberPad,
      hasNextField: assembled.numberPad.hasNextField || isEditingHatchPad(pad),
    },
    viewChrome,
  };
}
