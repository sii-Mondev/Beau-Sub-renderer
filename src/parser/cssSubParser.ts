import type {
  CssSubDocument,
  EffectId,
  KaraokeSyllable,
  ParseDiagnostic,
  StyleRule,
  SubtitleCue,
} from '../types/subtitle';

export const DEFAULT_BASE_STYLE: StyleRule = {
  selector: 'base',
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

export const DEFAULT_CSSSUB_SOURCE = `/* csSub CSS-like Subtitle & Karaoke Format (.csssub) */

@style base {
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

@style .chorus {
  font-size: 70px;
  karaoke-color: #D9381E;
  effect: kinetic-wave;
  effect-intensity: 1.15;
  effect-speed: 1.25;
}

@style .elastic {
  font-family: DejaVuSerif-Bold;
  font-size: 68px;
  karaoke-color: #3B82F6;
  effect: elastic-pop;
  effect-intensity: 1.05;
  effect-speed: 1.0;
}

@style .chromatic {
  font-family: JetBrainsMono-Bold;
  font-size: 56px;
  karaoke-color: #F59E0B;
  effect: chromatic-split;
  effect-intensity: 1.1;
  effect-speed: 1.2;
}

@style .bauhaus {
  font-size: 66px;
  karaoke-color: #D9381E;
  effect: bauhaus-slide;
  effect-intensity: 1.0;
  effect-speed: 1.0;
}

@cue 00:00.300 -> 00:03.900 .bauhaus {
  [0.10->0.65]Form [0.65->1.25]fol[1.25->1.85]lows [1.85->2.55]func[2.55->3.30]tion
}

@cue 00:04.100 -> 00:08.100 .chorus {
  [0.10->0.85]Ki[0.85->1.50]ne[1.50->2.15]tic [2.15->2.90]ri[2.90->3.75]thm
}

@cue 00:08.300 -> 00:12.100 .elastic {
  [0.15->0.75]Geo[0.75->1.45]met[1.45->2.20]ric [2.20->3.40]light
}

@cue 00:12.300 -> 00:16.400 .chromatic {
  [0.10->0.80]SDL3 [0.80->1.65]ES3.0 [1.65->2.55]SHAD[2.55->3.65]ERS
}

@cue 00:16.600 -> 00:20.200 .base {
  [0.10->1.00]HarfBuzz [1.00->2.10]مرحبا [2.10->3.30]WASM
}
`;

export function parseTimestampMs(raw: string): number | null {
  const s = raw.trim();
  const parts = s.split(':');
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return Math.max(0, Math.round((mins * 60 + secs) * 1000));
    }
  } else if (parts.length === 3) {
    const hrs = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if (Number.isFinite(hrs) && Number.isFinite(mins) && Number.isFinite(secs)) {
      return Math.max(0, Math.round((hrs * 3600 + mins * 60 + secs) * 1000));
    }
  } else if (parts.length === 1) {
    const secs = Number(parts[0]);
    if (Number.isFinite(secs)) {
      return Math.max(0, Math.round(secs * 1000));
    }
  }
  return null;
}

export function formatTimestampMs(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(clamped / 1000);
  const remMs = clamped % 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
}

export function parseKaraokeText(rawText: string, totalDurationMs: number): KaraokeSyllable[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const tokenRe = /\[(\d+(?:\.\d+)?)\s*->\s*(\d+(?:\.\d+)?)\]([^\[]*)/g;
  const matches = Array.from(trimmed.matchAll(tokenRe));

  if (matches.length === 0) {
    return [
      {
        id: 'syl-0',
        text: trimmed,
        relStartMs: 0,
        relEndMs: Math.max(100, totalDurationMs),
      },
    ];
  }

  return matches.map((m, idx) => ({
    id: `syl-${idx}`,
    text: m[3],
    relStartMs: Math.round(parseFloat(m[1]) * 1000),
    relEndMs: Math.round(parseFloat(m[2]) * 1000),
  }));
}

export function serializeKaraokeSyllables(syllables: KaraokeSyllable[]): string {
  return syllables
    .map(
      (s) =>
        `[${(s.relStartMs / 1000).toFixed(2)}->${(s.relEndMs / 1000).toFixed(2)}]${s.text}`
    )
    .join('');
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
]);

export function parseCssSubSource(source: string): CssSubDocument {
  const diagnostics: ParseDiagnostic[] = [];
  const styles: Record<string, StyleRule> = {
    base: { ...DEFAULT_BASE_STYLE },
  };
  const cues: SubtitleCue[] = [];

  // Strip /* ... */ comments while preserving line count
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' ')
  );

  const lines = cleaned.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('@style')) {
      const headerMatch = line.match(/^@style\s+([.\w-]+)\s*\{$/);
      if (!headerMatch) {
        diagnostics.push({
          line: i + 1,
          message: `Invalid @style header syntax: "${line}"`,
          severity: 'error',
        });
        i++;
        continue;
      }

      const selector = headerMatch[1];
      const rule: StyleRule =
        selector === 'base'
          ? { ...DEFAULT_BASE_STYLE }
          : { ...styles.base, selector };

      i++;
      let closed = false;
      while (i < lines.length) {
        const bodyLine = lines[i].trim();
        if (bodyLine === '}') {
          closed = true;
          i++;
          break;
        }
        if (bodyLine) {
          const propMatch = bodyLine.match(/^([a-z-]+)\s*:\s*(.+?);?$/);
          if (!propMatch) {
            diagnostics.push({
              line: i + 1,
              message: `Malformed CSS property: "${bodyLine}"`,
              severity: 'warning',
            });
          } else {
            const key = propMatch[1];
            const val = propMatch[2].replace(/;$/, '').trim();
            applyStyleProp(rule, key, val, i + 1, diagnostics);
          }
        }
        i++;
      }

      if (!closed) {
        diagnostics.push({
          line: i,
          message: `Unclosed @style block for "${selector}"`,
          severity: 'error',
        });
      }

      styles[selector] = rule;
      continue;
    }

    if (line.startsWith('@cue')) {
      const cueMatch = line.match(
        /^@cue\s+([\d:.]+)\s*->\s*([\d:.]+)(?:\s+([.\w-]+))?\s*\{$/
      );
      if (!cueMatch) {
        diagnostics.push({
          line: i + 1,
          message: `Invalid @cue header: "${line}". Expected "@cue MM:SS.mmm -> MM:SS.mmm .class {"`,
          severity: 'error',
        });
        i++;
        continue;
      }

      const startMs = parseTimestampMs(cueMatch[1]);
      const endMs = parseTimestampMs(cueMatch[2]);
      const selector = cueMatch[3] || 'base';

      if (startMs === null || endMs === null) {
        diagnostics.push({
          line: i + 1,
          message: `Invalid timestamp range in @cue "${line}"`,
          severity: 'error',
        });
      }

      if (!styles[selector]) {
        diagnostics.push({
          line: i + 1,
          message: `Unknown style selector "${selector}", falling back to base`,
          severity: 'warning',
        });
      }

      i++;
      const bodyLines: string[] = [];
      let closed = false;
      while (i < lines.length) {
        const bodyLine = lines[i].trim();
        if (bodyLine === '}') {
          closed = true;
          i++;
          break;
        }
        if (bodyLine) bodyLines.push(bodyLine);
        i++;
      }

      if (!closed) {
        diagnostics.push({
          line: i,
          message: 'Unclosed @cue block (missing closing brace "}")',
          severity: 'error',
        });
      }

      const rawText = bodyLines.join(' ');
      const sMs = startMs ?? 0;
      const eMs = Math.max(sMs + 100, endMs ?? sMs + 2000);
      cues.push({
        id: `cue-${cues.length + 1}`,
        startMs: sMs,
        endMs: eMs,
        selector: styles[selector] ? selector : 'base',
        rawText,
        syllables: parseKaraokeText(rawText, eMs - sMs),
      });
      continue;
    }

    diagnostics.push({
      line: i + 1,
      message: `Unexpected directive: "${line}"`,
      severity: 'warning',
    });
    i++;
  }

  return { styles, cues, diagnostics };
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
      const clean = val.replace(/['"]/g, '') as StyleRule['fontFamily'];
      if (VALID_FONTS.has(clean)) rule.fontFamily = clean;
      else {
        diagnostics.push({
          line: lineNum,
          message: `Unknown font-family "${clean}". Available: DejaVuSans-Bold, DejaVuSans, DejaVuSerif-Bold, JetBrainsMono-Bold`,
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
      if (Number.isFinite(n)) rule.letterSpacing = n;
      break;
    }
    case 'color':
      rule.color = val;
      break;
    case 'karaoke-color':
      rule.karaokeColor = val;
      break;
    case 'outline-color':
      rule.outlineColor = val;
      break;
    case 'outline-width': {
      const n = parseFloat(val);
      if (Number.isFinite(n)) rule.outlineWidth = Math.max(0, Math.min(10, n));
      break;
    }
    case 'shadow-offset': {
      const parts = val.split(/\s+/).map((p) => parseFloat(p));
      if (parts.length >= 2 && parts.every(Number.isFinite)) {
        rule.shadowOffset = [parts[0], parts[1]];
      }
      break;
    }
    case 'shadow-color':
      rule.shadowColor = val;
      break;
    case 'effect': {
      const eff = val as EffectId;
      if (VALID_EFFECTS.has(eff)) rule.effect = eff;
      else {
        diagnostics.push({
          line: lineNum,
          message: `Unknown effect "${val}"`,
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
  }
}

export function serializeCssSubDocument(doc: CssSubDocument): string {
  const lines: string[] = ['/* csSub CSS-like Subtitle & Karaoke Format (.csssub) */', ''];
  const base = doc.styles.base ?? DEFAULT_BASE_STYLE;

  const styleKeys = ['base', ...Object.keys(doc.styles).filter((k) => k !== 'base')];
  for (const sel of styleKeys) {
    const r = doc.styles[sel];
    if (!r) continue;
    lines.push(`@style ${sel} {`);
    if (sel === 'base' || r.fontFamily !== base.fontFamily)
      lines.push(`  font-family: ${r.fontFamily};`);
    if (sel === 'base' || r.fontSize !== base.fontSize)
      lines.push(`  font-size: ${r.fontSize}px;`);
    if (sel === 'base' || r.letterSpacing !== base.letterSpacing)
      lines.push(`  letter-spacing: ${r.letterSpacing}px;`);
    if (sel === 'base' || r.color !== base.color)
      lines.push(`  color: ${r.color};`);
    if (sel === 'base' || r.karaokeColor !== base.karaokeColor)
      lines.push(`  karaoke-color: ${r.karaokeColor};`);
    if (sel === 'base' || r.outlineColor !== base.outlineColor)
      lines.push(`  outline-color: ${r.outlineColor};`);
    if (sel === 'base' || r.outlineWidth !== base.outlineWidth)
      lines.push(`  outline-width: ${r.outlineWidth};`);
    if (
      sel === 'base' ||
      r.shadowOffset[0] !== base.shadowOffset[0] ||
      r.shadowOffset[1] !== base.shadowOffset[1]
    ) {
      lines.push(`  shadow-offset: ${r.shadowOffset[0]}px ${r.shadowOffset[1]}px;`);
    }
    if (sel === 'base' || r.shadowColor !== base.shadowColor)
      lines.push(`  shadow-color: ${r.shadowColor};`);
    if (sel === 'base' || r.effect !== base.effect)
      lines.push(`  effect: ${r.effect};`);
    if (sel === 'base' || r.effectIntensity !== base.effectIntensity)
      lines.push(`  effect-intensity: ${r.effectIntensity};`);
    if (sel === 'base' || r.effectSpeed !== base.effectSpeed)
      lines.push(`  effect-speed: ${r.effectSpeed};`);
    if (sel === 'base' || r.align !== base.align)
      lines.push(`  align: ${r.align};`);
    if (sel === 'base' || r.bottomMargin !== base.bottomMargin)
      lines.push(`  bottom-margin: ${r.bottomMargin}px;`);
    lines.push('}', '');
  }

  for (const cue of doc.cues) {
    lines.push(
      `@cue ${formatTimestampMs(cue.startMs)} -> ${formatTimestampMs(cue.endMs)} ${cue.selector} {`
    );
    lines.push(`  ${cue.rawText}`);
    lines.push('}', '');
  }

  return lines.join('\n');
}
