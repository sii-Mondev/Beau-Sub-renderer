import {
  evaluateKeyframePosition,
  getWordCharRanges,
  getWordFormatMap,
  type WordCharRange,
} from '../parser/csSubParser';
import type {
  KeyframeStop,
  StyleRule,
  SubtitleCue,
  WordFormatFlags,
  WritingMode,
} from '../types/subtitleModel';

/** Matches HTML/CSS default `<rt>` sizing (~50% of parent font size). */
export const RUBY_FONT_SCALE = 0.5;
/** Gap between base text and furigana ruby text relative to scaled base font size. */
export const RUBY_GAP_RATIO = 0.14;
/** Horizontal spacing between stacked vertical-rl columns (leaves room for right-side ruby). */
export const VERTICAL_COLUMN_SPACING_RATIO = 1.75;

const VERTICAL_ROTATED_CHARS = new Set([
  '-',
  '–',
  '—',
  '―',
  'ー',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '（',
  '）',
  '「',
  '」',
  '『',
  '』',
  '【',
  '】',
  '〔',
  '〕',
  '［',
  '］',
  '｛',
  '｝',
  '〈',
  '〉',
  '《',
  '》',
  '…',
  '‥',
  '〜',
  '～',
  '=',
  ':',
  ';',
  '|',
]);

export function resolveEffectiveWritingMode(
  cue: Pick<SubtitleCue, 'writingMode'>,
  style?: Pick<StyleRule, 'writingMode'>
): WritingMode {
  if (cue.writingMode === 'vertical-rl') return 'vertical-rl';
  if (style?.writingMode === 'vertical-rl') return 'vertical-rl';
  return 'horizontal-tb';
}

export function shouldRotateCharInVertical(ch: string): boolean {
  if (!ch) return false;
  if (VERTICAL_ROTATED_CHARS.has(ch)) return true;
  const code = ch.codePointAt(0) ?? 0;
  // Rotate basic ASCII letters/digits 90 deg clockwise like standard vertical-rl mixed orientation
  if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
    return true;
  }
  return false;
}

export interface SyllableSpan1D {
  syllableIndex: number;
  start: number;
  end: number;
}

export interface RubyAnnotationPlacement {
  syllableIndex: number;
  text: string;
  /** Center X of the ruby run (horizontal mode: centered over syllable; vertical mode: right side of column) */
  centerX: number;
  /** Center Y (vertical mode) or baseline Y (horizontal mode) */
  anchorY: number;
  fontPx: number;
  sylStartSec: number;
  sylEndSec: number;
  isVertical: boolean;
}

export interface VerticalCueLayoutResult {
  columnCenterX: number;
  startY: number;
  cellW: number;
  cellH: number;
  fitScale: number;
  totalHeight: number;
  opacity: number;
  blurPx: number;
  itemOffsets: Array<{
    centerX: number;
    centerY: number;
    stepY: number;
    rotRad: number;
    syllableIndex: number;
  }>;
  rubyPlacements: RubyAnnotationPlacement[];
}

export interface VerticalItemInput {
  syllableIndex: number;
  textChar: string;
  isWhitespace?: boolean;
}

export function computeVerticalCueLayout(params: {
  width: number;
  height: number;
  resScale: number;
  scaledFontPx: number;
  stackIdx: number;
  timeMs: number;
  cue: SubtitleCue;
  style: StyleRule;
  keyframes?: Record<string, KeyframeStop[]>;
  items: VerticalItemInput[];
}): VerticalCueLayoutResult {
  const {
    width,
    height,
    resScale,
    scaledFontPx,
    stackIdx,
    timeMs,
    cue,
    style,
    keyframes,
    items,
  } = params;

  const kfPos = evaluateKeyframePosition(
    timeMs,
    cue.startMs,
    cue.endMs,
    style,
    keyframes
  );
  const opacity =
    kfPos?.opacity !== undefined
      ? Math.max(0, Math.min(1, kfPos.opacity))
      : style.opacity !== undefined
        ? Math.max(0, Math.min(1, style.opacity))
        : 1;
  const blurPx =
    kfPos?.blurPx !== undefined
      ? Math.max(0, kfPos.blurPx)
      : style.filterBlurPx !== undefined
        ? Math.max(0, style.filterBlurPx)
        : 0;

  const letterGap = Math.max(0, style.letterSpacing * resScale);
  const rawSteps = items.map((it) =>
    it.isWhitespace ? scaledFontPx * 0.45 : scaledFontPx * 1.06 + letterGap
  );
  const rawTotalH = rawSteps.reduce((acc, s) => acc + s, 0);
  const maxColH = height * 0.88;
  const fitScale = rawTotalH > maxColH && rawTotalH > 0 ? maxColH / rawTotalH : 1.0;

  const cellH = scaledFontPx * fitScale;
  const cellW = cellH * 1.05;
  const totalHeight = rawTotalH * fitScale;

  const hasExplicitPos =
    kfPos?.x !== undefined ||
    kfPos?.y !== undefined ||
    style.x !== undefined ||
    style.y !== undefined;

  let columnCenterX: number;
  let startY: number;

  if (hasExplicitPos) {
    const anchorX = (kfPos?.x ?? style.x ?? 0.9) * width;
    const anchorY = (kfPos?.y ?? style.y ?? 0.5) * height;

    columnCenterX = anchorX;
    if (style.align === 'left') columnCenterX = anchorX + cellW * 0.5;
    if (style.align === 'right') columnCenterX = anchorX - cellW * 0.5;

    startY = anchorY - totalHeight * 0.5;
    if (style.verticalAlign === 'top') startY = anchorY;
    else if (style.verticalAlign === 'bottom') startY = anchorY - totalHeight;
  } else {
    const colSpacing = cellW * VERTICAL_COLUMN_SPACING_RATIO;
    const defaultRightX = width * 0.88 - stackIdx * colSpacing;
    columnCenterX = Math.max(width * 0.06, Math.min(width * 0.94, defaultRightX));
    startY = Math.max(height * 0.06, (height - totalHeight) * 0.5);
  }

  let cursorY = startY;
  const itemOffsets: VerticalCueLayoutResult['itemOffsets'] = [];
  const sylBounds = new Map<number, { startY: number; endY: number }>();

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const stepY = rawSteps[i] * fitScale;
    const centerY = cursorY + stepY * 0.5;
    const rotRad = !it.isWhitespace && shouldRotateCharInVertical(it.textChar)
      ? Math.PI * 0.5
      : 0;

    itemOffsets.push({
      centerX: columnCenterX,
      centerY,
      stepY,
      rotRad,
      syllableIndex: it.syllableIndex,
    });

    if (!it.isWhitespace) {
      const prev = sylBounds.get(it.syllableIndex);
      if (!prev) {
        sylBounds.set(it.syllableIndex, { startY: cursorY, endY: cursorY + stepY });
      } else {
        prev.endY = Math.max(prev.endY, cursorY + stepY);
      }
    }

    cursorY += stepY;
  }

  const rubyFontPx = cellH * RUBY_FONT_SCALE;
  const rubyGap = cellH * RUBY_GAP_RATIO;
  // In vertical-rl writing mode, furigana sits on the right side of the base column
  const rubyCenterX = columnCenterX + cellW * 0.5 + rubyGap + rubyFontPx * 0.5;
  const cueStartSec = cue.startMs / 1000;
  const cueEndSec = cue.endMs / 1000;
  const rubyPlacements: RubyAnnotationPlacement[] = [];

  cue.syllables.forEach((syl, sIdx) => {
    const rubyText = syl.ruby?.trim();
    if (!rubyText) return;
    const bounds = sylBounds.get(sIdx);
    if (!bounds) return;
    const midY = (bounds.startY + bounds.endY) * 0.5;
    rubyPlacements.push({
      syllableIndex: sIdx,
      text: rubyText,
      centerX: rubyCenterX,
      anchorY: midY,
      fontPx: rubyFontPx,
      sylStartSec: cueStartSec + (syl.relStartMs ?? 0) / 1000,
      sylEndSec:
        syl.relEndMs !== undefined
          ? cueStartSec + syl.relEndMs / 1000
          : cueEndSec,
      isVertical: true,
    });
  });

  return {
    columnCenterX,
    startY,
    cellW,
    cellH,
    fitScale,
    totalHeight,
    opacity,
    blurPx,
    itemOffsets,
    rubyPlacements,
  };
}

export function computeHorizontalRubyPlacements(params: {
  cue: SubtitleCue;
  spans: SyllableSpan1D[];
  baselineY: number;
  baseFontPx: number;
}): RubyAnnotationPlacement[] {
  const { cue, spans, baselineY, baseFontPx } = params;
  const rubyFontPx = baseFontPx * RUBY_FONT_SCALE;
  const rubyGap = baseFontPx * RUBY_GAP_RATIO;
  // Place ruby baseline above the base cap/ascender height matching HTML <rt> default
  const rubyBaselineY = baselineY - baseFontPx * 0.9 - rubyGap;
  const cueStartSec = cue.startMs / 1000;
  const cueEndSec = cue.endMs / 1000;

  const spanMap = new Map<number, SyllableSpan1D>();
  for (const sp of spans) {
    const prev = spanMap.get(sp.syllableIndex);
    if (!prev) {
      spanMap.set(sp.syllableIndex, { ...sp });
    } else {
      prev.start = Math.min(prev.start, sp.start);
      prev.end = Math.max(prev.end, sp.end);
    }
  }

  const out: RubyAnnotationPlacement[] = [];
  cue.syllables.forEach((syl, sIdx) => {
    const rubyText = syl.ruby?.trim();
    if (!rubyText) return;
    const sp = spanMap.get(sIdx);
    if (!sp) return;
    out.push({
      syllableIndex: sIdx,
      text: rubyText,
      centerX: (sp.start + sp.end) * 0.5,
      anchorY: rubyBaselineY,
      fontPx: rubyFontPx,
      sylStartSec: cueStartSec + (syl.relStartMs ?? 0) / 1000,
      sylEndSec:
        syl.relEndMs !== undefined
          ? cueStartSec + syl.relEndMs / 1000
          : cueEndSec,
      isVertical: false,
    });
  });

  return out;
}

export interface CueCharFormatLookup {
  wordRanges: WordCharRange[];
  /** 1-based word index for each codepoint in `cue.rawText` (0 for whitespace) */
  wordIndexByChar: number[];
  /** Word formatting flags indexed by codepoint in `cue.rawText` */
  flagsByChar: Array<WordFormatFlags | undefined>;
  /** Word formatting flags map keyed by 1-based wordIndex */
  byWordIndex: Map<number, WordFormatFlags>;
  hasAnyFormat: boolean;
  hasAnyBold: boolean;
}

export function buildCueCharFormatLookup(
  cue: Pick<SubtitleCue, 'rawText' | 'syllables' | 'wordFormats'>
): CueCharFormatLookup {
  const byWordIndex = getWordFormatMap(cue.wordFormats);
  const fullText =
    cue.syllables.length > 0
      ? cue.syllables.map((s) => s.text).join('')
      : cue.rawText;
  const wordRanges = getWordCharRanges(fullText);
  const totalChars = Array.from(fullText).length;
  const wordIndexByChar = new Array<number>(totalChars).fill(0);
  const flagsByChar = new Array<WordFormatFlags | undefined>(totalChars);
  let hasAnyBold = false;
  let hasAnyFormat = false;

  for (const wr of wordRanges) {
    const flags = byWordIndex.get(wr.wordIndex);
    if (flags) {
      hasAnyFormat = true;
      if (flags.bold) hasAnyBold = true;
    }
    for (let ci = wr.startChar; ci < wr.endChar && ci < totalChars; ci++) {
      wordIndexByChar[ci] = wr.wordIndex;
      if (flags) {
        flagsByChar[ci] = flags;
      }
    }
  }

  return {
    wordRanges,
    wordIndexByChar,
    flagsByChar,
    byWordIndex,
    hasAnyFormat,
    hasAnyBold,
  };
}

export interface WordDecorationSpan {
  wordIndex: number;
  start: number;
  end: number;
  underline: boolean;
  strikethrough: boolean;
  avgProgress: number;
  avgAlpha: number;
}

