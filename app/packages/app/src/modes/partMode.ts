import type { ModeCommandContribution, ModeKeyContribution, ModeManifest } from '@3da/core';
import { PART_MORE_DESCRIPTORS } from '../../../features/solid-tools-plus/src/manifest';
import { PART_FEATURE_MANIFESTS } from '../manifest/partManifests';

export const PART_MODE_COMMANDS: readonly ModeCommandContribution[] = [
  ...PART_FEATURE_MANIFESTS,
  ...PART_MORE_DESCRIPTORS,
].map((manifest) => {
  const shortcut = manifest.shortcut ?? manifest.key?.label;
  return {
    id: manifest.actionId,
    label: manifest.tooltipLabel ?? manifest.label,
    ...(shortcut ? { shortcut } : {}),
  };
});

export const PART_MODE_KEYS: readonly ModeKeyContribution[] = PART_FEATURE_MANIFESTS.flatMap(
  (manifest) => {
    const b = manifest.key;
    if (!b) return [];
    return [
      {
        key: b.key,
        action: b.action,
        ctrlOrMeta: b.ctrlOrMeta,
        shift: b.shift,
        alt: b.alt,
      },
    ];
  },
);

/** Part mode declarative manifest (eager metadata; runtime loads lazily). */
export const PART_MODE_MANIFEST: ModeManifest = {
  id: 'part',
  label: 'Part',
  shortcut: 'Alt+2',
  digit: 'Digit2',
  order: 2,
  enabled: true,
  ownObjectTypes: ['body'],
  ghostableObjectTypes: ['sketch'],
  commands: [
    ...PART_MODE_COMMANDS,
    { id: 'sketch.newOnFace', label: 'New sketch on face', shortcut: 'S' },
  ],
  keys: PART_MODE_KEYS,
};

/** Lazily loads the Part mode module chunk on demand. */
export async function loadPartModeModule() {
  const mod = await import('./partModeRuntime');
  return mod.partModeModule;
}
