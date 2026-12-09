import type { AppActionId } from '@3da/core';
import { runSvgShortcut } from '../files/svgSession';
import { triggerPlaceImageCommand } from '../images/imageUiBridge';
import type { ArtworkToolActionId } from '../machine/artworkSessions';

export type SvgRuntimeActionDeps = {
  readonly onEnterSvgModeWith?: ((fn: () => void) => void) | undefined;
  readonly onOpenMachineExport?: (() => void) | undefined;
  readonly onOpenTrace?: (() => void) | undefined;
  readonly onOpenSvgExtrude?: (() => void) | undefined;
  readonly onOpenArtworkTool?: ((action: ArtworkToolActionId) => void) | undefined;
};

/** Dispatches SVG Mode, artwork, Image Trace, image placement, and machine export actions. */
export function handleSvgOrMachineAction(
  deps: SvgRuntimeActionDeps,
  action: AppActionId,
): boolean | null {
  if (action === 'machine.export') {
    if (deps.onEnterSvgModeWith && deps.onOpenMachineExport) {
      deps.onEnterSvgModeWith(deps.onOpenMachineExport);
    } else {
      deps.onOpenMachineExport?.();
    }
    return true;
  }
  if (action === 'tool.traceImage') {
    if (deps.onEnterSvgModeWith && deps.onOpenTrace) {
      deps.onEnterSvgModeWith(deps.onOpenTrace);
    } else {
      deps.onOpenTrace?.();
    }
    return true;
  }
  if (action === 'tool.svgExtrude') {
    deps.onOpenSvgExtrude?.();
    return true;
  }
  if (action === 'tool.project' || action === 'tool.offset') {
    deps.onOpenArtworkTool?.(action);
    return true;
  }
  if (
    action === 'tool.hatch' ||
    action === 'tool.strokeOutline' ||
    action === 'tool.combineRegions'
  ) {
    if (deps.onEnterSvgModeWith) {
      deps.onEnterSvgModeWith(() => deps.onOpenArtworkTool?.(action));
    } else {
      deps.onOpenArtworkTool?.(action);
    }
    return true;
  }
  if (action === 'svg.import' || action === 'svg.export') return runSvgShortcut(action);
  if (action === 'image.place') return triggerPlaceImageCommand();
  return null;
}
