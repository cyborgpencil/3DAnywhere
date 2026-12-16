declare const __APP_VERSION__: string | undefined;
declare const __APP_BUILD_HASH__: string | undefined;
declare const __APP_BUILD_NUM__: string | undefined;

export const APP_SEMVER =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() !== ''
    ? __APP_VERSION__.trim()
    : '0.0.0';

export const APP_BUILD_HASH =
  typeof __APP_BUILD_HASH__ === 'string' && __APP_BUILD_HASH__.trim() !== ''
    ? __APP_BUILD_HASH__.trim()
    : 'dev';

export const APP_BUILD_NUM =
  typeof __APP_BUILD_NUM__ === 'string' && /^\d+$/.test(__APP_BUILD_NUM__.trim())
    ? __APP_BUILD_NUM__.trim()
    : '';

/** Formats SemVer plus deploy number and short commit hash for Settings/About and error reports. */
export function formatAppVersion(semver: string, buildHash: string, buildNum = ''): string {
  const ver = semver.trim() || '0.0.0';
  const hash = buildHash.trim() || 'dev';
  const num = buildNum.trim();
  return /^\d+$/.test(num) ? `${ver} (#${num} · ${hash})` : `${ver} (${hash})`;
}

export const APP_VERSION_LABEL = formatAppVersion(APP_SEMVER, APP_BUILD_HASH, APP_BUILD_NUM);
