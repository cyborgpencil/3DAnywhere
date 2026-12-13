import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import { LazySelectOtherMenu } from '../panels/LazyPanels';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';
import {
  buildSelectOtherStack,
  type SelectOtherEntry,
  type SelectOtherTarget,
} from './selectOtherStack';

type Point = { readonly x: number; readonly y: number };

/** What the Select other list reads at the moment it opens (kept fresh by the caller). */
export type SelectOtherLive = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: Parameters<WorldViewModule['pickWorldSolidStack']>[0]['camera'];
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly modelUi: ModelWorkspace;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly ghostSolids: readonly WorldSolidMesh[];
  readonly linework: {
    readonly lines: Parameters<WorldViewModule['pickGhostLines']>[0]['lines'];
    readonly polylines: Parameters<WorldViewModule['pickGhostLines']>[0]['polylines'];
  } | null;
  readonly bodyName: (solid: WorldSolidMesh) => string;
  readonly sketchName: (id: string) => string;
};

type OpenMenu = {
  readonly position: Point;
  readonly entries: readonly SelectOtherEntry[];
  readonly index: number;
};

function hitToRef(hit: ModelSelectionRef): ModelSelectionRef {
  return {
    kind: hit.kind,
    handleId: hit.handleId,
    faceId: hit.faceId,
    edgeId: hit.edgeId,
    vertexId: hit.vertexId,
    pointMm: hit.pointMm,
  };
}

function sketchEntityAt(
  l: SelectOtherLive,
  position: Point,
): { readonly id: string; readonly label: string } | null {
  if (l.uiMode !== 'sketch' || l.doc.activeSketchId === null) return null;
  const id = l.runtime.sketchSelection.pickAt(position);
  if (id === null) return null;
  const sketch = l.doc.nodes[l.doc.activeSketchId];
  const entity =
    sketch?.kind === 'sketch'
      ? (sketch.entities[id] as { readonly kind?: string } | undefined)
      : undefined;
  return { id, label: `${l.sketchName(l.doc.activeSketchId)} · ${entity?.kind ?? 'item'}` };
}

function stackAt(mod: WorldViewModule, l: SelectOtherLive, position: Point): SelectOtherEntry[] {
  const pool = l.uiMode === 'part' ? l.modelUi.solids : l.ghostSolids;
  const rawHits = mod
    .pickWorldSolidStack({
      camera: l.camera,
      viewport: l.viewport,
      pointerPx: position,
      solids: pool,
      xray: l.modelUi.xray,
    })
    .map(hitToRef);
  const solidHits =
    l.uiMode === 'part' && l.modelUi.selectMode === 'body'
      ? [...rawHits.filter((h) => h.kind === 'body'), ...rawHits.filter((h) => h.kind !== 'body')]
      : rawHits;
  const ghostSketchIds =
    l.uiMode === 'part' && l.linework
      ? mod
          .pickGhostLines({
            camera: l.camera,
            viewport: l.viewport,
            pointerPx: position,
            lines: l.linework.lines,
            polylines: l.linework.polylines,
          })
          .map((hit) => hit.sketchId)
      : [];
  return buildSelectOtherStack({
    uiMode: l.uiMode,
    solidHits,
    solids: pool,
    ghostSketchIds,
    sketchEntity: sketchEntityAt(l, position),
    bodyName: l.bodyName,
    sketchName: l.sketchName,
  });
}

function applyTarget(l: SelectOtherLive, target: SelectOtherTarget): void {
  const { modelUi, runtime } = l;
  if (target.type === 'solid') {
    runtime.pickState.clearPicked();
    modelUi.setSelectedSolids(() => [target.ref]);
  } else if (target.type === 'ghost-sketch') {
    modelUi.setSelectedSolids(() => []);
    runtime.pickState.pickSketch(target.sketchId, 'replace');
  } else {
    modelUi.setSelectedSolids(() => []);
    runtime.sketchSelection.replace([target.entityId]);
  }
}

/** The Select other list: opens at a position, lights each row's object, picks on Enter or click. */
export function useSelectOtherList(
  live: { readonly current: SelectOtherLive },
  resetKey: string,
): { readonly open: (position: Point) => void; readonly node: ReactElement | null } {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const highlight = useCallback(
    (target: SelectOtherTarget | undefined) => {
      const { modelUi, runtime } = live.current;
      modelUi.setHoveredSolids(target?.type === 'solid' ? [target.ref] : []);
      runtime.pickState.setHoverSketch(target?.type === 'ghost-sketch' ? target.sketchId : null);
    },
    [live],
  );
  const close = useCallback(() => {
    setMenu(null);
    highlight(undefined);
  }, [highlight]);
  const lastReset = useRef(resetKey);
  useEffect(() => {
    if (lastReset.current === resetKey) return;
    lastReset.current = resetKey;
    setMenu(null);
  }, [resetKey]);

  const open = useCallback(
    (position: Point) => {
      const mod = getLoadedWorldView();
      if (!mod) {
        void loadWorldView().then(
          () => {
            open(position);
          },
          () => undefined,
        );
        return;
      }
      const entries = stackAt(mod, live.current, position);
      if (entries.length === 0) {
        live.current.showToast('Nothing to select here');
        return;
      }
      setMenu({ position, entries, index: 0 });
      highlight(entries[0]?.target);
    },
    [live, highlight],
  );
  const node = menu ? (
    <LazySelectOtherMenu
      position={menu.position}
      viewport={live.current.viewport}
      rows={menu.entries}
      activeIndex={menu.index}
      onActive={(index) => {
        setMenu({ ...menu, index });
        highlight(menu.entries[index]?.target);
      }}
      onPick={(index) => {
        const target = menu.entries[index]?.target;
        close();
        if (target) applyTarget(live.current, target);
      }}
      onClose={close}
    />
  ) : null;
  return { open, node };
}
