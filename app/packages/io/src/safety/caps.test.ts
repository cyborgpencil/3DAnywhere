// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { unpackProjectArchive } from '../project/archive';
import { parseStl } from '../stl/stlCodec';
import { parseSvgMarkup, SVG_MAX_DEPTH } from '../svg/svgImport';
import { parseThreeMf } from '../threemf/threeMfCodec';
import {
  IMPORT_MAX_COMPRESSION_RATIO,
  IMPORT_MAX_INPUT_BYTES,
  IMPORT_MAX_TRIANGLES,
  IMPORT_MAX_UNZIPPED_BYTES,
  ImportSafetyError,
  assertInputSize,
  assertSafeXml,
  assertSafeZipPath,
  assertTriangleCount,
  assertUnzippedBudget,
  withImportTimeout,
} from './caps';

function expectSafetyCode(fn: () => unknown, code: ImportSafetyError['code']): void {
  try {
    fn();
    throw new Error(`Expected ImportSafetyError(${code}) to be thrown.`);
  } catch (err) {
    expect(err).toBeInstanceOf(ImportSafetyError);
    expect((err as ImportSafetyError).code).toBe(code);
  }
}

describe('import safety caps', () => {
  it('enforces byte, triangle, compression-ratio, zip-path, and XML entity boundaries', () => {
    assertInputSize(new Uint8Array(IMPORT_MAX_INPUT_BYTES));
    expectSafetyCode(() => {
      assertInputSize(new Uint8Array(IMPORT_MAX_INPUT_BYTES + 1), 'mesh');
    }, 'too-large');

    assertTriangleCount(IMPORT_MAX_TRIANGLES);
    expectSafetyCode(() => {
      assertTriangleCount(IMPORT_MAX_TRIANGLES + 1);
    }, 'triangles');

    assertUnzippedBudget(100, 100 * IMPORT_MAX_COMPRESSION_RATIO);
    expectSafetyCode(() => {
      assertUnzippedBudget(100, 100 * IMPORT_MAX_COMPRESSION_RATIO + 1);
    }, 'zip-bomb');
    expectSafetyCode(() => {
      assertUnzippedBudget(1024, IMPORT_MAX_UNZIPPED_BYTES + 1);
    }, 'zip-bomb');
    expectSafetyCode(() => {
      assertUnzippedBudget(0, 64);
    }, 'zip-bomb');
  });

  it('rejects hostile zip traversal paths across separators and drive prefixes', () => {
    const safePaths = ['project.json', 'attachments/photo.png', 'models/nested/part.stl'];
    for (const safe of safePaths) {
      expect(() => {
        assertSafeZipPath(safe);
      }).not.toThrow();
    }

    const hostilePaths = [
      '../evil.stl',
      '..\\evil.stl',
      'a/../../b.stl',
      'a/../b.stl',
      '..',
      '/etc/passwd',
      '\\Windows\\System32\\cmd.exe',
      'C:\\temp\\bad.stl',
      'D:/other/bad.3da',
    ];
    for (const hostile of hostilePaths) {
      expectSafetyCode(() => {
        assertSafeZipPath(hostile);
      }, 'path');
    }
  });

  it('rejects XML doctype, XXE, and billion-laughs entity payloads', () => {
    const hostileXml = [
      '<!DOCTYPE foo><model/>',
      '<?xml version="1.0"?><!doctype model><model/>',
      '<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]><model/>',
      '<!eNtItY ext SYSTEM "file:///secret">',
    ];
    for (const xml of hostileXml) {
      expectSafetyCode(() => {
        assertSafeXml(xml);
      }, 'xxe');
    }
    expect(() => {
      assertSafeXml('<?xml version="1.0"?><model unit="millimeter"/>');
    }).not.toThrow();
  });

  it('resolves normal work, forwards rejections, and aborts hung imports on timeout', async () => {
    await expect(withImportTimeout(() => Promise.resolve(42), 50)).resolves.toBe(42);
    await expect(
      withImportTimeout(() => Promise.reject(new Error('bad stream')), 50),
    ).rejects.toThrow('bad stream');
    await expect(withImportTimeout(() => new Promise(() => undefined), 15)).rejects.toThrow(
      ImportSafetyError,
    );
  });
});

describe('hostile codec fuzz inputs', () => {
  it('rejects malformed binary and ASCII STL payloads cleanly', () => {
    const shortHeader = new Uint8Array(12);
    expect(() => {
      parseStl(shortHeader);
    }).toThrow(ImportSafetyError);

    // Binary header claiming 50 triangles but containing zero triangle records.
    const bogusBinary = new Uint8Array(84);
    new DataView(bogusBinary.buffer).setUint32(80, 50, true);
    expect(() => {
      parseStl(bogusBinary);
    }).toThrow(ImportSafetyError);

    expect(() => {
      parseStl(strToU8('solid broken\nfacet normal 0 0 1\nendsolid'));
    }).toThrow(ImportSafetyError);
  });

  it('rejects corrupt 3MF zips, zip traversal entries, and XXE 3D models', () => {
    expect(() => {
      parseThreeMf(new Uint8Array([0x00, 0xff, 0x13, 0x37]));
    }).toThrow();

    const traversalZip = zipSync({
      '../3D/3dmodel.model': strToU8('<model unit="millimeter"/>'),
    });
    expect(() => {
      parseThreeMf(traversalZip);
    }).toThrow(ImportSafetyError);

    const xxeModelZip = zipSync({
      '3D/3dmodel.model': strToU8(
        '<!DOCTYPE model [<!ENTITY x SYSTEM "file:///secret">]><model unit="millimeter"/>',
      ),
    });
    expect(() => {
      parseThreeMf(xxeModelZip);
    }).toThrow(ImportSafetyError);
  });

  it('rejects corrupt .3da project archives and invalid JSON manifests', () => {
    expect(() => {
      unpackProjectArchive(strToU8('not-a-zip-archive'));
    }).toThrow();

    const badJsonZip = zipSync({
      'project.json': strToU8('{invalid json'),
    });
    expect(() => {
      unpackProjectArchive(badJsonZip);
    }).toThrow();

    const traversalZip = zipSync({
      'project.json': strToU8('{}'),
      '../../secret.txt': strToU8('x'),
    });
    expectSafetyCode(() => {
      unpackProjectArchive(traversalZip);
    }, 'path');
  });

  it('rejects SVG XXE payloads and deeply nested group bombs', () => {
    expect(() => {
      parseSvgMarkup('<!DOCTYPE svg><svg viewBox="0 0 10 10"></svg>');
    }).toThrow(ImportSafetyError);

    const depth = SVG_MAX_DEPTH + 4;
    const nested = `<svg viewBox="0 0 10 10">${'<g>'.repeat(depth)}<rect width="5" height="5"/>${'</g>'.repeat(depth)}</svg>`;
    expect(() => {
      parseSvgMarkup(nested);
    }).toThrow(ImportSafetyError);
  });
});
