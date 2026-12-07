import type { SketchToolDescriptor } from '../manifest';
import { MIRROR_PARAMS } from './params';

export const MIRROR_TOOL_ID = 'sketch.mirror';

export const MIRROR_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: MIRROR_TOOL_ID,
  label: 'Mirror',
  modes: ['sketch'],
  rail: { group: 'left-lower', icon: 'mirror', order: 55 },
  params: MIRROR_PARAMS,
};
