// For coding agent: only update this parser to add feature and functionality, updating for corpus test purpose applied on -hardened file
import {
  isSafeFontSrcUrl,
  normalizeFontFamilyKey,
} from '../engine/dynamicFontLoader';
import {
  CUE_EFFECT_IDS,
  SCENE_EFFECT_IDS,
} from '../engine/effectPresetRegistry';
import {
  hasActive3DTransform,
  interpolateTransform3D,
  mergeTransform3D,
  parseCssTransform3D,
  parseCssTransformOrigin,
} from '../engine/transform3d';
import type {
  AnimationFillMode,
  AnimationPlayState,
  AnimationTimingFunction,
  BundledFontFamily,
  CssSubDocument,
  CueAnimationRef,
  CueWordFormat,
  EffectId,
  FontFaceRule,
  KaraokeSyllable,
  KeyframeStop,
  ParseDiagnostic,
  SceneCue,
  SceneEffectId,
  StyleRule,
  SubtitleCue,
  SvgCue,
  SvgShapeType,
  Transform3DState,
  VerticalAlign,
  WordFormatFlags,
  WritingMode,
} from '../types/subtitleModel';

function formatTransform3DCss(t: Transform3DState): string {
  const parts: string[] = [];
  if (t.perspectivePx !== undefined && t.perspectivePx > 0) {
    parts.push(`perspective(${Number(t.perspectivePx.toFixed(1))}px)`);
  }
  if (t.translateXPx || t.translateYPx || t.translateZPx) {
    const tx = Number((t.translateXPx ?? 0).toFixed(1));
    const ty = Number((t.translateYPx ?? 0).toFixed(1));
    const tz = Number((t.translateZPx ?? 0).toFixed(1));
    parts.push(`translate3d(${tx}px, ${ty}px, ${tz}px)`);
  }
  if (t.rotateXDeg) parts.push(`rotateX(${Number(t.rotateXDeg.toFixed(2))}deg)`);
  if (t.rotateYDeg) parts.push(`rotateY(${Number(t.rotateYDeg.toFixed(2))}deg)`);
  if (t.rotateZDeg) parts.push(`rotateZ(${Number(t.rotateZDeg.toFixed(2))}deg)`);
  if (
    (t.scaleX !== undefined && Math.abs(t.scaleX - 1) > 1e-4) ||
    (t.scaleY !== undefined && Math.abs(t.scaleY - 1) > 1e-4)
  ) {
    parts.push(
      `scale(${Number((t.scaleX ?? 1).toFixed(3))}, ${Number((t.scaleY ?? 1).toFixed(3))})`
    );
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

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

const VALID_FONTS = new Set<BundledFontFamily>([
  'DejaVuSans-Bold',
  'DejaVuSans',
  'DejaVuSerif-Bold',
  'JetBrainsMono-Bold',
]);

const VALID_EFFECTS = CUE_EFFECT_IDS;

const VALID_SVG_SHAPES = new Set<SvgShapeType>([
  'none',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'path',
]);

/**
 * Blanks out comments, keeping newlines. A comment that starts outside a cue may
 * wrap whole cues. One that starts inside a <span>/<svg> must also end inside it,
 * so a stray "/*" in dialogue can't swallow the cues that follow.
 */
function stripCommentsPreserveLines(source: string): string {
  const tokenRe = /\/\*|<\s*(\/?)\s*(?:span|svg)\b[^>]*>/gi;
  const closeRe = /<\s*\/\s*(?:span|svg)\b[^>]*>/gi;
  const parts: string[] = [];
  let copied = 0;
  let inCue = false;
  // Cached search results keep many stray "/*" from turning into rescans
  let nextEnd = 0;
  let nextClose = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(source)) !== null) {
    if (match[0] !== '/*') {
      inCue = match[1] !== '/';
      continue;
    }
    const start = match.index;
    if (nextEnd !== -1 && nextEnd < start + 2) nextEnd = source.indexOf('*/', start + 2);
    if (nextEnd !== -1 && inCue) {
      if (nextClose !== -1 && nextClose <= start) {
        closeRe.lastIndex = start;
        nextClose = closeRe.exec(source)?.index ?? -1;
      }
      if (nextClose !== -1 && nextClose < nextEnd) {
        tokenRe.lastIndex = start + 2;
        continue;
      }
    }
    if (nextEnd === -1) {
      tokenRe.lastIndex = start + 2;
      continue;
    }
    const end = nextEnd + 2;
    parts.push(source.slice(copied, start), source.slice(start, end).replace(/[^\n]/g, ' '));
    copied = end;
    tokenRe.lastIndex = end;
  }
  parts.push(source.slice(copied));
  return parts.join('');
}

// Newline positions of the text being parsed, so each line lookup is a binary search
let indexedText = '';
let newlineOffsets: number[] = [];

function lineNumberAt(text: string, index: number): number {
  if (text !== indexedText) {
    indexedText = text;
    newlineOffsets = [];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) {
      newlineOffsets.push(i);
    }
  }
  let lo = 0;
  let hi = newlineOffsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (newlineOffsets[mid] < index) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}

/** Own keys only: a class named "constructor" is not a style. */
function hasStyle(styles: Record<string, StyleRule>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(styles, key);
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
): { resolved: string; unknownClass: string | null; isVertical: boolean } {
  const raw = (rawClassAttr ?? '').trim();
  if (!raw) return { resolved: 'body', unknownClass: null, isVertical: false };

  const tokens = raw.split(/\s+/).filter(Boolean);
  const isVertical = tokens.some((t) => {
    const clean = t.startsWith('.') ? t.slice(1) : t;
    return clean.toLowerCase() === 'vertical';
  });

  // First prefer a non-Vertical style class if combined (e.g. class="hero Vertical")
  for (const tok of tokens) {
    const clean = tok.startsWith('.') ? tWithoutDot(tok) : tok;
    if (clean.toLowerCase() === 'vertical') continue;
    if (tok === 'body') return { resolved: 'body', unknownClass: null, isVertical };
    if (hasStyle(styles, tok)) return { resolved: tok, unknownClass: null, isVertical };
    if (!tok.startsWith('.') && hasStyle(styles, `.${tok}`)) {
      return { resolved: `.${tok}`, unknownClass: null, isVertical };
    }
    if (tok.startsWith('.') && hasStyle(styles, tok.slice(1))) {
      return { resolved: tok.slice(1), unknownClass: null, isVertical };
    }
  }

  // Next match an explicit .Vertical / .vertical rule if declared (case-insensitive)
  for (const tok of tokens) {
    const clean = tok.startsWith('.') ? tok.slice(1) : tok;
    if (clean.toLowerCase() !== 'vertical') continue;
    const matchKey = Object.keys(styles).find((k) => {
      const kClean = k.startsWith('.') ? k.slice(1) : k;
      return kClean.toLowerCase() === 'vertical';
    });
    if (matchKey) {
      return { resolved: matchKey, unknownClass: null, isVertical: true };
    }
    return { resolved: 'body', unknownClass: null, isVertical: true };
  }

  return {
    resolved: 'body',
    unknownClass: tokens[0] ?? raw,
    isVertical,
  };
}

function tWithoutDot(tok: string): string {
  return tok.startsWith('.') ? tok.slice(1) : tok;
}

interface RawCssBlock {
  selector: string;
  props: Array<{ key: string; val: string; line: number }>;
}

const VALID_TIMING_FNS = new Set<AnimationTimingFunction>([
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
]);

const VALID_FILL_MODES = new Set<AnimationFillMode>([
  'both',
  'forwards',
  'backwards',
  'none',
]);

const VALID_VERTICAL_ALIGNS = new Set<VerticalAlign>(['top', 'middle', 'bottom']);

const VALID_WRITING_MODES = new Set<WritingMode>(['horizontal-tb', 'vertical-rl']);

function findMatchingCloseBrace(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 123 /* '{' */) {
      depth++;
    } else if (ch === 125 /* '}' */) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseCssDeclarations(
  declText: string,
  declBaseOffset: number,
  fullText: string,
  diagnostics: ParseDiagnostic[]
): Array<{ key: string; val: string; line: number }> {
  const props: Array<{ key: string; val: string; line: number }> = [];
  const declLines = declText.split('\n');
  let relOffset = declBaseOffset;

  for (const rawLine of declLines) {
    const lineNum = lineNumberAt(fullText, relOffset);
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
  return props;
}

function parseCssDurationMs(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ms|s)$/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num) || num < 0) return null;
  return m[2] === 'ms' ? Math.round(num) : Math.round(num * 1000);
}

function parseSignedCssDurationMs(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(ms|s)$/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return null;
  return m[2] === 'ms' ? Math.round(num) : Math.round(num * 1000);
}

function parseCssBlurPx(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/blur\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*px\s*\)/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, num));
}

function parseSingleAnimationShorthand(
  part: string,
  lineNum: number,
  diagnostics: ParseDiagnostic[]
): CueAnimationRef | null {
  const tokens = part.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0].toLowerCase() === 'none') return null;

  let name: string | undefined;
  let durationMs: number | undefined;
  let delayMs: number | undefined;
  let timingFunction: AnimationTimingFunction | undefined;
  let fillMode: AnimationFillMode | undefined;
  let playState: AnimationPlayState | undefined;

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    const signedDur = parseSignedCssDurationMs(lower);
    if (signedDur !== null) {
      if (signedDur < 0) {
        delayMs = Math.max(-MAX_TIMELINE_MS, Math.min(MAX_TIMELINE_MS, signedDur));
      } else if (durationMs === undefined) {
        durationMs = Math.max(0, Math.min(MAX_TIMELINE_MS, signedDur));
      } else if (delayMs === undefined) {
        delayMs = Math.max(-MAX_TIMELINE_MS, Math.min(MAX_TIMELINE_MS, signedDur));
      }
      continue;
    }
    if (VALID_TIMING_FNS.has(lower as AnimationTimingFunction)) {
      timingFunction = lower as AnimationTimingFunction;
      continue;
    }
    if (VALID_FILL_MODES.has(lower as AnimationFillMode)) {
      fillMode = lower as AnimationFillMode;
      continue;
    }
    if (lower === 'running' || lower === 'paused') {
      playState = lower;
      continue;
    }
    if (!name && /^[A-Za-z_][\w-]*$/.test(tok)) {
      name = tok;
      continue;
    }
    if (/^\d+$/.test(tok) || lower === 'infinite' || lower === 'normal' || lower === 'alternate' || lower === 'reverse' || lower === 'alternate-reverse') {
      continue;
    }
    diagnostics.push({
      line: lineNum,
      message: `Unrecognized animation token "${tok}" ignored`,
      severity: 'info',
    });
  }

  if (!name) return null;
  return { name, durationMs, timingFunction, fillMode, delayMs, playState };
}

function applyAnimationShorthand(
  rule: StyleRule,
  val: string,
  lineNum: number,
  diagnostics: ParseDiagnostic[]
): void {
  const trimmed = val.trim();
  if (!trimmed) return;
  if (trimmed.toLowerCase() === 'none') {
    rule.animations = undefined;
    rule.animationName = undefined;
    rule.animationDurationMs = undefined;
    rule.animationDelayMs = undefined;
    rule.animationPlayState = undefined;
    return;
  }

  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  const parsed: CueAnimationRef[] = [];
  for (const part of parts) {
    const entry = parseSingleAnimationShorthand(part, lineNum, diagnostics);
    if (entry) parsed.push(entry);
  }

  if (parsed.length === 0) return;
  rule.animations = parsed;
  const first = parsed[0];
  rule.animationName = first.name;
  if (first.durationMs !== undefined) rule.animationDurationMs = first.durationMs;
  if (first.timingFunction !== undefined) rule.animationTimingFunction = first.timingFunction;
  if (first.fillMode !== undefined) rule.animationFillMode = first.fillMode;
  if (first.delayMs !== undefined) rule.animationDelayMs = first.delayMs;
  if (first.playState !== undefined) rule.animationPlayState = first.playState;
}

function parseKeyframeOffsetPct(rawSel: string): number | null {
  const lower = rawSel.trim().toLowerCase();
  if (lower === 'from') return 0;
  if (lower === 'to') return 100;
  const m = lower.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/);
  if (!m) return null;
  const pct = parseFloat(m[1]);
  if (!Number.isFinite(pct)) return null;
  return Math.max(0, Math.min(100, pct));
}

function parseKeyframesBody(
  kfBody: string,
  bodyBaseOffset: number,
  fullText: string,
  diagnostics: ParseDiagnostic[]
): KeyframeStop[] {
  const stopsByOffset = new Map<number, KeyframeStop>();
  let pos = 0;
  const len = kfBody.length;

  while (pos < len) {
    while (pos < len && /\s/.test(kfBody[pos])) pos++;
    if (pos >= len) break;

    const braceOpen = kfBody.indexOf('{', pos);
    if (braceOpen === -1) {
      const leftover = kfBody.slice(pos).trim();
      if (leftover) {
        diagnostics.push({
          line: lineNumberAt(fullText, bodyBaseOffset + pos),
          message: `Malformed @keyframes stop near "${leftover.slice(0, 32)}" (missing "{")`,
          severity: 'warning',
        });
      }
      break;
    }

    const rawSel = kfBody.slice(pos, braceOpen).trim();
    const braceClose = findMatchingCloseBrace(kfBody, braceOpen);
    if (braceClose === -1) {
      diagnostics.push({
        line: lineNumberAt(fullText, bodyBaseOffset + braceOpen),
        message: `Unclosed @keyframes stop "${rawSel}" (missing "}")`,
        severity: 'error',
      });
      break;
    }

    const declText = kfBody.slice(braceOpen + 1, braceClose);
    const props = parseCssDeclarations(
      declText,
      bodyBaseOffset + braceOpen + 1,
      fullText,
      diagnostics
    );

    const stopSelectors = rawSel
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sel of stopSelectors) {
      const pct = parseKeyframeOffsetPct(sel);
      if (pct === null) {
        diagnostics.push({
          line: lineNumberAt(fullText, bodyBaseOffset + pos),
          message: `Invalid @keyframes selector "${sel}". Expected "from", "to", or percentage.`,
          severity: 'warning',
        });
        continue;
      }

      const stop: KeyframeStop = stopsByOffset.get(pct) ?? { offsetPct: pct };
      for (const p of props) {
        if (p.key === 'left' || p.key === 'pos-x') {
          const xVal = parseNormalizedScreenPos(p.val, 1920, true);
          if (xVal !== null) stop.x = xVal;
        } else if (p.key === 'top' || p.key === 'pos-y') {
          const yVal = parseNormalizedScreenPos(p.val, 1080, true);
          if (yVal !== null) stop.y = yVal;
        } else if (p.key === 'opacity') {
          const op = parseFloat(p.val);
          if (Number.isFinite(op)) stop.opacity = Math.max(0, Math.min(1, op));
        } else if (p.key === 'filter') {
          const blurPx = parseCssBlurPx(p.val);
          if (blurPx !== null) stop.blurPx = blurPx;
        } else if (p.key === 'transform') {
          const warnings: string[] = [];
          const t3d = parseCssTransform3D(p.val, undefined, undefined, undefined, warnings);
          for (const message of warnings) {
            diagnostics.push({ line: p.line, message, severity: 'warning' });
          }
          if (t3d !== null) stop.transform3d = t3d;
        }
      }
      stopsByOffset.set(pct, stop);
    }

    pos = braceClose + 1;
  }

  return Array.from(stopsByOffset.values()).sort((a, b) => a.offsetPct - b.offsetPct);
}

function parseFontFaceProps(
  props: Array<{ key: string; val: string; line: number }>,
  headerLine: number,
  diagnostics: ParseDiagnostic[]
): FontFaceRule | null {
  let family = '';
  let srcUrl = '';
  let format: FontFaceRule['format'];
  let weight: string | undefined;
  let style: string | undefined;

  for (const p of props) {
    if (p.key === 'font-family') {
      family = stripOuterQuotes(p.val);
    } else if (p.key === 'src') {
      const urlMatch = p.val.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
      if (urlMatch) {
        srcUrl = urlMatch[2].trim();
      }
      const fmtMatch = p.val.match(/format\(\s*(['"]?)([^'")]+)\1\s*\)/i);
      if (fmtMatch) {
        const fmtLower = fmtMatch[2].trim().toLowerCase();
        if (
          fmtLower === 'truetype' ||
          fmtLower === 'opentype' ||
          fmtLower === 'woff' ||
          fmtLower === 'woff2'
        ) {
          format = fmtLower;
        }
      }
    } else if (p.key === 'font-weight') {
      weight = p.val.trim();
    } else if (p.key === 'font-style') {
      style = p.val.trim();
    }
  }

  if (!family) {
    diagnostics.push({
      line: headerLine,
      message: '@font-face rule is missing a font-family declaration',
      severity: 'warning',
    });
    return null;
  }
  if (!srcUrl) {
    diagnostics.push({
      line: headerLine,
      message: `@font-face "${family}" is missing a valid src: url(...) declaration`,
      severity: 'warning',
    });
    return null;
  }
  if (!isSafeFontSrcUrl(srcUrl)) {
    diagnostics.push({
      line: headerLine,
      message: `@font-face "${family}" uses an unsupported or unsafe src URL scheme`,
      severity: 'warning',
    });
    return null;
  }

  return { family, srcUrl, format, weight, style };
}

function parseCssBlocks(
  cssBody: string,
  baseOffset: number,
  fullText: string,
  diagnostics: ParseDiagnostic[],
  keyframesOut?: Record<string, KeyframeStop[]>,
  fontFacesOut?: FontFaceRule[]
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
    const braceClose = findMatchingCloseBrace(cssBody, braceOpen);
    if (braceClose === -1) {
      diagnostics.push({
        line: lineNumberAt(fullText, baseOffset + braceOpen),
        message: `Unclosed CSS rule block for "${rawSelector}" (missing "}")`,
        severity: 'error',
      });
      break;
    }

    const selectorLine = lineNumberAt(fullText, baseOffset + pos);
    if (/^@font-face$/i.test(rawSelector)) {
      const declText = cssBody.slice(braceOpen + 1, braceClose);
      const props = parseCssDeclarations(
        declText,
        baseOffset + braceOpen + 1,
        fullText,
        diagnostics
      );
      const ff = parseFontFaceProps(props, selectorLine, diagnostics);
      if (ff && fontFacesOut) {
        fontFacesOut.push(ff);
      }
      pos = braceClose + 1;
      continue;
    }

    const kfMatch = rawSelector.match(/^@keyframes\s+([A-Za-z_][\w-]*)$/i);
    if (kfMatch) {
      const kfName = kfMatch[1];
      const kfBody = cssBody.slice(braceOpen + 1, braceClose);
      const stops = parseKeyframesBody(
        kfBody,
        baseOffset + braceOpen + 1,
        fullText,
        diagnostics
      );
      if (keyframesOut && stops.length > 0) {
        keyframesOut[kfName] = stops;
      } else if (stops.length === 0) {
        diagnostics.push({
          line: selectorLine,
          message: `@keyframes "${kfName}" has no valid stops`,
          severity: 'warning',
        });
      }
      pos = braceClose + 1;
      continue;
    }

    if (!rawSelector || !/^[.#:\w-]+(?:\s*,\s*[.#:\w-]+)*$/.test(rawSelector)) {
      diagnostics.push({
        line: selectorLine,
        message: `Invalid CSS selector "${rawSelector}"`,
        severity: 'warning',
      });
    }

    const declText = cssBody.slice(braceOpen + 1, braceClose);
    const props = parseCssDeclarations(
      declText,
      baseOffset + braceOpen + 1,
      fullText,
      diagnostics
    );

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

export interface WordCharRange {
  /** 1-based word index within the cue's whitespace-delimited words */
  wordIndex: number;
  /** Inclusive codepoint index in Array.from(text) */
  startChar: number;
  /** Exclusive codepoint index in Array.from(text) */
  endChar: number;
  text: string;
}

/**
 * Splits cue text into whitespace-delimited 1-based word ranges using codepoint indices.
 */
export function getWordCharRanges(text: string): WordCharRange[] {
  const chars = Array.from(text);
  const ranges: WordCharRange[] = [];
  let i = 0;
  while (i < chars.length) {
    while (i < chars.length && /\s/.test(chars[i])) i++;
    if (i >= chars.length) break;
    const start = i;
    while (i < chars.length && !/\s/.test(chars[i])) i++;
    ranges.push({
      wordIndex: ranges.length + 1,
      startChar: start,
      endChar: i,
      text: chars.slice(start, i).join(''),
    });
  }
  return ranges;
}

export function getWordFormatMap(
  wordFormats?: CueWordFormat[]
): Map<number, WordFormatFlags> {
  const map = new Map<number, WordFormatFlags>();
  if (!wordFormats) return map;
  for (const wf of wordFormats) {
    if (!wf.bold && !wf.italic && !wf.underline && !wf.strikethrough) continue;
    map.set(wf.wordIndex, {
      bold: wf.bold || undefined,
      italic: wf.italic || undefined,
      underline: wf.underline || undefined,
      strikethrough: wf.strikethrough || undefined,
    });
  }
  return map;
}

export function formatWordFormatFlags(flags: WordFormatFlags): string {
  let out = '';
  if (flags.bold) out += 'b';
  if (flags.italic) out += 'i';
  if (flags.underline) out += 'u';
  if (flags.strikethrough) out += 's';
  return out;
}

export function formatWordFormats(wordFormats: CueWordFormat[]): string {
  return [...wordFormats]
    .filter((wf) => wf.wordIndex >= 1 && formatWordFormatFlags(wf).length > 0)
    .sort((a, b) => a.wordIndex - b.wordIndex)
    .map((wf) => `${wf.wordIndex}:${formatWordFormatFlags(wf)}`)
    .join(' ');
}

export function parseWordFormatTokens(
  tokens: string[],
  lineNum = 1,
  diagnostics?: ParseDiagnostic[]
): CueWordFormat[] {
  const byIndex = new Map<number, CueWordFormat>();

  for (const rawTok of tokens) {
    const tok = rawTok.trim();
    if (!tok) continue;
    const colonIdx = tok.indexOf(':');
    if (colonIdx === -1) {
      diagnostics?.push({
        line: lineNum,
        message: `Ignored malformed format token "${tok}" (expected "<wordIndex>:<bius>")`,
        severity: 'warning',
      });
      continue;
    }

    const idxStr = tok.slice(0, colonIdx).trim();
    const flagStr = tok.slice(colonIdx + 1).trim();
    if (!/^\d+$/.test(idxStr)) {
      diagnostics?.push({
        line: lineNum,
        message: `Ignored format token "${tok}" with invalid word index "${idxStr}"`,
        severity: 'warning',
      });
      continue;
    }

    const wordIndex = parseInt(idxStr, 10);
    if (!Number.isFinite(wordIndex) || wordIndex < 1) {
      diagnostics?.push({
        line: lineNum,
        message: `Ignored format token "${tok}" (word index must be >= 1)`,
        severity: 'warning',
      });
      continue;
    }

    if (!flagStr) {
      diagnostics?.push({
        line: lineNum,
        message: `Ignored format token "${tok}" with empty formatting flags`,
        severity: 'warning',
      });
      continue;
    }

    const existing: CueWordFormat = byIndex.get(wordIndex) ?? { wordIndex };
    let appliedAny = false;
    const unknownFlags: string[] = [];

    for (const ch of flagStr.toLowerCase()) {
      if (ch === 'b') {
        existing.bold = true;
        appliedAny = true;
      } else if (ch === 'i') {
        existing.italic = true;
        appliedAny = true;
      } else if (ch === 'u') {
        existing.underline = true;
        appliedAny = true;
      } else if (ch === 's') {
        existing.strikethrough = true;
        appliedAny = true;
      } else if (!unknownFlags.includes(ch)) {
        unknownFlags.push(ch);
      }
    }

    if (unknownFlags.length > 0) {
      diagnostics?.push({
        line: lineNum,
        message: `Ignored unsupported format flag(s) "${unknownFlags.join('')}" on word ${wordIndex} (expected b, i, u, s)`,
        severity: 'warning',
      });
    }

    if (appliedAny) {
      byIndex.set(wordIndex, existing);
    }
  }

  return Array.from(byIndex.values()).sort((a, b) => a.wordIndex - b.wordIndex);
}

export type CuePropertyMatch =
  | { kind: 'time'; exact: true }
  | { kind: 'ruby'; exact: true }
  | { kind: 'format'; exact: true }
  | { kind: 'syllable' | 'syllabletime'; exact: boolean };

export function classifyCuePropertyKey(rawKey: string): CuePropertyMatch | null {
  const trimmed = rawKey.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(trimmed)) return null;
  const norm = trimmed.toLowerCase().replace(/[-_]+/g, '');
  if (norm === 'time') return { kind: 'time', exact: true };
  if (norm === 'ruby') return { kind: 'ruby', exact: true };
  if (norm === 'format') return { kind: 'format', exact: true };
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

export interface ParseCsSubOptions {
  knownFonts?: Iterable<string>;
}

export function parseCsSubSource(
  source: string,
  options?: ParseCsSubOptions
): CssSubDocument {
  const diagnostics: ParseDiagnostic[] = [];
  const styles: Record<string, StyleRule> = {
    body: { ...DEFAULT_BODY_STYLE },
  };
  const cues: SubtitleCue[] = [];
  const svgCues: SvgCue[] = [];
  const sceneCues: SceneCue[] = [];

  if (!source) {
    return { styles, cues, svgCues, sceneCues, diagnostics };
  }

  // Always decode as UTF-8 and silently strip a leading UTF-8 BOM if present
  const bomStripped = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  if (!bomStripped.trim()) {
    return { styles, cues, svgCues, sceneCues, diagnostics };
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
    rubyTokens: string[] | null;
    formatTokens: Array<{ token: string; line: number }> | null;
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

  interface RawSceneRecord {
    id: string;
    classAttr?: string;
    startMs: number;
    endMs: number;
    headerLine: number;
  }

  const rawCues: RawCueRecord[] = [];
  // Shared by <span>, <svg>, and <scene> cues
  const usedIds = new Set<string>();
  const claimId = (wanted: string, ordinal: number): string => {
    let id = wanted;
    for (let n = ordinal; usedIds.has(id); n++) id = `${wanted}-${n}`;
    usedIds.add(id);
    return id;
  };
  const rawSvgs: RawSvgRecord[] = [];
  const rawScenes: RawSceneRecord[] = [];
  const rawCssBlocks: RawCssBlock[] = [];
  const keyframes: Record<string, KeyframeStop[]> = {};
  const fontFaces: FontFaceRule[] = [];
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
          ...parseCssBlocks(rest, topTagRe.lastIndex, cleaned, diagnostics, keyframes, fontFaces)
        );
        cursor = cleaned.length;
        break;
      }

      const cssContent = rest.slice(0, closeMatch.index);
      rawCssBlocks.push(
        ...parseCssBlocks(cssContent, topTagRe.lastIndex, cleaned, diagnostics, keyframes, fontFaces)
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

      const bodyTagRe = /<\s*(\/?)\s*(span|svg|scene)\b([^>]*)>/gi;
      let bPos = 0;

      while (bPos < bodyContent.length) {
        bodyTagRe.lastIndex = bPos;
        const sMatch = bodyTagRe.exec(bodyContent);
        if (!sMatch) {
          const stray = bodyContent.slice(bPos).trim();
          if (stray) {
            diagnostics.push({
              line: lineNumberAt(cleaned, bodyBaseOffset + bPos),
              message: `Unexpected text inside <body> outside <span>/<svg>/<scene>: "${stray.slice(0, 40)}"`,
              severity: 'warning',
            });
          }
          break;
        }

        const preText = bodyContent.slice(bPos, sMatch.index).trim();
        if (preText) {
          diagnostics.push({
            line: lineNumberAt(cleaned, bodyBaseOffset + bPos),
            message: `Unexpected text inside <body> outside <span>/<svg>/<scene>: "${preText.slice(0, 40)}"`,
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
            : elTag === 'svg'
              ? /<\s*(\/?)\s*svg\b[^>]*>/gi
              : /<\s*(\/?)\s*scene\b[^>]*>/gi;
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
          const svgId = claimId(explicitId || fallbackId, rawSvgs.length + 1);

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

        if (elTag === 'scene') {
          let timeStr: string | null = null;
          let timeLine = elLine;

          for (let lIdx = 0; lIdx < innerLines.length; lIdx++) {
            const trimmedLine = innerLines[lIdx].trim();
            if (!trimmedLine) continue;
            const propMatch = trimmedLine.match(/^time\s*=\s*(.+)$/i);
            if (propMatch) {
              timeStr = propMatch[1].trim();
              timeLine = elLine + lIdx;
            }
          }

          let startMs = 0;
          let endMs = 3000;
          if (timeStr !== null) {
            const parsedTime = parseTimeValue(timeStr, timeLine, diagnostics);
            startMs = parsedTime.startMs;
            endMs = parsedTime.endMs;
          } else {
            diagnostics.push({
              line: elLine,
              message: 'Canvas <scene> cue is missing a "time = ..." declaration',
              severity: 'warning',
            });
          }

          const fallbackId = `scene#${String(rawScenes.length + 1).padStart(3, '0')}`;
          const explicitId = attrs.id?.trim();
          const sceneId = claimId(explicitId || fallbackId, rawScenes.length + 1);

          rawScenes.push({
            id: sceneId,
            classAttr: attrs.class,
            startMs,
            endMs,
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
        let rubyTokens: string[] | null = null;
        let formatTokens: Array<{ token: string; line: number }> | null = null;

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
            } else if (propMatch.kind === 'ruby') {
              const tokens = pVal ? pVal.split(/\s+/).filter(Boolean) : [];
              if (tokens.length > 0) {
                rubyTokens = tokens;
              }
            } else if (propMatch.kind === 'format') {
              const tokens = pVal ? pVal.split(/\s+/).filter(Boolean) : [];
              if (tokens.length > 0) {
                if (!formatTokens) formatTokens = [];
                for (const token of tokens) {
                  formatTokens.push({ token, line: elLine + lIdx });
                }
              }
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
        const cueId = claimId(explicitId || fallbackId, rawCues.length + 1);

        rawCues.push({
          id: cueId,
          classAttr: attrs.class,
          rawText,
          startMs,
          endMs,
          sylCounts,
          sylTimesSec,
          rubyTokens,
          formatTokens,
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

  const knownFontMap = new Map<string, string>();
  for (const bf of VALID_FONTS) {
    knownFontMap.set(normalizeFontFamilyKey(bf), bf);
  }
  for (const ff of fontFaces) {
    knownFontMap.set(normalizeFontFamilyKey(ff.family), ff.family);
  }
  if (options?.knownFonts) {
    for (const kf of options.knownFonts) {
      const cleanedName = kf.trim();
      if (cleanedName) {
        knownFontMap.set(normalizeFontFamilyKey(cleanedName), cleanedName);
      }
    }
  }

  for (const blk of rawCssBlocks) {
    if (blk.selector === 'body') {
      const bodyRule: StyleRule = { ...DEFAULT_BODY_STYLE };
      for (const p of blk.props) {
        applyStyleProp(bodyRule, p.key, p.val, p.line, diagnostics, knownFontMap);
      }
      styles.body = bodyRule;
    }
  }

  for (const blk of rawCssBlocks) {
    if (blk.selector === 'body') continue;
    const existing = hasStyle(styles, blk.selector) ? styles[blk.selector] : undefined;
    const rule: StyleRule = existing
      ? { ...existing }
      : { ...styles.body, selector: blk.selector };
    for (const p of blk.props) {
      applyStyleProp(rule, p.key, p.val, p.line, diagnostics, knownFontMap);
    }
    styles[blk.selector] = rule;
  }

  for (const rc of rawCues) {
    const { resolved, unknownClass, isVertical } = resolveStyleSelector(rc.classAttr, styles);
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

    if (rc.rubyTokens && rc.rubyTokens.length > 0) {
      for (let rIdx = 0; rIdx < syllables.length && rIdx < rc.rubyTokens.length; rIdx++) {
        const tok = rc.rubyTokens[rIdx];
        if (tok && tok !== '_') {
          syllables[rIdx].ruby = tok;
        }
      }
    }

    let wordFormats: CueWordFormat[] | undefined;
    if (rc.formatTokens && rc.formatTokens.length > 0) {
      const merged = new Map<number, CueWordFormat>();
      const wordCount = getWordCharRanges(rc.rawText).length;
      for (const entry of rc.formatTokens) {
        const parsedEntries = parseWordFormatTokens([entry.token], entry.line, diagnostics);
        for (const pe of parsedEntries) {
          if (pe.wordIndex > wordCount) {
            diagnostics.push({
              line: entry.line,
              message: `Format target word ${pe.wordIndex} exceeds cue word count (${wordCount}); ignored`,
              severity: 'warning',
            });
            continue;
          }
          const existing: CueWordFormat = merged.get(pe.wordIndex) ?? { wordIndex: pe.wordIndex };
          if (pe.bold) existing.bold = true;
          if (pe.italic) existing.italic = true;
          if (pe.underline) existing.underline = true;
          if (pe.strikethrough) existing.strikethrough = true;
          merged.set(pe.wordIndex, existing);
        }
      }
      if (merged.size > 0) {
        wordFormats = Array.from(merged.values()).sort((a, b) => a.wordIndex - b.wordIndex);
      }
    }

    const styleWritingMode = styles[resolved]?.writingMode;
    const writingMode: WritingMode | undefined =
      isVertical ? 'vertical-rl' : styleWritingMode;

    cues.push({
      id: rc.id,
      startMs: rc.startMs,
      endMs: rc.endMs,
      selector: resolved,
      rawText: rc.rawText,
      syllables,
      writingMode,
      wordFormats,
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

  for (const rsc of rawScenes) {
    const { resolved, unknownClass } = resolveStyleSelector(rsc.classAttr, styles);
    if (unknownClass) {
      diagnostics.push({
        line: rsc.headerLine,
        message: `Unknown CSS selector "${unknownClass}" on <scene>, falling back to body`,
        severity: 'warning',
      });
    }

    sceneCues.push({
      id: rsc.id,
      startMs: rsc.startMs,
      endMs: rsc.endMs,
      selector: resolved,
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

  // Release the line index
  indexedText = '';
  newlineOffsets = [];

  return {
    styles,
    cues,
    svgCues,
    sceneCues: sceneCues.length > 0 ? sceneCues : undefined,
    keyframes,
    fontFaces: fontFaces.length > 0 ? fontFaces : undefined,
    diagnostics,
  };
}

function applyTimingEasing(t: number, fn: AnimationTimingFunction): number {
  const x = Math.max(0, Math.min(1, t));
  if (fn === 'ease-in') return x * x;
  if (fn === 'ease-out') return 1 - (1 - x) * (1 - x);
  if (fn === 'ease-in-out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  if (fn === 'ease') return x * x * (3 - 2 * x);
  return x;
}

/**
 * Evaluates a cue's composited animated state (normalized x/y, opacity, blurPx)
 * from all assigned CSS @keyframes tracks at `timeMs`, falling back to static
 * style.opacity and style.filterBlurPx when a property is not animated.
 */
export function evaluateKeyframePosition(
  timeMs: number,
  startMs: number,
  endMs: number,
  style: StyleRule | undefined,
  keyframes: Record<string, KeyframeStop[]> | undefined
): { x?: number; y?: number; opacity?: number; blurPx?: number; transform3d?: Transform3DState } | null {
  if (!style) return null;

  const animList: CueAnimationRef[] =
    style.animations && style.animations.length > 0
      ? style.animations
      : style.animationName
        ? [
            {
              name: style.animationName,
              durationMs: style.animationDurationMs,
              timingFunction: style.animationTimingFunction,
              fillMode: style.animationFillMode,
              delayMs: style.animationDelayMs,
              playState: style.animationPlayState,
            },
          ]
        : [];

  let outX: number | undefined;
  let outY: number | undefined;
  let outOpacity: number | undefined = style.opacity;
  let outBlurPx: number | undefined = style.filterBlurPx;
  let outTransform: Transform3DState | undefined = style.transform3d;
  let evaluatedAny = false;

  if (keyframes && animList.length > 0) {
    const cueDurFallback = Math.max(1, endMs - startMs);

    for (const anim of animList) {
      const stops = keyframes[anim.name];
      if (!stops || stops.length === 0) continue;

      const fillMode = anim.fillMode ?? style.animationFillMode ?? 'both';
      const timingFn = anim.timingFunction ?? style.animationTimingFunction ?? 'linear';
      const durMs =
        anim.durationMs !== undefined && anim.durationMs > 0
          ? anim.durationMs
          : style.animationDurationMs !== undefined && style.animationDurationMs > 0
            ? style.animationDurationMs
            : cueDurFallback;
      const rawPct = ((timeMs - startMs) / durMs) * 100;

      const hasXTrack = stops.some((s) => s.x !== undefined);
      const hasYTrack = stops.some((s) => s.y !== undefined);
      const hasOpacityTrack = stops.some((s) => s.opacity !== undefined);
      const hasBlurTrack = stops.some((s) => s.blurPx !== undefined);
      const hasTransformTrack = stops.some((s) => s.transform3d !== undefined);

      const first = stops[0];
      const last = stops[stops.length - 1];

      let stopX: number | undefined;
      let stopY: number | undefined;
      let stopOp: number | undefined;
      let stopBlur: number | undefined;
      let stopTransform: Transform3DState | undefined;

      if (rawPct <= first.offsetPct) {
        if (fillMode !== 'both' && fillMode !== 'backwards') continue;
        if (hasXTrack) stopX = first.x ?? style.x;
        if (hasYTrack) stopY = first.y ?? style.y;
        if (hasOpacityTrack) stopOp = first.opacity ?? 1;
        if (hasBlurTrack) stopBlur = first.blurPx ?? style.filterBlurPx ?? 0;
        if (hasTransformTrack) stopTransform = first.transform3d ?? style.transform3d;
      } else if (rawPct >= last.offsetPct) {
        if (fillMode !== 'both' && fillMode !== 'forwards') continue;
        if (hasXTrack) stopX = last.x ?? style.x;
        if (hasYTrack) stopY = last.y ?? style.y;
        if (hasOpacityTrack) stopOp = last.opacity ?? 1;
        if (hasBlurTrack) stopBlur = last.blurPx ?? style.filterBlurPx ?? 0;
        if (hasTransformTrack) stopTransform = last.transform3d ?? style.transform3d;
      } else {
        let s0 = first;
        let s1 = last;
        for (let i = 0; i < stops.length - 1; i++) {
          if (rawPct >= stops[i].offsetPct && rawPct <= stops[i + 1].offsetPct) {
            s0 = stops[i];
            s1 = stops[i + 1];
            break;
          }
        }
        const span = s1.offsetPct - s0.offsetPct;
        const linearT = span > 1e-6 ? (rawPct - s0.offsetPct) / span : 1;
        const easedT = applyTimingEasing(linearT, timingFn);

        if (hasXTrack) {
          const x0 = s0.x ?? style.x ?? 0.5;
          const x1 = s1.x ?? x0;
          stopX = x0 + (x1 - x0) * easedT;
        }
        if (hasYTrack) {
          const y0 = s0.y ?? style.y ?? 0.5;
          const y1 = s1.y ?? y0;
          stopY = y0 + (y1 - y0) * easedT;
        }
        if (hasOpacityTrack) {
          const o0 = s0.opacity ?? 1;
          const o1 = s1.opacity ?? o0;
          stopOp = Math.max(0, Math.min(1, o0 + (o1 - o0) * easedT));
        }
        if (hasBlurTrack) {
          const b0 = s0.blurPx ?? style.filterBlurPx ?? 0;
          const b1 = s1.blurPx ?? b0;
          stopBlur = Math.max(0, b0 + (b1 - b0) * easedT);
        }
        if (hasTransformTrack) {
          stopTransform = interpolateTransform3D(
            s0.transform3d ?? style.transform3d,
            s1.transform3d ?? s0.transform3d ?? style.transform3d,
            easedT
          );
        }
      }

      evaluatedAny = true;
      if (stopX !== undefined) outX = stopX;
      if (stopY !== undefined) outY = stopY;
      if (stopOp !== undefined) {
        outOpacity = outOpacity !== undefined ? outOpacity * stopOp : stopOp;
      }
      if (stopBlur !== undefined) outBlurPx = stopBlur;
      if (stopTransform !== undefined) {
        outTransform = outTransform
          ? mergeTransform3D(outTransform, stopTransform)
          : stopTransform;
      }
    }
  }

  if (
    !evaluatedAny &&
    outOpacity === undefined &&
    outBlurPx === undefined &&
    outTransform === undefined
  ) {
    return null;
  }

  return {
    x: outX,
    y: outY,
    opacity: outOpacity,
    blurPx: outBlurPx,
    transform3d: outTransform,
  };
}

export const evaluateKeyframeState = evaluateKeyframePosition;

function parseNormalizedScreenPos(
  val: string,
  axisSize: number,
  allowOffscreen = false
): number | null {
  const clean = val.trim();
  const n = parseFloat(clean);
  if (!Number.isFinite(n)) return null;
  const minBound = allowOffscreen ? -1.0 : 0.02;
  const maxBound = allowOffscreen ? 2.0 : 0.98;
  if (clean.endsWith('%')) {
    return Math.max(minBound, Math.min(maxBound, n / 100));
  }
  if (Math.abs(n) > 1.5) {
    return Math.max(minBound, Math.min(maxBound, n / axisSize));
  }
  return Math.max(minBound, Math.min(maxBound, n));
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
  diagnostics: ParseDiagnostic[],
  knownFontMap?: Map<string, string>
): void {
  switch (key) {
    case 'font-family': {
      const clean = val.replace(/['"]/g, '').trim();
      const normalized = normalizeFontFamilyKey(clean);
      const matched = knownFontMap?.get(normalized);
      if (matched) {
        rule.fontFamily = matched;
      } else if (VALID_FONTS.has(clean as BundledFontFamily)) {
        rule.fontFamily = clean;
      } else {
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
    case 'scene-effect': {
      const eff = val.trim().toLowerCase() as SceneEffectId;
      if (SCENE_EFFECT_IDS.has(eff)) {
        rule.sceneEffect = eff;
      } else {
        rule.sceneEffect = 'none';
        diagnostics.push({
          line: lineNum,
          message: `Unsupported scene-effect "${val}", using "none"`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'scene-intensity': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.sceneIntensity = Math.max(0, Math.min(3, n));
      break;
    }
    case 'scene-speed': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.sceneSpeed = Math.max(0.1, Math.min(4, n));
      break;
    }
    case 'align':
      if (val === 'left' || val === 'center' || val === 'right') rule.align = val;
      break;
    case 'vertical-align': {
      const lower = val.trim().toLowerCase() as VerticalAlign;
      if (VALID_VERTICAL_ALIGNS.has(lower)) rule.verticalAlign = lower;
      break;
    }
    case 'writing-mode': {
      const lower = stripOuterQuotes(val).trim().toLowerCase() as WritingMode;
      if (VALID_WRITING_MODES.has(lower)) {
        rule.writingMode = lower;
      } else {
        rule.writingMode = 'horizontal-tb';
        diagnostics.push({
          line: lineNum,
          message: `Unsupported writing-mode "${val}", falling back to "horizontal-tb"`,
          severity: 'warning',
        });
      }
      break;
    }
    case 'animation':
      applyAnimationShorthand(rule, val, lineNum, diagnostics);
      break;
    case 'animation-name': {
      const clean = stripOuterQuotes(val).trim();
      if (clean && clean.toLowerCase() !== 'none') rule.animationName = clean;
      else rule.animationName = undefined;
      break;
    }
    case 'animation-duration': {
      const dur = parseCssDurationMs(val);
      if (dur !== null) rule.animationDurationMs = Math.max(0, Math.min(MAX_TIMELINE_MS, dur));
      break;
    }
    case 'animation-timing-function': {
      const lower = val.trim().toLowerCase() as AnimationTimingFunction;
      if (VALID_TIMING_FNS.has(lower)) rule.animationTimingFunction = lower;
      break;
    }
    case 'animation-fill-mode': {
      const lower = val.trim().toLowerCase() as AnimationFillMode;
      if (VALID_FILL_MODES.has(lower)) rule.animationFillMode = lower;
      break;
    }
    case 'animation-delay': {
      const delay = parseSignedCssDurationMs(val);
      if (delay !== null) {
        const clamped = Math.max(-MAX_TIMELINE_MS, Math.min(MAX_TIMELINE_MS, delay));
        rule.animationDelayMs = clamped;
        if (rule.animations) {
          rule.animations = rule.animations.map((a) => ({ ...a, delayMs: clamped }));
        }
      }
      break;
    }
    case 'animation-play-state': {
      const lower = val.trim().toLowerCase();
      if (lower === 'running' || lower === 'paused') {
        rule.animationPlayState = lower;
        if (rule.animations) {
          rule.animations = rule.animations.map((a) => ({ ...a, playState: lower }));
        }
      }
      break;
    }
    case 'filter': {
      const blurPx = parseCssBlurPx(val);
      if (blurPx !== null) {
        rule.filterBlurPx = blurPx;
      }
      break;
    }
    case 'transform': {
      const warnings: string[] = [];
      const t3d = parseCssTransform3D(val, 1920, 1080, rule.fontSize, warnings);
      for (const message of warnings) {
        diagnostics.push({ line: lineNum, message, severity: 'warning' });
      }
      if (t3d !== null) {
        rule.transform3d = t3d;
      }
      break;
    }
    case 'transform-origin': {
      const origin = parseCssTransformOrigin(val);
      if (origin !== null) {
        rule.transformOrigin = origin;
      }
      break;
    }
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
      const pos = parseNormalizedScreenPos(val, 1920, true);
      if (pos !== null) rule.x = pos;
      break;
    }
    case 'top':
    case 'pos-y': {
      const pos = parseNormalizedScreenPos(val, 1080, true);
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
      if (Number.isFinite(n)) {
        const clamped = Math.max(0, Math.min(1, n));
        rule.svgOpacity = clamped;
        rule.opacity = clamped;
      }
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
    | { kind: 'svg'; startMs: number; svg: SvgCue }
    | { kind: 'scene'; startMs: number; scene: SceneCue };

  const items: TimelineItem[] = [
    ...doc.cues.map((cue) => ({ kind: 'span' as const, startMs: cue.startMs, cue })),
    ...(doc.svgCues ?? []).map((svg) => ({ kind: 'svg' as const, startMs: svg.startMs, svg })),
    ...(doc.sceneCues ?? []).map((scene) => ({
      kind: 'scene' as const,
      startMs: scene.startMs,
      scene,
    })),
  ].sort((a, b) => a.startMs - b.startMs);

  for (const item of items) {
    if (item.kind === 'span') {
      const cue = item.cue;
      const baseClassName = cue.selector.startsWith('.')
        ? cue.selector.slice(1)
        : cue.selector || 'body';
      const hasVerticalToken = baseClassName
        .split(/\s+/)
        .some((tok) => tok.toLowerCase() === 'vertical');
      const styleIsVertical = doc.styles[cue.selector]?.writingMode === 'vertical-rl';
      const className =
        cue.writingMode === 'vertical-rl' && !hasVerticalToken && !styleIsVertical
          ? baseClassName === 'body'
            ? 'Vertical'
            : `${baseClassName} Vertical`
          : baseClassName;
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
      if (cue.syllables.some((s) => s.ruby && s.ruby.trim().length > 0)) {
        const rubyList = cue.syllables
          .map((s) => (s.ruby && s.ruby.trim().length > 0 ? s.ruby.trim() : '_'))
          .join(' ');
        lines.push(`    ruby = ${rubyList}`);
      }
      if (cue.wordFormats && cue.wordFormats.length > 0) {
        const fmtLine = formatWordFormats(cue.wordFormats);
        if (fmtLine) {
          lines.push(`    format = ${fmtLine}`);
        }
      }
      lines.push('  </span>', '');
    } else if (item.kind === 'svg') {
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
    } else {
      const sc = item.scene;
      const className = sc.selector.startsWith('.')
        ? sc.selector.slice(1)
        : sc.selector || 'body';
      const durSec = Math.max(0.1, (sc.endMs - sc.startMs) / 1000).toFixed(3);
      lines.push(`  <scene id="${sc.id}" class="${className}">`);
      lines.push(`    time = ${formatTimestampMs(sc.startMs)}, ${durSec}`);
      lines.push('  </scene>', '');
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
      else if (r.opacity !== undefined) lines.push(`  opacity: ${r.opacity};`);
      if (r.svgScale !== undefined) lines.push(`  scale: ${r.svgScale};`);
      if (r.x !== undefined) lines.push(`  left: ${Number((r.x * 100).toFixed(2))}%;`);
      if (r.y !== undefined) lines.push(`  top: ${Number((r.y * 100).toFixed(2))}%;`);
    } else {
      if (r.x !== undefined) lines.push(`  left: ${Number((r.x * 100).toFixed(2))}%;`);
      if (r.y !== undefined) lines.push(`  top: ${Number((r.y * 100).toFixed(2))}%;`);
      if (r.verticalAlign) lines.push(`  vertical-align: ${r.verticalAlign};`);
      if (r.writingMode === 'vertical-rl') lines.push(`  writing-mode: vertical-rl;`);
      if (r.opacity !== undefined) lines.push(`  opacity: ${r.opacity};`);
    }

    if (r.filterBlurPx !== undefined && r.filterBlurPx > 0) {
      lines.push(`  filter: blur(${Number(r.filterBlurPx.toFixed(3))}px);`);
    }
    if (r.transform3d && hasActive3DTransform(r.transform3d)) {
      lines.push(`  transform: ${formatTransform3DCss(r.transform3d)};`);
    }
    if (r.transformOrigin) {
      lines.push(
        `  transform-origin: ${Number((r.transformOrigin[0] * 100).toFixed(1))}% ${Number((r.transformOrigin[1] * 100).toFixed(1))}%;`
      );
    }

    if (r.animations && r.animations.length > 0) {
      const animListStr = r.animations
        .map((a) => {
          const durMs = a.durationMs ?? r.animationDurationMs;
          const durPart =
            durMs !== undefined ? ` ${Number((durMs / 1000).toFixed(3))}s` : '';
          const fnPart = ` ${a.timingFunction ?? r.animationTimingFunction ?? 'linear'}`;
          const fillPart = ` ${a.fillMode ?? r.animationFillMode ?? 'both'}`;
          return `${a.name}${durPart}${fnPart}${fillPart}`;
        })
        .join(', ');
      lines.push(`  animation: ${animListStr};`);
    } else if (r.animationName) {
      const durPart =
        r.animationDurationMs !== undefined
          ? ` ${Number((r.animationDurationMs / 1000).toFixed(3))}s`
          : '';
      const fnPart = ` ${r.animationTimingFunction ?? 'linear'}`;
      const fillPart = ` ${r.animationFillMode ?? 'both'}`;
      lines.push(`  animation: ${r.animationName}${durPart}${fnPart}${fillPart};`);
    }
    if (r.animationDelayMs !== undefined) {
      lines.push(`  animation-delay: ${r.animationDelayMs}ms;`);
    }
    if (r.animationPlayState !== undefined) {
      lines.push(`  animation-play-state: ${r.animationPlayState};`);
    }

    if (r.layer !== undefined) lines.push(`  layer: ${r.layer};`);

    if (sel === 'body' || r.effect !== body.effect)
      lines.push(`  effect: ${r.effect};`);
    if (sel === 'body' || r.effectIntensity !== body.effectIntensity)
      lines.push(`  effect-intensity: ${r.effectIntensity};`);
    if (sel === 'body' || r.effectSpeed !== body.effectSpeed)
      lines.push(`  effect-speed: ${r.effectSpeed};`);
    if (r.sceneEffect && r.sceneEffect !== 'none') {
      lines.push(`  scene-effect: ${r.sceneEffect};`);
      if (r.sceneIntensity !== undefined && r.sceneIntensity !== 1)
        lines.push(`  scene-intensity: ${r.sceneIntensity};`);
      if (r.sceneSpeed !== undefined && r.sceneSpeed !== 1)
        lines.push(`  scene-speed: ${r.sceneSpeed};`);
    }
    if (sel === 'body' || (!isSvgStyle && r.align !== body.align))
      lines.push(`  align: ${r.align};`);
    if (sel === 'body' || (!isSvgStyle && r.bottomMargin !== body.bottomMargin))
      lines.push(`  bottom-margin: ${r.bottomMargin}px;`);
    lines.push('}', '');
  }

  if (doc.keyframes) {
    for (const [kfName, stops] of Object.entries(doc.keyframes)) {
      if (!stops || stops.length === 0) continue;
      lines.push(`@keyframes ${kfName} {`);
      for (const stop of stops) {
        const pctLabel = `${Number(stop.offsetPct.toFixed(2))}%`;
        const decls: string[] = [];
        if (stop.x !== undefined) decls.push(`left: ${Number((stop.x * 100).toFixed(2))}%;`);
        if (stop.y !== undefined) decls.push(`top: ${Number((stop.y * 100).toFixed(2))}%;`);
        if (stop.opacity !== undefined) decls.push(`opacity: ${Number(stop.opacity.toFixed(2))};`);
        if (stop.blurPx !== undefined) decls.push(`filter: blur(${Number(stop.blurPx.toFixed(3))}px);`);
        if (stop.transform3d) decls.push(`transform: ${formatTransform3DCss(stop.transform3d)};`);
        lines.push(`  ${pctLabel} { ${decls.join(' ')} }`);
      }
      lines.push('}', '');
    }
  }

  if (doc.fontFaces && doc.fontFaces.length > 0) {
    for (const ff of doc.fontFaces) {
      lines.push('@font-face {');
      lines.push(`  font-family: "${ff.family}";`);
      const fmtPart = ff.format ? ` format("${ff.format}")` : '';
      lines.push(`  src: url("${ff.srcUrl}")${fmtPart};`);
      if (ff.weight) lines.push(`  font-weight: ${ff.weight};`);
      if (ff.style) lines.push(`  font-style: ${ff.style};`);
      lines.push('}', '');
    }
  }

  lines.push('</styles>', '');
  return lines.join('\n');
}
