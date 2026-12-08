import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'popups.css'), 'utf8');

describe('number field unit suffix', () => {
  it('leaves room between a focused number input and its unit suffix', () => {
    expect(css).toMatch(/\.dlg-field \.dlg-field__input\s*\{[^}]*margin-inline-end:\s*6px/);
    expect(css).toMatch(/\.dlg-field\s*\{[^}]*gap:\s*4px/);
  });
});
