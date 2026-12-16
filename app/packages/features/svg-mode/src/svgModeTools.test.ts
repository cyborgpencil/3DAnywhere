import { describe, expect, it, vi } from 'vitest';
import {
  addSketchEntityCommand,
  autoSendSketchTo2DCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  ensure2DFolderCommand,
  setActiveSketchCommand,
} from '@3da/core';
import { SVG_MODE_COMMAND_ENTRIES } from './manifest';
import { buildSvgModeRailActions } from './svgModeTools';
import { resolveTargetSketchForSvgExtrude } from './useSvgModeSession';

describe('svgModeTools', () => {
  it('exposes the 8 SVG Mode rail buttons in order and disables Extrude when no closed regions exist', () => {
    const onToggleLayers = vi.fn();
    const actions = buildSvgModeRailActions({
      layersOpen: false,
      offsetOpen: false,
      hatchOpen: true,
      strokeOutlineOpen: false,
      combineRegionsOpen: false,
      traceOpen: false,
      machineOpen: false,
      hasSketch: true,
      hasExtrudeRegions: false,
      onToggleLayers,
      onOpenOffset: vi.fn(),
      onOpenHatch: vi.fn(),
      onOpenStrokeOutline: vi.fn(),
      onOpenCombineRegions: vi.fn(),
      onOpenTrace: vi.fn(),
      onOpenSvgExtrude: vi.fn(),
      onOpenMachine: vi.fn(),
    });
    expect(actions.map((a) => a.label)).toEqual([
      'Layers',
      'Offset',
      'Hatch',
      'Outline',
      'Combine',
      'Trace',
      'Extrude',
      'Machine',
    ]);
    expect(actions.find((a) => a.id === 'svg.hatch')?.active).toBe(true);
    expect(actions.find((a) => a.id === 'svg.extrude')?.enabled).toBe(false);
    actions[0]?.onTap?.();
    expect(onToggleLayers).toHaveBeenCalledTimes(1);
    expect(SVG_MODE_COMMAND_ENTRIES.some((c) => c.id === 'tool.traceImage')).toBe(true);
    expect(SVG_MODE_COMMAND_ENTRIES.some((c) => c.id === 'tool.svgExtrude')).toBe(true);
  });

  it('targets a finished visible 2D-folder sketch with regions when activeSketchId is null', () => {
    const store = createDocumentStore(createDocument());
    expect(
      resolveTargetSketchForSvgExtrude(store.getDocument(), () => ({ regionCount: 0 })),
    ).toEqual({ sketch: null, hasAnySketch: false });

    store.dispatchBatch('Blank Sketch 1 + closed Sketch 2 in 2D folder', [
      createSketchCommand({ id: 'sk-1', name: 'Sketch 1', activate: true }),
      createSketchCommand({ id: 'sk-2', name: 'Sketch 2', activate: true }),
      addSketchEntityCommand('sk-2', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sk-2', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'p1',
        diameterMm: 12,
        construction: false,
      }),
      ensure2DFolderCommand('folder-2d'),
      autoSendSketchTo2DCommand('sk-2', { folderId: 'folder-2d' }),
      setActiveSketchCommand(null),
    ]);

    const res = resolveTargetSketchForSvgExtrude(store.getDocument(), (sk) => ({
      regionCount: sk.id === 'sk-2' ? 1 : 0,
    }));
    expect(res.sketch?.id).toBe('sk-2');
    expect(res.hasAnySketch).toBe(true);
  });
});
