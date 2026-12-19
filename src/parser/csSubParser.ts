import type {
  CssSubDocument,
  EffectId,
  KaraokeSyllable,
  ParseDiagnostic,
  StyleRule,
  SubtitleCue,
  SvgCue,
  SvgShapeType,
} from '../types/subtitle';

export const DEFAULT_BODY_STYLE: StyleRule = {
  selector: 'body',
  fontFamily: 'DejaVuSans-Bold',
  fontSize: 64,
  letterSpacing: 0.5,
  color: '#F4F2ED',
  karaokeColor: '#EAB308',
  outlineColor: '#141413',
  outlineWidth: 3.4,
  shadowOffset: [3, 4],
  shadowBlur: 4,
  shadowColor: '#09090B',
  effect: 'wipe-glow',
  effectIntensity: 1.0,
  effectSpeed: 1.0,
  align: 'center',
  bottomMargin: 112,
};

// Alias kept for external callers expecting default style constant
export const DEFAULT_BASE_STYLE = DEFAULT_BODY_STYLE;

export const MAX_TIMELINE_MS = 86_400_000;

export const DEFAULT_CSSUB_SOURCE = `/* csSub HTML-like Subtitle & Karaoke Format (.cssub) */
<doctype csSub>
<meta charset=utf-8>

<body>
  <span id="cue#001" class="bauhaus">Form follows function
    time = 00:00.300, 3.600
    syllable = 4 3 4 4 4
    syllabletime = 0.65 0.60 0.60 0.70 0.75
  </span>

  <svg id="svg#001" class="emblem">
    time = 00:00.300, 3.600
  </svg>

  <span id="cue#002" class="chorus">Kinetic rhythm
    time = 00:04.100, 4.000
    syllable = 2 2 3 3 3
    syllabletime = 0.75 0.65 0.65 0.75 0.85
  </span>

  <svg id="svg#002" class="backdrop-badge">
    time = 00:04.100, 4.000
  </svg>

  <span id="cue#003" class="elastic">Geometric light
    time = 00:08.300, 3.800
    syllable = 3 3 3 5
    syllabletime = 0.75 0.70 0.75 1.20
  </span>

  <span id="cue#004" class="chromatic">SDL3 ES3.0 SHADERS
    time = 00:12.300, 4.100
    syllable = 4 5 4 3
    syllabletime = 0.80 0.85 0.90 1.10
  </span>

  <span id="cue#005" class="body">HarfBuzz مرحبا WASM
    time = 00:16.600, 3.600
    syllable = 8 5 4
    syllabletime = 1.00 1.10 1.20
  </span>
</body>

<styles>
body {
  font-family: DejaVuSans-Bold;
  font-size: 62px;
  letter-spacing: 0.5px;
  color: #F4F2ED;
  karaoke-color: #EAB308;
  outline-color: #141413;
  outline-width: 3.4;
  shadow-offset: 3px 4px;
  shadow-color: #09090B;
  effect: wipe-glow;
  effect-intensity: 1.0;
  effect-speed: 1.0;
  align: center;
  bottom-margin: 118px;
}

.chorus {
  font-size: 70px;
  karaoke-color: #D9381E;
  effect: kinetic-wave;
  effect-intensity: 1.15;
  effect-speed: 1.25;
}

.elastic {
  font-family: DejaVuSerif-Bold;
  font-size: 68px;
  karaoke-color: #3B82F6;
  effect: elastic-pop;
  effect-intensity: 1.05;
  effect-speed: 1.0;
}

.chromatic {
  font-family: JetBrainsMono-Bold;
  font-size: 56px;
  karaoke-color: #F59E0B;
  effect: chromatic-split;
  effect-intensity: 1.1;
  effect-speed: 1.2;
}

.bauhaus {
  font-size: 66px;
  karaoke-color: #D9381E;
  effect: bauhaus-slide;
  effect-intensity: 1.0;
  effect-speed: 1.0;
}

.emblem {
  shape: polygon;
  points: 70,14 126,114 14,114;
  width: 140px;
  height: 140px;
  fill: #EAB308;
  stroke: #141413;
  stroke-width: 5;
  left: 20%;
  top: 84%;
  layer: 2;
  effect: svg-rotate;
  effect-intensity: 1.0;
  effect-speed: 1.0;
}

.backdrop-badge {
  shape: rect;
  width: 150px;
  height: 150px;
  fill: #1D4ED8;
  fill-opacity: 0.78;
  stroke: #F4F2ED;
  stroke-width: 4;
  left: 50%;
  top: 86%;
  layer: 0;
  effect: svg-swing;
  effect-intensity: 1.0;
  effect-speed: 1.1;
}
</styles>
`;

const NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF0000',
  green: '#008000',
  blue: '#0000FF',
  yellow: '#FFFF00',
  cyan: '#00FFFF',
  magenta: '#FF00FF',
  orange: '#FFA500',
  gray: '#808080',
  grey: '#808080',
  transparent: '#00000000',
};

export function clampTimestampMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.min(MAX_TIMELINE_MS, Math.round(ms)));
}

export function sanitizeCssColor(
  raw: string,
  fallback: string,
  allowNone = false
): { color: string; valid: boolean } {
  const trimmed = stripOuterQuotes(raw).trim();
  if (!trimmed) return { color: fallback, valid: false };
  const lower = trimmed.toLowerCase();
  if (allowNone && lower === 'none') {
    return { color: 'none', valid: true };
  }
  if (NAMED_COLORS[lower]) {
    return { color: NAMED_COLORS[lower], valid: true };
  }
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return { color: trimmed, valid: true };
  }
  return { color: fallback, valid: false };
}

const STRICT_NUM_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export function parseTimestampMs(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const isNegativePrefix = s.startsWith('-');
  const unsigned = isNegativePrefix ? s.slice(1).trim() : s;
  const parts = unsigned.split(':').map((p) => p.trim());
  if (parts.some((p) => !STRICT_NUM_RE.test(p))) {
    return null;
  }

  let totalSec = NaN;
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      totalSec = mins * 60 + secs;
    }
  } else if (parts.length === 3) {
    const hrs = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if (Number.isFinite(hrs) && Number.isFinite(mins) && Number.isFinite(secs)) {
      totalSec = hrs * 3600 + mins * 60 + secs;
    }
  } else if (parts.length === 1) {
    const secs = Number(parts[0]);
    if (Number.isFinite(secs)) {
      totalSec = secs;
    }
  }

  if (!Number.isFinite(totalSec)) return null;
  if (isNegativePrefix) totalSec = -totalSec;
  return clampTimestampMs(totalSec * 1000);
}

export function formatTimestampMs(ms: number): string {
  const clamped = clampTimestampMs(ms);
  const totalSec = Math.floor(clamped / 1000);
  const remMs = clamped % 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
}

export function countNonWhitespaceChars(text: string): number {
  let count = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) count++;
  }
  return count;
}

/**
 * Slices plain cue dialog text into karaoke syllables using non-whitespace
 * codepoint counts, attaching any trailing whitespace directly onto the previous syllable.
 */
export function buildSyllablesFromCounts(
  plainText: string,
  syllableCounts: number[] | null,
  syllableDurationsSec: number[] | null,
  totalDurationMs: number
): KaraokeSyllable[] {
  const trimmed = plainText.trim();
  if (!trimmed) return [];

  const safeTotalMs = Math.max(100, Number.isFinite(totalDurationMs) ? totalDurationMs : 100);
  const chars = Array.from(trimmed);
  let segments: string[] = [];

  if (syllableCounts && syllableCounts.length > 0) {
    let idx = 0;
    for (const targetRaw of syllableCounts) {
      const target = Math.max(0, Math.floor(targetRaw));
      if (idx >= chars.length) break;
      let chunk = '';
      let nonWs = 0;

      if (segments.length === 0) {
        while (idx < chars.length && /\s/.test(chars[idx])) {
          chunk += chars[idx];
          idx++;
        }
      }

      while (idx < chars.length && nonWs < target) {
        const ch = chars[idx];
        chunk += ch;
        if (!/\s/.test(ch)) {
          nonWs++;
        }
        idx++;
      }

      while (idx < chars.length && /\s/.test(chars[idx])) {
        chunk += chars[idx];
        idx++;
      }

      if (chunk.length > 0) {
        segments.push(chunk);
      }
    }

    if (idx < chars.length) {
      segments.push(chars.slice(idx).join(''));
    }
  } else if (syllableDurationsSec && syllableDurationsSec.length > 1) {
    const parts = trimmed.split(/(\s+)/).filter((p) => p.length > 0);
    for (const part of parts) {
      if (/^\s+$/.test(part) && segments.length > 0) {
        segments[segments.length - 1] += part;
      } else {
        segments.push(part);
      }
    }
  } else {
    segments = [trimmed];
  }

  if (segments.length === 0) {
    segments = [trimmed];
  }

  const timesSec = syllableDurationsSec ?? [];
  const syllables: KaraokeSyllable[] = [];
  let accumMs = 0;

  for (let s = 0; s < segments.length; s++) {
    let durMs: number;
    if (s < timesSec.length && Number.isFinite(timesSec[s]) && timesSec[s] > 0) {
      durMs = Math.max(20, Math.round(timesSec[s] * 1000));
    } else {
      const remainingCount = segments.length - s;
      const remainingBudget = Math.max(remainingCount * 40, safeTotalMs - accumMs);
      durMs = Math.max(40, Math.round(remainingBudget / remainingCount));
    }
    const relStartMs = accumMs;
    const relEndMs = accumMs + durMs;
    accumMs = relEndMs;
    syllables.push({
      id: `syl-${s}`,
      text: segments[s],
      relStartMs,
      relEndMs,
    });
  }

  return syllables;
}

export function buildAutoWordSyllables(
  plainText: string,
  totalDurationMs: number
): KaraokeSyllable[] {
  const trimmed = plainText.trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/(\s+)/).filter((p) => p.length > 0);
  const words: string[] = [];
  for (const part of parts) {
    if (/^\s+$/.test(part) && words.length > 0) {
      words[words.length - 1] += part;
    } else {
      words.push(part);
    }
  }
  const counts = words.map((w) => Math.max(1, countNonWhitespaceChars(w)));
  return buildSyllablesFromCounts(trimmed, counts, null, totalDurationMs);
}

export function resolveCueLayer(
  cue: SubtitleCue,
  styles: Record<string, StyleRule>
): number {
  const style = styles[cue.selector] ?? styles.body;
  const val = style?.layer;
  return val !== undefined && Number.isFinite(val) ? val : 1;
}

export function resolveSvgLayer(
  svgCue: SvgCue,
  styles: Record<string, StyleRule>
): number {
  if (svgCue.layer !== undefined && Number.isFinite(svgCue.layer)) {
    return svgCue.layer;
  }
  const style = styles[svgCue.selector] ?? styles.body;
  const val = style?.layer;
  return val !== undefined && Number.isFinite(val) ? val : 2;
}

export function evaluateSvgEffect(
  timeMs: number,
  startMs: number,
  endMs: number,
  effect: EffectId | string,
  intensity: number,
  speed: number
): { rotationRad: number; alpha: number } {
  const tSec = (Number.isFinite(timeMs) ? timeMs : 0) / 1000;
  const sSec = (Number.isFinite(startMs) ? startMs : 0) / 1000;
  const eSec = Math.max(sSec + 0.1, (Number.isFinite(endMs) ? endMs : 2500) / 1000);
  const durSec = Math.max(0.1, eSec - sSec);
  const prog = Math.max(0, Math.min(1, (tSec - sSec) / durSec));
  const safeIntensity = Number.isFinite(intensity) ? Math.max(0, Math.min(3, intensity)) : 1;
  const safeSpeed = Number.isFinite(speed) ? Math.max(0.1, Math.min(4, speed)) : 1;

  const fadeIn = Math.max(0, Math.min(1, (tSec - sSec) / 0.14));
  const fadeOut = Math.max(0, Math.min(1, (eSec - tSec) / 0.14));
  const alpha = fadeIn * fadeOut;

  let rotationRad = 0;
  if (effect === 'svg-rotate') {
    rotationRad = prog * Math.PI * 2 * safeIntensity * safeSpeed;
  } else if (effect === 'svg-swing') {
    rotationRad = Math.sin(tSec * 3.4 * safeSpeed) * 0.42 * safeIntensity;
  }
  return { rotationRad, alpha };
}

export function isValidSvgViewBox(vb: string): boolean {
  const tokens = vb.trim().split(/[\s,]+/);
  if (tokens.length !== 4) return false;
  const nums = tokens.map((t) => Number(t));
  return (
    nums.every((n) => Number.isFinite(n)) &&
    nums[2] > 0 &&
    nums[3] > 0
  );
}

export function isValidSvgPoints(pts: string): boolean {
  const clean = pts.trim();
  if (!clean) return false;
  const tokens = clean.split(/[\s,]+/).filter(Boolean);
  if (tokens.length < 4 || tokens.length % 2 !== 0) return false;
  return tokens.every((tok) => STRICT_NUM_RE.test(tok) && Number.isFinite(Number(tok)));
}

export function isValidSvgPathData(d: string): boolean {
  const clean = d.trim();
  if (!clean) return false;
  // Must start with an SVG Move command and contain only valid path commands & numeric args
  if (!/^[Mm]/.test(clean)) return false;
  if (/[^MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]/.test(clean)) return false;
  const numMatches = clean.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  return Boolean(numMatches && numMatches.length >= 2);
}

export function compileFallbackRectSvgMarkup(
  width = 140,
  height = 140,
  fill = '#D9381E',
  stroke = '#141413',
  strokeWidth = 4
): string {
  const w = Math.max(16, Math.round(Number.isFinite(width) ? width : 140));
  const h = Math.max(16, Math.round(Number.isFinite(height) ? height : 140));
  const safeFill = sanitizeCssColor(fill, '#D9381E', true).color;
  const safeStroke = sanitizeCssColor(stroke, '#141413', true).color;
  const sw = Math.max(1, Math.min(32, Number.isFinite(strokeWidth) ? strokeWidth : 4));
  const inset = Math.round(Math.min(w, h) * 0.12);
  const rw = Math.max(4, w - inset * 2);
  const rh = Math.max(4, h - inset * 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x="${inset}" y="${inset}" width="${rw}" height="${rh}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" /></svg>`;
}

/**
 * Compiles CSS-driven vector style properties into deterministic ThorVG-compatible SVG XML,
 * falling back to a basic <rect> shape whenever path/polygon syntax is invalid.
 */
export function compileCssRuleToSvgMarkup(style: StyleRule): string | null {
  const shape = style.svgShape;
  if (!shape || shape === 'none') return null;

  const w = Math.max(16, Math.round(Number.isFinite(style.svgWidth) ? (style.svgWidth as number) : 140));
  const h = Math.max(16, Math.round(Number.isFinite(style.svgHeight) ? (style.svgHeight as number) : 140));
  const rawVb = style.svgViewBox?.trim() ?? '';
  const vb = rawVb && isValidSvgViewBox(rawVb) ? rawVb : `0 0 ${w} ${h}`;
  const fill = sanitizeCssColor(style.svgFill ?? '#D9381E', '#D9381E', true).color;
  const fillOp =
    style.svgFillOpacity !== undefined && Number.isFinite(style.svgFillOpacity)
      ? ` fill-opacity="${Math.max(0, Math.min(1, style.svgFillOpacity)).toFixed(2)}"`
      : '';
  const stroke = sanitizeCssColor(style.svgStroke ?? 'none', 'none', true).color;
  const strokeW =
    style.svgStrokeWidth !== undefined && Number.isFinite(style.svgStrokeWidth)
      ? ` stroke-width="${Math.max(0, Math.min(64, style.svgStrokeWidth))}"`
      : '';
  const strokeOp =
    style.svgStrokeOpacity !== undefined && Number.isFinite(style.svgStrokeOpacity)
      ? ` stroke-opacity="${Math.max(0, Math.min(1, style.svgStrokeOpacity)).toFixed(2)}"`
      : '';

  const paintAttrs = `fill="${fill}"${fillOp} stroke="${stroke}"${strokeW}${strokeOp}`;
  const buildFallbackRect = () => {
    const sx = style.svgX ?? Math.round(w * 0.12);
    const sy = style.svgY ?? Math.round(h * 0.12);
    const rw = Math.max(4, w - sx * 2);
    const rh = Math.max(4, h - sy * 2);
    const rxAttr = style.svgRx !== undefined ? ` rx="${style.svgRx}"` : '';
    const ryAttr = style.svgRy !== undefined ? ` ry="${style.svgRy}"` : '';
    return `<rect x="${sx}" y="${sy}" width="${rw}" height="${rh}"${rxAttr}${ryAttr} ${paintAttrs} />`;
  };

  let inner = '';

  if (shape === 'rect') {
    inner = buildFallbackRect();
  } else if (shape === 'circle') {
    const cx = style.svgCx ?? w * 0.5;
    const cy = style.svgCy ?? h * 0.5;
    const r = Math.max(1, style.svgR ?? Math.min(w, h) * 0.38);
    inner = `<circle cx="${cx}" cy="${cy}" r="${r}" ${paintAttrs} />`;
  } else if (shape === 'ellipse') {
    const cx = style.svgCx ?? w * 0.5;
    const cy = style.svgCy ?? h * 0.5;
    const rx = Math.max(1, style.svgRx ?? w * 0.4);
    const ry = Math.max(1, style.svgRy ?? h * 0.28);
    inner = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${paintAttrs} />`;
  } else if (shape === 'polygon') {
    const customPts = style.svgPoints?.trim();
    if (customPts !== undefined && customPts !== '' && !isValidSvgPoints(customPts)) {
      inner = buildFallbackRect();
    } else {
      const pts =
        customPts ||
        `${Math.round(w * 0.5)},${Math.round(h * 0.1)} ${Math.round(w * 0.9)},${Math.round(h * 0.86)} ${Math.round(w * 0.1)},${Math.round(h * 0.86)}`;
      inner = `<polygon points="${pts}" ${paintAttrs} />`;
    }
  } else if (shape === 'path') {
    const customD = style.svgPath?.trim();
    if (customD !== undefined && customD !== '' && !isValidSvgPathData(customD)) {
      inner = buildFallbackRect();
    } else {
      const d =
        customD ||
        `M ${Math.round(w * 0.5)} ${Math.round(h * 0.1)} L ${Math.round(w * 0.9)} ${Math.round(h * 0.88)} L ${Math.round(w * 0.1)} ${Math.round(h * 0.88)} Z`;
      inner = `<path d="${d}" ${paintAttrs} />`;
    }
  } else {
    inner = buildFallbackRect();
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${inner}</svg>`;
}

const VALID_FONTS = new Set<StyleRule['fontFamily']>([
  'DejaVuSans-Bold',
  'DejaVuSans',
  'DejaVuSerif-Bold',
  'JetBrainsMono-Bold',
]);

const VALID_EFFECTS = new Set<EffectId>([
  'wipe-glow',
  'kinetic-wave',
  'elastic-pop',
  'chromatic-split',
  'bauhaus-slide',
  'svg-rotate',
  'svg-swing',
]);

const VALID_SVG_SHAPES = new Set<SvgShapeType>([
  'none',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'path',
]);

function stripCommentsPreserveLines(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' ')
  );
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function parseAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = (m[2] ?? m[3] ?? m[4] ?? '').trim();
    attrs[key] = val;
  }
  return attrs;
}

function parseTimeValue(
  raw: string,
  lineNum: number,
  diagnostics: ParseDiagnostic[]
): { startMs: number; endMs: number } {
  const arrowParts = raw.split('->');
  if (arrowParts.length === 2) {
    const leftTrim = arrowParts[0].trim();
    const rightTrim = arrowParts[1].trim();
    const startMs = parseTimestampMs(leftTrim);
    const endMs = parseTimestampMs(rightTrim);
    if (startMs !== null && endMs !== null) {
      if (leftTrim.startsWith('-') || rightTrim.startsWith('-')) {
        diagnostics.push({
          line: lineNum,
          message: 'Negative timestamp clamped to 00:00.000',
          severity: 'warning',
        });
      }
      if (endMs < startMs + 100) {
        diagnostics.push({
          line: lineNum,
          message: 'Inverted or too-short cue end timestamp clamped to start + 100ms',
          severity: 'warning',
        });
      }
      return { startMs, endMs: Math.max(startMs + 100, endMs) };
    }
  } else {
    const commaIdx = raw.indexOf(',');
    if (commaIdx !== -1) {
      const startPart = raw.slice(0, commaIdx).trim();
      const durPart = raw.slice(commaIdx + 1).trim();
      const startMs = parseTimestampMs(startPart);
      const durMs = parseTimestampMs(durPart);
      if (startMs !== null && durMs !== null) {
        if (startPart.startsWith('-') || durPart.startsWith('-')) {
          diagnostics.push({
            line: lineNum,
            message: 'Negative cue time or duration clamped safely',
            severity: 'warning',
          });
        }
        if (durMs < 100) {
          diagnostics.push({
            line: lineNum,
            message: 'Cue duration below 100ms clamped to minimum 0.100s',
            severity: 'warning',
          });
        }
        return {
          startMs,
          endMs: clampTimestampMs(startMs + Math.max(100, durMs)),
        };
      }
    }
  }

  diagnostics.push({
    line: lineNum,
    message: `Invalid cue time value: "${raw}". Use "MM:SS.mmm, duration" or "MM:SS.mmm -> MM:SS.mmm".`,
    severity: 'error',
  });
  return { startMs: 0, endMs: 2500 };
}

function resolveStyleSelector(
  rawClassAttr: string | undefined,
  styles: Record<string, StyleRule>
): { resolved: string; unknownClass: string | null } {
  const raw = (rawClassAttr ?? '').trim();
  if (!raw) return { resolved: 'body', unknownClass: null };

  const tokens = raw.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok === 'body') return { resolved: 'body', unknownClass: null };
    if (styles[tok]) return { resolved: tok, unknownClass: null };
    if (!tok.startsWith('.') && styles[`.${tok}`]) {
      return { resolved: `.${tok}`, unknownClass: null };
    }
    if (tok.startsWith('.') && styles[tok.slice(1)]) {
      return { resolved: tok.slice(1), unknownClass: null };
    }
  }

  return { resolved: 'body', unknownClass: tokens[0] ?? raw };
}

interface RawCssBlock {
  selector: string;
  props: Array<{ key: string; val: string; line: number }>;
}

function parseCssBlocks(
  cssBody: string,
  baseOffset: number,
  fullText: string,
  diagnostics: ParseDiagnostic[]
): RawCssBlock[] {
  const blocks: RawCssBlock[] = [];
  let pos = 0;
  const len = cssBody.length;

  while (pos < len) {
    while (pos < len && /\s/.test(cssBody[pos])) pos++;
    if (pos >= len) break;

    const braceOpen = cssBody.indexOf('{', pos);
    if (braceOpen === -1) {
      const leftover = cssBody.slice(pos).trim();
      if (leftover) {
        diagnostics.push({
          line: lineNumberAt(fullText, baseOffset + pos),
          message: `Malformed CSS rule near "${leftover.slice(0, 32)}" (missing "{")`,
          severity: 'error',
        });
      }
      break;
    }

    const rawSelector = cssBody.slice(pos, braceOpen).trim();
    const braceClose = cssBody.indexOf('}', braceOpen + 1);
    if (braceClose === -1) {
      diagnostics.push({
        line: lineNumberAt(fullText, baseOffset + braceOpen),
        message: `Unclosed CSS rule block for "${rawSelector}" (missing "}")`,
        severity: 'error',
      });
      break;
    }

    const selectorLine = lineNumberAt(fullText, baseOffset + pos);
    if (!rawSelector || !/^[.#:\w-]+(?:\s*,\s*[.#:\w-]+)*$/.test(rawSelector)) {
      diagnostics.push({
        line: selectorLine,
        message: `Invalid CSS selector "${rawSelector}"`,
        severity: 'warning',
      });
    }

    const declText = cssBody.slice(braceOpen + 1, braceClose);
    const props: Array<{ key: string; val: string; line: number }> = [];
    const declLines = declText.split('\n');
    let relOffset = braceOpen + 1;

    for (const rawLine of declLines) {
      const lineNum = lineNumberAt(fullText, baseOffset + relOffset);
      relOffset += rawLine.length + 1;
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const statements = trimmed
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        const colonIdx = stmt.indexOf(':');
        if (colonIdx === -1) {
          diagnostics.push({
            line: lineNum,
            message: `Malformed CSS declaration "${stmt}"`,
            severity: 'warning',
          });
          continue;
        }
        const key = stmt.slice(0, colonIdx).trim().toLowerCase();
        const val = stmt.slice(colonIdx + 1).trim();
        props.push({ key, val, line: lineNum });
      }
    }

    const selectors = rawSelector
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sel of selectors) {
      blocks.push({ selector: sel, props });
    }

    pos = braceClose + 1;
  }

  return blocks;
}

const SYLLABLE_ALIASES = new Set([
  'syl',
  'syls',
  'sylab',
  'sylabs',
  'syllab',
  'syllabs',
  'sylable',
  'sylables',
  'syllables',
  'syllabel',
  'syllabels',
  'syllabl',
  'syllabls',
  'sylb',
  'sylla',
  'sylbl',
  'syllble',
  'sllable',
]);

const SYLLABLE_TIME_ALIASES = new Set([
  'syltime',
  'syltimes',
  'sylabtime',
  'sylabletime',
  'syllabletimes',
  'syllabeltime',
  'syllabltime',
  'sylltime',
  'sylbtime',
  'syllatime',
  'syllatimes',
  'sylt',
  'syllt',
  'syllablet',
  'sylablet',
  'syltim',
  'syllabletim',
  'sllabletime',
]);

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export type CuePropertyMatch =
  | { kind: 'time'; exact: true }
  | { kind: 'syllable' | 'syllabletime'; exact: boolean };

export function classifyCuePropertyKey(rawKey: string): CuePropertyMatch | null {
  const trimmed = rawKey.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(trimmed)) return null;
  const norm = trimmed.toLowerCase().replace(/[-_]+/g, '');
  if (norm === 'time') return { kind: 'time', exact: true };
  if (norm === 'layer' || norm === 'zindex') return null;
  if (norm === 'syllable') return { kind: 'syllable', exact: true };
  if (norm === 'syllabletime') return { kind: 'syllabletime', exact: true };
  if (SYLLABLE_TIME_ALIASES.has(norm)) return { kind: 'syllabletime', exact: false };
  if (SYLLABLE_ALIASES.has(norm)) return { kind: 'syllable', exact: false };
  if (norm.length >= 4) {
    const distTime = boundedLevenshtein(norm, 'syllabletime', 2);
    const distSyl = boundedLevenshtein(norm, 'syllable', 2);
    if (distTime <= 2 && distTime <= distSyl) {
      return { kind: 'syllabletime', exact: false };
    }
    if (distSyl <= 2) {
      return { kind: 'syllable', exact: false };
    }
  }
  return null;
}

export function parseCsSubSource(source: string): CssSubDocument {
  const diagnostics: ParseDiagnostic[] = [];
  const styles: Record<string, StyleRule> = {
    body: { ...DEFAULT_BODY_STYLE },
  };
  const cues: SubtitleCue[] = [];
  const svgCues: SvgCue[] = [];

  if (!source) {
    return { styles, cues, svgCues, diagnostics };
  }

  // Always decode as UTF-8 and silently strip a leading UTF-8 BOM if present
  const bomStripped = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  if (!bomStripped.trim()) {
    return { styles, cues, svgCues, diagnostics };
  }

  const cleaned = stripCommentsPreserveLines(bomStripped);

  interface RawCueRecord {
    id: string;
    classAttr?: string;
    rawText: string;
    startMs: number;
    endMs: number;
    sylCounts: number[] | null;
    sylTimesSec: number[] | null;
    headerLine: number;
  }

  interface RawSvgRecord {
    id: string;
    classAttr?: string;
    startMs: number;
    endMs: number;
    layerOverride?: number;
    headerLine: number;
  }

  const rawCues: RawCueRecord[] = [];
  const rawSvgs: RawSvgRecord[] = [];
  const rawCssBlocks: RawCssBlock[] = [];
  let sawBody = false;
  let sawStyles = false;

  const topTagRe = /<\s*(\/?)\s*(!?[a-zA-Z][\w-]*)([^>]*)>/g;
  let cursor = 0;

  while (cursor < cleaned.length) {
    topTagRe.lastIndex = cursor;
    const match = topTagRe.exec(cleaned);
    if (!match) {
      const trailing = cleaned.slice(cursor).trim();
      if (trailing) {
        diagnostics.push({
          line: lineNumberAt(cleaned, cursor),
          message: `Unexpected content outside document blocks: "${trailing.slice(0, 40)}"`,
          severity: 'warning',
        });
      }
      break;
    }

    const between = cleaned.slice(cursor, match.index).trim();
    if (between) {
      diagnostics.push({
        line: lineNumberAt(cleaned, cursor),
        message: `Unexpected content outside <body> / <styles>: "${between.slice(0, 40)}"`,
        severity: 'warning',
      });
    }

    const isClosing = match[1] === '/';
    const tagName = match[2].toLowerCase();
    const tagAttr = match[3].trim();
    const tagLine = lineNumberAt(cleaned, match.index);

    if (tagName === 'doctype' || tagName === '!doctype' || tagName === 'meta') {
      // UTF-8 is always the default: ignore <meta> charset declarations completely and
      // tolerate <doctype> with/without "=", quotes, extra spaces, trailing "/", or case typos.
      cursor = topTagRe.lastIndex;
      continue;
    }

    if (tagName === 'styles') {
      if (isClosing) {
        diagnostics.push({
          line: tagLine,
          message: 'Unexpected </styles> without matching <styles>',
          severity: 'error',
        });
        cursor = topTagRe.lastIndex;
        continue;
      }

      sawStyles = true;
      const closeRe = /<\s*\/\s*styles\s*>/i;
      const rest = cleaned.slice(topTagRe.lastIndex);
      const closeMatch = closeRe.exec(rest);
      if (!closeMatch) {
        diagnostics.push({
          line: tagLine,
          message: 'Unclosed <styles> block (missing explicit </styles> closing tag)',
          severity: 'error',
        });
        rawCssBlocks.push(
          ...parseCssBlocks(rest, topTagRe.lastIndex, cleaned, diagnostics)
        );
        cursor = cleaned.length;
        break;
      }

      const cssContent = rest.slice(0, closeMatch.index);
      rawCssBlocks.push(
        ...parseCssBlocks(cssContent, topTagRe.lastIndex, cleaned, diagnostics)
      );
      cursor = topTagRe.lastIndex + closeMatch.index + closeMatch[0].length;
      continue;
    }

    if (tagName === 'body') {
      if (isClosing) {
        diagnostics.push({
          line: tagLine,
          message: 'Unexpected </body> without matching <body>',
          severity: 'error',
        });
        cursor = topTagRe.lastIndex;
        continue;
      }

      sawBody = true;
      const closeBodyRe = /<\s*\/\s*body\s*>/i;
      const restAfterOpen = cleaned.slice(topTagRe.lastIndex);
      const closeBodyMatch = closeBodyRe.exec(restAfterOpen);
      const bodyEnd = closeBodyMatch
        ? topTagRe.lastIndex + closeBodyMatch.index
        : cleaned.length;

      if (!closeBodyMatch) {
        diagnostics.push({
          line: tagLine,
          message: 'Unclosed <body> block (missing explicit </body> closing tag)',
          severity: 'error',
        });
      }

      const bodyContent = cleaned.slice(topTagRe.lastIndex, bodyEnd);
      const bodyBaseOffset = topTagRe.lastIndex;

      const bodyTagRe = /<\s*(\/?)\s*(span|svg)\b([^>]*)>/gi;
      let bPos = 0;

      while (bPos < bodyContent.length) {
        bodyTagRe.lastIndex = bPos;
        const sMatch = bodyTagRe.exec(bodyContent);
        if (!sMatch) {
          const stray = bodyContent.slice(bPos).trim();
          if (stray) {
            diagnostics.push({
              line: lineNumberAt(cleaned, bodyBaseOffset + bPos),
              message: `Unexpected text inside <body> outside <span>/<svg>: "${stray.slice(0, 40)}"`,
              severity: 'warning',
            });
          }
          break;
        }

        const preText = bodyContent.slice(bPos, sMatch.index).trim();
        if (preText) {
          diagnostics.push({
            line: lineNumberAt(cleaned, bodyBaseOffset + bPos),
            message: `Unexpected text inside <body> outside <span>/<svg>: "${preText.slice(0, 40)}"`,
            severity: 'warning',
          });
        }

        const elIsClosing = sMatch[1] === '/';
        const elTag = sMatch[2].toLowerCase();
        const elLine = lineNumberAt(cleaned, bodyBaseOffset + sMatch.index);

        if (elIsClosing) {
          diagnostics.push({
            line: elLine,
            message: `Unexpected </${elTag}> without matching <${elTag}>`,
            severity: 'error',
          });
          bPos = bodyTagRe.lastIndex;
          continue;
        }

        const attrs = parseAttributes(sMatch[3]);
        const elBodyStart = bodyTagRe.lastIndex;
        const nextElOrClose =
          elTag === 'span'
            ? /<\s*(\/?)\s*span\b[^>]*>/gi
            : /<\s*(\/?)\s*svg\b[^>]*>/gi;
        nextElOrClose.lastIndex = elBodyStart;
        const closeElMatch = nextElOrClose.exec(bodyContent);

        let elBodyEnd: number;
        if (!closeElMatch || closeElMatch[1] !== '/') {
          diagnostics.push({
            line: elLine,
            message: `Unclosed <${elTag}> cue block (missing explicit </${elTag}> closing tag)`,
            severity: 'error',
          });
          elBodyEnd = closeElMatch ? closeElMatch.index : bodyContent.length;
          bPos = elBodyEnd;
        } else {
          elBodyEnd = closeElMatch.index;
          bPos = nextElOrClose.lastIndex;
        }

        const inner = bodyContent.slice(elBodyStart, elBodyEnd);
        const innerLines = inner.split('\n');

        if (elTag === 'svg') {
          let timeStr: string | null = null;
          let timeLine = elLine;
          let layerOverride: number | undefined;

          const attrLayer = attrs.layer ?? attrs['z-index'];
          if (attrLayer !== undefined) {
            const parsedL = parseFloat(attrLayer);
            if (Number.isFinite(parsedL)) {
              layerOverride = Math.max(-1000, Math.min(1000, parsedL));
            }
          }

          for (let lIdx = 0; lIdx < innerLines.length; lIdx++) {
            const trimmedLine = innerLines[lIdx].trim();
            if (!trimmedLine) continue;
            const propMatch = trimmedLine.match(/^(time|layer|z-index)\s*=\s*(.+)$/i);
            if (propMatch) {
              const pName = propMatch[1].toLowerCase();
              const pVal = propMatch[2].trim();
              if (pName === 'time') {
                timeStr = pVal;
                timeLine = elLine + lIdx;
              } else if (pName === 'layer' || pName === 'z-index') {
                const parsedL = parseFloat(pVal);
                if (Number.isFinite(parsedL)) {
                  layerOverride = Math.max(-1000, Math.min(1000, parsedL));
                }
              }
            }
          }

          let startMs = 0;
          let endMs = 2500;
          if (timeStr !== null) {
            const parsedTime = parseTimeValue(timeStr, timeLine, diagnostics);
            startMs = parsedTime.startMs;
            endMs = parsedTime.endMs;
          } else {
            diagnostics.push({
              line: elLine,
              message: 'Vector <svg> cue is missing a "time = ..." declaration',
              severity: 'warning',
            });
          }

          const fallbackId = `svg#${String(rawSvgs.length + 1).padStart(3, '0')}`;
          const explicitId = attrs.id?.trim();
          let svgId = explicitId || fallbackId;
          if (rawSvgs.some((c) => c.id === svgId) || rawCues.some((c) => c.id === svgId)) {
            svgId = `${svgId}-${rawSvgs.length + 1}`;
          }

          rawSvgs.push({
            id: svgId,
            classAttr: attrs.class,
            startMs,
            endMs,
            layerOverride,
            headerLine: elLine,
          });
          continue;
        }

        // <span> text cue
        const dialogLines: string[] = [];
        let timeStr: string | null = null;
        let timeLine = elLine;
        let sylCounts: number[] | null = null;
        let sylTimesSec: number[] | null = null;

        for (let lIdx = 0; lIdx < innerLines.length; lIdx++) {
          const lineStr = innerLines[lIdx];
          const trimmedLine = lineStr.trim();
          if (!trimmedLine) continue;

          const eqIdx = trimmedLine.indexOf('=');
          const propMatch =
            eqIdx !== -1 ? classifyCuePropertyKey(trimmedLine.slice(0, eqIdx)) : null;
          if (propMatch) {
            const rawKey = trimmedLine.slice(0, eqIdx).trim();
            const pVal = trimmedLine.slice(eqIdx + 1).trim();
            if (propMatch.kind === 'time') {
              timeStr = pVal;
              timeLine = elLine + lIdx;
            } else if (propMatch.kind === 'syllable') {
              if (!propMatch.exact) {
                diagnostics.push({
                  line: elLine + lIdx,
                  message: `Suppressed typo "${rawKey}" as optional "syllable" property`,
                  severity: 'info',
                });
              }
              const tokens = pVal ? pVal.split(/\s+/).filter(Boolean) : [];
              const nums: number[] = [];
              let ignoredCount = 0;
              for (const tok of tokens) {
                if (/^\d+$/.test(tok)) {
                  const n = parseInt(tok, 10);
                  if (Number.isFinite(n) && n > 0) {
                    nums.push(n);
                  } else {
                    ignoredCount++;
                  }
                } else {
                  ignoredCount++;
                }
              }
              if (ignoredCount > 0 || tokens.length === 0) {
                diagnostics.push({
                  line: elLine + lIdx,
                  message: `Ignored malformed optional syllable value(s) on "${rawKey}"; falling back to cue timing`,
                  severity: 'info',
                });
              }
              if (nums.length > 0) {
                sylCounts = nums;
              }
            } else if (propMatch.kind === 'syllabletime') {
              if (!propMatch.exact) {
                diagnostics.push({
                  line: elLine + lIdx,
                  message: `Suppressed typo "${rawKey}" as optional "syllabletime" property`,
                  severity: 'info',
                });
              }
              const tokens = pVal ? pVal.split(/\s+/).filter(Boolean) : [];
              const nums: number[] = [];
              let ignoredCount = 0;
              for (const tok of tokens) {
                if (STRICT_NUM_RE.test(tok)) {
                  const n = parseFloat(tok);
                  if (Number.isFinite(n) && n > 0) {
                    nums.push(n);
                  } else {
                    ignoredCount++;
                  }
                } else {
                  ignoredCount++;
                }
              }
              if (ignoredCount > 0 || tokens.length === 0) {
                diagnostics.push({
                  line: elLine + lIdx,
                  message: `Ignored malformed optional syllabletime value(s) on "${rawKey}"; falling back to cue timing`,
                  severity: 'info',
                });
              }
              if (nums.length > 0) {
                sylTimesSec = nums;
              }
            }
          } else {
            dialogLines.push(trimmedLine);
          }
        }

        const rawText = dialogLines.join(' ').trim();
        let startMs = 0;
        let endMs = 2500;
        if (timeStr !== null) {
          const parsedTime = parseTimeValue(timeStr, timeLine, diagnostics);
          startMs = parsedTime.startMs;
          endMs = parsedTime.endMs;
        } else {
          diagnostics.push({
            line: elLine,
            message: 'Cue <span> is missing a "time = ..." declaration',
            severity: 'warning',
          });
        }

        const fallbackId = `cue#${String(rawCues.length + 1).padStart(3, '0')}`;
        const explicitId = attrs.id?.trim();
        let cueId = explicitId || fallbackId;
        if (rawCues.some((c) => c.id === cueId) || rawSvgs.some((c) => c.id === cueId)) {
          cueId = `${cueId}-${rawCues.length + 1}`;
        }

        rawCues.push({
          id: cueId,
          classAttr: attrs.class,
          rawText,
          startMs,
          endMs,
          sylCounts,
          sylTimesSec,
          headerLine: elLine,
        });
      }

      cursor = closeBodyMatch
        ? topTagRe.lastIndex + closeBodyMatch.index + closeBodyMatch[0].length
        : cleaned.length;
      continue;
    }

    diagnostics.push({
      line: tagLine,
      message: `Unknown top-level tag <${isClosing ? '/' : ''}${tagName}${tagAttr ? ' ...' : ''}>`,
      severity: 'warning',
    });
    cursor = topTagRe.lastIndex;
  }

  for (const blk of rawCssBlocks) {
    if (blk.selector === 'body') {
      const bodyRule: StyleRule = { ...DEFAULT_BODY_STYLE };
      for (const p of blk.props) {
        applyStyleProp(bodyRule, p.key, p.val, p.line, diagnostics);
      }
      styles.body = bodyRule;
    }
  }

  for (const blk of rawCssBlocks) {
    if (blk.selector === 'body') continue;
    const existing = styles[blk.selector];
    const rule: StyleRule = existing
      ? { ...existing }
      : { ...styles.body, selector: blk.selector };
    for (const p of blk.props) {
      applyStyleProp(rule, p.key, p.val, p.line, diagnostics);
    }
    styles[blk.selector] = rule;
  }

  for (const rc of rawCues) {
    const { resolved, unknownClass } = resolveStyleSelector(rc.classAttr, styles);
    if (unknownClass) {
      diagnostics.push({
        line: rc.headerLine,
        message: `Unknown CSS selector "${unknownClass}", falling back to body`,
        severity: 'warning',
      });
    }

    const syllables = buildSyllablesFromCounts(
      rc.rawText,
      rc.sylCounts,
      rc.sylTimesSec,
      rc.endMs - rc.startMs
    );

    cues.push({
      id: rc.id,
      startMs: rc.startMs,
      endMs: rc.endMs,
      selector: resolved,
      rawText: rc.rawText,
      syllables,
    });
  }

  for (const rs of rawSvgs) {
    const { resolved, unknownClass } = resolveStyleSelector(rs.classAttr, styles);
    if (unknownClass) {
      diagnostics.push({
        line: rs.headerLine,
        message: `Unknown CSS selector "${unknownClass}" on <svg>, falling back to body`,
        severity: 'warning',
      });
    }

    svgCues.push({
      id: rs.id,
      startMs: rs.startMs,
      endMs: rs.endMs,
      selector: resolved,
      layer: rs.layerOverride,
    });
  }

  if (!sawBody && cleaned.trim().length > 0) {
    diagnostics.push({
      line: 1,
      message: 'Document is missing a <body>...</body> cue container',
      severity: 'warning',
    });
  }
  if (!sawStyles && cleaned.trim().length > 0) {
    diagnostics.push({
      line: 1,
      message: 'Document is missing a <styles>...</styles> style block',
      severity: 'warning',
    });
  }

  return { styles, cues, svgCues, diagnostics };
}

function parseNormalizedScreenPos(val: string, axisSize: number): number | null {
  const clean = val.trim();
  const n = parseFloat(clean);
  if (!Number.isFinite(n)) return null;
  if (clean.endsWith('%')) {
    return Math.max(0.02, Math.min(0.98, n / 100));
  }
  if (n > 1.5) {
    return Math.max(0.02, Math.min(0.98, n / axisSize));
  }
  return Math.max(0.02, Math.min(0.98, n));
}

function stripOuterQuotes(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function applyStyleProp(
  rule: StyleRule,
  key: string,
  val: string,
  lineNum: number,
  diagnostics: ParseDiagnostic[]
): void {
  switch (key) {
    case 'font-family': {
      const clean = val.replace(/['"]/g, '').trim() as StyleRule['fontFamily'];
      if (VALID_FONTS.has(clean)) rule.fontFamily = clean;
      else {
        diagnostics.push({
          line: lineNum,
          message: `Unknown font-family "${clean}". Falling back to ${rule.fontFamily}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'font-size': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.fontSize = Math.max(16, Math.min(180, n));
      break;
    }
    case 'letter-spacing': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.letterSpacing = Math.max(-10, Math.min(40, n));
      break;
    }
    case 'color': {
      const res = sanitizeCssColor(val, rule.color);
      rule.color = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid color "${val}", falling back to ${rule.color}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'karaoke-color': {
      const res = sanitizeCssColor(val, rule.karaokeColor);
      rule.karaokeColor = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid karaoke-color "${val}", falling back to ${rule.karaokeColor}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'outline-color': {
      const res = sanitizeCssColor(val, rule.outlineColor);
      rule.outlineColor = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid outline-color "${val}", falling back to ${rule.outlineColor}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'outline-width': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.outlineWidth = Math.max(0, Math.min(10, n));
      break;
    }
    case 'shadow-offset': {
      const parts = val.split(/\s+/).map((p) => parseFloat(p));
      if (parts.length >= 2 && parts.every(Number.isFinite)) {
        rule.shadowOffset = [
          Math.max(-32, Math.min(32, parts[0])),
          Math.max(-32, Math.min(32, parts[1])),
        ];
      }
      break;
    }
    case 'shadow-color': {
      const res = sanitizeCssColor(val, rule.shadowColor);
      rule.shadowColor = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid shadow-color "${val}", falling back to ${rule.shadowColor}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'effect': {
      const eff = val.trim().toLowerCase() as EffectId;
      if (VALID_EFFECTS.has(eff)) rule.effect = eff;
      else {
        diagnostics.push({
          line: lineNum,
          message: `Unsupported effect "${val}", using baseline "${rule.effect}"`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'effect-intensity': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.effectIntensity = Math.max(0, Math.min(3, n));
      break;
    }
    case 'effect-speed': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.effectSpeed = Math.max(0.1, Math.min(4, n));
      break;
    }
    case 'align':
      if (val === 'left' || val === 'center' || val === 'right') rule.align = val;
      break;
    case 'bottom-margin': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.bottomMargin = Math.max(20, Math.min(800, n));
      break;
    }
    case 'layer':
    case 'z-index': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.layer = Math.max(-1000, Math.min(1000, n));
      break;
    }
    case 'left':
    case 'pos-x': {
      const pos = parseNormalizedScreenPos(val, 1920);
      if (pos !== null) rule.x = pos;
      break;
    }
    case 'top':
    case 'pos-y': {
      const pos = parseNormalizedScreenPos(val, 1080);
      if (pos !== null) rule.y = pos;
      break;
    }
    case 'shape':
    case 'svg-shape': {
      const clean = stripOuterQuotes(val).toLowerCase() as SvgShapeType;
      if (VALID_SVG_SHAPES.has(clean)) {
        rule.svgShape = clean;
      } else {
        rule.svgShape = 'rect';
        diagnostics.push({
          line: lineNum,
          message: `Unknown SVG shape "${val}", falling back to basic "rect" shape`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'view-box':
    case 'viewbox': {
      const clean = stripOuterQuotes(val);
      if (isValidSvgViewBox(clean)) {
        rule.svgViewBox = clean;
      } else {
        diagnostics.push({
          line: lineNum,
          message: `Invalid SVG view-box "${clean}", falling back to computed dimensions`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'width': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgWidth = Math.max(16, Math.min(1920, n));
      break;
    }
    case 'height': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgHeight = Math.max(16, Math.min(1080, n));
      break;
    }
    case 'shape-x': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgX = n;
      break;
    }
    case 'shape-y': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgY = n;
      break;
    }
    case 'x': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) {
        if (val.includes('%') || (n >= 0 && n <= 1.0)) {
          rule.x = parseNormalizedScreenPos(val, 1920) ?? rule.x;
        } else {
          rule.svgX = n;
        }
      }
      break;
    }
    case 'y': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) {
        if (val.includes('%') || (n >= 0 && n <= 1.0)) {
          rule.y = parseNormalizedScreenPos(val, 1080) ?? rule.y;
        } else {
          rule.svgY = n;
        }
      }
      break;
    }
    case 'cx': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgCx = n;
      break;
    }
    case 'cy': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgCy = n;
      break;
    }
    case 'r': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgR = Math.max(1, n);
      break;
    }
    case 'rx': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgRx = Math.max(0, n);
      break;
    }
    case 'ry': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgRy = Math.max(0, n);
      break;
    }
    case 'points': {
      const clean = stripOuterQuotes(val);
      rule.svgPoints = clean;
      if (!isValidSvgPoints(clean)) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid SVG points "${clean}", rendering basic <rect> fallback`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'd':
    case 'path': {
      const clean = stripOuterQuotes(val);
      rule.svgPath = clean;
      if (!isValidSvgPathData(clean)) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid SVG path data "${clean}", rendering basic <rect> fallback`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'fill': {
      const res = sanitizeCssColor(val, '#D9381E', true);
      rule.svgFill = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid SVG fill color "${val}", falling back to ${res.color}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'fill-opacity': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgFillOpacity = Math.max(0, Math.min(1, n));
      break;
    }
    case 'stroke': {
      const res = sanitizeCssColor(val, 'none', true);
      rule.svgStroke = res.color;
      if (!res.valid) {
        diagnostics.push({
          line: lineNum,
          message: `Invalid SVG stroke color "${val}", falling back to ${res.color}`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'stroke-width': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgStrokeWidth = Math.max(0, Math.min(64, n));
      break;
    }
    case 'stroke-opacity': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgStrokeOpacity = Math.max(0, Math.min(1, n));
      break;
    }
    case 'opacity': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgOpacity = Math.max(0, Math.min(1, n));
      break;
    }
    case 'scale': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.svgScale = Math.max(0.1, Math.min(6, n));
      break;
    }
  }
}

export function formatSyllableCounts(syllables: KaraokeSyllable[]): string {
  return syllables.map((s) => Math.max(1, countNonWhitespaceChars(s.text))).join(' ');
}

export function formatSyllableTimes(syllables: KaraokeSyllable[]): string {
  return syllables
    .map((s) => Math.max(0.02, (s.relEndMs - s.relStartMs) / 1000).toFixed(2))
    .join(' ');
}

export function serializeCsSubDocument(doc: CssSubDocument): string {
  const lines: string[] = [
    '/* csSub HTML-like Subtitle & Karaoke Format (.cssub) */',
    '<doctype csSub>',
    '<meta charset=utf-8>',
    '',
    '<body>',
  ];

  type TimelineItem =
    | { kind: 'span'; startMs: number; cue: SubtitleCue }
    | { kind: 'svg'; startMs: number; svg: SvgCue };

  const items: TimelineItem[] = [
    ...doc.cues.map((cue) => ({ kind: 'span' as const, startMs: cue.startMs, cue })),
    ...(doc.svgCues ?? []).map((svg) => ({ kind: 'svg' as const, startMs: svg.startMs, svg })),
  ].sort((a, b) => a.startMs - b.startMs);

  for (const item of items) {
    if (item.kind === 'span') {
      const cue = item.cue;
      const className = cue.selector.startsWith('.')
        ? cue.selector.slice(1)
        : cue.selector || 'body';
      const durSec = Math.max(0.1, (cue.endMs - cue.startMs) / 1000).toFixed(3);
      const textBody =
        cue.syllables.length > 0
          ? cue.syllables.map((s) => s.text).join('')
          : cue.rawText;

      lines.push(`  <span id="${cue.id}" class="${className}">${textBody}`);
      lines.push(`    time = ${formatTimestampMs(cue.startMs)}, ${durSec}`);
      if (
        cue.syllables.length > 1 ||
        (cue.syllables.length === 1 &&
          cue.syllables[0].relEndMs - cue.syllables[0].relStartMs <
            cue.endMs - cue.startMs - 50)
      ) {
        lines.push(`    syllable = ${formatSyllableCounts(cue.syllables)}`);
        lines.push(`    syllabletime = ${formatSyllableTimes(cue.syllables)}`);
      }
      lines.push('  </span>', '');
    } else {
      const svg = item.svg;
      const className = svg.selector.startsWith('.')
        ? svg.selector.slice(1)
        : svg.selector || 'body';
      const durSec = Math.max(0.1, (svg.endMs - svg.startMs) / 1000).toFixed(3);
      lines.push(`  <svg id="${svg.id}" class="${className}">`);
      lines.push(`    time = ${formatTimestampMs(svg.startMs)}, ${durSec}`);
      if (svg.layer !== undefined) {
        lines.push(`    layer = ${svg.layer}`);
      }
      lines.push('  </svg>', '');
    }
  }

  lines.push('</body>', '', '<styles>');
  const body = doc.styles.body ?? DEFAULT_BODY_STYLE;
  const styleKeys = ['body', ...Object.keys(doc.styles).filter((k) => k !== 'body')];

  for (const sel of styleKeys) {
    const r = doc.styles[sel];
    if (!r) continue;
    lines.push(`${sel} {`);
    const isSvgStyle = Boolean(r.svgShape && r.svgShape !== 'none');

    if (sel === 'body' || (!isSvgStyle && r.fontFamily !== body.fontFamily))
      lines.push(`  font-family: ${r.fontFamily};`);
    if (sel === 'body' || (!isSvgStyle && r.fontSize !== body.fontSize))
      lines.push(`  font-size: ${r.fontSize}px;`);
    if (sel === 'body' || (!isSvgStyle && r.letterSpacing !== body.letterSpacing))
      lines.push(`  letter-spacing: ${r.letterSpacing}px;`);
    if (sel === 'body' || (!isSvgStyle && r.color !== body.color))
      lines.push(`  color: ${r.color};`);
    if (sel === 'body' || (!isSvgStyle && r.karaokeColor !== body.karaokeColor))
      lines.push(`  karaoke-color: ${r.karaokeColor};`);
    if (sel === 'body' || (!isSvgStyle && r.outlineColor !== body.outlineColor))
      lines.push(`  outline-color: ${r.outlineColor};`);
    if (sel === 'body' || (!isSvgStyle && r.outlineWidth !== body.outlineWidth))
      lines.push(`  outline-width: ${r.outlineWidth};`);
    if (
      sel === 'body' ||
      (!isSvgStyle &&
        (r.shadowOffset[0] !== body.shadowOffset[0] ||
          r.shadowOffset[1] !== body.shadowOffset[1]))
    ) {
      lines.push(`  shadow-offset: ${r.shadowOffset[0]}px ${r.shadowOffset[1]}px;`);
    }
    if (sel === 'body' || (!isSvgStyle && r.shadowColor !== body.shadowColor))
      lines.push(`  shadow-color: ${r.shadowColor};`);

    if (isSvgStyle) {
      lines.push(`  shape: ${r.svgShape};`);
      if (r.svgViewBox) lines.push(`  view-box: ${r.svgViewBox};`);
      if (r.svgWidth !== undefined) lines.push(`  width: ${r.svgWidth}px;`);
      if (r.svgHeight !== undefined) lines.push(`  height: ${r.svgHeight}px;`);
      if (r.svgX !== undefined) lines.push(`  shape-x: ${r.svgX};`);
      if (r.svgY !== undefined) lines.push(`  shape-y: ${r.svgY};`);
      if (r.svgCx !== undefined) lines.push(`  cx: ${r.svgCx};`);
      if (r.svgCy !== undefined) lines.push(`  cy: ${r.svgCy};`);
      if (r.svgR !== undefined) lines.push(`  r: ${r.svgR};`);
      if (r.svgRx !== undefined) lines.push(`  rx: ${r.svgRx};`);
      if (r.svgRy !== undefined) lines.push(`  ry: ${r.svgRy};`);
      if (r.svgPoints) lines.push(`  points: ${r.svgPoints};`);
      if (r.svgPath) lines.push(`  d: ${r.svgPath};`);
      if (r.svgFill) lines.push(`  fill: ${r.svgFill};`);
      if (r.svgFillOpacity !== undefined)
        lines.push(`  fill-opacity: ${r.svgFillOpacity};`);
      if (r.svgStroke) lines.push(`  stroke: ${r.svgStroke};`);
      if (r.svgStrokeWidth !== undefined)
        lines.push(`  stroke-width: ${r.svgStrokeWidth};`);
      if (r.svgStrokeOpacity !== undefined)
        lines.push(`  stroke-opacity: ${r.svgStrokeOpacity};`);
      if (r.svgOpacity !== undefined) lines.push(`  opacity: ${r.svgOpacity};`);
      if (r.svgScale !== undefined) lines.push(`  scale: ${r.svgScale};`);
      if (r.x !== undefined) lines.push(`  left: ${Math.round(r.x * 100)}%;`);
      if (r.y !== undefined) lines.push(`  top: ${Math.round(r.y * 100)}%;`);
    }

    if (r.layer !== undefined) lines.push(`  layer: ${r.layer};`);

    if (sel === 'body' || r.effect !== body.effect)
      lines.push(`  effect: ${r.effect};`);
    if (sel === 'body' || r.effectIntensity !== body.effectIntensity)
      lines.push(`  effect-intensity: ${r.effectIntensity};`);
    if (sel === 'body' || r.effectSpeed !== body.effectSpeed)
      lines.push(`  effect-speed: ${r.effectSpeed};`);
    if (sel === 'body' || (!isSvgStyle && r.align !== body.align))
      lines.push(`  align: ${r.align};`);
    if (sel === 'body' || (!isSvgStyle && r.bottomMargin !== body.bottomMargin))
      lines.push(`  bottom-margin: ${r.bottomMargin}px;`);
    lines.push('}', '');
  }

  lines.push('</styles>', '');
  return lines.join('\n');
}
