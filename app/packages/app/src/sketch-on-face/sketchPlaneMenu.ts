import {
  is3DSketch,
  isFeatureEnabled,
  setActiveSketchCommand,
  type BasePlaneName,
  type PlaneNode,
  type ProjectDocument,
} from '@3da/core';
import type { OpenMenuKind, SketchPlaneMenuState, SketchPlaneQuickId } from '@3da/ui';
import { autoSendFinishedSketchTo2D } from '../draw/drawLayersState';
import type { AppRuntime } from '../runtime';
import {
  createSketchOnBasePlane,
  finishActiveSketch,
  lookAtActiveSketch,
} from '../sketchViewCubeHandlers';
import type { ActiveFaceChromeState } from './faceChromeHelpers';

export type BuildSketchPlaneMenuArgs = {
  readonly uiMode: 'sketch' | 'part';
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly activeFaceChrome: ActiveFaceChromeState | null;
  readonly autoPlaneLabel?: string | null | undefined;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly onStartChangePlane: () => void;
  readonly onChangeSketchBasePlane: (plane: BasePlaneName) => void;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

type DescribedPlane = {
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly activeKind: SketchPlaneMenuState['activeKind'];
  readonly hasActiveSketch: boolean;
  readonly canLookAtPlane: boolean;
  readonly canChangePlane: boolean;
  readonly activeBasePlane: SketchPlaneQuickId | null;
};

function quickPrefixFromName(name: string): SketchPlaneQuickId | null {
  if (name.startsWith('XY')) return 'XY';
  if (name.startsWith('XZ')) return 'XZ';
  if (name.startsWith('YZ')) return 'YZ';
  return null;
}

function autoDescribedPlane(autoPlaneLabel?: string | null): DescribedPlane {
  return {
    shortLabel: 'Auto',
    fullLabel: autoPlaneLabel ?? 'Auto (tap any face or plane)',
    activeKind: 'auto',
    hasActiveSketch: false,
    canLookAtPlane: false,
    canChangePlane: false,
    activeBasePlane: null,
  };
}

function describePlaneNode(
  plane: PlaneNode | undefined,
  activeFaceChrome: ActiveFaceChromeState | null,
): DescribedPlane {
  if (!plane) {
    return {
      shortLabel: 'Plane',
      fullLabel: activeFaceChrome?.sourceLabel ?? 'Sketch plane',
      activeKind: 'plane',
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      activeBasePlane: null,
    };
  }
  if (plane.source.kind === 'base') {
    return {
      shortLabel: plane.source.plane,
      fullLabel: plane.name,
      activeKind: plane.source.plane,
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      activeBasePlane: plane.source.plane,
    };
  }
  if (plane.source.kind === 'face') {
    return {
      shortLabel: 'Face',
      fullLabel: activeFaceChrome?.sourceLabel ?? plane.name,
      activeKind: 'face',
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      activeBasePlane: null,
    };
  }
  if (plane.source.kind === 'camera') {
    return {
      shortLabel: 'View',
      fullLabel: plane.name,
      activeKind: 'view',
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      activeBasePlane: null,
    };
  }
  const prefix = quickPrefixFromName(plane.name);
  return {
    shortLabel: prefix ?? 'Plane',
    fullLabel: plane.name,
    activeKind: prefix ?? 'plane',
    hasActiveSketch: true,
    canLookAtPlane: true,
    canChangePlane: true,
    activeBasePlane: null,
  };
}

function describeActivePlane(
  doc: ProjectDocument,
  activeFaceChrome: ActiveFaceChromeState | null,
  autoPlaneLabel?: string | null,
): DescribedPlane {
  if (doc.activeSketchId === null) {
    return autoDescribedPlane(autoPlaneLabel);
  }
  const sketch = doc.nodes[doc.activeSketchId];
  if (sketch?.kind !== 'sketch') {
    return autoDescribedPlane(autoPlaneLabel);
  }
  if (is3DSketch(sketch)) {
    return {
      shortLabel: '3D',
      fullLabel: '3D Sketch',
      activeKind: '3d',
      hasActiveSketch: true,
      canLookAtPlane: false,
      canChangePlane: false,
      activeBasePlane: null,
    };
  }
  const planeNode = doc.nodes[sketch.planeId];
  const plane: PlaneNode | undefined = planeNode?.kind === 'plane' ? planeNode : undefined;
  return describePlaneNode(plane, activeFaceChrome);
}

/** Builds the LeftRail Plane button and flyout menu state for Sketch / Draw mode. */
export function buildSketchPlaneMenu(
  args: BuildSketchPlaneMenuArgs,
): SketchPlaneMenuState | undefined {
  if (args.uiMode !== 'sketch') return undefined;
  const info = describeActivePlane(args.doc, args.activeFaceChrome, args.autoPlaneLabel);

  return {
    shortLabel: info.shortLabel,
    fullLabel: info.fullLabel,
    activeKind: info.activeKind,
    hasActiveSketch: info.hasActiveSketch,
    canLookAtPlane: info.canLookAtPlane,
    canChangePlane: info.canChangePlane,
    onChooseAuto: () => {
      if (args.runtime.store.getDocument().activeSketchId !== null) {
        args.runtime.clearSnapTempGrid();
        args.runtime.toolManager.deactivate({ force: 'discard' });
        if (isFeatureEnabled('drawMode')) autoSendFinishedSketchTo2D(args.runtime);
        args.runtime.store.applyTransient(setActiveSketchCommand(null));
      }
      args.setOpenMenu('none');
      args.showToast('Auto plane — tap any face or plane');
    },
    onPickOrChangePlane: () => {
      if (info.canChangePlane) args.onStartChangePlane();
      else args.setOpenMenu('new-sketch');
    },
    onChooseQuickPlane: (plane: SketchPlaneQuickId) => {
      args.setOpenMenu('none');
      if (info.hasActiveSketch && info.canChangePlane) {
        if (info.activeBasePlane === plane) {
          lookAtActiveSketch(args.runtime);
          return;
        }
        args.onChangeSketchBasePlane(plane);
        return;
      }
      createSketchOnBasePlane(args.runtime, plane);
    },
    onChoose3DSketch: args.onCreate3DSketch
      ? () => {
          args.setOpenMenu('none');
          args.onCreate3DSketch?.();
        }
      : undefined,
    onLookAtPlane: info.canLookAtPlane
      ? () => {
          lookAtActiveSketch(args.runtime);
        }
      : undefined,
    onFinishSketch:
      info.hasActiveSketch && isFeatureEnabled('drawMode')
        ? () => {
            finishActiveSketch(args.runtime);
          }
        : undefined,
  };
}
