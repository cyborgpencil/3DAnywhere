// @vitest-environment jsdom
import {
  addDrawLayerCommand,
  addSketchEntityCommand,
  addSvgDocumentCommand,
  createDefaultSvgDocumentDefaults,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  find2DFolder,
  findBasePlaneId,
  getSketchNode,
  moveSketchToDrawContainerCommand,
  setNodeVisibilityCommand,
  type SvgDocumentNode,
} from '@3da/core';
import { commandsForSvgImport, getDocumentSketches, parseSvgMarkup, sketchesToSvg } from '@3da/io';
import { describe, expect, it } from 'vitest';

function createSeqIds(): () => string {
  let n = 0;
  return () => `id-${String(++n)}`;
}

function addLineSketch(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  name: string,
): void {
  store.dispatchBatch('Sketch', [
    createSketchCommand({ id: sketchId, name, activate: true }),
    addSketchEntityCommand(sketchId, {
      id: `${sketchId}-p1`,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: `${sketchId}-p2`,
      kind: 'point',
      xMm: 50,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: `${sketchId}-l1`,
      kind: 'line',
      startPointId: `${sketchId}-p1`,
      endPointId: `${sketchId}-p2`,
      construction: false,
    }),
  ]);
}

function makeTestSvgDoc(id: string, folderId: string, planeId: string): SvgDocumentNode {
  return {
    id,
    kind: 'svg-document',
    name: 'SVG Document',
    parentId: folderId,
    planeId,
    visible: true,
    locked: false,
    childIds: [],
    ...createDefaultSvgDocumentDefaults('a4'),
  };
}

describe('svgExport artboard & getDocumentSketches', () => {
  it('formats artboard width, height, viewBox, dpi, and background rect across modes', () => {
    const store = createDocumentStore(createDocument());
    addLineSketch(store, 'sk-art', 'Plate');
    const sketch = getSketchNode(store.getDocument(), 'sk-art');
    if (!sketch) throw new Error('missing sketch');

    const whiteSvg = sketchesToSvg([sketch], {
      unit: 'mm',
      artboard: {
        widthMm: 210,
        heightMm: 297,
        viewBox: { x: -105, y: -148.5, width: 210, height: 297 },
        background: { kind: 'white' },
      },
    });
    expect(whiteSvg).toContain('width="210mm" height="297mm"');
    expect(whiteSvg).toContain('viewBox="-105 -148.5 210 297"');
    expect(whiteSvg).toContain('<rect data-artboard-bg="true"');
    expect(whiteSvg).toContain('fill="#ffffff"');

    const pxDpiSvg = sketchesToSvg([sketch], {
      unit: 'px',
      artboard: {
        widthMm: 25.4,
        heightMm: 50.8,
        viewBox: { x: 0, y: 0, width: 25.4, height: 50.8 },
        dpi: 72,
        background: { kind: 'color', colorHex: '#123456' },
      },
    });
    expect(pxDpiSvg).toContain('width="72px" height="144px"');
    expect(pxDpiSvg).toContain('viewBox="0 0 72 144"');
    expect(pxDpiSvg).toContain('fill="#123456"');

    const transparentSvg = sketchesToSvg([sketch], {
      unit: 'in',
      artboard: {
        widthMm: 254,
        heightMm: 127,
        viewBox: { x: -127, y: -63.5, width: 254, height: 127 },
        background: { kind: 'transparent' },
      },
    });
    expect(transparentSvg).toContain('width="10in" height="5in"');
    expect(transparentSvg).not.toContain('data-artboard-bg');

    const gridSvg = sketchesToSvg([sketch], {
      unit: 'mm',
      artboard: {
        widthMm: 100,
        heightMm: 100,
        viewBox: { x: 0, y: 0, width: 100, height: 100 },
        background: { kind: 'grid' },
      },
    });
    expect(gridSvg).not.toContain('data-artboard-bg');
  });

  it('collects visible direct and nested-layer sketches inside an SvgDocumentNode', () => {
    const store = createDocumentStore(createDocument());
    const doc = store.getDocument();
    const folderId = find2DFolder(doc)?.id ?? 'folder-2d';
    const xyId = findBasePlaneId(doc, 'XY') ?? 'plane-xy';

    store.dispatch(addSvgDocumentCommand(makeTestSvgDoc('svg-doc-1', folderId, xyId), folderId));
    store.dispatch(
      addDrawLayerCommand(
        { id: 'layer-sub', name: 'Cut', color: '#2ec4b6', intent: 'cut' },
        'svg-doc-1',
      ),
    );
    addLineSketch(store, 'sk-direct', 'Direct');
    addLineSketch(store, 'sk-layer', 'InLayer');
    addLineSketch(store, 'sk-hidden', 'Hidden');
    store.dispatch(moveSketchToDrawContainerCommand('sk-direct', 'svg-doc-1'));
    store.dispatch(moveSketchToDrawContainerCommand('sk-layer', 'layer-sub'));
    store.dispatch(moveSketchToDrawContainerCommand('sk-hidden', 'svg-doc-1'));
    store.dispatch(setNodeVisibilityCommand('sk-hidden', false));

    const names = getDocumentSketches(store.getDocument(), 'svg-doc-1').map((s) => s.name);
    expect(names).toEqual(['InLayer', 'Direct']);
  });
});

describe('commandsForSvgImport into SvgDocumentNode', () => {
  it('places imported sketch inside unlocked SvgDocumentNode in a single undo batch', () => {
    const store = createDocumentStore(createDocument());
    const doc0 = store.getDocument();
    const folderId = find2DFolder(doc0)?.id ?? 'folder-2d';
    const xyId = findBasePlaneId(doc0, 'XY') ?? 'plane-xy';
    store.dispatch(
      addSvgDocumentCommand(makeTestSvgDoc('svg-doc-target', folderId, xyId), folderId),
    );

    const parsed = parseSvgMarkup(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="40mm" viewBox="0 0 40 40"><rect x="5" y="5" width="20" height="10"/></svg>',
      { sourceName: 'box.svg' },
    );
    const built = commandsForSvgImport(store.getDocument(), parsed, {
      place: 'document',
      targetDocumentId: 'svg-doc-target',
      ids: createSeqIds(),
    });
    expect(store.dispatchBatch('Import SVG', built.commands)).toBe(true);
    const docAfter = store.getDocument();
    const sketchNode = built.sketchId ? docAfter.nodes[built.sketchId] : undefined;
    expect(sketchNode?.kind).toBe('sketch');
    expect(sketchNode?.parentId).toBe('svg-doc-target');

    expect(store.undo()).toBe('document');
    expect(built.sketchId ? store.getDocument().nodes[built.sketchId] : undefined).toBeUndefined();
  });
});
