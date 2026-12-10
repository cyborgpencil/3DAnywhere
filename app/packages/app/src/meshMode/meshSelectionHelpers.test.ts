import { describe, expect, it } from 'vitest';
import { createCubeMesh, extrudeFaces } from '@3da/mesh';
import {
  convertMeshSelectionMode,
  expandMeshEdgeLoop,
  remapModelMeshSelection,
  selectAllMeshElements,
} from './meshSelectionHelpers';
import { meshHandleId } from './meshToWorldSolid';

describe('meshSelectionHelpers', () => {
  it('converts vertex -> edge -> face Blender-style and selects all', () => {
    const cube = createCubeMesh(10, 10, 10, 1);
    const handle = meshHandleId('m1');
    const allFaces = selectAllMeshElements(cube, 'm1', 'face');
    expect(allFaces).toHaveLength(6);

    const oneFace = [{ kind: 'face' as const, handleId: handle, faceId: 0 }];
    const edges = convertMeshSelectionMode(cube, 'm1', oneFace, 'edge');
    expect(edges).toHaveLength(4);
    const verts = convertMeshSelectionMode(cube, 'm1', edges, 'vertex');
    expect(verts).toHaveLength(4);
    const backToFace = convertMeshSelectionMode(cube, 'm1', verts, 'face');
    expect(backToFace).toEqual([{ kind: 'face', handleId: handle, faceId: 0 }]);
  });

  it('expands edge loops via Alt+click and remaps selection after extrude', () => {
    const cube = createCubeMesh(10, 10, 10, 2);
    const handle = meshHandleId('m1');
    const loop = expandMeshEdgeLoop(cube, 'm1', 0, [], 'replace');
    expect(loop.length).toBeGreaterThan(1);

    const ext = extrudeFaces(cube, [0], { distanceMm: 5 });
    const remapped = remapModelMeshSelection(
      [{ kind: 'face', handleId: handle, faceId: 0 }],
      'm1',
      ext.remap,
      2,
    );
    expect(remapped).toEqual([{ kind: 'face', handleId: handle, faceId: 0 }]);
  });
});
