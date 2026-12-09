import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText } from './privacy-scan.ts';

export type FrameToComponentOptions = {
  readonly frame: string;
  readonly name?: string | undefined;
  readonly selector?: string | undefined;
  readonly outDir?: string | undefined;
  readonly force?: boolean | undefined;
  readonly dryRun?: boolean | undefined;
  readonly repoRoot?: string | undefined;
};

export type GeneratedComponentFile = {
  readonly path: string;
  readonly relativePath: string;
  readonly content: string;
};

export type FrameToComponentResult = {
  readonly componentName: string;
  readonly rootClass: string;
  readonly usedClasses: readonly string[];
  readonly files: readonly GeneratedComponentFile[];
};

/** Maps mockup `:root` shorthand variables to canonical `@3da/ui` design tokens. */
export const MOCKUP_TOKEN_MAP: Readonly<Record<string, string>> = {
  '--bg': 'var(--color-bg, #1b1e21)',
  '--panel': 'var(--color-panel, #262a2e)',
  '--panel2': 'var(--color-panel-2, #2f3439)',
  '--line': 'var(--color-line, #3a4046)',
  '--txt': 'var(--color-text, #d9dde1)',
  '--dim': 'var(--color-text-muted, #8b939b)',
  '--tq': 'var(--color-accent, #2ec4c6)',
  '--or': 'var(--color-accent-minor, #ff8a3d)',
  '--geo': 'var(--color-geometry, #e9ecef)',
};

const CHROME_CLASSES = new Set([
  'canvas',
  'grid',
  'rail',
  'tabs',
  'tab',
  'cubewrap',
  'slider',
  'pill',
  'badge',
  'note',
  'status',
  'vb',
  'flist',
  'spacer',
  'sep',
]);

const PANEL_CLASSES = new Set([
  'bpanel',
  'dialog',
  'panel',
  'sheet',
  'outl',
  'selbar',
  'cmenu',
  'cards3',
  'inset',
]);

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const COMPONENT_NAME_RE = /^[A-Z][A-Za-z0-9]*$/;

function toPascalCase(kebab: string): string {
  return kebab
    .split(/[^a-zA-Z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function readFlagValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

/** Parses CLI arguments for `frame-to-component`. */
export function parseFrameToComponentArgs(
  argv: readonly string[],
): FrameToComponentOptions | { readonly help: true } {
  let frame = '';
  let name: string | undefined;
  let selector: string | undefined;
  let outDir: string | undefined;
  let force = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      return { help: true };
    }
    if (arg === '--frame') {
      frame = readFlagValue(argv, i, '--frame');
      i += 1;
    } else if (arg === '--name') {
      name = readFlagValue(argv, i, '--name');
      i += 1;
    } else if (arg === '--selector') {
      selector = readFlagValue(argv, i, '--selector');
      i += 1;
    } else if (arg === '--out-dir') {
      outDir = readFlagValue(argv, i, '--out-dir');
      i += 1;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  if (!frame) {
    throw new Error('--frame is required. Run with --help for usage.');
  }
  if (name !== undefined && !COMPONENT_NAME_RE.test(name)) {
    throw new Error(`Invalid --name "${name}". Expected PascalCase (e.g., BridgePreviewPanel).`);
  }
  return { frame, name, selector, outDir, force, dryRun };
}

/** Extracts concatenated `<style>` CSS and `<body>` HTML from a mockup document. */
export function extractStylesAndBody(html: string): {
  readonly css: string;
  readonly bodyHtml: string;
} {
  const styleMatches = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  const css = styleMatches.map((m) => m[1]).join('\n');
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  const bodyHtml = bodyMatch ? bodyMatch[1] : html;
  return { css, bodyHtml };
}

/** Parses `:root { --var: value; }` declarations from CSS. */
export function extractRootTokens(css: string): Readonly<Record<string, string>> {
  const tokens: Record<string, string> = {};
  const rootRe = /:root\s*\{([^}]*)\}/g;
  for (const match of css.matchAll(rootRe)) {
    const body = match[1];
    for (const decl of body.split(';')) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const key = decl.slice(0, colonIdx).trim();
      const value = decl.slice(colonIdx + 1).trim();
      if (key.startsWith('--') && value.length > 0) {
        tokens[key] = value;
      }
    }
  }
  return tokens;
}

/** Scrubs HTML comments and any text matching `privacy-scan` public-repo rules. */
export function sanitizePublicText(text: string): string {
  let clean = text.replace(/<!--[\s\S]*?-->/g, '');
  for (let pass = 0; pass < 10; pass += 1) {
    const hits = scanText('frame-to-component', clean);
    if (hits.length === 0) {
      return clean;
    }
    let replacedAny = false;
    for (const hit of hits) {
      if (hit.text && clean.includes(hit.text)) {
        clean = clean.split(hit.text).join('[REDACTED]');
        replacedAny = true;
      }
    }
    if (!replacedAny) {
      return '[REDACTED]';
    }
  }
  return scanText('frame-to-component', clean).length > 0 ? '[REDACTED]' : clean;
}

type HtmlElementSlice = {
  readonly tag: string;
  readonly classes: readonly string[];
  readonly start: number;
  readonly end: number;
  readonly depth: number;
  readonly html: string;
};

function parseClassList(attrText: string): readonly string[] {
  const match =
    /\bclass\s*=\s*"([^"]*)"/i.exec(attrText) ?? /\bclass\s*=\s*'([^']*)'/i.exec(attrText);
  if (!match) {
    return [];
  }
  return match[1].split(/\s+/).filter((c) => c.length > 0);
}

function scanElements(html: string): readonly HtmlElementSlice[] {
  const tagRe = /<\/?([a-zA-Z][\w:-]*)(?=\s|\/|>)([^>]*?)(\/?)>/g;
  const stack: {
    readonly tag: string;
    readonly classes: readonly string[];
    readonly start: number;
    readonly depth: number;
  }[] = [];
  const results: HtmlElementSlice[] = [];

  for (const match of html.matchAll(tagRe)) {
    const full = match[0];
    const index = match.index;
    const isClosing = full.startsWith('</');
    const tag = match[1].toLowerCase();
    const attrs = match[2];
    const isSelfClosing = match[3] === '/' || VOID_TAGS.has(tag);

    if (isClosing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) {
          const opened = stack.splice(i)[0];
          const end = index + full.length;
          results.push({
            tag: opened.tag,
            classes: opened.classes,
            start: opened.start,
            end,
            depth: opened.depth,
            html: html.slice(opened.start, end),
          });
          break;
        }
      }
      continue;
    }

    if (isSelfClosing) {
      continue;
    }

    stack.push({
      tag,
      classes: parseClassList(attrs),
      start: index,
      depth: stack.length,
    });
  }

  return results.sort((a, b) => a.start - b.start);
}

/** Extracts the primary feature panel fragment from body HTML, stripping page chrome. */
export function selectFeatureFragment(bodyHtml: string, selectorClass?: string): string {
  const stripped = bodyHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '');

  const elements = scanElements(stripped);
  if (selectorClass !== undefined) {
    const targetClass = selectorClass.replace(/^\./, '').trim();
    const matched = elements.find((el) => el.classes.includes(targetClass));
    if (!matched) {
      throw new Error(`Selector ".${targetClass}" not found in frame HTML.`);
    }
    return matched.html;
  }

  const nonChromePanel = elements.find(
    (el) =>
      el.tag === 'div' &&
      el.classes.some((c) => PANEL_CLASSES.has(c)) &&
      !el.classes.some((c) => CHROME_CLASSES.has(c)),
  );
  if (nonChromePanel) {
    return nonChromePanel.html;
  }

  const fallbackDiv = elements.find(
    (el) =>
      el.tag === 'div' && el.classes.length > 0 && !el.classes.some((c) => CHROME_CLASSES.has(c)),
  );
  if (fallbackDiv) {
    return fallbackDiv.html;
  }

  throw new Error(
    'Could not locate a feature UI container in frame HTML. Pass --selector <.class>.',
  );
}

/** Collects unique CSS class names referenced inside an HTML fragment. */
export function extractUsedClasses(fragmentHtml: string): readonly string[] {
  const seen = new Set<string>();
  for (const classRe of [/\bclass\s*=\s*"([^"]*)"/gi, /\bclass\s*=\s*'([^']*)'/gi]) {
    for (const match of fragmentHtml.matchAll(classRe)) {
      for (const token of match[1].split(/\s+/)) {
        if (token.length > 0) {
          seen.add(token);
        }
      }
    }
  }
  return [...seen];
}

function replaceMockupCssVars(value: string, rootTokens: Readonly<Record<string, string>>): string {
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, (_full, varName: string) => {
    const mapped = MOCKUP_TOKEN_MAP[varName];
    if (mapped) {
      return mapped;
    }
    const fallback = rootTokens[varName];
    return fallback ? `var(${varName}, ${fallback})` : `var(${varName})`;
  });
}

function selectorMatchesUsedClasses(selector: string, usedSet: ReadonlySet<string>): boolean {
  if (selector === ':root' || selector === '*') {
    return false;
  }
  const classMatches = [...selector.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)].map((m) => m[1]);
  if (classMatches.length === 0) {
    return false;
  }
  return classMatches.every((cls) => usedSet.has(cls));
}

function formatCssDeclarations(body: string, rootTokens: Readonly<Record<string, string>>): string {
  const mappedBody = replaceMockupCssVars(body, rootTokens);
  return mappedBody
    .split(';')
    .map((decl) => decl.trim())
    .filter((decl) => decl.length > 0)
    .map((decl) => `  ${sanitizePublicText(decl)};`)
    .join('\n');
}

/** Filters mockup CSS to rules matching `usedClasses` and maps variables to canonical `@3da/ui` tokens. */
export function buildComponentCss(
  rawCss: string,
  usedClasses: readonly string[],
  rootTokens: Readonly<Record<string, string>>,
): string {
  const usedSet = new Set(usedClasses);
  const blocks: string[] = [];
  const ruleRe = /([^{}@]+)\{([^{}]*)\}/g;

  for (const match of rawCss.matchAll(ruleRe)) {
    const rawSelector = match[1].trim();
    const rawBody = match[2].trim();
    if (!rawSelector || !rawBody) {
      continue;
    }
    const matchingSelectors = rawSelector
      .split(',')
      .map((s) => s.trim())
      .filter((s) => selectorMatchesUsedClasses(s, usedSet));
    if (matchingSelectors.length === 0) {
      continue;
    }
    const declLines = formatCssDeclarations(rawBody, rootTokens);
    if (declLines.length > 0) {
      blocks.push(`${matchingSelectors.join(', ')} {\n${declLines}\n}`);
    }
  }

  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

function cssPropToCamelCase(prop: string): string {
  return prop.trim().replace(/-([a-z])/g, (_m, ch: string) => ch.toUpperCase());
}

function styleAttrToJsx(rawStyle: string, rootTokens: Readonly<Record<string, string>>): string {
  const entries: string[] = [];
  for (const part of rawStyle.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) {
      continue;
    }
    const prop = cssPropToCamelCase(part.slice(0, colon));
    const val = sanitizePublicText(replaceMockupCssVars(part.slice(colon + 1).trim(), rootTokens));
    if (!prop || !val) {
      continue;
    }
    const numeric = /^\d+(?:\.\d+)?$/.test(val);
    entries.push(`${prop}: ${numeric ? val : `'${val.replace(/'/g, "\\'")}'`}`);
  }
  return entries.length > 0 ? `style={{ ${entries.join(', ')} }}` : '';
}

function transformOpeningAttrs(
  rawAttrs: string,
  rootTokens: Readonly<Record<string, string>>,
): string {
  let attrs = rawAttrs
    .replace(/\bclass\s*=/gi, 'className=')
    .replace(/\bfor\s*=/gi, 'htmlFor=')
    .replace(/\btabindex\s*=/gi, 'tabIndex=')
    .replace(/\breadonly(?=\s|>|$)/gi, 'readOnly');

  attrs = attrs.replace(/\bstyle\s*=\s*"([^"]*)"/gi, (_m, styleText: string) =>
    styleAttrToJsx(styleText, rootTokens),
  );
  return attrs.replace(/\s+/g, ' ').trimEnd();
}

/** Converts an extracted HTML fragment into sanitized React JSX markup. */
export function convertFragmentToJsx(
  fragmentHtml: string,
  rootTokens: Readonly<Record<string, string>> = {},
): string {
  const withoutComments = fragmentHtml.replace(/<!--[\s\S]*?-->/g, '');
  const withIconSlots = withoutComments.replace(
    /<svg\b[\s\S]*?<\/svg>/gi,
    '<span className="icon-slot" aria-hidden="true" />',
  );

  // Process tags and text nodes separately so JSX attribute syntax stays intact.
  const parts = withIconSlots.split(/(<[^>]+>)/g);
  return parts
    .map((part) => {
      if (!part.startsWith('<')) {
        return sanitizePublicText(part).replaceAll('{', "{'{'}").replaceAll('}', "{'}'}");
      }
      if (part.startsWith('</')) {
        return part.toLowerCase();
      }
      const tagMatch = /^<([a-zA-Z][\w:-]*)([\s\S]*?)(\/?)>$/.exec(part);
      if (!tagMatch) {
        return part;
      }
      const tag = tagMatch[1].toLowerCase();
      const attrs = transformOpeningAttrs(tagMatch[2], rootTokens);
      const selfClose = tagMatch[3] === '/' || VOID_TAGS.has(tag) ? ' /' : '';
      return `<${tag}${attrs}${selfClose}>`;
    })
    .join('');
}

function deriveDefaultOutDir(framePath: string, repoRoot: string): string {
  const normalized = framePath.replaceAll('\\', '/');
  const match = /(?:^|\/)design\/([a-z0-9-]+)\/mockups\//i.exec(normalized);
  if (match) {
    return path.join(repoRoot, 'app', 'packages', 'features', match[1], 'src', 'generated');
  }
  return path.join(repoRoot, 'app', 'packages', 'ui', 'src', 'generated');
}

function attachOptionalClassName(jsxMarkup: string): string {
  return jsxMarkup.replace(
    /^(<[a-z0-9-]+\s+[^>]*?)className="([^"]*)"/,
    "$1className={`$2${className ? ` ${className}` : ''}`}",
  );
}

function buildTsxComponent(componentName: string, jsxMarkup: string): string {
  const bodyJsx = attachOptionalClassName(jsxMarkup);
  return `import type { ReactElement } from 'react';
import './${componentName}.css';

export type ${componentName}Props = {
  readonly className?: string | undefined;
};

/** Component skeleton generated from a design mockup frame. */
export function ${componentName}({ className }: ${componentName}Props): ReactElement {
  return (
    ${bodyJsx}
  );
}
`;
}

/** Reads a design frame HTML file and emits a React component + CSS skeleton without overwriting by default. */
export function generateComponentFromFrame(
  options: FrameToComponentOptions,
): FrameToComponentResult {
  const toolsDir = path.dirname(fileURLToPath(import.meta.url));
  const defaultRepoRoot = path.resolve(toolsDir, '..', '..');
  const repoRoot = path.resolve(options.repoRoot ?? defaultRepoRoot);
  const frameAbs = path.isAbsolute(options.frame)
    ? options.frame
    : path.resolve(repoRoot, options.frame);

  if (!fs.existsSync(frameAbs)) {
    throw new Error(`Frame HTML file not found: "${options.frame}".`);
  }

  const baseName = path.basename(frameAbs, path.extname(frameAbs));
  const componentName = options.name ?? toPascalCase(baseName);
  if (!COMPONENT_NAME_RE.test(componentName)) {
    throw new Error(`Derived component name "${componentName}" is not valid PascalCase.`);
  }

  const html = fs.readFileSync(frameAbs, 'utf8');
  const { css, bodyHtml } = extractStylesAndBody(html);
  const rootTokens = extractRootTokens(css);
  const fragment = selectFeatureFragment(bodyHtml, options.selector);
  const usedClasses = extractUsedClasses(fragment);
  const rootClass = usedClasses[0] ?? componentName.toLowerCase();

  const cssContent = buildComponentCss(css, usedClasses, rootTokens);
  const jsxMarkup = convertFragmentToJsx(fragment, rootTokens);
  const tsxContent = buildTsxComponent(componentName, jsxMarkup);

  const outDir = options.outDir
    ? path.isAbsolute(options.outDir)
      ? options.outDir
      : path.resolve(repoRoot, options.outDir)
    : deriveDefaultOutDir(frameAbs, repoRoot);

  const tsxAbs = path.join(outDir, `${componentName}.tsx`);
  const cssAbs = path.join(outDir, `${componentName}.css`);
  const candidates: readonly GeneratedComponentFile[] = [
    { path: tsxAbs, relativePath: path.relative(repoRoot, tsxAbs), content: tsxContent },
    { path: cssAbs, relativePath: path.relative(repoRoot, cssAbs), content: cssContent },
  ];

  if (!options.force) {
    for (const file of candidates) {
      if (fs.existsSync(file.path)) {
        throw new Error(
          `Refusing to overwrite existing file "${file.relativePath.replaceAll('\\', '/')}". Pass --force to overwrite.`,
        );
      }
    }
  }

  if (!options.dryRun) {
    fs.mkdirSync(outDir, { recursive: true });
    for (const file of candidates) {
      fs.writeFileSync(file.path, file.content, 'utf8');
    }
  }

  return {
    componentName,
    rootClass,
    usedClasses,
    files: candidates,
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: npm run frame-to-component -- --frame <design/.../mockups/*.html> [options]',
      '',
      'Options:',
      '  --frame <path>      Mockup frame HTML path (relative to repo root or absolute)',
      '  --name <PascalCase> Override generated React component name',
      '  --selector <.cls>   Extract element matching class instead of auto-detecting panel',
      '  --out-dir <dir>     Output directory (default: app/packages/features/<feature>/src/generated)',
      '  --force             Overwrite existing output files',
      '  --dry-run           Validate and print output paths without writing',
      '  --help, -h          Show this help message',
    ].join('\n'),
  );
}

function isCliEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isCliEntry()) {
  try {
    const parsed = parseFrameToComponentArgs(process.argv.slice(2));
    if ('help' in parsed) {
      printUsage();
    } else {
      const result = generateComponentFromFrame(parsed);
      const prefix = parsed.dryRun ? '[dry-run] Would generate' : 'Generated';
      console.log(`${prefix} ${result.componentName} (.${result.rootClass}):`);
      for (const file of result.files) {
        console.log(`  - ${file.relativePath}`);
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
