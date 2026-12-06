import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import type { ProjectedGeometry } from '../../../features/sketch-on-face/src/projectEdges';
import {
  countProjectResult,
  createInitialProjectDraft,
  projectNoteFor,
  projectSummary,
  type ProjectDraft,
} from './projectCompute';

const SKETCH = { id: 'sk-2', name: 'Sketch 2' } as SketchNode;
const bodyName = () => 'Extrude 1';

function sampleGeometry(overrides?: Partial<ProjectedGeometry>): ProjectedGeometry {
  return {
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ],
    segments: [
      { a: 0, b: 1, ref: { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:1' } },
      { a: 1, b: 2, ref: null },
    ],
    strayPoints: [],
    skipped: 0,
    copyReasons: { curvedEdges: 0, curvedFaces: 0, untaggedSegments: 0 },
    ...overrides,
  };
}

describe('projectCompute summary, counts, and copy-reason notes', () => {
  it('counts linked vs copied segments under Link and Copy modes', () => {
    const geom = sampleGeometry({ strayPoints: [{ x: 2, y: 3 }] });
    expect(countProjectResult(geom, 'link')).toEqual({ linked: 1, copied: 1, points: 1 });
    expect(countProjectResult(geom, 'copy')).toEqual({ linked: 0, copied: 2, points: 1 });
  });

  it('includes linked and copied counts in projectSummary when picks exist', () => {
    const draft: ProjectDraft = {
      ...createInitialProjectDraft('sk-2'),
      pick: 'faces',
      picks: [{ kind: 'face', handleId: 'b1', faceId: 100 }],
    };
    const empty = createInitialProjectDraft('sk-2');
    expect(projectSummary(empty, SKETCH, bodyName)).toBe('Click ghosted body edges to pick them');
    expect(projectSummary(draft, SKETCH, bodyName, sampleGeometry())).toBe(
      '1 face from Extrude 1 onto Sketch 2 · 1 linked, 1 copied',
    );
    expect(
      projectSummary(
        { ...draft, result: 'copy' },
        SKETCH,
        bodyName,
        sampleGeometry({
          segments: [{ a: 0, b: 1, ref: { featureId: 'ex-1', roleA: 'a', roleB: 'b' } }],
        }),
      ),
    ).toBe('1 face from Extrude 1 onto Sketch 2 · 1 copied');
  });

  it('formats clear reasons in projectNoteFor for curved faces, curved edges, untagged edges, and skipped square edges', () => {
    expect(projectNoteFor(false, 'link', sampleGeometry())).toContain('Turn on a body');

    expect(
      projectNoteFor(
        true,
        'link',
        sampleGeometry({
          segments: [{ a: 0, b: 1, ref: null }],
          copyReasons: { curvedEdges: 0, curvedFaces: 1, untaggedSegments: 0 },
        }),
      ),
    ).toBe('1 curved face copied (non-planar faces have no stable tag).');

    expect(
      projectNoteFor(
        true,
        'link',
        sampleGeometry({
          segments: [{ a: 0, b: 1, ref: null }],
          copyReasons: { curvedEdges: 1, curvedFaces: 0, untaggedSegments: 0 },
        }),
      ),
    ).toBe('1 curved edge copied (curved kernel faces are untagged).');

    expect(
      projectNoteFor(
        true,
        'link',
        sampleGeometry({
          segments: [{ a: 0, b: 1, ref: null }],
          skipped: 2,
          copyReasons: { curvedEdges: 0, curvedFaces: 0, untaggedSegments: 1 },
        }),
      ),
    ).toBe(
      '1 edge has no stable tag to follow and will be copied. 2 edges stand square to the plane and are skipped.',
    );

    expect(
      projectNoteFor(
        true,
        'link',
        sampleGeometry({
          segments: [{ a: 0, b: 1, ref: { featureId: 'ex-1', roleA: 'a', roleB: 'b' } }],
          copyReasons: { curvedEdges: 0, curvedFaces: 0, untaggedSegments: 0 },
        }),
      ),
    ).toBeNull();

    expect(
      projectNoteFor(
        true,
        'copy',
        sampleGeometry({
          copyReasons: { curvedEdges: 1, curvedFaces: 1, untaggedSegments: 0 },
        }),
      ),
    ).toBeNull();
  });
});
