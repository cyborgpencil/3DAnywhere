import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Privacy scan for text that goes public but is not code: commit messages (author and
 * committer included) and PR title and body. Generic patterns only; machine names and
 * account details live in the git-ignored `.privacy-local.txt` (one regex per line).
 */
export const NO_REPLY_SUFFIX = '@users.noreply.github.com';

const PATTERNS: readonly { readonly name: string; readonly re: RegExp }[] = [
  { name: 'email address', re: /[\w.+-]+@(?!users\.noreply\.github\.com)[\w-]+\.[\w.-]+/i },
  { name: 'commit trailer', re: /^\s*(?:co-author(?:ed)?|signed-off|reviewed)-by:/im },
  { name: 'task or ticket id', re: /\b(?:DE|TC|DB|DEV)-\d+\b/ },
  {
    name: 'IP address',
    re: /\b(?!127\.0\.0\.1\b|0\.0\.0\.0\b)(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/,
  },
  {
    name: 'local path',
    re: /[A-Za-z]:[\\/](?:Users|DEV|Dev|Documents)\b|\/(?:home|Users|workspace)\/\w/,
  },
];

export type Hit = { readonly where: string; readonly rule: string; readonly text: string };

/** Scans one text block and returns every pattern hit with its label. */
export function scanText(label: string, text: string, extra: readonly RegExp[] = []): Hit[] {
  const hits: Hit[] = [];
  const all = [...PATTERNS, ...extra.map((re) => ({ name: 'local pattern', re }))];
  for (const { name, re } of all) {
    const match = re.exec(text);
    if (match) {
      hits.push({ where: label, rule: name, text: match[0].slice(0, 60) });
    }
  }
  return hits;
}

/** True when an author or committer email is the GitHub no-reply identity. */
export function isNoReply(email: string): boolean {
  return email.endsWith(NO_REPLY_SUFFIX);
}

type CommitRecord = {
  readonly sha: string;
  readonly authorEmail: string;
  readonly committerEmail: string;
  readonly message: string;
};

/** Parses `git log --format=%H%x1f%ae%x1f%ce%x1f%B%x1e` output. */
export function parseLog(raw: string): CommitRecord[] {
  return raw
    .split('\x1e')
    .map((rec) => rec.replace(/^\n/, ''))
    .filter((rec) => rec.trim() !== '')
    .map((rec) => {
      const [sha = '', authorEmail = '', committerEmail = '', message = ''] = rec.split('\x1f');
      return { sha, authorEmail, committerEmail, message };
    });
}

/** Scans commit messages and identities, then the PR title and body. */
export function scanCommits(
  commits: readonly CommitRecord[],
  pr: { readonly title: string; readonly body: string },
  extra: readonly RegExp[] = [],
): Hit[] {
  const hits: Hit[] = [];
  for (const commit of commits) {
    const label = `commit ${commit.sha.slice(0, 8)}`;
    if (!isNoReply(commit.authorEmail) || !isNoReply(commit.committerEmail)) {
      hits.push({
        where: label,
        rule: 'author or committer is not the no-reply identity',
        text: '',
      });
    }
    hits.push(...scanText(label, commit.message, extra));
  }
  hits.push(...scanText('PR title', pr.title, extra), ...scanText('PR body', pr.body, extra));
  return hits;
}

function loadLocalPatterns(): RegExp[] {
  if (!existsSync('.privacy-local.txt')) {
    return [];
  }
  return readFileSync('.privacy-local.txt', 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => new RegExp(line, 'i'));
}

function main(): void {
  const range = process.argv[2];
  if (!range) {
    throw new Error(
      'usage: node tools/privacy-scan.ts <git-range> (PR_TITLE and PR_BODY from the environment)',
    );
  }
  const raw = execFileSync('git', ['log', range, '--format=%H%x1f%ae%x1f%ce%x1f%B%x1e'], {
    encoding: 'utf8',
  });
  const hits = scanCommits(
    parseLog(raw),
    { title: process.env.PR_TITLE ?? '', body: process.env.PR_BODY ?? '' },
    loadLocalPatterns(),
  );
  for (const hit of hits) {
    console.error(`privacy: ${hit.where}: ${hit.rule} ${hit.text === '' ? '' : `(${hit.text})`}`);
  }
  console.log(`privacy-scan: ${String(hits.length)} hits`);
  if (hits.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('privacy-scan.ts')) {
  main();
}
