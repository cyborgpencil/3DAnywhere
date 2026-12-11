/** Lightweight eager metadata for the lazy Parametric Objects Addon. */
export const PARAM_ADDON_MANIFEST = {
  id: 'param-addon',
  actionId: 'tool.paramAddon' as const,
  label: 'Parametric objects…',
  tooltipLabel: 'Parametric objects library and generator',
  partMoreId: 'param-addon',
  partMoreTestId: 'part-more-param-addon',
} as const;

export const BOLT_TOOL_MANIFEST = {
  id: 'bolt-tool',
  actionId: 'tool.boltTool' as const,
  label: 'Nuts and Bolts…',
  tooltipLabel: 'Standard Metric (ISO) and SAE (ASME) parametric nuts and bolts',
  partMoreId: 'bolt-tool',
  partMoreTestId: 'part-more-bolt-tool',
  definitionId: 'bolt-tool',
} as const;
