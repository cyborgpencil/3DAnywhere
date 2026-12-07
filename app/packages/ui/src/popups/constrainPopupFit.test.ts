import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'popups.css'), 'utf8');

describe('Constrain tool popup viewport fit', () => {
  it('lets the tool popup grow up to the viewport instead of a fixed 286 px cap', () => {
    expect(css).not.toMatch(/max-height:\s*286px/);
    expect(css).toMatch(
      /max-height:\s*calc\(100% - 62px \* var\(--shell-scale, 1\) - var\(--bottom-clear\) - 8px\)/,
    );
    expect(css).toMatch(/\.dlg-card\s*\{[^}]*overflow-y:\s*auto/);
  });
});
