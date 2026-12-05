import { readFileSync } from 'node:fs';

/**
 * Licence gate (ARCHITECTURE.md section 10): every package in `package-lock.json` must carry
 * an allowed SPDX licence. The repo is MIT, so the allow-list is permissive OSI licences only.
 * Weak copyleft and data licences are allowed for dev-only packages (never shipped), and the two
 * LGPL libraries are named exceptions because they ship as separate, swappable WASM modules.
 * Unknown, missing, GPL, AGPL and any other copyleft licence fails. No install is needed.
 */
export const ALLOWED: ReadonlySet<string> = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'BlueOak-1.0.0',
  'Unlicense',
  'Zlib',
  'Python-2.0',
  'BSL-1.0',
]);

/** Allowed only when the package is a dev dependency (build and test tools, never shipped). */
export const ALLOWED_DEV_ONLY: ReadonlySet<string> = new Set(['MPL-2.0', 'CC-BY-4.0']);

/** Named exceptions: package name and the exact licence recorded for it (a change fails). */
export const EXCEPTIONS: Readonly<Record<string, string>> = {
  '@salusoft89/planegcs': 'LGPL-2.0-or-later',
  'replicad-opencascadejs': 'LGPL-2.1-only',
};

export type LockEntry = { readonly license?: string | readonly string[]; readonly dev?: boolean };
export type Violation = { readonly name: string; readonly license: string; readonly why: string };

/** Package name from a lockfile path such as `node_modules/a/node_modules/@s/b`. */
export function packageName(path: string): string {
  const marker = 'node_modules/';
  const at = path.lastIndexOf(marker);
  return at === -1 ? path : path.slice(at + marker.length);
}

/** Evaluates an SPDX expression: OR needs one allowed side, AND needs both. */
export function expressionAllowed(expression: string, ok: (id: string) => boolean): boolean {
  const tokens = expression
    .replace(/([()])/g, ' $1 ')
    .split(/\s+/)
    .filter(Boolean);
  let pos = 0;
  const parseOr = (): boolean => {
    let value = parseAnd();
    while (tokens[pos] === 'OR') {
      pos += 1;
      const rhs = parseAnd();
      value = value || rhs;
    }
    return value;
  };
  const parseAnd = (): boolean => {
    let value = parseAtom();
    while (tokens[pos] === 'AND') {
      pos += 1;
      const rhs = parseAtom();
      value = value && rhs;
    }
    return value;
  };
  const parseAtom = (): boolean => {
    const token = tokens[pos];
    pos += 1;
    if (token === '(') {
      const value = parseOr();
      pos += 1;
      return value;
    }
    return ok(token);
  };
  const result = parseOr();
  return result && pos >= tokens.length;
}

function licenseText(entry: LockEntry): string {
  const raw = entry.license;
  if (raw === undefined) {
    return '';
  }
  return typeof raw === 'string' ? raw : raw.join(' OR ');
}

/** Checks every package in a parsed lockfile; the root entry (empty path) is skipped. */
export function checkLockfile(packages: Readonly<Record<string, LockEntry>>): Violation[] {
  const violations: Violation[] = [];
  for (const [path, entry] of Object.entries(packages)) {
    if (path === '') {
      continue;
    }
    const name = packageName(path);
    const license = licenseText(entry);
    if (license === '') {
      violations.push({ name, license: '(none)', why: 'no licence recorded' });
      continue;
    }
    if (EXCEPTIONS[name] === license) {
      continue;
    }
    const dev = entry.dev === true;
    const ok = (id: string): boolean => ALLOWED.has(id) || (dev && ALLOWED_DEV_ONLY.has(id));
    if (!expressionAllowed(license, ok)) {
      violations.push({
        name,
        license,
        why: 'not on the allow-list (unknown or copyleft; see ARCHITECTURE.md section 10)',
      });
    }
  }
  return violations;
}

function main(): void {
  const file = process.argv[2] ?? 'package-lock.json';
  const lock = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly packages?: Readonly<Record<string, LockEntry>>;
  };
  const packages = lock.packages ?? {};
  const violations = checkLockfile(packages);
  for (const v of violations) {
    console.error(`licence: ${v.name}: ${v.license}: ${v.why}`);
  }
  console.log(
    `license-check: ${String(Object.keys(packages).length - 1)} packages, ${String(violations.length)} violations`,
  );
  if (violations.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('license-check.ts')) {
  main();
}
