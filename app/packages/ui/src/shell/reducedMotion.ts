/** True when the device asks for reduced motion (`prefers-reduced-motion: reduce`). */
export function prefersReducedMotion(
  media?: (query: string) => { readonly matches: boolean },
): boolean {
  const query =
    media ?? (typeof matchMedia === 'function' ? (q: string) => matchMedia(q) : undefined);
  if (query === undefined) return false;
  try {
    return query('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
