import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildComponentCss,
  convertFragmentToJsx,
  extractRootTokens,
  extractStylesAndBody,
  extractUsedClasses,
  generateComponentFromFrame,
  parseFrameToComponentArgs,
  sanitizePublicText,
  selectFeatureFragment,
} from './frame-to-component';
import { scanText } from './privacy-scan';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3da-frame-to-comp-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('frame-to-component CLI and generator', () => {
  it('parses CLI arguments and validates component names', () => {
    expect(parseFrameToComponentArgs(['--help'])).toEqual({ help: true });
    expect(
      parseFrameToComponentArgs([
        '--',
        '--frame',
        'design/bridge-tool/mockups/bridge-03-preview-panel.html',
        '--name',
        'BridgePreviewSkeleton',
        '--selector',
        '.bpanel',
        '--out-dir',
        'tmp/out',
        '--force',
        '--dry-run',
      ]),
    ).toEqual({
      frame: 'design/bridge-tool/mockups/bridge-03-preview-panel.html',
      name: 'BridgePreviewSkeleton',
      selector: '.bpanel',
      outDir: 'tmp/out',
      force: true,
      dryRun: true,
    });

    expect(() => parseFrameToComponentArgs([])).toThrow(/--frame is required/);
    expect(() =>
      parseFrameToComponentArgs(['--frame', 'foo.html', '--name', 'not-pascal']),
    ).toThrow(/Invalid --name/);
  });

  it('extracts balanced feature fragments, strips chrome, and preserves class names and CSS tokens on real frames', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..');
    const outDir = makeTempDir();
    const res = generateComponentFromFrame({
      frame: 'design/bridge-tool/mockups/bridge-03-preview-panel.html',
      outDir,
      repoRoot,
    });

    expect(res.componentName).toBe('Bridge03PreviewPanel');
    expect(res.rootClass).toBe('bpanel');
    expect(res.usedClasses).toEqual(
      expect.arrayContaining(['bpanel', 'hd', 'brow', 'bseg', 'bfield', 'bradio', 'dbtns']),
    );
    expect(res.files).toHaveLength(2);

    const tsx = fs.readFileSync(path.join(outDir, 'Bridge03PreviewPanel.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(outDir, 'Bridge03PreviewPanel.css'), 'utf8');

    expect(tsx).toContain("import './Bridge03PreviewPanel.css';");
    expect(tsx).toContain('export function Bridge03PreviewPanel');
    expect(tsx).toContain('Bridge');
    expect(tsx).toContain('New body');
    expect(tsx).not.toContain('Neither Result radio is preselected');
    expect(tsx).not.toContain('cubewrap');
    expect(tsx).not.toContain('rail l');

    expect(css).toContain('.bpanel');
    expect(css).toContain('var(--color-bg, #1b1e21)');
    expect(css).toContain('var(--color-panel-2, #2f3439)');
    expect(css).toContain('var(--color-line, #3a4046)');
    expect(css).toContain('var(--color-accent, #2ec4c6)');
    expect(css).not.toContain('.rail');
    expect(css).not.toContain('.cubewrap');
    expect(css).not.toContain('.mode .sel');
    expect(css).not.toContain('.orow.sel');

    expect(scanText('generated tsx', tsx)).toEqual([]);
    expect(scanText('generated css', css)).toEqual([]);
  });

  it('scrubs non-public text and HTML comments, and refuses to overwrite without --force', () => {
    const dir = makeTempDir();
    const syntheticEmail = ['member', 'example.com'].join('@');
    const syntheticPath = ['C:', 'Users', 'demo', 'notes.txt'].join('\\');
    const syntheticTicket = ['DE', '4242'].join('-');

    const html = `<!doctype html><html><head><style>
      :root{--panel:#262a2e;--tq:#2ec4c6;--custom-pad:8px}
      .rail{width:68px}
      .panel{background:var(--panel);color:var(--tq);padding:var(--custom-pad)}
      .panel-title{font-weight:700}
    </style></head><body>
      <div class="rail">Rail</div>
      <div class="panel"><!-- internal note ${syntheticPath} -->
        <div class="panel-title">Public Panel</div>
        <p>${syntheticEmail} ${syntheticPath} ${syntheticTicket}</p>
        <svg viewBox="0 0 24 24"><path d="M0 0"/></svg>
      </div>
    </body></html>`;

    const { css, bodyHtml } = extractStylesAndBody(html);
    const tokens = extractRootTokens(css);
    const fragment = selectFeatureFragment(bodyHtml);
    const classes = extractUsedClasses(fragment);
    const outCss = buildComponentCss(css, classes, tokens);
    const outJsx = convertFragmentToJsx(fragment, tokens);

    expect(outCss).toContain('var(--color-panel, #262a2e)');
    expect(outCss).toContain('var(--custom-pad, 8px)');
    expect(outCss).not.toContain('.rail');
    expect(outJsx).toContain('Public Panel');
    expect(outJsx).toContain('icon-slot');
    expect(outJsx).not.toContain(syntheticEmail);
    expect(outJsx).not.toContain(syntheticPath);
    expect(outJsx).not.toContain(syntheticTicket);
    expect(outJsx).not.toContain('internal note');
    expect(sanitizePublicText(`ok ${syntheticEmail}`)).toBe('ok [REDACTED]');

    const frameFile = path.join(dir, 'sample-frame.html');
    fs.writeFileSync(frameFile, html, 'utf8');
    const outDir = path.join(dir, 'out');

    const dry = generateComponentFromFrame({
      frame: frameFile,
      outDir,
      repoRoot: dir,
      dryRun: true,
    });
    expect(dry.files).toHaveLength(2);
    expect(fs.existsSync(path.join(outDir, 'SampleFrame.tsx'))).toBe(false);

    generateComponentFromFrame({ frame: frameFile, outDir, repoRoot: dir });
    expect(fs.existsSync(path.join(outDir, 'SampleFrame.tsx'))).toBe(true);

    expect(() => generateComponentFromFrame({ frame: frameFile, outDir, repoRoot: dir })).toThrow(
      /Refusing to overwrite/,
    );

    const forced = generateComponentFromFrame({
      frame: frameFile,
      outDir,
      repoRoot: dir,
      force: true,
    });
    expect(forced.componentName).toBe('SampleFrame');
  });
});
