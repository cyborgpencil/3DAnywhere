import { describe, expect, it } from 'vitest';
import {
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getScanNodes,
  renameProjectCommand,
  setActiveSketchCommand,
  updateScanNodeCommand,
  type DocumentChangeEvent,
  type ModeId,
} from '@3da/core';
import {
  buildHistoryEntryMeta,
  resolveActiveModeId,
  resolveHistoryTarget,
} from './globalUndoCoordinator';
import {
  clearScanRegistry,
  getLiveScanAttachments,
  getScanRecordForNode,
  upsertScanRecord,
} from './scanMode/scanRegistry';

describe('globalUndoCoordinator pure helpers', () => {
  it('resolves active workspace mode across all 8 modes with secondary mode priority', () => {
    expect(
      resolveActiveModeId({
        baseUiMode: 'sketch',
        camActive: false,
        materialsActive: false,
        meshActive: false,
        svgActive: false,
        scanActive: false,
        motionActive: false,
        measureActive: false,
      }),
    ).toBe('sketch');

    const secondaryCases: readonly [
      keyof Omit<Parameters<typeof resolveActiveModeId>[0], 'baseUiMode'>,
      ModeId,
    ][] = [
      ['camActive', 'cam'],
      ['materialsActive', 'materials'],
      ['meshActive', 'mesh'],
      ['svgActive', 'svg'],
      ['scanActive', 'scan'],
      ['motionActive', 'motion'],
      ['measureActive', 'measure'],
    ];

    for (const [flag, expected] of secondaryCases) {
      expect(
        resolveActiveModeId({
          baseUiMode: 'sketch',
          camActive: flag === 'camActive',
          materialsActive: flag === 'materialsActive',
          meshActive: flag === 'meshActive',
          svgActive: flag === 'svgActive',
          scanActive: flag === 'scanActive',
          motionActive: flag === 'motionActive',
          measureActive: flag === 'measureActive',
        }),
      ).toBe(expected);
    }
  });

  it('stamps and resolves originating modes across undo/redo including sketch creation rollback', () => {
    const initial = createDocument({ name: 'Global Undo' });
    const store = createDocumentStore(initial);
    const events: DocumentChangeEvent[] = [];
    store.on('change', (ev) => events.push(ev));

    let currentMode: ModeId = 'part';
    store.setHistoryMetaProvider((ctx) => buildHistoryEntryMeta(currentMode, ctx));

    // Action 1 in Part mode
    store.dispatch(renameProjectCommand('Part Edit'));

    // Action 2: Create sketch while coming from Part mode -> stamps modeId: 'sketch', beforeModeId: 'part'
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('XY plane missing');
    store.dispatch(createSketchCommand({ id: 'sk-created', planeId: xyId }));
    currentMode = 'sketch';

    // Action 3: Edit inside Materials mode
    store.applyTransient(setActiveSketchCommand(null));
    currentMode = 'materials';
    store.dispatch(renameProjectCommand('Material Edit'));

    // Undo Action 3 from Sketch -> targets Materials
    expect(store.undo()).toBe('document');
    const ev3 = events[events.length - 1];
    if (!ev3) throw new Error('Expected undo event 3');
    expect(resolveHistoryTarget(ev3)).toEqual({
      modeId: 'materials',
      activeSketchId: null,
      activeComponentId: initial.activeComponentId,
    });

    // Undo Action 2 (created sketch) -> sketch no longer exists, falls back to beforeModeId ('part')
    expect(store.undo()).toBe('document');
    const ev2 = events[events.length - 1];
    if (!ev2) throw new Error('Expected undo event 2');
    expect(resolveHistoryTarget(ev2)).toEqual({
      modeId: 'part',
      activeSketchId: null,
      activeComponentId: initial.activeComponentId,
    });

    // Redo Action 2 -> sketch exists again, targets 'sketch' with 'sk-created' active
    expect(store.redo()).toBe('document');
    const ev2Redo = events[events.length - 1];
    if (!ev2Redo) throw new Error('Expected redo event 2');
    expect(resolveHistoryTarget(ev2Redo)).toEqual({
      modeId: 'sketch',
      activeSketchId: 'sk-created',
      activeComponentId: initial.activeComponentId,
    });

    // Redo Action 3 -> targets 'materials'
    expect(store.redo()).toBe('document');
    const ev3Redo = events[events.length - 1];
    if (!ev3Redo) throw new Error('Expected redo event 3');
    expect(resolveHistoryTarget(ev3Redo)).toEqual({
      modeId: 'materials',
      activeSketchId: null,
      activeComponentId: initial.activeComponentId,
    });
  });

  it('restores prior Scan point cloud binary/record on undo and re-applies on redo', () => {
    clearScanRegistry();
    const doc = createDocument({ name: 'Scan Undo' });
    const store = createDocumentStore(doc);

    const cloudV1 = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0]),
      displayedPositions: new Float32Array([0, 0, 0, 10, 0, 0]),
      pointCount: 2,
      boundsMm: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 0, maxZ: 0 },
    };
    const binV1 = new Uint8Array([1, 2, 3, 4]);
    upsertScanRecord('scan-1', cloudV1, binV1);
    store.dispatch(
      addScanNodeCommand({
        id: 'scan-1',
        kind: 'scan',
        name: 'Scan 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        fileName: 'sample.ply',
        format: 'ply',
        sourceUnits: 'mm',
        pointCount: 2,
        displayedPointCount: 2,
        hasNormals: false,
        hasColors: false,
        triangleCount: 0,
        boundsMm: cloudV1.boundsMm,
        cropBoxMm: null,
        outlierSigma: null,
        decimationTargetFaces: null,
        reconstructed: false,
        byteLength: binV1.byteLength,
      }),
    );

    const cloudV2 = {
      ...cloudV1,
      positions: new Float32Array([0, 0, 0]),
      displayedPositions: new Float32Array([0, 0, 0]),
      pointCount: 1,
    };
    const binV2 = new Uint8Array([5, 6]);
    upsertScanRecord('scan-1', cloudV2, binV2);
    store.dispatch(
      updateScanNodeCommand(
        'scan-1',
        {
          pointCount: 1,
          displayedPointCount: 1,
          byteLength: binV2.byteLength,
        },
        'Crop scan',
      ),
    );

    const initialNode = getScanNodes(store.getDocument())[0];
    if (!initialNode) throw new Error('Expected initial scan node');
    expect(getScanRecordForNode(initialNode)?.binaryBytes).toEqual(binV2);

    expect(store.undo()).toBe('document');
    const undoneNode = getScanNodes(store.getDocument())[0];
    if (!undoneNode) throw new Error('Expected undone scan node');
    expect(undoneNode.pointCount).toBe(2);
    expect(getScanRecordForNode(undoneNode)?.binaryBytes).toEqual(binV1);
    expect(getLiveScanAttachments(store.getDocument())['scans/scan-1.bin']).toEqual(binV1);

    expect(store.redo()).toBe('document');
    const redoneNode = getScanNodes(store.getDocument())[0];
    if (!redoneNode) throw new Error('Expected redone scan node');
    expect(redoneNode.pointCount).toBe(1);
    expect(getScanRecordForNode(redoneNode)?.binaryBytes).toEqual(binV2);
    clearScanRegistry();
  });
});
