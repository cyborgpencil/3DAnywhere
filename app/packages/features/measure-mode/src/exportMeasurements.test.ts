import { describe, expect, it } from 'vitest';
import type { PhotoCalibration } from '../../photo-calibration/src/index';
import {
  buildCsv,
  buildDxf,
  buildJson,
  buildSvg,
  exportableRows,
  exportFileName,
  metricCell,
} from './exportMeasurements';
import { buildMeasurement } from './measureEngine';
import type { MeasureEntry } from './measureTypes';
import type { ResultRow } from './ui/resultFormat';

const scaleCal: PhotoCalibration = {
  kind: 'two-point',
  mmPerPx: 0.25,
  imageToPlane: null,
  confidenceMm: 0.3,
  label: '0.2500 mm/px',
};

function row(entry: MeasureEntry, cal: PhotoCalibration = scaleCal): ResultRow {
  return { entry, build: buildMeasurement(entry.tool, entry.points, cal) };
}

const distanceRow = row({
  id: 1,
  tool: 'p2p',
  points: [
    { x: 0, y: 0 },
    { x: 160, y: 120 },
  ],
});

/** A polyline entry carrying the optional free-text note some entries have. */
const notedEntry = {
  id: 2,
  tool: 'polyline' as const,
  points: [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 80 },
  ],
  text: 'Edge, "A"',
};
const polylineRow = row(notedEntry);

const circleRow = row({
  id: 3,
  tool: 'circle',
  points: [0, 120, 240].map((d) => ({
    x: 100 + 40 * Math.cos((d * Math.PI) / 180),
    y: 100 + 40 * Math.sin((d * Math.PI) / 180),
  })),
});

const rows: readonly ResultRow[] = [distanceRow, polylineRow];
const photo = { width: 400, height: 300 };

describe('exportableRows and exportFileName', () => {
  it('drops rows whose picks formed no shape', () => {
    const none: ResultRow = { entry: { id: 9, tool: 'angle', points: [] }, build: null };
    expect(exportableRows([none, distanceRow]).map((r) => r.entry.id)).toEqual([1]);
  });

  it('sanitises the photo label into a file name', () => {
    expect(exportFileName('Bracket Photo 01.JPG', 'csv')).toBe('measurements-bracket-photo-01.csv');
    expect(exportFileName('../../etc/pass wd', 'svg')).toBe('measurements-etc-pass-wd.svg');
    expect(exportFileName('', 'dxf')).toBe('measurements-photo.dxf');
    expect(exportFileName('\u00e9\u00e8.png', 'json')).toBe('measurements-photo.json');
    expect(exportFileName('a'.repeat(80), 'png').length).toBeLessThan(60);
  });
});

describe('metricCell', () => {
  const length = { label: 'L', value: 50, kind: 'length' } as const;
  it('gives plain numbers per unit and snap', () => {
    expect(metricCell(length, 'mm', 'off')).toEqual({ value: '50.00', unit: 'mm' });
    expect(metricCell({ ...length, value: 12.34 }, 'mm', '0.5mm')).toEqual({
      value: '12.5',
      unit: 'mm',
    });
    expect(metricCell(length, 'in', 'off')).toEqual({ value: '1.969', unit: 'in' });
    expect(metricCell(length, 'frac', 'off')).toEqual({ value: '1 31/32', unit: 'in' });
  });

  it('handles angles, counts and bad numbers', () => {
    expect(metricCell({ label: 'A', value: 90.04, kind: 'angle' }, 'mm', 'off')).toEqual({
      value: '90.0',
      unit: 'deg',
    });
    expect(metricCell({ label: 'N', value: 5, kind: 'count' }, 'in', 'off')).toEqual({
      value: '5',
      unit: '',
    });
    expect(metricCell({ label: 'X', value: Number.NaN, kind: 'length' }, 'mm', 'off')).toEqual({
      value: '',
      unit: '',
    });
  });
});

describe('buildCsv', () => {
  it('matches the golden table in mm with RFC 4180 quoting', () => {
    expect(buildCsv(rows, 'mm', 'off')).toBe(
      [
        'Tool,Measurement,Value,Unit,Note',
        'Distance,Distance,50.00,mm,',
        'Distance,dX,40.00,mm,',
        'Distance,dY,30.00,mm,',
        'Polyline,Length,30.00,mm,"Edge, ""A"""',
        'Polyline,Segments,2,,"Edge, ""A"""',
        '',
      ].join('\r\n'),
    );
  });

  it('writes decimal inches and fractional inches as text', () => {
    const inches = buildCsv([distanceRow], 'in', 'off').split('\r\n');
    expect(inches.slice(1, 4)).toEqual([
      'Distance,Distance,1.969,in,',
      'Distance,dX,1.575,in,',
      'Distance,dY,1.181,in,',
    ]);
    const frac = buildCsv([distanceRow], 'frac', '1/64in').split('\r\n');
    expect(frac.slice(1, 4)).toEqual([
      'Distance,Distance,1 31/32,in,',
      'Distance,dX,1 37/64,in,',
      'Distance,dY,1 3/16,in,',
    ]);
  });

  it('keeps only the header for no rows and neutralises formulas in text', () => {
    expect(buildCsv([], 'mm', 'off')).toBe('Tool,Measurement,Value,Unit,Note\r\n');
    const evil = row({ ...notedEntry, id: 4, text: '=1+1' });
    expect(buildCsv([evil], 'mm', 'off')).toContain(',"\'=1+1"'.replace('"', '').replace('"', ''));
  });
});

describe('buildJson', () => {
  const meta = {
    photo: { label: 'bracket.jpg', ...photo },
    calibration: scaleCal,
    unit: 'mm',
    snap: 'off',
  } as const;

  it('matches the golden document for one distance', () => {
    const json = buildJson([distanceRow], meta);
    expect(json).toBe(
      `{
  "schemaVersion": 1,
  "units": {
    "length": "mm",
    "angle": "deg",
    "display": "mm",
    "snap": "off"
  },
  "photo": {
    "label": "bracket.jpg",
    "widthPx": 400,
    "heightPx": 300
  },
  "calibration": {
    "kind": "two-point",
    "mmPerPx": 0.25,
    "confidenceMm": 0.3
  },
  "entries": [
    {
      "id": 1,
      "tool": "p2p",
      "title": "Distance",
      "pointsPx": [
        {
          "x": 0,
          "y": 0
        },
        {
          "x": 160,
          "y": 120
        }
      ],
      "metrics": [
        {
          "label": "Distance",
          "value": 50,
          "kind": "length",
          "unit": "mm"
        },
        {
          "label": "dX",
          "value": 40,
          "kind": "length",
          "unit": "mm"
        },
        {
          "label": "dY",
          "value": 30,
          "kind": "length",
          "unit": "mm"
        }
      ]
    }
  ]
}
`,
    );
  });

  it('records the note, metrics in mm and the display unit', () => {
    const doc = JSON.parse(buildJson(rows, { ...meta, unit: 'in' })) as {
      units: { display: string };
      entries: { note?: string; metrics: { value: number }[] }[];
    };
    expect(doc.units.display).toBe('in');
    expect(doc.entries[0]?.note).toBeUndefined();
    expect(doc.entries[1]?.note).toBe('Edge, "A"');
    expect(doc.entries[1]?.metrics[0]?.value).toBe(30);
  });
});

describe('buildSvg', () => {
  it('matches the golden drawing in mm for one distance', () => {
    expect(buildSvg([distanceRow], photo, scaleCal)).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<svg xmlns="http://www.w3.org/2000/svg" width="44mm" height="34mm" viewBox="-2 -2 44 34">',
        '<g fill="none" stroke="#000000" stroke-width="0.083" stroke-linejoin="round" stroke-linecap="round" font-family="sans-serif" font-size="1">',
        '<g data-id="1" data-tool="p2p" data-title="Distance">',
        '<polyline points="0,0 40,30"/>',
        '<text x="20.4" y="14.6">50.00 mm</text>',
        '</g>',
        '</g>',
        '</svg>',
        '',
      ].join('\n'),
    );
  });

  it('draws circles as closed polygons and escapes label text', () => {
    const svg = buildSvg([circleRow, polylineRow], photo, scaleCal, { unit: 'in', snap: 'off' });
    expect(svg).toContain('<polygon points="');
    expect(svg.match(/<polygon /g)?.length).toBe(1);
    expect(svg).toContain('Edge, &quot;A&quot;');
    expect(svg).toContain('1.181 in - Edge');
  });

  it('maps through the plane homography and falls back to the photo area when empty', () => {
    const scaled: PhotoCalibration = {
      ...scaleCal,
      imageToPlane: [2, 0, 0, 0, 2, 0, 0, 0, 1],
    };
    const svg = buildSvg([row(distanceRow.entry, scaled)], photo, scaled);
    expect(svg).toContain('<polyline points="0,0 320,240"/>');
    expect(buildSvg([], photo, scaleCal)).toContain('viewBox="-5 -5 110 85"');
  });
});

describe('buildDxf', () => {
  function pairs(text: string): [string, string][] {
    const lines = text.split('\r\n');
    expect(lines.pop()).toBe('');
    expect(lines.length % 2).toBe(0);
    const out: [string, string][] = [];
    for (let i = 0; i < lines.length; i += 2) out.push([lines[i] ?? '', lines[i + 1] ?? '']);
    return out;
  }

  it('writes a LINE and a TEXT with y up for a distance', () => {
    const dxf = buildDxf([distanceRow], scaleCal);
    expect(dxf).toContain(
      [
        '0',
        'LINE',
        '8',
        'MEASURE',
        '10',
        '0',
        '20',
        '0',
        '30',
        '0.0',
        '11',
        '40',
        '21',
        '-30',
        '31',
        '0.0',
        '0',
        'TEXT',
        '8',
        'MEASURE',
        '10',
        '20.4',
        '20',
        '-14.6',
        '30',
        '0.0',
        '40',
        '1',
        '1',
        '50.00 mm',
        '0',
        'ENDSEC',
        '0',
        'EOF',
        '',
      ].join('\r\n'),
    );
    expect(dxf).toContain('$INSUNITS\r\n70\r\n4\r\n');
  });

  it('has valid group-code pairs, balanced sections and ends with EOF', () => {
    const list = pairs(buildDxf([distanceRow, polylineRow, circleRow], scaleCal));
    for (const [code] of list) expect(code).toMatch(/^-?\d+$/);
    const names = list.filter(([c]) => c === '0').map(([, v]) => v);
    expect(names.filter((n) => n === 'SECTION')).toHaveLength(3);
    expect(names.filter((n) => n === 'ENDSEC')).toHaveLength(3);
    expect(names.at(-1)).toBe('EOF');
    expect(list.at(-1)).toEqual(['0', 'EOF']);
    expect(names.filter((n) => n === 'LINE')).toHaveLength(3);
    expect(names.filter((n) => n === 'POLYLINE')).toHaveLength(2);
    expect(names.filter((n) => n === 'SEQEND')).toHaveLength(2);
    expect(names.filter((n) => n === 'VERTEX')).toHaveLength(3 + 48);
    expect(names.filter((n) => n === 'TEXT')).toHaveLength(3);
  });

  it('closes circle polylines, keeps text ASCII and handles no rows', () => {
    const angle = row({
      id: 5,
      tool: 'angle',
      points: [
        { x: 40, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 40 },
      ],
    });
    const dxf = buildDxf([circleRow, angle], scaleCal);
    expect(dxf).toContain(
      '0\r\nPOLYLINE\r\n8\r\nMEASURE\r\n66\r\n1\r\n10\r\n0.0\r\n20\r\n0.0\r\n30\r\n0.0\r\n70\r\n1\r\n',
    );
    expect(dxf).toContain('90.0%%d');
    expect(dxf).not.toMatch(/[^\x20-\x7e\r\n]/);
    const empty = buildDxf([], scaleCal);
    expect(empty).toContain('2\r\nENTITIES\r\n0\r\nENDSEC\r\n0\r\nEOF\r\n');
  });
});
