import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'popups.css'), 'utf8');

describe('Settings menu viewport fit', () => {
  it('sizes the menu from the bottom clearance so 1280×720 can show the last rows', () => {
    const rule = /\.settingsm\s*\{[^}]*max-height:\s*calc\(100% - var\(--bottom-clear\) - 8px\)/;
    expect(css).toMatch(rule);
    expect(css).toMatch(/\.settingsm,[\s\S]*?overflow-y:\s*auto/);
  });
});
