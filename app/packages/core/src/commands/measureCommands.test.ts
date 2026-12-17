import { describe, expect, it } from 'vitest';
import { createDocument } from '../document/factory';
import { validateDocumentMeasureData } from '../document/measureValidation';
import {
  normalizeParameterName,
  removeMeasureSetCommand,
  removeProjectParameterCommand,
  renameMeasureSetCommand,
  setProjectParameterCommand,
  upsertMeasureSetCommand,
} from './measureCommands';

describe('measureCommands (Schema 17 parameters & measurement sets)', () => {
  it('normalizes parameter names and upserts/removes parameters cleanly', () => {
    expect(normalizeParameterName('  Bracket Width (mm) ')).toBe('bracket_width_mm');
    expect(normalizeParameterName('42 hole')).toBe('p_42_hole');
    expect(normalizeParameterName('   ')).toBe('param');

    let doc = createDocument();
    doc = setProjectParameterCommand('Bracket Width', 42.3).apply(doc).nextDoc;
    expect(doc.parameters).toEqual([{ name: 'bracket_width', valueMm: 42.3 }]);

    doc = setProjectParameterCommand('bracket_width', 45.0).apply(doc).nextDoc;
    expect(doc.parameters).toEqual([{ name: 'bracket_width', valueMm: 45.0 }]);

    doc = removeProjectParameterCommand('bracket_width').apply(doc).nextDoc;
    expect(doc.parameters).toEqual([]);
  });

  it('upserts, renames, validates and removes measurement sets', () => {
    let doc = createDocument();
    doc = upsertMeasureSetCommand({
      id: 'set-1',
      name: 'Bracket Top',
      photoLabel: 'bracket.png',
      imageId: 'img-1',
      photoWidth: 800,
      photoHeight: 600,
      calibration: {
        kind: 'scale',
        mmPerPx: 0.25,
        imageToPlane: null,
        confidenceMm: 0.2,
        label: 'Two points',
      },
      entries: [
        {
          id: 1,
          tool: 'p2p',
          points: [
            { x: 10, y: 10 },
            { x: 110, y: 10 },
          ],
        },
        {
          id: 2,
          tool: 'note',
          points: [
            { x: 50, y: 50 },
            { x: 80, y: 30 },
          ],
          text: 'Tab',
        },
      ],
      unit: 'mm',
      snap: '0.1mm',
    }).apply(doc).nextDoc;

    expect(doc.measureSets).toHaveLength(1);
    expect(() => {
      validateDocumentMeasureData(doc);
    }).not.toThrow();

    doc = renameMeasureSetCommand('set-1', 'Bracket Revised').apply(doc).nextDoc;
    expect(doc.measureSets?.[0]?.name).toBe('Bracket Revised');

    doc = removeMeasureSetCommand('set-1').apply(doc).nextDoc;
    expect(doc.measureSets).toEqual([]);
  });

  it('rejects invalid parameters and measurement sets', () => {
    expect(() => setProjectParameterCommand('bad', -5)).toThrow(/finite positive/i);
    const doc = createDocument();
    expect(() => {
      validateDocumentMeasureData({
        ...doc,
        parameters: [{ name: 'invalid name', valueMm: 10 }],
      });
    }).toThrow(/invalid name/i);
  });
});
