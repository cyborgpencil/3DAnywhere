import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  isContainerNode,
  type DocumentNode,
  type NodeId,
  type ProjectDocument,
  type ScanNode,
} from '@3da/core';
import {
  ImportSafetyError,
  PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES,
  assertSafeZipPath,
} from '../safety/caps';
import { PROJECT_ARCHIVE_FORMAT, packProjectArchive, unpackProjectArchive } from './archive';

function makeDeterministicBytes(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    out[i] = (state >>> 24) & 0xff;
  }
  return out;
}

function makeScanNode(id: NodeId, parentId: NodeId, name: string, fileName: string): ScanNode {
  return {
    id,
    kind: 'scan',
    name,
    fileName,
    parentId,
    visible: true,
    locked: false,
    format: fileName.endsWith('.obj') ? 'obj' : 'ply',
    sourceUnits: 'mm',
    pointCount: 120,
    displayedPointCount: 120,
    hasNormals: true,
    hasColors: false,
    triangleCount: 200,
    boundsMm: { minX: -20, minY: -20, minZ: 0, maxX: 20, maxY: 20, maxZ: 20 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 64,
  };
}

function stripScanNodesFromDoc(doc: ProjectDocument): ProjectDocument {
  const scanIds = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'scan') scanIds.add(node.id);
  }
  if (scanIds.size === 0) return doc;
  const nextNodes: Record<NodeId, DocumentNode> = {};
  for (const [id, node] of Object.entries(doc.nodes)) {
    if (scanIds.has(id)) continue;
    if (isContainerNode(node) && node.childIds.some((cid) => scanIds.has(cid))) {
      nextNodes[id] = {
        ...node,
        childIds: node.childIds.filter((cid) => !scanIds.has(cid)),
      };
    } else {
      nextNodes[id] = node;
    }
  }
  return { ...doc, nodes: nextNodes };
}

function makeLegacyArchiveWithScan(schemaVersion: 16 | 17 | 18): {
  readonly bytes: Uint8Array;
  readonly scanBin: Uint8Array;
} {
  const doc = createDocument({ name: `LegacyV${String(schemaVersion)}.3da` });
  const scanNode = makeScanNode('scan-legacy', doc.activeComponentId, 'Scan 1', 'legacy.ply');
  const store = createDocumentStore(doc);
  store.dispatch(addScanNodeCommand(scanNode));
  const legacyDoc = { ...store.getDocument(), schemaVersion };
  const scanBin = makeDeterministicBytes(48, schemaVersion);
  const manifest = {
    format: PROJECT_ARCHIVE_FORMAT,
    schemaVersion,
    appVersion: '0.0.0',
    savedAt: 1,
    document: legacyDoc,
    workspace: null,
  };
  const bytes = zipSync({
    'project.json': strToU8(JSON.stringify(manifest)),
    'scans/scan-legacy.bin': scanBin,
  });
  return { bytes, scanBin };
}

describe('multi-scan archive round-trip, migration, and privacy stripping', () => {
  it('round-trips multiple named scans plus preserved raw original attachments offline', () => {
    const store = createDocumentStore(createDocument({ name: 'MultiScanOffline.3da' }));
    const compId = store.getDocument().activeComponentId;
    const collar = makeScanNode('scan-1', compId, 'Scan 1 — collar', 'collar.ply');
    const pad = makeScanNode('scan-2', compId, 'Scan 2 — pad', 'pad.obj');
    store.dispatch(addScanNodeCommand(collar));
    store.dispatch(addScanNodeCommand(pad));

    const bin1 = makeDeterministicBytes(64, 1);
    const bin2 = makeDeterministicBytes(64, 2);
    const orig1 = makeDeterministicBytes(96, 3);
    const orig2 = makeDeterministicBytes(96, 4);

    const packed = packProjectArchive({
      document: store.getDocument(),
      savedAt: 42,
      attachments: {
        'scans/scan-1.bin': bin1,
        'scans/scan-2.bin': bin2,
        'scans/scan-1.orig.ply': orig1,
        'scans/scan-2.orig.obj': orig2,
      },
    });
    const reopened = unpackProjectArchive(packed);

    expect(reopened.document.nodes['scan-1']).toEqual(collar);
    expect(reopened.document.nodes['scan-2']).toEqual(pad);
    const parent = reopened.document.nodes[compId];
    expect(parent && isContainerNode(parent) ? parent.childIds : []).toEqual(
      expect.arrayContaining(['scan-1', 'scan-2']),
    );
    expect(reopened.attachments['scans/scan-1.bin']).toEqual(bin1);
    expect(reopened.attachments['scans/scan-2.bin']).toEqual(bin2);
    expect(reopened.attachments['scans/scan-1.orig.ply']).toEqual(orig1);
    expect(reopened.attachments['scans/scan-2.orig.obj']).toEqual(orig2);
  });

  it('migrates schema 16, 17, and 18 archives containing scans to CURRENT_SCHEMA_VERSION cleanly', () => {
    for (const version of [16, 17, 18] as const) {
      const { bytes, scanBin } = makeLegacyArchiveWithScan(version);
      const reopened = unpackProjectArchive(bytes);
      expect(reopened.schemaVersion).toBe(version);
      expect(reopened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(reopened.document.nodes['scan-legacy']?.kind).toBe('scan');
      expect(reopened.attachments['scans/scan-legacy.bin']).toEqual(scanBin);
    }
  });

  it('strips ScanNodes, container childIds, and scans/* attachments for privacy-safe sharing', () => {
    const store = createDocumentStore(createDocument({ name: 'SharedWithoutScans.3da' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(addScanNodeCommand(makeScanNode('scan-priv', compId, 'Scan 1', 'ref.ply')));
    const beforeDoc = store.getDocument();
    const beforeNodeCount = Object.keys(beforeDoc.nodes).length;

    const strippedDoc = stripScanNodesFromDoc(beforeDoc);
    const packed = packProjectArchive({
      document: strippedDoc,
      savedAt: 99,
      attachments: {},
    });
    const reopened = unpackProjectArchive(packed);

    expect(Object.keys(reopened.document.nodes).length).toBe(beforeNodeCount - 1);
    expect(
      Object.values(reopened.document.nodes).filter((node) => node.kind === 'scan'),
    ).toHaveLength(0);
    for (const node of Object.values(reopened.document.nodes)) {
      if (isContainerNode(node)) {
        expect(node.childIds).not.toContain('scan-priv');
        for (const childId of node.childIds) {
          expect(reopened.document.nodes[childId]).toBeDefined();
        }
      }
    }
    expect(
      Object.keys(reopened.attachments).filter((path) => path.startsWith('scans/')),
    ).toHaveLength(0);
    expect(reopened.document.nodes[compId]?.kind).toBe('component');
  });

  it('rejects path-traversal scan attachments and keeps multi-scan unzipped budget >= 256 MiB', () => {
    try {
      assertSafeZipPath('scans/../escape.bin');
      expect.unreachable('Expected ImportSafetyError for traversal path');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(ImportSafetyError);
      expect((err as ImportSafetyError).code).toBe('path');
    }
    expect(PROJECT_WITH_IMAGES_MAX_UNZIPPED_BYTES).toBeGreaterThanOrEqual(256 * 1024 * 1024);
  });
});
