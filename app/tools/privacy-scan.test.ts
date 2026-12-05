import { describe, expect, it } from 'vitest';
import {
  isNoReply,
  parseAddedLines,
  parseLog,
  scanAddedLines,
  scanCommits,
  scanFileNames,
  scanText,
} from './privacy-scan';

const AT = '@';
const NR = `1+someone${AT}users.noreply.github.com`;
const GMAIL = `a${AT}gmail.com`;
const TRAILER = ['Co-authored', 'by: A <x', 'b.co>']
  .join('-')
  .replace('-by: A <x-', `-by: A <x${AT}`);
const TASK = ['D', 'E-21'].join('');
const WIN_PATH = ['C:', 'Users', 'me', 'x'].join('\\');

describe('privacy scan of commit messages and PR text', () => {
  it('flags emails, trailers, task ids, IPs and local paths, and passes clean text', () => {
    expect(
      scanText('t', 'feat(view): clean message about 127.0.0.1 and the 2256 × 2504 screen'),
    ).toEqual([]);
    expect(scanText('t', `pinned replicad${AT}1.2.1 and npm${AT}11.19.0`)).toEqual([]);
    expect(scanText('t', `contact me${AT}example.com`).map((h) => h.rule)).toEqual([
      'email address',
    ]);
    expect(scanText('t', TRAILER).map((h) => h.rule)).toContain('commit trailer');
    expect(scanText('t', `fix (${TASK} merge)`).map((h) => h.rule)).toEqual(['task or ticket id']);
    expect(
      scanText('t', 'server at ' + ['192', '168', '1', '20'].join('.')).map((h) => h.rule),
    ).toEqual(['IP address']);
    expect(scanText('t', `saved to ${WIN_PATH}`).map((h) => h.rule)).toEqual(['local path']);
    expect(scanText('t', 'my machine zed9', [/zed9/i]).map((h) => h.rule)).toEqual([
      'local pattern',
    ]);
  });

  it('requires the no-reply identity on every commit and scans the PR title and body', () => {
    expect(isNoReply(NR)).toBe(true);
    expect(isNoReply(GMAIL)).toBe(false);
    const raw = `abc12345\x1f${NR}\x1f${NR}\x1ffeat: ok\n\x1edef67890\x1f${GMAIL}\x1f${NR}\x1ffix: ok\n\x1e`;
    const commits = parseLog(raw);
    expect(commits).toHaveLength(2);
    const hits = scanCommits(commits, {
      title: 'docs: fine',
      body: `See ${['D', 'B-4'].join('')}`,
    });
    expect(hits.map((h) => `${h.where}|${h.rule}`)).toEqual([
      'commit def67890|author or committer is not the no-reply identity',
      'PR body|task or ticket id',
    ]);
  });
});

describe('privacy scan of file names and added file content', () => {
  const diff = [
    'diff --git a/docs/a.md b/docs/a.md',
    '--- a/docs/a.md',
    '+++ b/docs/a.md',
    '@@ -1,0 +5,2 @@',
    '+clean line about the 2256 × 2504 screen',
    `+see ${['/ho', 'me/someone/x'].join('')} for notes`,
    'diff --git a/gone.txt b/gone.txt',
    '--- a/gone.txt',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    `-contact${AT}example.com`,
    'diff --git a/src/k.ts b/src/k.ts',
    '--- a/src/k.ts',
    '+++ b/src/k.ts',
    '@@ -3 +3 @@',
    `+const x = { password: '${'a1b2c3d4'.repeat(3)}' };`,
    `+const k = '${['ghp', '_', 'A'.repeat(36)].join('')}';`,
    `+// ${['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' ')}`,
  ].join('\n');

  it('flags personal info and secret shapes in added lines only, with file and line', () => {
    const hits = scanAddedLines(parseAddedLines(diff));
    expect(hits.map((h) => `${h.where}|${h.rule}`)).toEqual([
      'docs/a.md:6|local path',
      'src/k.ts:3|secret assignment',
      'src/k.ts:4|GitHub token',
      'src/k.ts:5|private key',
    ]);
    expect(hits.filter((h) => h.rule !== 'local path').every((h) => h.text === '')).toBe(true);
  });

  it('flags env files, key files, local-only files and local patterns in file names', () => {
    const names = [
      '.env',
      'app/.env.local',
      'a/id_rsa',
      'cert.pem',
      'AGENTS.local.md',
      'x/zed9.md',
    ];
    expect(scanFileNames(names, [/zed9/i]).map((h) => h.where)).toEqual([
      'file .env',
      'file app/.env.local',
      'file a/id_rsa',
      'file cert.pem',
      'file AGENTS.local.md',
      'file x/zed9.md',
    ]);
    expect(scanFileNames(['.env.example', 'app/src/main.ts', 'design/README.md'])).toEqual([]);
  });

  it('passes its own source and the licence checker', async () => {
    const { readFileSync } = await import('node:fs');
    const own = ['privacy-scan.ts', 'license-check.ts'].flatMap((f) =>
      readFileSync(`tools/${f}`, 'utf8')
        .split('\n')
        .map((text, i) => ({ file: f, line: i + 1, text })),
    );
    expect(scanAddedLines(own)).toEqual([]);
  });
});
