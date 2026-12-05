import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkLockfile, expressionAllowed, packageName } from './license-check';

const ALLOW = (id: string): boolean => id === 'MIT' || id === 'ISC';

describe('licence gate', () => {
  it('reads package names from nested lockfile paths', () => {
    expect(packageName('node_modules/a/node_modules/@s/b')).toBe('@s/b');
    expect(packageName('node_modules/x')).toBe('x');
  });

  it('evaluates SPDX OR, AND and parentheses', () => {
    expect(expressionAllowed('MIT', ALLOW)).toBe(true);
    expect(expressionAllowed('(MIT OR GPL-3.0-only)', ALLOW)).toBe(true);
    expect(expressionAllowed('MIT AND GPL-3.0-only', ALLOW)).toBe(false);
    expect(expressionAllowed('(ISC AND MIT) OR GPL-3.0-only', ALLOW)).toBe(true);
    expect(expressionAllowed('GPL-3.0-only', ALLOW)).toBe(false);
  });

  it('fails unknown, missing and copyleft licences and passes the allow-list', () => {
    const violations = checkLockfile({
      '': { license: 'MIT' },
      'node_modules/good': { license: 'MIT' },
      'node_modules/boost': { license: 'BSL-1.0' },
      'node_modules/dual': { license: '(MIT OR CC0-1.0)' },
      'node_modules/gpl': { license: 'GPL-3.0-only' },
      'node_modules/agpl': { license: 'AGPL-3.0-or-later' },
      'node_modules/weird': { license: 'SEE LICENSE IN FILE' },
      'node_modules/none': {},
    });
    expect(violations.map((v) => v.name)).toEqual(['gpl', 'agpl', 'weird', 'none']);
  });

  it('allows MPL and CC-BY only for dev packages, and LGPL only for the named exceptions', () => {
    const violations = checkLockfile({
      'node_modules/dev-tool': { license: 'MPL-2.0', dev: true },
      'node_modules/shipped-mpl': { license: 'MPL-2.0' },
      'node_modules/@salusoft89/planegcs': { license: 'LGPL-2.0-or-later' },
      'node_modules/replicad-opencascadejs': { license: 'GPL-3.0-only' },
      'node_modules/other-lgpl': { license: 'LGPL-2.1-only' },
    });
    expect(violations.map((v) => v.name)).toEqual([
      'shipped-mpl',
      'replicad-opencascadejs',
      'other-lgpl',
    ]);
  });

  it('passes the real lockfile', () => {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
      packages: Record<string, { license?: string; dev?: boolean }>;
    };
    expect(checkLockfile(lock.packages)).toEqual([]);
  });
});
