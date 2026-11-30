import { describe, expect, it } from 'vitest';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import {
  ARC_TOOL_ID,
  CIRCLE_TOOL_ID,
  LINE_TOOL_ID,
  NODE_TOOL_ID,
  RECT_TOOL_ID,
} from '../../features/sketch/src/index';
import { constraintGlyphsInteractive } from './sketchDimDocumentOverlays';

describe('constraintGlyphsInteractive', () => {
  it('lets glyph taps work with no tool and with Constrain', () => {
    expect(constraintGlyphsInteractive(null)).toBe(true);
    expect(constraintGlyphsInteractive(CONSTRAIN_TOOL_ID)).toBe(true);
  });

  it('passes taps through to the geometry while Dimension or a drawing tool is active', () => {
    for (const id of [
      DIMENSION_TOOL_ID,
      LINE_TOOL_ID,
      ARC_TOOL_ID,
      CIRCLE_TOOL_ID,
      RECT_TOOL_ID,
      NODE_TOOL_ID,
    ]) {
      expect(constraintGlyphsInteractive(id)).toBe(false);
    }
  });
});
