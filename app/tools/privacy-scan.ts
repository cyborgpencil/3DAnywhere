import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Privacy scan for everything a PR makes public: commit messages (author and committer
 * included), the PR title and body, the names of the files it adds or changes, and the
 * lines it adds to them. Generic patterns only; machine names, usernames and account details
 * live in the git-ignored `.privacy-local.txt` (one regex per line) and, in CI, in the optional
 * `PRIVACY_LOCAL_PATTERNS` repository secret (same format).
 */
export const NO_REPLY_SUFFIX = '@users.noreply.github.com';

const PATTERNS: readonly { readonly name: string; readonly re: RegExp }[] = [
  {
    name: 'email address',
    re: /[\w.+-]+@(?!users\.noreply\.github\.com)[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}\b/i,
  },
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

/** Secret shapes. Matched text is never echoed, so a CI log cannot leak the secret. */
const SECRET_PATTERNS: readonly { readonly name: string; readonly re: RegExp }[] = [
  { name: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/ },
  { name: 'cloud access key', re: /\b(?:AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})\b/ },
  { name: 'chat or service token', re: /\b(?:xox[abprs]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9]{32,})/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  {
    name: 'secret assignment',
    re: /\b(?:secret|password|passwd|token|api[_-]?key)\w*['"]?\s*[:=]\s*['"][^'"\s]{12,}['"]/i,
  },
];

/** File names that must never be committed (secrets, env files, local-only notes). */
const FILE_NAME_RULES: readonly { readonly name: string; readonly re: RegExp }[] = [
  { name: 'env file', re: /(?:^|\/)\.env(?:\.(?!example$|sample$|template$)[^/]*)?$/ },
  { name: 'key or certificate file', re: /\.(?:pem|key|p12|pfx|jks|keystore)$/i },
  { name: 'ssh key', re: /(?:^|\/)id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/ },
  {
    name: 'local-only file',
    re: /(?:^|\/)(?:[\w-]+\.local\.\w+|\.privacy-local\.txt|_superseded\/.*)$/,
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

/** Scans the names of added or changed files. */
export function scanFileNames(paths: readonly string[], extra: readonly RegExp[] = []): Hit[] {
  const hits: Hit[] = [];
  for (const path of paths) {
    for (const { name, re } of FILE_NAME_RULES) {
      if (re.test(path)) {
        hits.push({ where: `file ${path}`, rule: name, text: '' });
      }
    }
    for (const re of extra) {
      if (re.test(path)) {
        hits.push({ where: `file ${path}`, rule: 'local pattern', text: '' });
      }
    }
    hits.push(...scanText(`file name ${path}`, path).filter((h) => h.rule !== 'commit trailer'));
  }
  return hits;
}

type AddedLine = { readonly file: string; readonly line: number; readonly text: string };

/** Parses `git show -U0` output into the lines it adds, with file and new line number. */
export function parseAddedLines(diff: string): AddedLine[] {
  const added: AddedLine[] = [];
  let file = '';
  let line = 0;
  let skip = false;
  for (const row of diff.split('\n')) {
    if (row.startsWith('+++ ')) {
      const target = row.slice(4);
      skip = target === '/dev/null';
      file = target.replace(/^b\//, '');
    } else if (row.startsWith('@@')) {
      line = Number(/\+(\d+)/.exec(row)?.[1] ?? '0');
    } else if (row.startsWith('+') && !skip) {
      added.push({ file, line, text: row.slice(1) });
      line += 1;
    }
  }
  return added;
}

/** Scans added lines for the text patterns and for secret shapes. */
export function scanAddedLines(lines: readonly AddedLine[], extra: readonly RegExp[] = []): Hit[] {
  const hits: Hit[] = [];
  for (const { file, line, text } of lines) {
    if (file.endsWith('package-lock.json')) {
      continue; // generated third-party metadata (author emails); file names are still scanned
    }
    const where = `${file}:${String(line)}`;
    hits.push(...scanText(where, text, extra).filter((h) => h.rule !== 'commit trailer'));
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(text)) {
        hits.push({ where, rule: name, text: '' });
      }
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
  const file = existsSync('.privacy-local.txt') ? readFileSync('.privacy-local.txt', 'utf8') : '';
  return `${file}\n${process.env.PRIVACY_LOCAL_PATTERNS ?? ''}`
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
  const extra = loadLocalPatterns();
  const commits = execFileSync('git', ['rev-list', '--reverse', '--no-merges', range], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((sha) => sha !== '');
  for (const sha of commits) {
    const names = execFileSync(
      'git',
      ['show', '--name-only', '--format=', '--diff-filter=ACMR', '--no-color', sha],
      { encoding: 'utf8' },
    )
      .split('\n')
      .filter((name) => name !== '');
    hits.push(...scanFileNames(names, extra));
    const diff = execFileSync('git', ['show', '-U0', '--format=', '--no-color', sha], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    hits.push(...scanAddedLines(parseAddedLines(diff), extra));
  }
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
