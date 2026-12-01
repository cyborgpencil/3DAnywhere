import { describe, expect, it } from 'vitest';
import {
  ImportSafetyError,
  assertInputSize,
  assertSafeXml,
  assertSafeZipPath,
  assertTriangleCount,
  assertUnzippedBudget,
  IMPORT_MAX_INPUT_BYTES,
  IMPORT_MAX_TRIANGLES,
  withImportTimeout,
} from './caps';

describe('import safety caps', () => {
  it('rejects oversize files, unsafe zip paths, XML doctype/entities, zip bombs, huge meshes, and hung imports', async () => {
    expect(() => {
      assertInputSize(new Uint8Array(IMPORT_MAX_INPUT_BYTES + 1));
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeZipPath('../evil.stl');
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeZipPath('/abs/path');
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeZipPath('C:\\Windows\\x');
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeZipPath('imports/part.stl');
    }).not.toThrow();

    expect(() => {
      assertSafeXml('<!DOCTYPE foo><model/>');
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeXml('<!ENTITY x "y">');
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertSafeXml('<model unit="millimeter"/>');
    }).not.toThrow();
    expect(() => {
      assertUnzippedBudget(100, 100 * 21);
    }).toThrow(ImportSafetyError);
    expect(() => {
      assertUnzippedBudget(100, 1500);
    }).not.toThrow();
    expect(() => {
      assertTriangleCount(IMPORT_MAX_TRIANGLES + 1);
    }).toThrow(ImportSafetyError);

    await expect(withImportTimeout(() => new Promise(() => undefined), 20)).rejects.toBeInstanceOf(
      ImportSafetyError,
    );
  });
});
