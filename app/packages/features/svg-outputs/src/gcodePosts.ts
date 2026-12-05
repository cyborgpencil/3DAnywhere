import type { MachineController } from '@3da/core';
import type { GcodePostConfig } from './types';

function semicolonComment(text: string): string {
  return `; ${text}`;
}

function parenComment(text: string): string {
  return `(${text.replaceAll('(', '[').replaceAll(')', ']')})`;
}

/** Controller post-processor definitions for GRBL, Smoothieware, Marlin, and LinuxCNC. */
export const GCODE_POSTS: Readonly<Record<MachineController, GcodePostConfig>> = {
  grbl: {
    id: 'grbl',
    label: 'GRBL',
    maxPowerS: 1000,
    supportsArcs: true,
    includeG17: true,
    formatComment: semicolonComment,
    servoCommand: (sValue) => `M3 S${String(Math.round(sValue))}`,
  },
  smoothie: {
    id: 'smoothie',
    label: 'Smoothie',
    maxPowerS: 1000,
    supportsArcs: true,
    includeG17: true,
    formatComment: semicolonComment,
    servoCommand: (sValue) => `M280 S${String(Math.round(sValue))}`,
  },
  marlin: {
    id: 'marlin',
    label: 'Marlin',
    maxPowerS: 255,
    supportsArcs: false,
    includeG17: false,
    formatComment: semicolonComment,
    servoCommand: (sValue) => `M280 P0 S${String(Math.round(sValue))}`,
  },
  linuxcnc: {
    id: 'linuxcnc',
    label: 'LinuxCNC',
    maxPowerS: 1000,
    supportsArcs: true,
    includeG17: true,
    formatComment: parenComment,
    servoCommand: (sValue) => `M3 S${String(Math.round(sValue))}`,
  },
};
