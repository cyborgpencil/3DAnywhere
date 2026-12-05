import { useEffect, useMemo, type ReactElement } from 'react';
import type { CameraState, ProjectDocument, SketchNode } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { BodyMeshView } from '../model/rebuildController';
import { createOverlayProjector } from '../overlayProjector';
import { getActivePlaneFrame } from '../sketchProjection';
import { useLazyFeatureModule, type LazyFeatureLoader } from './artworkSessionHelpers';
import { computeProjection, projectSummary, type ProjectDraft } from './projectCompute';
import {
  getLoadedProjectFeature,
  loadProjectFeature,
  type ProjectFeatureModule,
} from './projectLoader';

export type LazyProjectChromeProps = {
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: ProjectDraft;
  readonly bodies: readonly BodyMeshView[];
  readonly hasGhostBodies: boolean;
  readonly bodyName: (handleId: string) => string;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<ProjectDraft>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

const projectLoader: LazyFeatureLoader<ProjectFeatureModule> = {
  load: loadProjectFeature,
  getLoaded: getLoadedProjectFeature,
};

function noteFor(
  props: LazyProjectChromeProps,
  geometry: { readonly skipped: number; readonly segments: readonly { readonly ref: unknown }[] },
): string | null {
  if (!props.hasGhostBodies) return 'Turn on a body\u2019s eye in the Outliner, then pick from it.';
  if (geometry.skipped > 0) {
    const n = geometry.skipped;
    return `${String(n)} ${n === 1 ? 'edge stands' : 'edges stand'} square to the plane and ${n === 1 ? 'is' : 'are'} skipped.`;
  }
  if (props.draft.result === 'link') {
    const loose = geometry.segments.filter((s) => s.ref === null).length;
    if (loose > 0) {
      return `${String(loose)} ${loose === 1 ? 'line has' : 'lines have'} no straight edge to follow and will be copied.`;
    }
  }
  return null;
}

/** Loads the lazy Project chunk on demand and renders the projected preview and the card. */
export function LazyProjectChrome(props: LazyProjectChromeProps): ReactElement | null {
  const { doc, sketch, camera, viewport, draft, bodies, onCanApplyChange } = props;
  const mod = useLazyFeatureModule(
    projectLoader,
    'Project tool could not be loaded.',
    props.showToast,
    props.onCancel,
  );
  const geometry = useMemo(
    () => (mod ? computeProjection(mod, doc, draft, bodies) : null),
    [bodies, doc, draft, mod],
  );
  const canApply =
    geometry !== null && (geometry.segments.length > 0 || geometry.strayPoints.length > 0);
  useEffect(() => {
    onCanApplyChange(canApply);
  }, [canApply, onCanApplyChange]);
  const projector = useMemo(
    () => createOverlayProjector({ camera, viewport, planeFrame: getActivePlaneFrame(doc) }),
    [camera, doc, viewport],
  );
  if (!mod || !geometry) return null;
  const { ProjectOverlay, ProjectPanel } = mod;
  return (
    <>
      <ProjectOverlay
        width={viewport.width}
        height={viewport.height}
        geometry={geometry}
        toScreen={projector.toScreen}
      />
      <ProjectPanel
        sketchName={sketch.name}
        pick={draft.pick}
        result={draft.result}
        summary={projectSummary(draft, sketch, props.bodyName)}
        note={noteFor(props, geometry)}
        canApply={canApply}
        disabledReason={
          draft.picks.length === 0
            ? 'OK: pick something on a ghosted body first'
            : 'OK: nothing lands on this sketch plane'
        }
        onPick={(pick) => {
          props.onUpdateDraft({ pick, picks: [] });
        }}
        onResult={(result) => {
          props.onUpdateDraft({ result });
        }}
        onApply={props.onApply}
        onCancel={props.onCancel}
      />
    </>
  );
}
