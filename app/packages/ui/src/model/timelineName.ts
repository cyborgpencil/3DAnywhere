/** Full feature name for the hover tooltip (the label may be cut with an ellipsis). */
export function nameTooltip(name: string, failure?: string): string {
  return failure ? `${name}: ${failure}` : name;
}
