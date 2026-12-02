import { describe, expect, it } from 'vitest';
import { isNoReply, parseLog, scanCommits, scanText } from './privacy-scan';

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
