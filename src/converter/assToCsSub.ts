import {
  DEFAULT_BODY_STYLE,
  formatTimestampMs,
  formatWordFormats,
  getWordCharRanges,
  isValidSvgPathData,
  parseCsSubSource,
} from '../parser/csSubParser';
import type {
  CssSubDocument,
  CueAnimationRef,
  CueWordFormat,
  KaraokeSyllable,
  KeyframeStop,
  StyleRule,
  SubtitleCue,
  SvgCue,
  VerticalAlign,
  WordFormatFlags,
} from '../types/subtitleModel';
import { compileAssCueToCss } from './assCueCssCompiler';
import {
  cleanFontName,
  matchBundledStudioFont,
  normalizeFontKey,
  peekCachedFontResolution,
  resolveFontFamilies,
  type AssFontResolution,
  type FontLookupOptions,
} from './googleFontsLookup';

export interface AssConversionDiagnostic {
  line: number;
  severity: 'info' | 'warning' | 'error';
  category: 'font' | 'override' | 'drawing' | 'karaoke' | 'timing' | 'syntax';
  message: string;
}

export interface AssDiffRow {
  lineNumber: number;
  assText: string;
  cssubSnippet: string;
  kind:
    | 'header'
    | 'style'
    | 'dialogue'
    | 'karaoke'
    | 'drawing'
    | 'comment'
    | 'skipped'
    | 'unchanged';
  hasWarning: boolean;
  notes: string[];
}

export interface AssConversionSummary {
  playResX: number;
  playResY: number;
  styleCount: number;
  dialogueCount: number;
  svgCueCount: number;
  karaokeSyllableCount: number;
  commentCount: number;
  warningCount: number;
  errorCount: number;
  fontFallbackCount: number;
  googleFontCount: number;
}

export interface AssConversionResult {
  document: CssSubDocument;
  cssubSource: string;
  diagnostics: AssConversionDiagnostic[];
  fonts: AssFontResolution[];
  diffRows: AssDiffRow[];
  summary: AssConversionSummary;
  referencedFonts: string[];
}

export interface AssConvertOptions {
  fontResolutions?: Map<string, AssFontResolution>;
}

export const DEFAULT_SAMPLE_ASS = `[Script Info]
; Sample Advanced SubStation Alpha script showcasing csSub conversion
Title: Kinetic Geometry Demo
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans-Bold,64,&H00EDF2F4,&H0008B3EA,&H00131414,&H800B0909,-1,0,0,0,100,100,0.5,0,1,3.5,3,2,40,40,110,1
Style: Chorus,Montserrat,72,&H00FFFFFF,&H001E38D9,&H00141413,&H64000000,-1,0,0,0,100,100,1,0,1,4,4,2,40,40,120,1
Style: Sign,LegacyFansubProX,54,&H00F4F2ED,&H00D84E1D,&H0018181B,&H00000000,-1,0,0,0,100,100,0,0,1,3,0,8,40,40,80,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:00.50,Default,,0,0,0,,Opening timing marker skipped during import
Dialogue: 0,0:00:00.30,0:00:03.90,Default,,0,0,0,,{\\kf65}Form {\\kf60}fol{\\kf60}lows {\\kf70}func{\\kf75}tion
Dialogue: 2,0:00:00.30,0:00:03.90,Default,,0,0,0,,{\\an5\\pos(320,860)\\c&H0008B3EA&\\3c&H00131414&\\bord4\\p1}m 70 0 l 140 120 l 0 120 c{\\p0}
Dialogue: 1,0:00:04.10,0:00:08.10,Chorus,,0,0,0,,{\\an5\\pos(960,820)\\fs78\\c&H00F4F2ED&\\2c&H001E38D9&}{\\k75}Ki{\\k65}ne{\\k65}tic {\\ko75}rhy{\\ko85}thm
Dialogue: 0,0:00:08.30,0:00:12.30,Sign,,0,0,0,,{\\an7\\move(200,180,1200,180,500,2500)\\fad(200,200)\\blur1\\t(1000,2000,\\blur5)}Constructivist Sign
Dialogue: 0,0:00:12.30,0:00:16.00,Default,,0,0,0,,{\\an2\\fs60\\fnDejaVuSerif-Bold\\c&H00EAB308&}Typography {\\N}meets shaders
`;

interface ParsedAssStyle {
  name: string;
  selector: string;
  fontName: string;
  fontSize: number;
  primaryColor: string;
  primaryAlpha: number;
  secondaryColor: string;
  secondaryAlpha: number;
  outlineColor: string;
  outlineAlpha: number;
  backColor: string;
  backAlpha: number;
  letterSpacing: number;
  outlineWidth: number;
  shadowOffset: number;
  alignment: number; // ASS numpad 1..9
  marginV: number;
  angle: number;
  isAtFont?: boolean;
  lineNumber: number;
}

interface EmittedCssRule {
  selector: string;
  fontName: string;
  resolvedFont: string;
  fontSize: number;
  letterSpacing: number;
  color: string;
  karaokeColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadowOffset: [number, number];
  shadowColor: string;
  align: 'left' | 'center' | 'right';
  verticalAlign?: VerticalAlign;
  writingMode?: StyleRule['writingMode'];
  bottomMargin: number;
  layer?: number;
  x?: number;
  y?: number;
  animationName?: string;
  animationDurationMs?: number;
  animationTimingFunction?: StyleRule['animationTimingFunction'];
  animationFillMode?: StyleRule['animationFillMode'];
  animations?: CueAnimationRef[];
  filterBlurPx?: number;
  isSvg?: boolean;
  svgShape?: 'path';
  svgViewBox?: string;
  svgWidth?: number;
  svgHeight?: number;
  svgPath?: string;
  svgFill?: string;
  svgFillOpacity?: number;
  svgStroke?: string;
  svgStrokeWidth?: number;
  svgStrokeOpacity?: number;
  effect: StyleRule['effect'];
  effectIntensity: number;
  effectSpeed: number;
}

export interface ParsedAssMove {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t1Ms?: number;
  t2Ms?: number;
}

interface ParsedKaraokeSeg {
  text: string;
  durationMs: number;
}

interface RawOverrideState {
  posX?: number;
  posY?: number;
  move?: ParsedAssMove;
  an?: number;
  fontSize?: number;
  fontName?: string;
  color?: string;
  colorAlpha?: number;
  karaokeColor?: string;
  outlineColor?: string;
  outlineAlpha?: number;
  shadowColor?: string;
  shadowAlpha?: number;
  globalAlpha?: number;
  outlineWidth?: number;
  shadowOffset?: number;
  frz?: number;
  isAtFont?: boolean;
  hasVisualOverride: boolean;
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

export function formatHexWithAlpha(rgbHex: string, cssOpacity: number): string {
  const clean = rgbHex.replace('#', '');
  const baseRgb =
    clean.length === 8
      ? clean.slice(0, 6)
      : clean.length === 6
      ? clean
      : clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : 'FFFFFF';
  const clamped = Math.max(0, Math.min(1, Number.isFinite(cssOpacity) ? cssOpacity : 1));
  const aByte = Math.round(clamped * 255);
  if (aByte >= 255) {
    return `#${baseRgb.toUpperCase()}`;
  }
  return `#${baseRgb.toUpperCase()}${toHex2(aByte)}`;
}

/**
 * Parses an ASS hex color (&HAABBGGRR& or &HBBGGRR&) into CSS #RRGGBB / #RRGGBBAA
 * by swapping BGR -> RGB and inverting alpha (0x00 = opaque, 0xFF = transparent).
 */
export function parseAssColor(
  raw: string
): { hex: string; rgbHex: string; assAlpha: number; cssOpacity: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let hexPart = '';
  if (/^&[hH]/.test(trimmed)) {
    hexPart = trimmed.slice(2).replace(/&+$/, '');
  } else if (/^#[0-9a-fA-F]{6,8}$/.test(trimmed)) {
    const clean = trimmed.slice(1).toUpperCase();
    if (clean.length === 6) {
      return {
        hex: `#${clean}`,
        rgbHex: `#${clean}`,
        assAlpha: 0,
        cssOpacity: 1,
      };
    }
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    const a = parseInt(clean.slice(6, 8), 16);
    return {
      hex: `#${r}${g}${b}${a < 255 ? toHex2(a) : ''}`,
      rgbHex: `#${r}${g}${b}`,
      assAlpha: 255 - a,
      cssOpacity: a / 255,
    };
  } else {
    // Decimal BGR integer representation sometimes appears in legacy SSA
    if (!/^-?\d+$/.test(trimmed)) return null;
    const dec = (parseInt(trimmed, 10) >>> 0).toString(16).toUpperCase();
    hexPart = dec;
  }

  if (!/^[0-9a-fA-F]{1,8}$/.test(hexPart)) return null;
  const padded = hexPart.padStart(8, '0').toUpperCase();
  const assAlpha = parseInt(padded.slice(0, 2), 16);
  const bb = padded.slice(2, 4);
  const gg = padded.slice(4, 6);
  const rr = padded.slice(6, 8);
  const cssAlphaByte = 255 - assAlpha;
  const cssOpacity = cssAlphaByte / 255;
  const rgbHex = `#${rr}${gg}${bb}`;
  const hex = cssAlphaByte >= 255 ? rgbHex : `${rgbHex}${toHex2(cssAlphaByte)}`;
  return { hex, rgbHex, assAlpha, cssOpacity };
}

/**
 * Parses an ASS alpha tag value (&H00& opaque .. &HFF& transparent) into CSS opacity 0..1.
 */
export function parseAssAlpha(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let byteVal: number;
  if (/^&[hH]/.test(trimmed)) {
    const hexPart = trimmed.slice(2).replace(/&+$/, '');
    if (!/^[0-9a-fA-F]{1,2}$/.test(hexPart)) return null;
    byteVal = parseInt(hexPart, 16);
  } else if (/^\d+$/.test(trimmed)) {
    byteVal = parseInt(trimmed, 10);
  } else {
    return null;
  }
  const clamped = Math.max(0, Math.min(255, byteVal));
  return (255 - clamped) / 255;
}

/**
 * Parses an ASS timestamp H:MM:SS.cc (or .ccc) into exact milliseconds.
 */
export function parseAssTimestampMs(raw: string): number | null {
  const m = raw.trim().match(/^(\d+):([0-5]?\d):([0-5]?\d)(?:\.(\d{1,3}))?$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const fracRaw = m[4] ?? '0';
  let ms = 0;
  if (fracRaw.length === 1) ms = parseInt(fracRaw, 10) * 100;
  else if (fracRaw.length === 2) ms = parseInt(fracRaw, 10) * 10;
  else ms = parseInt(fracRaw.slice(0, 3), 10);
  return Math.max(0, (h * 3600 + min * 60 + sec) * 1000 + ms);
}

function formatAssTimestampFromMs(totalMs: number): string {
  const safe = Math.max(0, Math.round(totalMs));
  const h = Math.floor(safe / 3_600_000);
  const m = Math.floor((safe % 3_600_000) / 60_000);
  const s = Math.floor((safe % 60_000) / 1_000);
  const ms = safe % 1_000;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Maps legacy SSA v4 alignment codes (1-3 bottom, 5-7 top, 9-11 middle) to ASS numpad 1..9.
 */
export function normalizeSsaAlignment(rawAlignment: number, isLegacyV4: boolean): number {
  if (!Number.isFinite(rawAlignment)) return 2;
  const n = Math.round(rawAlignment);
  if (!isLegacyV4) {
    return n >= 1 && n <= 9 ? n : 2;
  }
  const map: Record<number, number> = {
    1: 1,
    2: 2,
    3: 3,
    5: 7,
    6: 8,
    7: 9,
    9: 4,
    10: 5,
    11: 6,
  };
  return map[n] ?? 2;
}

export function assAlignmentToCss(an: number): {
  align: 'left' | 'center' | 'right';
  vAlign: 'bottom' | 'middle' | 'top';
} {
  const clamped = an >= 1 && an <= 9 ? an : 2;
  const col = (clamped - 1) % 3;
  const align: 'left' | 'center' | 'right' =
    col === 0 ? 'left' : col === 2 ? 'right' : 'center';
  const vAlign: 'bottom' | 'middle' | 'top' =
    clamped >= 7 ? 'top' : clamped >= 4 ? 'middle' : 'bottom';
  return { align, vAlign };
}

export function sanitizeCssClassName(name: string, used?: Set<string>): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'style';
  let candidate = /^\d/.test(base) ? `s-${base}` : base;
  if (candidate === 'body') {
    candidate = 'ass-body';
  }
  if (!used) return candidate;
  let unique = candidate;
  let idx = 2;
  while (used.has(unique)) {
    unique = `${candidate}-${idx}`;
    idx++;
  }
  used.add(unique);
  return unique;
}

function fmtCoord(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export interface ConvertedAssDrawing {
  d: string;
  viewBox: string;
  width: number;
  height: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Translates ASS vector drawing commands (m, n, l, b, s, p, c) with 1 / 2^(p-1)
 * coordinate scaling into SVG path data with a tight shifted view-box.
 */
export function convertAssDrawingToSvgPath(
  drawingText: string,
  scalePower = 1,
  strokePad = 0
): ConvertedAssDrawing | null {
  const scale = 1 / Math.pow(2, Math.max(0, Math.floor(scalePower) - 1));
  const tokens = drawingText.match(/[mnlbspcMNLBSPC]|[+-]?(?:\d+\.?\d*|\.\d+)/g);
  if (!tokens || tokens.length === 0) return null;

  type PathSeg =
    | { cmd: 'M' | 'L'; pts: Array<[number, number]> }
    | { cmd: 'C'; pts: Array<[number, number]> }
    | { cmd: 'Z' };

  const segs: PathSeg[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const track = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  let curCmd = '';
  let i = 0;
  let curX = 0;
  let curY = 0;
  let splinePts: Array<[number, number]> = [];

  const flushSpline = () => {
    if (splinePts.length === 0) return;
    if (splinePts.length >= 3) {
      // Approximate uniform cubic B-spline using chained cubic Bezier segments
      const allPts: Array<[number, number]> = [[curX, curY], ...splinePts];
      const outPts: Array<[number, number]> = [];
      for (let k = 0; k + 3 < allPts.length; k++) {
        const p0 = allPts[k];
        const p1 = allPts[k + 1];
        const p2 = allPts[k + 2];
        const p3 = allPts[k + 3];
        const c1x = (2 * p1[0] + p2[0]) / 3;
        const c1y = (2 * p1[1] + p2[1]) / 3;
        const c2x = (p1[0] + 2 * p2[0]) / 3;
        const c2y = (p1[1] + 2 * p2[1]) / 3;
        const ex = (p1[0] + 4 * p2[0] + p3[0]) / 6;
        const ey = (p1[1] + 4 * p2[1] + p3[1]) / 6;
        if (k === 0) {
          const sx = (p0[0] + 4 * p1[0] + p2[0]) / 6;
          const sy = (p0[1] + 4 * p1[1] + p2[1]) / 6;
          segs.push({ cmd: 'L', pts: [[sx, sy]] });
          track(sx, sy);
        }
        outPts.push([c1x, c1y], [c2x, c2y], [ex, ey]);
        track(c1x, c1y);
        track(c2x, c2y);
        track(ex, ey);
        curX = ex;
        curY = ey;
      }
      if (outPts.length > 0) {
        segs.push({ cmd: 'C', pts: outPts });
      } else {
        const last = splinePts[splinePts.length - 1];
        segs.push({ cmd: 'L', pts: [last] });
        track(last[0], last[1]);
        curX = last[0];
        curY = last[1];
      }
    } else {
      for (const p of splinePts) {
        segs.push({ cmd: 'L', pts: [p] });
        track(p[0], p[1]);
        curX = p[0];
        curY = p[1];
      }
    }
    splinePts = [];
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[mnlbspcMNLBSPC]$/.test(tok)) {
      const nextCmd = tok.toLowerCase();
      if (curCmd === 's' && nextCmd !== 'p' && nextCmd !== 's') {
        flushSpline();
      }
      curCmd = nextCmd;
      i++;
      if (curCmd === 'c') {
        segs.push({ cmd: 'Z' });
      }
      continue;
    }

    const readNum = (): number | null => {
      if (i >= tokens.length || /^[a-zA-Z]$/.test(tokens[i])) return null;
      const n = parseFloat(tokens[i]);
      i++;
      return Number.isFinite(n) ? n * scale : null;
    };

    if (curCmd === 'm' || curCmd === 'n') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) break;
      segs.push({ cmd: 'M', pts: [[x, y]] });
      track(x, y);
      curX = x;
      curY = y;
      // Subsequent coordinate pairs after m act as implicit line-to commands in ASS
      if (curCmd === 'm') curCmd = 'l';
    } else if (curCmd === 'l') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) break;
      segs.push({ cmd: 'L', pts: [[x, y]] });
      track(x, y);
      curX = x;
      curY = y;
    } else if (curCmd === 'b') {
      const x1 = readNum();
      const y1 = readNum();
      const x2 = readNum();
      const y2 = readNum();
      const x3 = readNum();
      const y3 = readNum();
      if (
        x1 === null ||
        y1 === null ||
        x2 === null ||
        y2 === null ||
        x3 === null ||
        y3 === null
      ) {
        break;
      }
      segs.push({
        cmd: 'C',
        pts: [
          [x1, y1],
          [x2, y2],
          [x3, y3],
        ],
      });
      track(x1, y1);
      track(x2, y2);
      track(x3, y3);
      curX = x3;
      curY = y3;
    } else if (curCmd === 's' || curCmd === 'p') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) break;
      splinePts.push([x, y]);
    } else {
      i++;
    }
  }

  if (curCmd === 's' || curCmd === 'p') {
    flushSpline();
  }

  if (segs.length === 0 || !Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return null;
  }

  const pad = Math.max(0, Number.isFinite(strokePad) ? strokePad : 0);
  const shiftX = -minX + pad;
  const shiftY = -minY + pad;
  const width = Math.max(16, Math.ceil(maxX - minX + pad * 2));
  const height = Math.max(16, Math.ceil(maxY - minY + pad * 2));

  const dParts: string[] = [];
  for (const s of segs) {
    if (s.cmd === 'Z') {
      dParts.push('Z');
    } else {
      const coords = s.pts
        .map(([px, py]) => `${fmtCoord(px + shiftX)} ${fmtCoord(py + shiftY)}`)
        .join(' ');
      dParts.push(`${s.cmd} ${coords}`);
    }
  }
  const d = dParts.join(' ');
  if (!isValidSvgPathData(d)) return null;

  return {
    d,
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    minX,
    minY,
    maxX,
    maxY,
  };
}

function splitAssFields(raw: string, expectedCount: number): string[] {
  const parts: string[] = [];
  let cursor = 0;
  while (parts.length < expectedCount - 1) {
    const comma = raw.indexOf(',', cursor);
    if (comma === -1) break;
    parts.push(raw.slice(cursor, comma).trim());
    cursor = comma + 1;
  }
  parts.push(raw.slice(cursor).trim());
  return parts;
}

const UNSUPPORTED_OVERRIDE_NAMES: Record<string, string> = {
  clip: '\\clip',
  iclip: '\\iclip',
  fade: '\\fade',
  t: '\\t',
  be: '\\be',
  org: '\\org',
  frx: '\\frx',
  fry: '\\fry',
  frz: '\\frz',
  fr: '\\fr',
  fscx: '\\fscx',
  fscy: '\\fscy',
  fax: '\\fax',
  fay: '\\fay',
  fsp: '\\fsp',
  fe: '\\fe',
  q: '\\q',
  xbord: '\\xbord',
  ybord: '\\ybord',
  xshad: '\\xshad',
  yshad: '\\yshad',
  pbo: '\\pbo',
};

interface OverrideTagToken {
  name: string;
  arg: string;
}

/**
 * Splits the inside of an ASS override block `{...}` into individual `\tagArg` tokens
 * while respecting nested parentheses in `\pos(...)`, `\move(...)`, `\t(...)`, `\clip(...)`.
 */
function tokenizeOverrideBlock(blockContent: string): OverrideTagToken[] {
  const tokens: OverrideTagToken[] = [];
  let i = 0;
  const len = blockContent.length;

  while (i < len) {
    const slash = blockContent.indexOf('\\', i);
    if (slash === -1) break;
    let j = slash + 1;

    // Extract tag name; handle short 1-char/2-char alpha names separated from numbers or & or (
    while (j < len && /[a-zA-Z0-9]/.test(blockContent[j])) {
      // Stop right before digits for numeric tags like \fs72, \k50, \kf65, \an5, \p1, \bord3, \shad2
      if (/[0-9]/.test(blockContent[j])) {
        const prefix = blockContent.slice(slash + 1, j);
        if (prefix === '' && (blockContent[j] === '1' || blockContent[j] === '2' || blockContent[j] === '3' || blockContent[j] === '4')) {
          // \1c, \2c, \3c, \4c, \1a, \2a, \3a, \4a
          j++;
          if (j < len && /[a-zA-Z]/.test(blockContent[j])) j++;
          break;
        }
        if (prefix.length > 0) break;
      }
      j++;
    }

    const name = blockContent.slice(slash + 1, j);
    let argEnd = j;
    let parenDepth = 0;
    while (argEnd < len) {
      const ch = blockContent[argEnd];
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === '\\' && parenDepth === 0) break;
      argEnd++;
    }

    const arg = blockContent.slice(j, argEnd).trim();
    if (name) {
      tokens.push({ name, arg });
    }
    i = argEnd;
  }

  return tokens;
}

function countNonWs(text: string): number {
  let c = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) c++;
  }
  return c;
}

function resolveFontFromMap(
  rawName: string,
  fontMap?: Map<string, AssFontResolution>
): AssFontResolution {
  const cleaned = cleanFontName(rawName) || 'DejaVuSans';
  const bundled = matchBundledStudioFont(cleaned);
  if (bundled) {
    return {
      originalName: cleaned,
      resolvedName: bundled,
      status: 'bundled',
    };
  }
  const key = normalizeFontKey(cleaned);
  if (fontMap?.has(key)) {
    return fontMap.get(key)!;
  }
  return peekCachedFontResolution(cleaned);
}

/**
 * Extracts all unique ASS font families referenced in [V4+ Styles] and inline \fn tags.
 */
export function extractAssFontNames(assSource: string): string[] {
  const cleaned = assSource.charCodeAt(0) === 0xfeff ? assSource.slice(1) : assSource;
  const lines = cleaned.split(/\r?\n/);
  const seen = new Set<string>();
  const out: string[] = [];

  const pushFont = (name: string) => {
    const clean = cleanFontName(name).replace(/^@+/, '');
    if (!clean) return;
    const key = normalizeFontKey(clean);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };

  let section = '';
  let styleFormat: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim().toLowerCase();
      continue;
    }
    if (section === 'v4+ styles' || section === 'v4 styles') {
      if (/^format:/i.test(line)) {
        styleFormat = line
          .slice(7)
          .split(',')
          .map((s) => s.trim().toLowerCase());
      } else if (/^style:/i.test(line)) {
        const fields = splitAssFields(line.slice(6), Math.max(styleFormat.length, 23));
        const fontIdx = styleFormat.indexOf('fontname');
        const val = fontIdx >= 0 ? fields[fontIdx] : fields[1];
        if (val) pushFont(val);
      }
    } else if (section === 'events' && /^dialogue:/i.test(line)) {
      const fnRe = /\\fn([^\\}]+)/g;
      let m: RegExpExecArray | null;
      while ((m = fnRe.exec(line)) !== null) {
        if (m[1]) pushFont(m[1]);
      }
    }
  }

  return out;
}

function buildCssRuleText(rule: EmittedCssRule, isBody: boolean, bodyRule: EmittedCssRule): string[] {
  const lines: string[] = [`${rule.selector} {`];
  if (rule.isSvg) {
    lines.push(`  shape: ${rule.svgShape ?? 'path'};`);
    if (rule.svgViewBox) lines.push(`  view-box: ${rule.svgViewBox};`);
    if (rule.svgWidth !== undefined) lines.push(`  width: ${rule.svgWidth}px;`);
    if (rule.svgHeight !== undefined) lines.push(`  height: ${rule.svgHeight}px;`);
    if (rule.svgPath) lines.push(`  d: ${rule.svgPath};`);
    if (rule.svgFill) lines.push(`  fill: ${rule.svgFill};`);
    if (rule.svgFillOpacity !== undefined && rule.svgFillOpacity < 1) {
      lines.push(`  fill-opacity: ${rule.svgFillOpacity.toFixed(2)};`);
    }
    if (rule.svgStroke) lines.push(`  stroke: ${rule.svgStroke};`);
    if (rule.svgStrokeWidth !== undefined && rule.svgStrokeWidth > 0) {
      lines.push(`  stroke-width: ${rule.svgStrokeWidth};`);
    }
    if (rule.svgStrokeOpacity !== undefined && rule.svgStrokeOpacity < 1) {
      lines.push(`  stroke-opacity: ${rule.svgStrokeOpacity.toFixed(2)};`);
    }
    if (rule.x !== undefined) lines.push(`  left: ${fmtCoord(rule.x * 100)}%;`);
    if (rule.y !== undefined) lines.push(`  top: ${fmtCoord(rule.y * 100)}%;`);
    if (rule.filterBlurPx !== undefined && rule.filterBlurPx > 0) {
      lines.push(`  filter: blur(${fmtCoord(rule.filterBlurPx)}px);`);
    }
    if (rule.animations && rule.animations.length > 0) {
      const list = rule.animations
        .map((a) => {
          const durMs = a.durationMs ?? rule.animationDurationMs;
          const durPart = durMs !== undefined ? ` ${fmtCoord(durMs / 1000)}s` : '';
          return `${a.name}${durPart} ${a.timingFunction ?? rule.animationTimingFunction ?? 'linear'} ${a.fillMode ?? rule.animationFillMode ?? 'both'}`;
        })
        .join(', ');
      lines.push(`  animation: ${list};`);
    } else if (rule.animationName) {
      const durPart =
        rule.animationDurationMs !== undefined
          ? ` ${fmtCoord(rule.animationDurationMs / 1000)}s`
          : '';
      lines.push(
        `  animation: ${rule.animationName}${durPart} ${rule.animationTimingFunction ?? 'linear'} ${rule.animationFillMode ?? 'both'};`
      );
    }
    if (rule.layer !== undefined) lines.push(`  layer: ${rule.layer};`);
    lines.push(`  effect: ${rule.effect};`);
    lines.push(`  effect-intensity: ${rule.effectIntensity};`);
    lines.push(`  effect-speed: ${rule.effectSpeed};`);
    lines.push('}');
    return lines;
  }

  if (isBody || rule.resolvedFont !== bodyRule.resolvedFont) {
    lines.push(`  font-family: ${rule.resolvedFont};`);
  }
  if (isBody || rule.fontSize !== bodyRule.fontSize) {
    lines.push(`  font-size: ${rule.fontSize}px;`);
  }
  if (isBody || rule.letterSpacing !== bodyRule.letterSpacing) {
    lines.push(`  letter-spacing: ${rule.letterSpacing}px;`);
  }
  if (isBody || rule.color !== bodyRule.color) {
    lines.push(`  color: ${rule.color};`);
  }
  if (isBody || rule.karaokeColor !== bodyRule.karaokeColor) {
    lines.push(`  karaoke-color: ${rule.karaokeColor};`);
  }
  if (isBody || rule.outlineColor !== bodyRule.outlineColor) {
    lines.push(`  outline-color: ${rule.outlineColor};`);
  }
  if (isBody || rule.outlineWidth !== bodyRule.outlineWidth) {
    lines.push(`  outline-width: ${rule.outlineWidth};`);
  }
  if (
    isBody ||
    rule.shadowOffset[0] !== bodyRule.shadowOffset[0] ||
    rule.shadowOffset[1] !== bodyRule.shadowOffset[1]
  ) {
    lines.push(`  shadow-offset: ${rule.shadowOffset[0]}px ${rule.shadowOffset[1]}px;`);
  }
  if (isBody || rule.shadowColor !== bodyRule.shadowColor) {
    lines.push(`  shadow-color: ${rule.shadowColor};`);
  }
  if (rule.layer !== undefined) {
    lines.push(`  layer: ${rule.layer};`);
  }
  if (rule.x !== undefined) {
    lines.push(`  left: ${fmtCoord(rule.x * 100)}%;`);
  }
  if (rule.y !== undefined) {
    lines.push(`  top: ${fmtCoord(rule.y * 100)}%;`);
  }
  if (rule.verticalAlign) {
    lines.push(`  vertical-align: ${rule.verticalAlign};`);
  }
  if (rule.writingMode === 'vertical-rl') {
    lines.push(`  writing-mode: vertical-rl;`);
  }
  if (rule.filterBlurPx !== undefined && rule.filterBlurPx > 0) {
    lines.push(`  filter: blur(${fmtCoord(rule.filterBlurPx)}px);`);
  }
  if (rule.animations && rule.animations.length > 0) {
    const list = rule.animations
      .map((a) => {
        const durMs = a.durationMs ?? rule.animationDurationMs;
        const durPart = durMs !== undefined ? ` ${fmtCoord(durMs / 1000)}s` : '';
        return `${a.name}${durPart} ${a.timingFunction ?? rule.animationTimingFunction ?? 'linear'} ${a.fillMode ?? rule.animationFillMode ?? 'both'}`;
      })
      .join(', ');
    lines.push(`  animation: ${list};`);
  } else if (rule.animationName) {
    const durPart =
      rule.animationDurationMs !== undefined
        ? ` ${fmtCoord(rule.animationDurationMs / 1000)}s`
        : '';
    lines.push(
      `  animation: ${rule.animationName}${durPart} ${rule.animationTimingFunction ?? 'linear'} ${rule.animationFillMode ?? 'both'};`
    );
  }
  if (isBody || rule.effect !== bodyRule.effect) {
    lines.push(`  effect: ${rule.effect};`);
  }
  if (isBody || rule.effectIntensity !== bodyRule.effectIntensity) {
    lines.push(`  effect-intensity: ${rule.effectIntensity};`);
  }
  if (isBody || rule.effectSpeed !== bodyRule.effectSpeed) {
    lines.push(`  effect-speed: ${rule.effectSpeed};`);
  }
  if (isBody || rule.align !== bodyRule.align) {
    lines.push(`  align: ${rule.align};`);
  }
  if (isBody || rule.bottomMargin !== bodyRule.bottomMargin) {
    lines.push(`  bottom-margin: ${rule.bottomMargin}px;`);
  }
  lines.push('}');
  return lines;
}

function buildKeyframesCssLines(name: string, stops: KeyframeStop[]): string[] {
  const out = [`@keyframes ${name} {`];
  const groups: Array<{ selectors: string[]; declStr: string }> = [];
  for (const s of stops) {
    const pct = `${fmtCoord(s.offsetPct)}%`;
    const decls: string[] = [];
    if (s.x !== undefined) decls.push(`left: ${fmtCoord(s.x * 100)}%;`);
    if (s.y !== undefined) decls.push(`top: ${fmtCoord(s.y * 100)}%;`);
    if (s.opacity !== undefined) decls.push(`opacity: ${fmtCoord(s.opacity)};`);
    if (s.blurPx !== undefined) decls.push(`filter: blur(${fmtCoord(s.blurPx)}px);`);
    const declStr = decls.join(' ');
    const prev = groups[groups.length - 1];
    if (prev && prev.declStr === declStr) {
      prev.selectors.push(pct);
    } else {
      groups.push({ selectors: [pct], declStr });
    }
  }
  for (const g of groups) {
    out.push(`  ${g.selectors.join(', ')} { ${g.declStr} }`);
  }
  out.push('}');
  return out;
}

export function parseAssMoveTag(arg: string): ParsedAssMove | null {
  const m = arg.match(/^\s*\(([^)]+)\)/);
  if (!m) return null;
  const nums = m[1].split(',').map((part) => parseFloat(part.trim()));
  if (nums.length < 4 || nums.slice(0, 4).some((n) => !Number.isFinite(n))) {
    return null;
  }
  const hasTimes =
    nums.length >= 6 && Number.isFinite(nums[4]) && Number.isFinite(nums[5]);
  return {
    x1: nums[0],
    y1: nums[1],
    x2: nums[2],
    y2: nums[3],
    t1Ms: hasTimes ? nums[4] : undefined,
    t2Ms: hasTimes ? nums[5] : undefined,
  };
}

export function buildMoveKeyframes(
  move: ParsedAssMove,
  cueDurationMs: number,
  playResX: number,
  playResY: number
): { stops: KeyframeStop[]; warnings: string[] } {
  const warnings: string[] = [];
  const totalMs = Math.max(100, cueDurationMs);
  let p1 = 0;
  let p2 = 100;

  if (move.t1Ms !== undefined && move.t2Ms !== undefined) {
    let t1 = move.t1Ms;
    let t2 = move.t2Ms;
    if (t2 < t1) {
      warnings.push(
        `Inverted \\move timing (${t1}ms > ${t2}ms) swapped to preserve motion order.`
      );
      [t1, t2] = [t2, t1];
    }
    if (t1 < 0 || t2 > totalMs) {
      warnings.push(
        `Out-of-range \\move timing (${t1}ms–${t2}ms vs ${totalMs}ms cue) clamped to [0%, 100%].`
      );
    }
    const clampedT1 = clamp(t1, 0, totalMs);
    const clampedT2 = clamp(t2, 0, totalMs);
    p1 = (clampedT1 / totalMs) * 100;
    p2 = (clampedT2 / totalMs) * 100;
  }

  const rx = Math.max(1, playResX);
  const ry = Math.max(1, playResY);
  const stops: KeyframeStop[] = [
    {
      offsetPct: Math.round(p1 * 100) / 100,
      x: clamp(move.x1 / rx, -1.0, 2.0),
      y: clamp(move.y1 / ry, -1.0, 2.0),
    },
    {
      offsetPct: Math.round(p2 * 100) / 100,
      x: clamp(move.x2 / rx, -1.0, 2.0),
      y: clamp(move.y2 / ry, -1.0, 2.0),
    },
  ];
  return { stops, warnings };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isMinusNinetyDeg(angle: number): boolean {
  if (!Number.isFinite(angle)) return false;
  const norm = ((angle % 360) + 360) % 360;
  return norm >= 265 && norm <= 275;
}

function toValidStudioFont(name: string): StyleRule['fontFamily'] {
  const matched = matchBundledStudioFont(name);
  return matched ?? 'DejaVuSans';
}

export function convertAssToCsSub(
  assSource: string,
  options?: AssConvertOptions
): AssConversionResult {
  const diagnostics: AssConversionDiagnostic[] = [];
  const diffRows: AssDiffRow[] = [];
  const bomStripped = assSource.charCodeAt(0) === 0xfeff ? assSource.slice(1) : assSource;
  const lines = bomStripped.split(/\r?\n/);

  const referencedFonts = extractAssFontNames(bomStripped);
  const fontResolutionList: AssFontResolution[] = referencedFonts.map((f) =>
    resolveFontFromMap(f, options?.fontResolutions)
  );
  const fontMap = new Map<string, AssFontResolution>();
  for (const fr of fontResolutionList) {
    fontMap.set(normalizeFontKey(fr.originalName), fr);
    if (fr.status === 'fallback' && fr.warning) {
      diagnostics.push({
        line: 1,
        severity: 'warning',
        category: 'font',
        message: fr.warning,
      });
    } else if (fr.status === 'google-font') {
      diagnostics.push({
        line: 1,
        severity: 'info',
        category: 'font',
        message: `Font "${fr.originalName}" verified on Google Fonts.`,
      });
    }
  }

  let playResX = 1920;
  let playResY = 1080;
  let section = '';
  let isLegacyV4 = false;
  let styleFormat: string[] = [];
  let eventFormat: string[] = [];
  let commentCount = 0;

  const usedSelectors = new Set<string>();
  const parsedStylesByName = new Map<string, ParsedAssStyle>();
  const emittedRules: EmittedCssRule[] = [];
  const emittedRuleMap = new Map<string, EmittedCssRule>();
  const emittedKeyframes: Record<string, KeyframeStop[]> = {};

  interface BodyItem {
    kind: 'span' | 'svg';
    startMs: number;
    endMs: number;
    id: string;
    className: string;
    text?: string;
    syllables?: KaraokeSyllable[];
    wordFormats?: CueWordFormat[];
    layer?: number;
  }
  const bodyItems: BodyItem[] = [];

  let cueSeq = 1;
  let svgSeq = 1;
  let totalKaraokeSyllables = 0;

  const defaultBaseRule: EmittedCssRule = {
    selector: 'body',
    fontName: DEFAULT_BODY_STYLE.fontFamily,
    resolvedFont: DEFAULT_BODY_STYLE.fontFamily,
    fontSize: DEFAULT_BODY_STYLE.fontSize,
    letterSpacing: DEFAULT_BODY_STYLE.letterSpacing,
    color: DEFAULT_BODY_STYLE.color,
    karaokeColor: DEFAULT_BODY_STYLE.karaokeColor,
    outlineColor: DEFAULT_BODY_STYLE.outlineColor,
    outlineWidth: DEFAULT_BODY_STYLE.outlineWidth,
    shadowOffset: [...DEFAULT_BODY_STYLE.shadowOffset] as [number, number],
    shadowColor: DEFAULT_BODY_STYLE.shadowColor,
    align: DEFAULT_BODY_STYLE.align,
    bottomMargin: DEFAULT_BODY_STYLE.bottomMargin,
    effect: DEFAULT_BODY_STYLE.effect,
    effectIntensity: DEFAULT_BODY_STYLE.effectIntensity,
    effectSpeed: DEFAULT_BODY_STYLE.effectSpeed,
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith(';')) {
      diffRows.push({
        lineNumber: lineNum,
        assText: trimmed,
        cssubSnippet: '',
        kind: 'skipped',
        hasWarning: false,
        notes: ['ASS comment ignored'],
      });
      continue;
    }

    const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim().toLowerCase();
      isLegacyV4 = section === 'v4 styles';
      diffRows.push({
        lineNumber: lineNum,
        assText: trimmed,
        cssubSnippet: '',
        kind: 'header',
        hasWarning: false,
        notes: [`Section [${secMatch[1].trim()}]`],
      });
      continue;
    }

    if (section === 'script info') {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx !== -1) {
        const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
        const val = trimmed.slice(colonIdx + 1).trim();
        if (key === 'playresx') {
          const n = parseFloat(val);
          if (Number.isFinite(n) && n > 0) playResX = Math.round(n);
        } else if (key === 'playresy') {
          const n = parseFloat(val);
          if (Number.isFinite(n) && n > 0) playResY = Math.round(n);
        }
        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet:
            key === 'playresx' || key === 'playresy'
              ? `/* scaled against ${playResX}x${playResY} */`
              : '',
          kind: 'header',
          hasWarning: false,
          notes:
            key === 'playresx' || key === 'playresy'
              ? [`Coordinate base set to ${val}px`]
              : [],
        });
      }
      continue;
    }

    if (section === 'v4+ styles' || section === 'v4 styles') {
      if (/^format:/i.test(trimmed)) {
        styleFormat = trimmed
          .slice(7)
          .split(',')
          .map((s) => s.trim().toLowerCase());
        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet: '',
          kind: 'skipped',
          hasWarning: false,
          notes: ['Style format header parsed'],
        });
        continue;
      }

      if (/^style:/i.test(trimmed)) {
        const colCount = Math.max(styleFormat.length, 23);
        const fields = splitAssFields(trimmed.slice(6), colCount);
        const getField = (name: string, fallbackIdx: number): string => {
          const i = styleFormat.indexOf(name);
          return (i >= 0 ? fields[i] : fields[fallbackIdx]) ?? '';
        };

        const rawName = getField('name', 0) || `Style${parsedStylesByName.size + 1}`;
        const className = sanitizeCssClassName(rawName, usedSelectors);
        const selector = `.${className}`;
        const rawFontField = cleanFontName(getField('fontname', 1));
        const isAtFont = rawFontField.startsWith('@');
        const fontName = rawFontField.replace(/^@+/, '') || 'DejaVuSans';
        const rawFontSize = parseFloat(getField('fontsize', 2));
        const resScaleY = 1080 / Math.max(1, playResY);
        const fontSize = clamp(
          Math.round((Number.isFinite(rawFontSize) ? rawFontSize : 64) * resScaleY),
          16,
          180
        );

        const primary = parseAssColor(getField('primarycolour', 3)) ?? {
          hex: '#F4F2ED',
          rgbHex: '#F4F2ED',
          assAlpha: 0,
          cssOpacity: 1,
        };
        const secondary = parseAssColor(getField('secondarycolour', 4)) ?? {
          hex: '#EAB308',
          rgbHex: '#EAB308',
          assAlpha: 0,
          cssOpacity: 1,
        };
        const outline = parseAssColor(getField('outlinecolour', 5)) ?? {
          hex: '#141413',
          rgbHex: '#141413',
          assAlpha: 0,
          cssOpacity: 1,
        };
        const back = parseAssColor(getField('backcolour', 6)) ?? {
          hex: '#09090B',
          rgbHex: '#09090B',
          assAlpha: 0,
          cssOpacity: 1,
        };

        const spacingRaw = parseFloat(getField('spacing', 13));
        const letterSpacing = Number.isFinite(spacingRaw)
          ? clamp(Math.round(spacingRaw * 10) / 10, -10, 40)
          : 0;
        const outlineRaw = parseFloat(getField('outline', 16));
        const outlineWidth = Number.isFinite(outlineRaw)
          ? clamp(Math.round(outlineRaw * resScaleY * 10) / 10, 0, 10)
          : 3;
        const shadowRaw = parseFloat(getField('shadow', 17));
        const shadowOffset = Number.isFinite(shadowRaw)
          ? clamp(Math.round(shadowRaw * resScaleY * 10) / 10, 0, 32)
          : 3;
        const alignRaw = parseInt(getField('alignment', 18), 10);
        const alignment = normalizeSsaAlignment(alignRaw, isLegacyV4);
        const angleRaw = parseFloat(getField('angle', 14));
        const angle = Number.isFinite(angleRaw) ? angleRaw : 0;
        const isVerticalStyle = isAtFont && isMinusNinetyDeg(angle);
        const marginVRaw = parseFloat(getField('marginv', 21));
        const marginV = Number.isFinite(marginVRaw)
          ? clamp(Math.round(marginVRaw * resScaleY), 20, 800)
          : 112;

        const parsed: ParsedAssStyle = {
          name: rawName,
          selector,
          fontName,
          fontSize,
          primaryColor: primary.hex,
          primaryAlpha: primary.cssOpacity,
          secondaryColor: secondary.hex,
          secondaryAlpha: secondary.cssOpacity,
          outlineColor: outline.hex,
          outlineAlpha: outline.cssOpacity,
          backColor: back.hex,
          backAlpha: back.cssOpacity,
          letterSpacing,
          outlineWidth,
          shadowOffset,
          alignment,
          marginV,
          angle,
          isAtFont,
          lineNumber: lineNum,
        };
        parsedStylesByName.set(rawName.toLowerCase(), parsed);

        const resolvedFontInfo = resolveFontFromMap(fontName, fontMap);
        const { align } = assAlignmentToCss(alignment);
        const rule: EmittedCssRule = {
          selector,
          fontName,
          resolvedFont: resolvedFontInfo.resolvedName,
          fontSize,
          letterSpacing,
          color: primary.hex,
          karaokeColor: secondary.hex,
          outlineColor: outline.hex,
          outlineWidth,
          shadowOffset: [shadowOffset, shadowOffset],
          shadowColor: back.hex,
          align,
          writingMode: isVerticalStyle ? 'vertical-rl' : undefined,
          bottomMargin: marginV,
          effect: 'wipe-glow',
          effectIntensity: 1.0,
          effectSpeed: 1.0,
        };

        emittedRules.push(rule);
        emittedRuleMap.set(selector, rule);

        const styleNotes: string[] = [`Mapped ${rawName} -> ${selector}`];
        let hasWarning = false;
        if (resolvedFontInfo.status === 'fallback') {
          hasWarning = true;
          styleNotes.push(`Font "${fontName}" -> DejaVuSans (fallback)`);
        } else if (resolvedFontInfo.status === 'google-font') {
          styleNotes.push(`Google Font verified: ${fontName}`);
        } else if (resolvedFontInfo.status === 'bundled') {
          styleNotes.push(`Bundled font: ${resolvedFontInfo.resolvedName}`);
        }

        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet: buildCssRuleText(rule, false, defaultBaseRule).join('\n'),
          kind: 'style',
          hasWarning,
          notes: styleNotes,
        });
      }
      continue;
    }

    if (section === 'events') {
      if (/^format:/i.test(trimmed)) {
        eventFormat = trimmed
          .slice(7)
          .split(',')
          .map((s) => s.trim().toLowerCase());
        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet: '',
          kind: 'skipped',
          hasWarning: false,
          notes: ['Event format header parsed'],
        });
        continue;
      }

      if (/^comment:/i.test(trimmed)) {
        commentCount++;
        diagnostics.push({
          line: lineNum,
          severity: 'info',
          category: 'syntax',
          message: 'Skipped ASS Comment event line.',
        });
        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet: '/* skipped Comment event */',
          kind: 'comment',
          hasWarning: false,
          notes: ['Comment event skipped'],
        });
        continue;
      }

      if (/^dialogue:/i.test(trimmed)) {
        const expectedCols = eventFormat.length > 0 ? eventFormat.length : 10;
        const fields = splitAssFields(trimmed.slice(9), expectedCols);
        const getEvt = (name: string, fallbackIdx: number): string => {
          const i = eventFormat.indexOf(name);
          return (i >= 0 ? fields[i] : fields[fallbackIdx]) ?? '';
        };

        const layerRaw = parseInt(getEvt('layer', 0), 10);
        const layer = Number.isFinite(layerRaw) ? clamp(layerRaw, -1000, 1000) : 0;
        const startRaw = getEvt('start', 1);
        const endRaw = getEvt('end', 2);
        const styleName = getEvt('style', 3) || 'Default';
        const marginVOverrideRaw = parseFloat(getEvt('marginv', 7));
        const rawText = getEvt('text', expectedCols - 1);

        const startMs = parseAssTimestampMs(startRaw);
        const endMs = parseAssTimestampMs(endRaw);
        if (startMs === null || endMs === null) {
          diagnostics.push({
            line: lineNum,
            severity: 'error',
            category: 'timing',
            message: `Invalid ASS timestamp range "${startRaw}" -> "${endRaw}".`,
          });
          diffRows.push({
            lineNumber: lineNum,
            assText: trimmed,
            cssubSnippet: '/* skipped: invalid timestamp */',
            kind: 'skipped',
            hasWarning: true,
            notes: [`Invalid timestamp: ${startRaw} -> ${endRaw}`],
          });
          continue;
        }

        const safeEndMs = Math.max(startMs + 100, endMs);
        if (endMs < startMs + 100) {
          diagnostics.push({
            line: lineNum,
            severity: 'warning',
            category: 'timing',
            message: 'Dialogue duration below 100ms clamped to 0.100s.',
          });
        }

        const baseStyle =
          parsedStylesByName.get(styleName.toLowerCase()) ??
          Array.from(parsedStylesByName.values())[0] ?? {
            name: 'Default',
            selector: '.default',
            fontName: DEFAULT_BODY_STYLE.fontFamily,
            fontSize: DEFAULT_BODY_STYLE.fontSize,
            primaryColor: DEFAULT_BODY_STYLE.color,
            primaryAlpha: 1,
            secondaryColor: DEFAULT_BODY_STYLE.karaokeColor,
            secondaryAlpha: 1,
            outlineColor: DEFAULT_BODY_STYLE.outlineColor,
            outlineAlpha: 1,
            backColor: DEFAULT_BODY_STYLE.shadowColor,
            backAlpha: 1,
            letterSpacing: DEFAULT_BODY_STYLE.letterSpacing,
            outlineWidth: DEFAULT_BODY_STYLE.outlineWidth,
            shadowOffset: DEFAULT_BODY_STYLE.shadowOffset[0],
            alignment: 2,
            marginV: DEFAULT_BODY_STYLE.bottomMargin,
            angle: 0,
            isAtFont: false,
            lineNumber: 0,
          };

        const resScaleY = 1080 / Math.max(1, playResY);
        const overrideState: RawOverrideState = { hasVisualOverride: false };
        const notes: string[] = [];
        let rowHasWarning = false;

        // Parse override blocks + text + karaoke + drawings
        let drawingMode = 0;
        let drawingBuffer = '';
        let activeKaraokeDurMs: number | null = null;
        const karaokeSegs: ParsedKaraokeSeg[] = [];
        const plainParts: string[] = [];
        const formatSpans: Array<{ charCount: number; flags: WordFormatFlags }> = [];
        let activeFormat: WordFormatFlags = {};
        let sawLineBreak = false;

        const blockRe = /\{([^}]*)\}/g;
        let cursor = 0;
        const flushTextRun = (segRaw: string) => {
          if (!segRaw) return;
          if (drawingMode > 0) {
            drawingBuffer += ` ${segRaw}`;
            return;
          }
          const normalized = segRaw
            .replace(/\\N/g, () => {
              sawLineBreak = true;
              return ' ';
            })
            .replace(/\\n/g, () => {
              sawLineBreak = true;
              return ' ';
            })
            .replace(/\\h/g, ' ');
          plainParts.push(normalized);
          formatSpans.push({
            charCount: Array.from(normalized).length,
            flags: { ...activeFormat },
          });
          if (activeKaraokeDurMs !== null) {
            karaokeSegs.push({ text: normalized, durationMs: activeKaraokeDurMs });
            activeKaraokeDurMs = null;
          } else if (karaokeSegs.length > 0) {
            karaokeSegs[karaokeSegs.length - 1].text += normalized;
          }
        };

        let m: RegExpExecArray | null;
        while ((m = blockRe.exec(rawText)) !== null) {
          flushTextRun(rawText.slice(cursor, m.index));
          cursor = blockRe.lastIndex;

          const tokens = tokenizeOverrideBlock(m[1]);
          for (const tok of tokens) {
            const nameLower = tok.name.toLowerCase();
            if (nameLower === 'p') {
              const pVal = parseInt(tok.arg, 10);
              drawingMode = Number.isFinite(pVal) && pVal > 0 ? pVal : 0;
              continue;
            }
            if (nameLower === 'k' || nameLower === 'kf' || nameLower === 'ko') {
              const cs = parseFloat(tok.arg);
              if (Number.isFinite(cs) && cs >= 0) {
                activeKaraokeDurMs = Math.max(10, Math.round(cs * 10));
              }
              continue;
            }
            if (nameLower === 'pos') {
              const pm = tok.arg.match(/\(\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*\)/);
              if (pm) {
                overrideState.posX = parseFloat(pm[1]);
                overrideState.posY = parseFloat(pm[2]);
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'move') {
              const parsedMove = parseAssMoveTag(tok.arg);
              if (parsedMove) {
                overrideState.move = parsedMove;
                overrideState.posX = parsedMove.x1;
                overrideState.posY = parsedMove.y1;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'an') {
              const n = parseInt(tok.arg, 10);
              if (n >= 1 && n <= 9) {
                overrideState.an = n;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'fs') {
              const n = parseFloat(tok.arg);
              if (Number.isFinite(n) && n > 0) {
                overrideState.fontSize = clamp(Math.round(n * resScaleY), 16, 180);
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'fn') {
              const rawFn = cleanFontName(tok.arg);
              const isAt = rawFn.startsWith('@');
              const fnName = rawFn.replace(/^@+/, '');
              if (fnName) {
                overrideState.fontName = fnName;
                overrideState.isAtFont = isAt;
                overrideState.hasVisualOverride = true;
                const res = resolveFontFromMap(fnName, fontMap);
                if (res.status === 'fallback') {
                  rowHasWarning = true;
                  notes.push(`Inline \\fn "${fnName}" -> DejaVuSans (fallback)`);
                }
              }
              continue;
            }
            if (nameLower === 'frz' || nameLower === 'fr') {
              const deg = parseFloat(tok.arg);
              if (Number.isFinite(deg)) {
                overrideState.frz = deg;
                if (isMinusNinetyDeg(deg)) {
                  overrideState.hasVisualOverride = true;
                  continue;
                }
              }
            }
            if (nameLower === 'c' || nameLower === '1c') {
              const c = parseAssColor(tok.arg);
              if (c) {
                overrideState.color = c.rgbHex;
                overrideState.colorAlpha = c.cssOpacity;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '2c') {
              const c = parseAssColor(tok.arg);
              if (c) {
                overrideState.karaokeColor = c.hex;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '3c') {
              const c = parseAssColor(tok.arg);
              if (c) {
                overrideState.outlineColor = c.rgbHex;
                overrideState.outlineAlpha = c.cssOpacity;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '4c') {
              const c = parseAssColor(tok.arg);
              if (c) {
                overrideState.shadowColor = c.rgbHex;
                overrideState.shadowAlpha = c.cssOpacity;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'alpha') {
              const a = parseAssAlpha(tok.arg);
              if (a !== null) {
                overrideState.globalAlpha = a;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '1a') {
              const a = parseAssAlpha(tok.arg);
              if (a !== null) {
                overrideState.colorAlpha = a;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '3a') {
              const a = parseAssAlpha(tok.arg);
              if (a !== null) {
                overrideState.outlineAlpha = a;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === '4a') {
              const a = parseAssAlpha(tok.arg);
              if (a !== null) {
                overrideState.shadowAlpha = a;
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'bord') {
              const n = parseFloat(tok.arg);
              if (Number.isFinite(n) && n >= 0) {
                overrideState.outlineWidth = clamp(Math.round(n * resScaleY * 10) / 10, 0, 10);
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'shad') {
              const n = parseFloat(tok.arg);
              if (Number.isFinite(n) && n >= 0) {
                overrideState.shadowOffset = clamp(Math.round(n * resScaleY * 10) / 10, 0, 32);
                overrideState.hasVisualOverride = true;
              }
              continue;
            }
            if (nameLower === 'fad' || nameLower === 'blur') {
              overrideState.hasVisualOverride = true;
              continue;
            }
            if (nameLower === 't' && /\\blur\d/.test(tok.arg)) {
              overrideState.hasVisualOverride = true;
              continue;
            }
            if (nameLower === 'b') {
              const num = tok.arg === '' ? 0 : parseInt(tok.arg, 10);
              const isBold =
                Number.isFinite(num) && (num === 1 || num >= 500);
              activeFormat = { ...activeFormat, bold: isBold || undefined };
              continue;
            }
            if (nameLower === 'i') {
              const num = tok.arg === '' ? 0 : parseInt(tok.arg, 10);
              activeFormat = {
                ...activeFormat,
                italic: (Number.isFinite(num) && num !== 0) || undefined,
              };
              continue;
            }
            if (nameLower === 'u') {
              const num = tok.arg === '' ? 0 : parseInt(tok.arg, 10);
              activeFormat = {
                ...activeFormat,
                underline: (Number.isFinite(num) && num !== 0) || undefined,
              };
              continue;
            }
            if (nameLower === 's') {
              const num = tok.arg === '' ? 0 : parseInt(tok.arg, 10);
              activeFormat = {
                ...activeFormat,
                strikethrough: (Number.isFinite(num) && num !== 0) || undefined,
              };
              continue;
            }
            if (nameLower === 'r') {
              overrideState.fontSize = undefined;
              overrideState.fontName = undefined;
              overrideState.color = undefined;
              overrideState.colorAlpha = undefined;
              overrideState.karaokeColor = undefined;
              overrideState.outlineColor = undefined;
              overrideState.outlineAlpha = undefined;
              overrideState.shadowColor = undefined;
              overrideState.shadowAlpha = undefined;
              overrideState.globalAlpha = undefined;
              overrideState.outlineWidth = undefined;
              overrideState.shadowOffset = undefined;
              overrideState.frz = undefined;
              overrideState.isAtFont = undefined;
              activeFormat = {};
              continue;
            }

            // Unsupported tags stripped cleanly with warning
            const label = UNSUPPORTED_OVERRIDE_NAMES[nameLower] ?? `\\${tok.name}`;
            rowHasWarning = true;
            const msg = `Stripped unsupported override tag ${label}.`;
            if (!notes.includes(msg)) notes.push(msg);
            diagnostics.push({
              line: lineNum,
              severity: 'warning',
              category: 'override',
              message: msg,
            });
          }
        }
        flushTextRun(rawText.slice(cursor));

        if (sawLineBreak) {
          diagnostics.push({
            line: lineNum,
            severity: 'info',
            category: 'syntax',
            message: 'Flattened ASS \\N/\\n line break into space for single-line csSub cue.',
          });
          notes.push('Line break flattened to space');
        }

        // Branch 1: ASS Vector Drawing (\p1..n) -> <svg> cue with CSS shape: path
        const trimmedDrawing = drawingBuffer.trim();
        if (trimmedDrawing.length > 0) {
          const strokeW =
            overrideState.outlineWidth ?? baseStyle.outlineWidth;
          const converted = convertAssDrawingToSvgPath(
            trimmedDrawing,
            Math.max(1, drawingMode),
            strokeW > 0 ? Math.ceil(strokeW) : 0
          );
          if (!converted) {
            rowHasWarning = true;
            const msg = 'Could not translate ASS \\p vector drawing commands into a valid SVG path.';
            diagnostics.push({
              line: lineNum,
              severity: 'warning',
              category: 'drawing',
              message: msg,
            });
            diffRows.push({
              lineNumber: lineNum,
              assText: trimmed,
              cssubSnippet: '/* skipped: invalid vector drawing */',
              kind: 'drawing',
              hasWarning: true,
              notes: [msg],
            });
            continue;
          }

          const svgId = `svg#${String(svgSeq++).padStart(3, '0')}`;
          const svgClass = sanitizeCssClassName(`ass-draw-${svgSeq - 1}`, usedSelectors);
          const fillOp = overrideState.globalAlpha ?? overrideState.colorAlpha ?? baseStyle.primaryAlpha;
          const fillCol = overrideState.color ?? baseStyle.primaryColor;
          const strokeOp = overrideState.globalAlpha ?? overrideState.outlineAlpha ?? baseStyle.outlineAlpha;
          const strokeCol = overrideState.outlineColor ?? baseStyle.outlineColor;

          const xNorm =
            overrideState.posX !== undefined
              ? clamp(overrideState.posX / Math.max(1, playResX), -1.0, 2.0)
              : 0.5;
          const yNorm =
            overrideState.posY !== undefined
              ? clamp(overrideState.posY / Math.max(1, playResY), -1.0, 2.0)
              : 0.5;

          const compiledSvg = compileAssCueToCss({
            id: svgClass,
            startTime: formatAssTimestampFromMs(startMs),
            endTime: formatAssTimestampFromMs(safeEndMs),
            rawText,
            playResX,
            playResY,
          });
          for (const [kfKey, kfVal] of Object.entries(compiledSvg.keyframes)) {
            emittedKeyframes[kfKey] = kfVal;
          }
          for (const note of compiledSvg.notes) {
            notes.push(note);
            diagnostics.push({
              line: lineNum,
              severity: 'info',
              category: 'override',
              message: note,
            });
          }
          for (const w of compiledSvg.warnings) {
            rowHasWarning = true;
            notes.push(w);
            diagnostics.push({
              line: lineNum,
              severity: 'warning',
              category: 'timing',
              message: w,
            });
          }
          const firstSvgAnim = compiledSvg.animations[0];

          const svgRule: EmittedCssRule = {
            selector: `.${svgClass}`,
            fontName: baseStyle.fontName,
            resolvedFont: DEFAULT_BODY_STYLE.fontFamily,
            fontSize: DEFAULT_BODY_STYLE.fontSize,
            letterSpacing: 0,
            color: fillCol,
            karaokeColor: fillCol,
            outlineColor: strokeCol,
            outlineWidth: strokeW,
            shadowOffset: [0, 0],
            shadowColor: '#000000',
            align: 'center',
            bottomMargin: 112,
            layer,
            x: compiledSvg.staticPos?.x ?? xNorm,
            y: compiledSvg.staticPos?.y ?? yNorm,
            animationName: firstSvgAnim?.name,
            animationDurationMs: firstSvgAnim?.durationMs,
            animationTimingFunction: firstSvgAnim?.timingFunction,
            animationFillMode: firstSvgAnim?.fillMode,
            animations: compiledSvg.animations.length > 0 ? compiledSvg.animations : undefined,
            filterBlurPx: compiledSvg.staticBlurPx,
            isSvg: true,
            svgShape: 'path',
            svgViewBox: converted.viewBox,
            svgWidth: clamp(converted.width, 16, 1920),
            svgHeight: clamp(converted.height, 16, 1080),
            svgPath: converted.d,
            svgFill: fillCol.length === 9 ? fillCol.slice(0, 7) : fillCol,
            svgFillOpacity: Math.round(clamp(fillOp, 0, 1) * 100) / 100,
            svgStroke: strokeW > 0 ? (strokeCol.length === 9 ? strokeCol.slice(0, 7) : strokeCol) : 'none',
            svgStrokeWidth: strokeW > 0 ? strokeW : 0,
            svgStrokeOpacity: strokeW > 0 ? Math.round(clamp(strokeOp, 0, 1) * 100) / 100 : undefined,
            effect: 'svg-rotate',
            effectIntensity: 0,
            effectSpeed: 1,
          };

          emittedRules.push(svgRule);
          emittedRuleMap.set(svgRule.selector, svgRule);

          bodyItems.push({
            kind: 'svg',
            startMs,
            endMs: safeEndMs,
            id: svgId,
            className: svgClass,
            layer,
          });

          diagnostics.push({
            line: lineNum,
            severity: 'info',
            category: 'drawing',
            message: `Converted ASS \\p vector drawing into <svg id="${svgId}" class="${svgClass}"> (view-box ${converted.viewBox}).`,
          });

          const durSec = Math.max(0.1, (safeEndMs - startMs) / 1000).toFixed(3);
          const snippetParts = [
            `<svg id="${svgId}" class="${svgClass}">`,
            `  time = ${formatTimestampMs(startMs)}, ${durSec}`,
            `  layer = ${layer}`,
            `</svg>`,
            ...buildCssRuleText(svgRule, false, defaultBaseRule),
          ];
          for (const [kfName, kfStops] of Object.entries(compiledSvg.keyframes)) {
            snippetParts.push(...buildKeyframesCssLines(kfName, kfStops));
          }

          diffRows.push({
            lineNumber: lineNum,
            assText: trimmed,
            cssubSnippet: snippetParts.join('\n'),
            kind: 'drawing',
            hasWarning: rowHasWarning,
            notes: [`Vector path -> ${svgId}`, ...notes],
          });
          continue;
        }

        // Branch 2: Standard / Karaoke dialogue cue
        const rawJoined = plainParts.join('');
        const plainText = rawJoined.trim();
        if (!plainText) {
          diffRows.push({
            lineNumber: lineNum,
            assText: trimmed,
            cssubSnippet: '',
            kind: 'skipped',
            hasWarning: false,
            notes: ['Empty dialogue text skipped'],
          });
          continue;
        }

        // Map per-character inline \b/\i/\u/\s flags onto 1-based word tokens
        const leadingTrimCount = Array.from(rawJoined.slice(0, rawJoined.indexOf(plainText))).length;
        const charFormats: WordFormatFlags[] = [];
        for (const span of formatSpans) {
          for (let c = 0; c < span.charCount; c++) {
            charFormats.push(span.flags);
          }
        }
        const wordRanges = getWordCharRanges(plainText);
        const wordFormatMap = new Map<number, CueWordFormat>();
        for (const wr of wordRanges) {
          const entry: CueWordFormat = { wordIndex: wr.wordIndex };
          let hasAny = false;
          for (let ci = wr.startChar; ci < wr.endChar; ci++) {
            const cf = charFormats[leadingTrimCount + ci];
            if (!cf) continue;
            if (cf.bold) {
              entry.bold = true;
              hasAny = true;
            }
            if (cf.italic) {
              entry.italic = true;
              hasAny = true;
            }
            if (cf.underline) {
              entry.underline = true;
              hasAny = true;
            }
            if (cf.strikethrough) {
              entry.strikethrough = true;
              hasAny = true;
            }
          }
          if (hasAny) {
            wordFormatMap.set(wr.wordIndex, entry);
          }
        }
        const wordFormats: CueWordFormat[] | undefined =
          wordFormatMap.size > 0
            ? Array.from(wordFormatMap.values()).sort((a, b) => a.wordIndex - b.wordIndex)
            : undefined;
        if (wordFormats) {
          notes.push(`Format: ${formatWordFormats(wordFormats)}`);
        }

        const effectiveIsAtFont = overrideState.isAtFont ?? baseStyle.isAtFont ?? false;
        const effectiveAngle = overrideState.frz ?? baseStyle.angle ?? 0;
        const isVerticalCue = effectiveIsAtFont && isMinusNinetyDeg(effectiveAngle);

        const cueId = `cue#${String(cueSeq++).padStart(3, '0')}`;
        const hasMarginOverride =
          Number.isFinite(marginVOverrideRaw) && marginVOverrideRaw > 0;
        const needsScopedClass =
          overrideState.hasVisualOverride ||
          layer !== 0 ||
          hasMarginOverride ||
          isVerticalCue;

        let targetClassName = baseStyle.selector.slice(1);
        let scopedRule: EmittedCssRule | null = null;

        if (needsScopedClass) {
          targetClassName = sanitizeCssClassName(`cue-${String(cueSeq - 1).padStart(3, '0')}`, usedSelectors);
          const baseAlign = assAlignmentToCss(overrideState.an ?? baseStyle.alignment);
          const resolvedFontInfo = resolveFontFromMap(
            overrideState.fontName ?? baseStyle.fontName,
            fontMap
          );
          const primaryAlpha =
            overrideState.globalAlpha ?? overrideState.colorAlpha ?? baseStyle.primaryAlpha;
          const outlineAlpha =
            overrideState.globalAlpha ?? overrideState.outlineAlpha ?? baseStyle.outlineAlpha;
          const shadowAlpha =
            overrideState.globalAlpha ?? overrideState.shadowAlpha ?? baseStyle.backAlpha;

          let bottomMargin = baseStyle.marginV;
          if (hasMarginOverride) {
            bottomMargin = clamp(Math.round(marginVOverrideRaw * resScaleY), 20, 800);
          } else if (baseAlign.vAlign === 'top') {
            bottomMargin = 760;
          } else if (baseAlign.vAlign === 'middle') {
            bottomMargin = 480;
          }

          const compiledCue = compileAssCueToCss({
            id: targetClassName,
            startTime: formatAssTimestampFromMs(startMs),
            endTime: formatAssTimestampFromMs(safeEndMs),
            rawText,
            playResX,
            playResY,
          });
          for (const [kfKey, kfVal] of Object.entries(compiledCue.keyframes)) {
            emittedKeyframes[kfKey] = kfVal;
          }
          for (const note of compiledCue.notes) {
            notes.push(note);
            diagnostics.push({
              line: lineNum,
              severity: 'info',
              category: 'override',
              message: note,
            });
          }
          for (const w of compiledCue.warnings) {
            rowHasWarning = true;
            notes.push(w);
            diagnostics.push({
              line: lineNum,
              severity: 'warning',
              category: 'timing',
              message: w,
            });
          }
          const firstAnim = compiledCue.animations[0];

          scopedRule = {
            selector: `.${targetClassName}`,
            fontName: overrideState.fontName ?? baseStyle.fontName,
            resolvedFont: resolvedFontInfo.resolvedName,
            fontSize: overrideState.fontSize ?? baseStyle.fontSize,
            letterSpacing: baseStyle.letterSpacing,
            color: formatHexWithAlpha(
              overrideState.color ?? baseStyle.primaryColor,
              primaryAlpha
            ),
            karaokeColor: overrideState.karaokeColor ?? baseStyle.secondaryColor,
            outlineColor: formatHexWithAlpha(
              overrideState.outlineColor ?? baseStyle.outlineColor,
              outlineAlpha
            ),
            outlineWidth: overrideState.outlineWidth ?? baseStyle.outlineWidth,
            shadowOffset:
              overrideState.shadowOffset !== undefined
                ? [overrideState.shadowOffset, overrideState.shadowOffset]
                : [baseStyle.shadowOffset, baseStyle.shadowOffset],
            shadowColor: formatHexWithAlpha(
              overrideState.shadowColor ?? baseStyle.backColor,
              shadowAlpha
            ),
            align: baseAlign.align,
            verticalAlign:
              overrideState.posX !== undefined ||
              overrideState.posY !== undefined ||
              overrideState.move !== undefined ||
              overrideState.an !== undefined
                ? baseAlign.vAlign
                : undefined,
            writingMode: isVerticalCue ? 'vertical-rl' : undefined,
            bottomMargin,
            layer,
            x:
              compiledCue.staticPos?.x ??
              (overrideState.posX !== undefined
                ? clamp(overrideState.posX / Math.max(1, playResX), -1.0, 2.0)
                : undefined),
            y:
              compiledCue.staticPos?.y ??
              (overrideState.posY !== undefined
                ? clamp(overrideState.posY / Math.max(1, playResY), -1.0, 2.0)
                : undefined),
            animationName: firstAnim?.name,
            animationDurationMs: firstAnim?.durationMs,
            animationTimingFunction: firstAnim?.timingFunction,
            animationFillMode: firstAnim?.fillMode,
            animations: compiledCue.animations.length > 0 ? compiledCue.animations : undefined,
            filterBlurPx: compiledCue.staticBlurPx,
            effect: 'wipe-glow',
            effectIntensity: 1.0,
            effectSpeed: 1.0,
          };

          emittedRules.push(scopedRule);
          emittedRuleMap.set(scopedRule.selector, scopedRule);
        }

        // Build karaoke syllables
        const filteredKaraoke = karaokeSegs.filter((s) => s.text.length > 0);
        let syllables: KaraokeSyllable[] | undefined;
        let isKaraoke = false;
        if (filteredKaraoke.length > 0) {
          // Merge whitespace-only segments onto previous syllable
          const merged: ParsedKaraokeSeg[] = [];
          for (const seg of filteredKaraoke) {
            if (!seg.text.trim() && merged.length > 0) {
              merged[merged.length - 1].text += seg.text;
              merged[merged.length - 1].durationMs += seg.durationMs;
            } else {
              merged.push({ ...seg });
            }
          }
          if (merged.length > 0) {
            isKaraoke = true;
            let accMs = 0;
            syllables = merged.map((seg, sIdx) => {
              const relStartMs = accMs;
              const relEndMs = accMs + seg.durationMs;
              accMs = relEndMs;
              return {
                id: `syl-${sIdx}`,
                text: seg.text,
                relStartMs,
                relEndMs,
              };
            });
            totalKaraokeSyllables += syllables.length;
            notes.push(`Karaoke: ${syllables.length} syllables`);
          }
        }

        const emittedCueClass = isVerticalCue
          ? `${targetClassName} Vertical`
          : targetClassName;
        if (isVerticalCue) {
          notes.push('Mapped @font + -90° rotation -> Vertical / writing-mode: vertical-rl');
        }

        bodyItems.push({
          kind: 'span',
          startMs,
          endMs: safeEndMs,
          id: cueId,
          className: emittedCueClass,
          text: plainText,
          syllables,
          wordFormats,
        });

        const durSec = Math.max(0.1, (safeEndMs - startMs) / 1000).toFixed(3);
        const snippetLines = [
          `<span id="${cueId}" class="${emittedCueClass}">${plainText}`,
          `  time = ${formatTimestampMs(startMs)}, ${durSec}`,
        ];
        if (syllables && syllables.length > 0) {
          snippetLines.push(
            `  syllable = ${syllables.map((s) => Math.max(1, countNonWs(s.text))).join(' ')}`
          );
          snippetLines.push(
            `  syllabletime = ${syllables
              .map((s) => Math.max(0.02, (s.relEndMs - s.relStartMs) / 1000).toFixed(2))
              .join(' ')}`
          );
        }
        if (wordFormats && wordFormats.length > 0) {
          snippetLines.push(`  format = ${formatWordFormats(wordFormats)}`);
        }
        snippetLines.push('</span>');
        if (scopedRule) {
          snippetLines.push(...buildCssRuleText(scopedRule, false, defaultBaseRule));
          const animRefs =
            scopedRule.animations && scopedRule.animations.length > 0
              ? scopedRule.animations
              : scopedRule.animationName
                ? [{ name: scopedRule.animationName }]
                : [];
          for (const animRef of animRefs) {
            const kfList = emittedKeyframes[animRef.name];
            if (kfList) {
              snippetLines.push(...buildKeyframesCssLines(animRef.name, kfList));
            }
          }
        }

        diffRows.push({
          lineNumber: lineNum,
          assText: trimmed,
          cssubSnippet: snippetLines.join('\n'),
          kind: isKaraoke ? 'karaoke' : 'dialogue',
          hasWarning: rowHasWarning,
          notes,
        });
      }
    }
  }

  // Sort body items by startMs while preserving relative order for ties
  const sortedBody = [...bodyItems].sort((a, b) => a.startMs - b.startMs);

  // Pick body baseline from "Default" style when present, otherwise defaults
  const defaultAssStyle =
    parsedStylesByName.get('default') ??
    Array.from(parsedStylesByName.values())[0] ??
    null;

  const bodyRule: EmittedCssRule = defaultAssStyle
    ? {
        selector: 'body',
        fontName: defaultAssStyle.fontName,
        resolvedFont: resolveFontFromMap(defaultAssStyle.fontName, fontMap).resolvedName,
        fontSize: defaultAssStyle.fontSize,
        letterSpacing: defaultAssStyle.letterSpacing,
        color: defaultAssStyle.primaryColor,
        karaokeColor: defaultAssStyle.secondaryColor,
        outlineColor: defaultAssStyle.outlineColor,
        outlineWidth: defaultAssStyle.outlineWidth,
        shadowOffset: [defaultAssStyle.shadowOffset, defaultAssStyle.shadowOffset],
        shadowColor: defaultAssStyle.backColor,
        align: assAlignmentToCss(defaultAssStyle.alignment).align,
        bottomMargin: defaultAssStyle.marginV,
        effect: 'wipe-glow',
        effectIntensity: 1.0,
        effectSpeed: 1.0,
      }
    : defaultBaseRule;

  // Serialize .cssub source preserving verified Google Font names
  const outLines: string[] = [
    '/* Converted from SubStation Alpha (.ass) to csSub (.cssub) */',
    '<doctype csSub>',
    '<meta charset=utf-8>',
    '',
    '<body>',
  ];

  for (const item of sortedBody) {
    const durSec = Math.max(0.1, (item.endMs - item.startMs) / 1000).toFixed(3);
    if (item.kind === 'span') {
      outLines.push(`  <span id="${item.id}" class="${item.className}">${item.text ?? ''}`);
      outLines.push(`    time = ${formatTimestampMs(item.startMs)}, ${durSec}`);
      if (item.syllables && item.syllables.length > 0) {
        outLines.push(
          `    syllable = ${item.syllables.map((s) => Math.max(1, countNonWs(s.text))).join(' ')}`
        );
        outLines.push(
          `    syllabletime = ${item.syllables
            .map((s) => Math.max(0.02, (s.relEndMs - s.relStartMs) / 1000).toFixed(2))
            .join(' ')}`
        );
      }
      if (item.wordFormats && item.wordFormats.length > 0) {
        outLines.push(`    format = ${formatWordFormats(item.wordFormats)}`);
      }
      outLines.push('  </span>', '');
    } else {
      outLines.push(`  <svg id="${item.id}" class="${item.className}">`);
      outLines.push(`    time = ${formatTimestampMs(item.startMs)}, ${durSec}`);
      if (item.layer !== undefined) {
        outLines.push(`    layer = ${item.layer}`);
      }
      outLines.push('  </svg>', '');
    }
  }

  outLines.push('</body>', '', '<styles>');
  outLines.push(...buildCssRuleText(bodyRule, true, bodyRule), '');
  for (const rule of emittedRules) {
    outLines.push(...buildCssRuleText(rule, false, bodyRule), '');
  }
  for (const [kfName, kfStops] of Object.entries(emittedKeyframes)) {
    outLines.push(...buildKeyframesCssLines(kfName, kfStops), '');
  }
  outLines.push('</styles>', '');
  const cssubSource = outLines.join('\n');

  // Construct typed CssSubDocument via the canonical csSub parser so invariants hold
  const parsedDoc = parseCsSubSource(cssubSource);
  // Ensure body and styles also retain valid studio fallback fontFamily types cleanly
  const stylesOut: Record<string, StyleRule> = {};
  for (const [k, v] of Object.entries(parsedDoc.styles)) {
    stylesOut[k] = {
      ...v,
      fontFamily: toValidStudioFont(v.fontFamily),
    };
  }

  const cuesOut: SubtitleCue[] = parsedDoc.cues;
  const svgCuesOut: SvgCue[] = parsedDoc.svgCues;

  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const fontFallbackCount = fontResolutionList.filter((f) => f.status === 'fallback').length;
  const googleFontCount = fontResolutionList.filter((f) => f.status === 'google-font').length;

  return {
    document: {
      styles: stylesOut,
      cues: cuesOut,
      svgCues: svgCuesOut,
      keyframes: parsedDoc.keyframes,
      diagnostics: parsedDoc.diagnostics,
    },
    cssubSource,
    diagnostics,
    fonts: fontResolutionList,
    diffRows,
    referencedFonts,
    summary: {
      playResX,
      playResY,
      styleCount: parsedStylesByName.size,
      dialogueCount: cuesOut.length,
      svgCueCount: svgCuesOut.length,
      karaokeSyllableCount: totalKaraokeSyllables,
      commentCount,
      warningCount,
      errorCount,
      fontFallbackCount,
      googleFontCount,
    },
  };
}

export async function convertAssToCsSubAsync(
  assSource: string,
  lookupOptions?: FontLookupOptions
): Promise<AssConversionResult> {
  const fontNames = extractAssFontNames(assSource);
  const resolvedMap = await resolveFontFamilies(fontNames, lookupOptions);
  return convertAssToCsSub(assSource, { fontResolutions: resolvedMap });
}
