export { lookupGlyph, type GlyphStroke, type GlyphStrokeDef, type StrokePoint } from './glyphFont';
export {
  generateTextOutlines,
  normalizeTextOptions,
  TEXT_DEFAULT_DEPTH_MM,
  TEXT_DEFAULT_HEIGHT_MM,
  TEXT_DEFAULT_SPACING_MM,
  TEXT_DEFAULT_STROKE_MM,
  TEXT_MAX_CHARS,
  TEXT_MAX_SEGMENTS,
  type TextAlign,
  type TextBoundsMm,
  type TextEmbossMode,
  type TextOutlineOptions,
  type TextOutlineResult,
} from './textOutlineMath';
export {
  buildPartFaceTextApplyCommands,
  buildSketchTextApplyCommands,
  buildTextLoopEntities,
  type TextApplyResult,
  type TextPlaneFrameInput,
} from './textCommands';
