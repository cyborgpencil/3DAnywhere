import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createDocument, createDefaultWorkspace } from '@3da/core';
import {
  migrateDocument,
  needsMigration,
  packProjectArchive,
  unpackProjectArchive,
} from './archive';

/** One golden `.3da` per schema version (`ARCHITECTURE.md` §14, `TESTING.md`). */
function goldenArchive(version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 16): Uint8Array {
  const url = new URL(`./golden/schema-${String(version)}.project.json`, import.meta.url);
  return zipSync({ 'project.json': strToU8(readFileSync(url, 'utf8')) });
}

describe('project file schema versions (golden per version)', () => {
  it('opens the schema 1 golden file, migrates it to the current schema, with no workspace', () => {
    const opened = unpackProjectArchive(goldenArchive(1));
    expect(opened.schemaVersion).toBe(1);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.name).toBe('Golden');
    expect(opened.document.activeSketchId).toBe('sk1');
    expect(opened.workspace).toBeNull();
  });

  it('opens the schema 2 golden file, migrates to schema 3, and preserves its workspace section', () => {
    const opened = unpackProjectArchive(goldenArchive(2));
    expect(opened.schemaVersion).toBe(2);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.workspace?.mode).toBe('sketch');
    expect(opened.workspace?.sketchTool).toEqual({
      id: 'sketch.rect',
      lockedParams: { width: 30 },
    });
    expect(opened.workspace?.panels).toEqual({
      outliner: true,
      outlinerDocked: false,
      features: true,
    });
    expect(opened.workspace?.camera?.projection).toBe('perspective');
    expect(opened.workspace?.viewLock).toBe('top');
    expect(opened.workspace?.selection.sketchEntityIds).toEqual(['p1']);
    expect(opened.workspace?.selection.xray).toBe(true);
  });

  it('opens the schema 3 golden file with its ImageNode and migrates to current schema', () => {
    const opened = unpackProjectArchive(goldenArchive(3));
    expect(opened.schemaVersion).toBe(3);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const img = opened.document.nodes['img-1'];
    expect(img?.kind).toBe('image');
    if (img?.kind === 'image') {
      expect(img.mime).toBe('image/png');
      expect(img.pixelWidth).toBe(800);
    }
    expect(opened.workspace?.selection.outlinerNodeId).toBe('img-1');
  });

  it('opens the schema 4 golden file with its LinearPatternFeature', () => {
    const opened = unpackProjectArchive(goldenArchive(4));
    expect(opened.schemaVersion).toBe(4);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features[0]).toMatchObject({
        kind: 'linear-pattern',
        bodyId: 'ex-1',
        count: 4,
        distanceMode: 'spacing',
        distanceMm: 20,
        result: 'join',
      });
    }
  });

  it('opens the schema 5 golden file with camera/free planes, Extrude intersect, and Move rotation', () => {
    const opened = unpackProjectArchive(goldenArchive(5));
    expect(opened.schemaVersion).toBe(5);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const vp = opened.document.nodes['vp1'];
    const fp = opened.document.nodes['fp1'];
    expect(vp?.kind === 'plane' && vp.source.kind).toBe('camera');
    expect(fp?.kind === 'plane' && fp.source.kind).toBe('free');
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features[1]).toMatchObject({ kind: 'extrude', operation: 'intersect' });
      expect(comp.features[2]).toMatchObject({
        kind: 'move',
        rotationDeg: { x: 0, y: 15, z: 0 },
      });
    }
  });

  it('opens the schema 6 golden file with construction planes, axis, point, and nested component', () => {
    const opened = unpackProjectArchive(goldenArchive(6));
    expect(opened.schemaVersion).toBe(6);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.activeComponentId).toBe('cmp-sub');
    const plOff = opened.document.nodes['pl-off'];
    const plAng = opened.document.nodes['pl-ang'];
    const ax1 = opened.document.nodes['ax-1'];
    const pt1 = opened.document.nodes['pt-1'];
    expect(plOff?.kind === 'plane' && plOff.source.kind).toBe('offset');
    expect(plAng?.kind === 'plane' && plAng.source.kind).toBe('angle');
    expect(ax1?.kind).toBe('axis');
    expect(pt1?.kind === 'point' && pt1.positionMm).toEqual({ x: 15, y: 25, z: 10 });
  });

  it('opens the schema 7 golden file with shell, draft, sweep, loft, circular-pattern, mirror-body, and direct-edit features', () => {
    const opened = unpackProjectArchive(goldenArchive(7));
    expect(opened.schemaVersion).toBe(7);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features.map((f) => f.kind)).toEqual([
        'extrude',
        'shell',
        'draft',
        'sweep',
        'loft',
        'circular-pattern',
        'mirror-body',
        'direct-edit',
      ]);
    }
  });

  it('opens the schema 8 golden file with CAM setup, tools, and operations', () => {
    const opened = unpackProjectArchive(goldenArchive(8));
    expect(opened.schemaVersion).toBe(8);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.cam?.setup.machine).toBe('carvera-air');
    expect(opened.document.cam?.tools).toHaveLength(1);
    expect(opened.document.cam?.operations[0]?.kind).toBe('parallel-finishing');
  });

  it('refuses an invalid CAM payload in schema 8 archives', () => {
    const doc = {
      ...createDocument({ name: 'Bad CAM' }),
      cam: { setup: { mode: 'bad' }, tools: [], operations: [] },
    };
    const manifest = { format: '3da', schemaVersion: 8, document: doc };
    expect(() =>
      unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) })),
    ).toThrow(/Invalid CAM stock mode/);
  });

  it('opens the schema 9 golden file with bodyStyles and refuses malformed bodyStyles', () => {
    const opened = unpackProjectArchive(goldenArchive(9));
    expect(opened.schemaVersion).toBe(9);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.bodyStyles?.['ex-1']).toEqual({
      colorHex: '#2EC4C6',
      preset: 'pla-teal',
      roughness: 0.45,
      metalness: 0.05,
    });
    const badDoc = {
      ...createDocument({ name: 'Bad mat' }),
      bodyStyles: { 'ex-1': { colorHex: 'red', roughness: 0.5, metalness: 0 } },
    };
    const manifest = { format: '3da', schemaVersion: 9, document: badDoc };
    expect(() =>
      unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) })),
    ).toThrow(/Invalid material color/);
  });

  it('opens the schema 10 golden file with a Bridge feature and refuses invalid bridge payloads', () => {
    const opened = unpackProjectArchive(goldenArchive(10));
    expect(opened.schemaVersion).toBe(10);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features[0]).toMatchObject({
        kind: 'bridge',
        operation: 'new-body',
        profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
      });
    }
    const base = createDocument({ name: 'Bad bridge' });
    const cmp = base.nodes[base.activeComponentId];
    if (cmp?.kind === 'component') {
      const badDoc = {
        ...base,
        nodes: {
          ...base.nodes,
          [cmp.id]: {
            ...cmp,
            features: [{ id: 'b1', kind: 'bridge', name: 'Bridge 1', suppressed: false }],
          },
        },
      };
      const manifest = { format: '3da', schemaVersion: 10, document: badDoc };
      expect(() =>
        unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) })),
      ).toThrow(/invalid bridge feature/i);

      // Additive Support-mode Bridge fields round-trip on Schema 10 without a schema bump.
      const supportBridge = {
        id: 'b-sup',
        kind: 'bridge' as const,
        name: 'Bridge 2',
        suppressed: false,
        mode: 'support' as const,
        nodeA: { sketchId: 'sk1', pointId: 'pt1' },
        direction: '-z' as const,
        breakawayGapMm: 0.2,
        contactEnd: 'taper' as const,
        profile: { kind: 'rect' as const, widthMm: 10, thicknessMm: 6 },
        rotationDeg: 0,
        operation: 'new-body' as const,
      };
      const supportDoc = {
        ...base,
        nodes: { ...base.nodes, [cmp.id]: { ...cmp, features: [supportBridge] } },
      };
      const roundTrip = unpackProjectArchive(packProjectArchive({ document: supportDoc }));
      const rtComp = roundTrip.document.nodes[roundTrip.document.activeComponentId];
      expect(rtComp?.kind).toBe('component');
      if (rtComp?.kind === 'component') {
        expect(rtComp.features[0]).toMatchObject(supportBridge);
      }

      for (const badPatch of [
        { breakawayGapMm: -0.2 },
        { direction: 'diagonal' },
        { contactEnd: 'flange' },
      ]) {
        const badSupportDoc = {
          ...base,
          nodes: {
            ...base.nodes,
            [cmp.id]: { ...cmp, features: [{ ...supportBridge, ...badPatch }] },
          },
        };
        const badManifest = { format: '3da', schemaVersion: 10, document: badSupportDoc };
        expect(() =>
          unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(badManifest)) })),
        ).toThrow(/invalid bridge feature/i);
      }
    }
  });

  it('opens the schema 11 golden file with CAM v1 multi-setup, materials, holders, and refuses invalid setups', () => {
    const opened = unpackProjectArchive(goldenArchive(11));
    expect(opened.schemaVersion).toBe(11);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.document.cam?.setups).toHaveLength(2);
    expect(opened.document.cam?.setups?.[1]?.setup.wcsCode).toBe('G59.1');
    expect(opened.document.cam?.tools[0]?.holder?.gaugeLengthMm).toBe(25.5);
    expect(opened.document.cam?.operations[0]?.kind).toBe('contour-2d');

    const badDoc = {
      ...createDocument({ name: 'Bad CAM v11' }),
      cam: {
        setup: {
          mode: 'bbox-margin',
          marginXyMm: 2,
          marginZTopMm: 1,
          marginZBottomMm: 0,
          wcsOrigin: 'stock-top-center',
          wcsCode: 'G54',
          machine: 'carvera-air',
          safeZMm: 5,
        },
        tools: [],
        operations: [],
        materials: [{ id: 'm1', name: 'Bad', category: 'plutonium', hardnessClass: 'high' }],
      },
    };
    const manifest = { format: '3da', schemaVersion: 11, document: badDoc };
    expect(() =>
      unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) })),
    ).toThrow(/Invalid CAM material category/);
  });

  it('refuses a file from a newer schema and an invalid one', () => {
    const newer = {
      ...createDocument({ name: 'Newer' }),
      schemaVersion: CURRENT_SCHEMA_VERSION + 1,
    };
    expect(() => migrateDocument(newer)).toThrow(/needs a newer app/);
    const broken = { ...createDocument({ name: 'Broken' }), schemaVersion: 0 };
    expect(() => migrateDocument(broken)).toThrow(/invalid schema version/);
    expect(needsMigration({ ...newer, schemaVersion: 1 })).toBe(true);
    expect(needsMigration(createDocument({ name: 'Now' }))).toBe(false);
  });

  it('round-trips the workspace section through pack and unpack (schema 2)', () => {
    const document = createDocument({ name: 'Round trip' });
    const workspace = {
      ...createDefaultWorkspace('part'),
      toolPanel: {
        tool: 'extrude',
        draft: { distanceMm: 12.5, direction: 'positive' },
        editingFeatureId: null,
      },
      ghostedIds: ['a', 'b'],
    };
    const bytes = packProjectArchive({ document, workspace, savedAt: 1 });
    const manifest = JSON.parse(
      strFromU8(unzipSync(bytes)['project.json'] ?? new Uint8Array()),
    ) as {
      readonly schemaVersion: number;
      readonly workspace: unknown;
    };
    expect(manifest.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(manifest.workspace).toEqual(workspace);
    expect(unpackProjectArchive(bytes).workspace).toEqual(workspace);
  });

  it('drops damaged workspace fields instead of refusing the project', () => {
    const document = createDocument({ name: 'Damaged' });
    const manifest = {
      format: '3da',
      schemaVersion: 2,
      document,
      workspace: { mode: 'part', camera: { zoom: 'x' }, panels: 'bad', ghostedIds: [1, 'k'] },
    };
    const opened = unpackProjectArchive(
      zipSync({ 'project.json': strToU8(JSON.stringify(manifest)) }),
    );
    expect(opened.workspace?.mode).toBe('part');
    expect(opened.workspace?.camera).toBeNull();
    expect(opened.workspace?.panels.outliner).toBe(false);
    expect(opened.workspace?.ghostedIds).toEqual(['k']);
  });

  it('migrates schema 11..15 documents cleanly to current schema 16 and round-trips TopoSignature', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(16);
    for (const v of [11, 12, 13, 14, 15]) {
      const older = { ...createDocument({ name: `MigrateV${String(v)}` }), schemaVersion: v };
      expect(needsMigration(older)).toBe(true);
      expect(migrateDocument(older).schemaVersion).toBe(16);
    }

    const doc = createDocument({ name: 'Schema15Topo' });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('missing component');
    const docWithTopo = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: [
            {
              id: 'hol-1',
              kind: 'hole' as const,
              name: 'Hole 1',
              suppressed: false,
              face: {
                kind: 'face' as const,
                featureId: 'ex-1',
                role: 'cap:end#1',
                topo: {
                  version: 1 as const,
                  geomType: 'plane' as const,
                  normal: { x: 0, y: 0, z: 1 },
                  normalizedCentroid: { x: 0.75, y: 0.5, z: 1 },
                  splitIndex: 1,
                },
              },
              pointsMm: [{ x: 10, y: 10 }],
              holeType: 'simple' as const,
              diameterMm: 5,
              depth: 'through' as const,
            },
            {
              id: 'fil-1',
              kind: 'fillet' as const,
              mode: 'fillet' as const,
              name: 'Fillet 1',
              suppressed: false,
              edges: [
                {
                  featureId: 'ex-1',
                  roleA: 'cap:end',
                  roleB: 'side:s1',
                  topo: {
                    version: 1 as const,
                    normal: { x: 1, y: 0, z: 0 },
                    normalizedCentroid: { x: 0.5, y: 0, z: 1 },
                    adjacentRoles: ['cap:end', 'side:s1'],
                  },
                },
              ],
              radiusMm: 2,
              tangentChain: false,
            },
          ],
        },
      },
    };
    const bytes = packProjectArchive({
      document: docWithTopo,
      workspace: createDefaultWorkspace('part'),
      savedAt: 1,
    });
    const reopened = unpackProjectArchive(bytes);
    expect(reopened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const rComp = reopened.document.nodes[reopened.document.activeComponentId];
    expect(rComp?.kind).toBe('component');
    if (rComp?.kind === 'component') {
      const hole = rComp.features[0];
      expect(hole?.kind === 'hole' ? hole.face.topo?.splitIndex : -1).toBe(1);
    }

    const badDoc = {
      format: '3da',
      schemaVersion: 15,
      document: {
        ...docWithTopo,
        nodes: {
          ...docWithTopo.nodes,
          [comp.id]: {
            ...docWithTopo.nodes[comp.id],
            features: [
              {
                ...comp.features[0],
                id: 'fil-bad',
                kind: 'fillet',
                mode: 'fillet',
                name: 'Bad Fillet',
                suppressed: false,
                edges: [
                  {
                    featureId: 'ex-1',
                    roleA: 'cap:end',
                    roleB: 'side:s1',
                    topo: { version: 99 },
                  },
                ],
                radiusMm: 2,
                tangentChain: false,
              },
            ],
          },
        },
      },
      workspace: null,
    };
    expect(() =>
      unpackProjectArchive(zipSync({ 'project.json': strToU8(JSON.stringify(badDoc)) })),
    ).toThrow(/invalid edge reference/);
  });

  it('opens the schema 16 golden file with 2D folder, DrawLayerNode, SvgDocumentNode, and rejects invalid Draw nodes', () => {
    const opened = unpackProjectArchive(goldenArchive(16));
    expect(opened.schemaVersion).toBe(16);
    expect(opened.document.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    const folder = opened.document.nodes['folder-2d'];
    expect(folder?.kind === 'folder' && folder.role).toBe('2d');
    const layer = opened.document.nodes['layer-cut'];
    expect(layer?.kind).toBe('draw-layer');
    const svgDoc = opened.document.nodes['svg-doc-1'];
    expect(svgDoc?.kind === 'svg-document' && svgDoc.preset).toBe('a4');

    const roundTrip = unpackProjectArchive(
      packProjectArchive({
        document: opened.document,
        workspace: createDefaultWorkspace('draw'),
        savedAt: 1,
      }),
    );
    expect(roundTrip.document.nodes['svg-doc-1']).toEqual(svgDoc);
    expect(roundTrip.workspace?.mode).toBe('draw');

    const badLayer = {
      ...opened.document,
      nodes: {
        ...opened.document.nodes,
        'layer-cut': {
          ...(layer as Record<string, unknown>),
          color: 'red',
        },
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 16, document: badLayer }),
          ),
        }),
      ),
    ).toThrow(/hex colour/i);

    const badSvgDoc = {
      ...opened.document,
      nodes: {
        ...opened.document.nodes,
        'svg-doc-1': {
          ...(svgDoc as Record<string, unknown>),
          widthMm: 0,
        },
      },
    };
    expect(() =>
      unpackProjectArchive(
        zipSync({
          'project.json': strToU8(
            JSON.stringify({ format: '3da', schemaVersion: 16, document: badSvgDoc }),
          ),
        }),
      ),
    ).toThrow(/dimensions must be finite/i);
  });
});
