export type ShareSheetTarget = 'project' | '3da' | 'stl' | '3mf' | 'step' | 'obj' | 'glb' | 'svg';

export type ShareSheetPayload = {
  readonly itemLabel: string;
  readonly subject: string;
  readonly text: string;
  readonly url: string;
  readonly smsHref: string;
  readonly mailtoHref: string;
};

const DEFAULT_SHARE_URL = 'https://3danywhere.vercel.app';

function withExtension(projectName: string, ext: string): string {
  const base = projectName.trim() || 'Untitled';
  const dotExt = ext.startsWith('.') ? ext : `.${ext}`;
  return base.toLowerCase().endsWith(dotExt.toLowerCase()) ? base : `${base}${dotExt}`;
}

/** Returns the clean app URL for sharing (strips test/query params, falls back to production URL). */
export function buildAppShareUrl(href?: string): string {
  const raw = href ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // Fall through to default production URL.
    }
  }
  return DEFAULT_SHARE_URL;
}

function suffixFromItemLabel(itemLabel: string): string {
  const lower = itemLabel.trim().toLowerCase();
  if (lower.endsWith('.nc')) return ' (NC)';
  if (lower.endsWith('.gcode')) return ' (G-code)';
  if (lower.endsWith('.dxf')) return ' (DXF)';
  if (lower.endsWith('.hpgl') || lower.endsWith('.plt')) return ' (HPGL)';
  if (lower.endsWith('.svg')) return ' (SVG)';
  if (lower.endsWith('.stl')) return ' (STL)';
  if (lower.endsWith('.3mf')) return ' (3MF)';
  if (lower.endsWith('.step') || lower.endsWith('.stp')) return ' (STEP)';
  if (lower.endsWith('.obj')) return ' (OBJ)';
  if (lower.endsWith('.glb')) return ' (GLB)';
  return '';
}

/** Formats item label, message copy, sms:, and mailto: links for the Settings Share sheet. */
export function buildShareSheetPayload(args: {
  readonly projectName: string;
  readonly target?: ShareSheetTarget | undefined;
  readonly itemLabel?: string | undefined;
  readonly layFlat?: boolean | undefined;
  readonly href?: string | undefined;
}): ShareSheetPayload {
  const name = args.projectName.trim() || 'Untitled';
  const target = args.target ?? 'project';
  const url = buildAppShareUrl(args.href);
  const customLabel = args.itemLabel?.trim();

  let itemLabel: string;
  let formatSuffix = '';
  if (customLabel) {
    itemLabel = customLabel;
    formatSuffix = suffixFromItemLabel(customLabel);
  } else if (target === 'stl') {
    itemLabel = `${withExtension(name, '.stl')}${args.layFlat ? ' (laid flat)' : ''}`;
    formatSuffix = ' (STL)';
  } else if (target === '3mf') {
    itemLabel = `${withExtension(name, '.3mf')}${args.layFlat ? ' (laid flat)' : ''}`;
    formatSuffix = ' (3MF)';
  } else if (target === 'step') {
    itemLabel = withExtension(name, '.step');
    formatSuffix = ' (STEP)';
  } else if (target === 'obj') {
    itemLabel = withExtension(name, '.obj');
    formatSuffix = ' (OBJ)';
  } else if (target === 'glb') {
    itemLabel = withExtension(name, '.glb');
    formatSuffix = ' (GLB)';
  } else if (target === 'svg') {
    itemLabel = withExtension(name, '.svg');
    formatSuffix = ' (SVG)';
  } else {
    itemLabel = withExtension(name, '.3da');
  }

  const subject = `3DAnywhere — ${name}${formatSuffix}`;
  const text = `Check out "${name}"${formatSuffix} in 3DAnywhere`;
  const smsHref = `sms:?body=${encodeURIComponent(`${text} ${url}`)}`;
  const mailtoHref = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\n${url}`)}`;

  return {
    itemLabel,
    subject,
    text,
    url,
    smsHref,
    mailtoHref,
  };
}

/** Returns true when the Web Share API (`navigator.share`) is available. */
export function hasWebShareApi(nav?: Navigator | null): boolean {
  const candidate = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  return typeof candidate?.share === 'function';
}

/**
 * Returns true when the browser exposes `navigator.share` + `navigator.canShare`
 * and accepts a `.txt` (`text/plain`) test file payload (matching Android Chrome's allowlist).
 */
export function hasFileShareSupport(nav?: Navigator | null): boolean {
  const candidate = (nav ?? (typeof navigator !== 'undefined' ? navigator : undefined)) as
    | (Navigator & {
        readonly canShare?: ((data: ShareData) => boolean) | undefined;
        readonly share?: ((data: ShareData) => Promise<void>) | undefined;
      })
    | undefined;
  if (
    !candidate ||
    typeof candidate.share !== 'function' ||
    typeof candidate.canShare !== 'function'
  ) {
    return false;
  }
  try {
    const probeTxt = new File(['probe'], 'probe.txt', { type: 'text/plain' });
    return candidate.canShare({ files: [probeTxt] });
  } catch {
    return false;
  }
}

/** Copies `text` to the clipboard using the Clipboard API. */
export async function copyShareLink(text: string): Promise<boolean> {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { readonly clipboard?: Clipboard | undefined })
      : undefined;
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
