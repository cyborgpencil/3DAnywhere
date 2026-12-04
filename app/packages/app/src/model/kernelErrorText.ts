/** Plain-words status text for a failed 3D engine start (wording is a guess, see DESIGN.md §15). */
export function describeKernelStartError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (/timed out/i.test(raw)) {
    return '3D engine is taking too long to start';
  }
  return "3D engine couldn't start";
}
