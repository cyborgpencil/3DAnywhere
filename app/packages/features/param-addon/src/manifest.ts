/** Lightweight eager metadata for the lazy Parametric Objects Addon. */
export const PARAM_ADDON_MANIFEST = {
  id: 'param-addon',
  actionId: 'tool.paramAddon' as const,
  label: 'Parametric objects…',
  tooltipLabel: 'Parametric objects library and generator',
  partMoreId: 'param-addon',
  partMoreTestId: 'part-more-param-addon',
} as const;

export const BOLT_MANIFEST = {
  id: 'bolt',
  actionId: 'tool.bolt' as const,
  label: 'Bolt…',
  tooltipLabel: 'Standard Metric (ISO) and SAE (ASME) parametric bolt',
  partMoreId: 'bolt',
  partMoreTestId: 'part-more-bolt',
  definitionId: 'bolt',
} as const;

export const NUT_MANIFEST = {
  id: 'nut',
  actionId: 'tool.nut' as const,
  label: 'Nut…',
  tooltipLabel: 'Standard Metric (ISO) and SAE (ASME) parametric nut',
  partMoreId: 'nut',
  partMoreTestId: 'part-more-nut',
  definitionId: 'nut',
} as const;

/** Legacy manifest alias pointing to the Bolt selection for backwards compatibility. */
export const BOLT_TOOL_MANIFEST = BOLT_MANIFEST;
