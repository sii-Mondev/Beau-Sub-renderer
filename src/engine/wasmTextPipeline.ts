import * as hb from 'harfbuzzjs';
import type { BundledFontFamily, EffectId, StyleRule, SubtitleCue } from '../types/subtitle';
import { normalizeFontFamilyKey } from './dynamicFontLoader';

export interface AtlasGlyph {
  key: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  width: number;
  height: number;
  bearingX: number;
  bearingY: number;
  advanceX: number;
  isPlaceholder?: boolean;
}

export interface ShapedGlyphRunItem {
  glyphId: number;
  cluster: number;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
  syllableIndex: number;
  sylStartSec: number;
  sylEndSec: number;
  charIndexInLine: number;
  isRtl: boolean;
  isWhitespace?: boolean;
  isMissingGlyph?: boolean;
  textChar?: string;
}

export interface WasmAnimResult {
  dx: number;
  dy: number;
  scale: number;
  rot: number;
  karaokeProgress: number;
  glowIntensity: number;
  alpha: number;
  chromaSplit: number;
}

export interface LoadedFontLike {
  blob?: hb.Blob;
  face?: hb.Face;
  font: {
    glyphToJson: (glyphId: number) => Array<{ type: string; values: number[] }>;
    glyphExtents: (glyphId: number) => {
      xBearing: number;
      yBearing: number;
      width: number;
      height: number;
    } | null | undefined;
  };
  upem: number;
}

const FONT_PATHS: Record<BundledFontFamily, string> = {
  'DejaVuSans-Bold': '/fonts/DejaVuSans-Bold.ttf',
  DejaVuSans: '/fonts/DejaVuSans.ttf',
  'DejaVuSerif-Bold': '/fonts/DejaVuSerif-Bold.ttf',
  'JetBrainsMono-Bold': '/fonts/JetBrainsMono-Bold.ttf',
};

const EFFECT_MAP: Record<EffectId, number> = {
  'wipe-glow': 0,
  'kinetic-wave': 1,
  'elastic-pop': 2,
  'chromatic-split': 3,
  'bauhaus-slide': 4,
  'svg-rotate': 0,
  'svg-swing': 0,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function smoothstep01(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

/**
 * Pure-TypeScript mirror of the sub_kernel.wasm `compute_glyph_state` function
 * and C++ `EvaluateGlyphAnim`, active automatically when WASM is unavailable.
 */
export function evaluateGlyphAnimationFallback(
  timeSec: number,
  glyphIdx: number,
  sylStartSec: number,
  sylEndSec: number,
  lineStartSec: number,
  lineEndSec: number,
  effect: EffectId | string,
  intensity: number,
  speed: number
): WasmAnimResult {
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const safeIntensity = Number.isFinite(intensity) ? Math.max(0, Math.min(3, intensity)) : 1;
  const safeSpeed = Number.isFinite(speed) ? Math.max(0.1, Math.min(4, speed)) : 1;
  const sylDur = Math.max(0.001, sylEndSec - sylStartSec);
  const kProg = clamp01((t - sylStartSec) / sylDur);
  const pulse = Math.sin(kProg * Math.PI);

  const fadeIn = clamp01((t - lineStartSec) / 0.14);
  const fadeOut = clamp01((lineEndSec - t) / 0.14);

  const out: WasmAnimResult = {
    dx: 0,
    dy: 0,
    scale: 1,
    rot: 0,
    karaokeProgress: kProg,
    glowIntensity: pulse * safeIntensity,
    alpha: fadeIn * fadeOut,
    chromaSplit: 0,
  };

  if (effect === 'kinetic-wave') {
    const phase = t * 4.2 * safeSpeed - glyphIdx * 0.45;
    out.dy = Math.sin(phase) * 9.0 * safeIntensity * (0.35 + 0.65 * pulse);
    out.dx = Math.cos(phase * 0.5) * 2.5 * safeIntensity;
    out.rot = Math.sin(phase) * 0.06 * safeIntensity;
    out.scale = 1.0 + 0.1 * pulse * safeIntensity;
  } else if (effect === 'elastic-pop') {
    const s = smoothstep01(kProg);
    const pop = Math.sin(s * Math.PI);
    out.scale = 1.0 + 0.28 * pop * safeIntensity;
    out.dy = -12.0 * pop * safeIntensity;
    out.glowIntensity = pop * 1.2 * safeIntensity;
  } else if (effect === 'chromatic-split') {
    const phase1 = t * 24.0 * safeSpeed + glyphIdx * 1.7;
    const phase2 = t * 19.0 * safeSpeed + glyphIdx * 2.2;
    out.dx = Math.sin(phase1) * 1.5 * pulse * safeIntensity;
    out.dy = Math.cos(phase2) * 1.8 * pulse * safeIntensity;
    out.chromaSplit = 1.5 + 6.5 * pulse * safeIntensity;
    out.glowIntensity = pulse * 0.9 * safeIntensity;
  } else if (effect === 'bauhaus-slide') {
    const enter = clamp01((t - lineStartSec) / 0.28);
    const slide = 1.0 - Math.pow(1.0 - smoothstep01(enter), 2.0);
    out.dx = -28.0 * (1.0 - slide) * safeIntensity;
    out.dy = -4.0 * pulse * safeIntensity;
    out.alpha *= slide;
    out.glowIntensity = pulse * 0.75 * safeIntensity;
  } else {
    // Baseline wipe-glow (also used when an unsupported effect is specified)
    out.dy = -3.0 * pulse * safeIntensity;
    out.scale = 1.0 + 0.08 * pulse * safeIntensity;
  }

  return out;
}

function isRtlChar(code: number): boolean {
  return (
    (code >= 0x0590 && code <= 0x05ff) || // Hebrew
    (code >= 0x0600 && code <= 0x06ff) || // Arabic
    (code >= 0x0750 && code <= 0x077f) ||
    (code >= 0x08a0 && code <= 0x08ff) ||
    (code >= 0xfb50 && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff)
  );
}

function isCombiningMark(ch: string, cp: number): boolean {
  if (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x064b && cp <= 0x065f) ||
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06ed) ||
    (cp >= 0xfe20 && cp <= 0xfe2f)
  ) {
    return true;
  }
  return /^\p{M}$/u.test(ch);
}

/**
 * FriBidi-compatible UAX#9 simplified visual run reordering:
 * Groups combining diacritics with their base codepoint into indivisible clusters
 * before reversing RTL runs, preserving syllable timing alignment.
 */
export function reorderBidiRuns(
  text: string,
  charSylMap: number[]
): { visualText: string; visualSylMap: number[]; hasRtl: boolean } {
  if (!text) return { visualText: '', visualSylMap: [], hasRtl: false };
  const chars = Array.from(text);

  interface GraphemeCluster {
    text: string;
    sylIndices: number[];
    dir: 'L' | 'R' | 'N';
  }

  const clusters: GraphemeCluster[] = [];
  let hasRtl = false;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cp = ch.codePointAt(0) ?? 0;
    const syl = charSylMap[i] ?? 0;

    if (clusters.length > 0 && isCombiningMark(ch, cp)) {
      const prev = clusters[clusters.length - 1];
      prev.text += ch;
      prev.sylIndices.push(syl);
      continue;
    }

    let dir: 'L' | 'R' | 'N' = 'N';
    if (isRtlChar(cp)) {
      hasRtl = true;
      dir = 'R';
    } else if (
      (cp >= 0x41 && cp <= 0x5a) ||
      (cp >= 0x61 && cp <= 0x7a) ||
      (cp >= 0x30 && cp <= 0x39)
    ) {
      dir = 'L';
    }

    clusters.push({ text: ch, sylIndices: [syl], dir });
  }

  if (!hasRtl) {
    return {
      visualText: text,
      visualSylMap: charSylMap.slice(0, chars.length),
      hasRtl: false,
    };
  }

  // Resolve neutral clusters using preceding strong direction (fallback to first strong)
  const firstStrongCluster = clusters.find((c) => c.dir === 'L' || c.dir === 'R');
  let lastStrong: 'L' | 'R' =
    firstStrongCluster && firstStrongCluster.dir === 'R' ? 'R' : 'L';
  for (const cl of clusters) {
    if (cl.dir === 'N') {
      cl.dir = lastStrong;
    } else {
      lastStrong = cl.dir;
    }
  }

  const outText: string[] = [];
  const outMap: number[] = [];
  let i = 0;
  while (i < clusters.length) {
    const d = clusters[i].dir;
    let j = i;
    while (j < clusters.length && clusters[j].dir === d) j++;
    const seg = clusters.slice(i, j);
    if (d === 'R') {
      seg.reverse();
    }
    for (const cl of seg) {
      outText.push(cl.text);
      outMap.push(...cl.sylIndices);
    }
    i = j;
  }

  return {
    visualText: outText.join(''),
    visualSylMap: outMap,
    hasRtl: true,
  };
}

export class WasmTextPipeline {
  private fonts = new Map<string, LoadedFontLike>();
  private normalizedFontKeys = new Map<string, string>();
  private atlasSize = 1024;
  private atlasData = new Uint8Array(1024 * 1024 * 2); // RG: R = SDF distance, G = crisp coverage
  private atlasVersion = 1;
  private shelfX = 2;
  private shelfY = 2;
  private shelfRowH = 0;
  private glyphCache = new Map<string, AtlasGlyph>();

  private animWasm: WebAssembly.Instance | null = null;
  private animMemF32: Float32Array | null = null;
  private computeGlyphFn:
    | ((
        timeSec: number,
        glyphIdx: number,
        totalGlyphs: number,
        sylStart: number,
        sylEnd: number,
        lineStart: number,
        lineEnd: number,
        effectId: number,
        intensity: number,
        speed: number,
        outPtr: number
      ) => void)
    | null = null;

  public ready = false;
  public wasmKernelReady = false;
  public harfbuzzReady = false;
  public initWarnings: string[] = [];

  async init(): Promise<void> {
    if (this.ready) return;
    this.initWarnings = [];

    // 1. Load custom compiled WebAssembly animation kernel (degrade gracefully to CPU TS fallback)
    try {
      if (typeof fetch !== 'function' || typeof WebAssembly === 'undefined') {
        throw new Error('WebAssembly or fetch unavailable in runtime');
      }
      const wasmResp = await fetch('/wasm/sub_kernel.wasm');
      if (!wasmResp.ok) {
        throw new Error(`HTTP ${wasmResp.status} loading sub_kernel.wasm`);
      }
      const wasmBytes = await wasmResp.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(wasmBytes);
      this.animWasm = instance;
      const exports = instance.exports as {
        memory: WebAssembly.Memory;
        compute_glyph_state: (
          timeSec: number,
          glyphIdx: number,
          totalGlyphs: number,
          sylStart: number,
          sylEnd: number,
          lineStart: number,
          lineEnd: number,
          effectId: number,
          intensity: number,
          speed: number,
          outPtr: number
        ) => void;
      };
      this.animMemF32 = new Float32Array(exports.memory.buffer);
      this.computeGlyphFn = exports.compute_glyph_state;
      this.wasmKernelReady = true;
    } catch (err) {
      this.animWasm = null;
      this.animMemF32 = null;
      this.computeGlyphFn = null;
      this.wasmKernelReady = false;
      this.initWarnings.push(
        err instanceof Error
          ? `WASM animation kernel missing (${err.message}); CPU fallback active`
          : 'WASM animation kernel missing; CPU fallback active'
      );
    }

    // 2. Load bundled TTF fonts into HarfBuzz WebAssembly independently
    if (typeof fetch === 'function') {
      const families = Object.keys(FONT_PATHS) as BundledFontFamily[];
      const settled = await Promise.allSettled(
        families.map(async (family) => {
          const resp = await fetch(FONT_PATHS[family]);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} for ${FONT_PATHS[family]}`);
          }
          const buf = await resp.arrayBuffer();
          const blob = new hb.Blob(buf);
          const face = new hb.Face(blob, 0);
          const font = new hb.Font(face);
          const upem = face.upem || 2048;
          this.fonts.set(family, { blob, face, font, upem });
          this.normalizedFontKeys.set(normalizeFontFamilyKey(family), family);
        })
      );

      const failures = settled.filter((r) => r.status === 'rejected').length;
      if (failures > 0 && this.fonts.size === 0) {
        this.initWarnings.push('HarfBuzz font assets unavailable; Canvas2D text shaping active');
      } else if (failures > 0) {
        this.initWarnings.push(
          `${failures} bundled font(s) failed to load; falling back to ${this.resolveFallbackFontKey() ?? 'Canvas2D'}`
        );
      }
    } else {
      this.initWarnings.push('Fetch unavailable; CPU text fallback active');
    }

    this.harfbuzzReady = this.fonts.size > 0;
    this.ready = true;
  }

  /**
   * Registers a custom or mock font instance (used in unit tests or runtime fallback overrides).
   */
  public registerFontForTesting(family: string, fontLike: LoadedFontLike): void {
    this.fonts.set(family, fontLike);
    this.normalizedFontKeys.set(normalizeFontFamilyKey(family), family);
    this.clearGlyphCacheForFamily(family);
    this.harfbuzzReady = true;
    this.ready = true;
  }

  /**
   * Dynamically registers raw TTF/OTF font bytes into HarfBuzz WebAssembly
   * so WebGL2 SDF shaders render the exact uploaded or @font-face glyphs.
   */
  public registerCustomFont(family: string, buffer: ArrayBuffer): boolean {
    const cleanFamily = family.trim();
    if (!cleanFamily || !buffer || buffer.byteLength === 0) return false;
    try {
      const blob = new hb.Blob(buffer);
      const face = new hb.Face(blob, 0);
      const upem = face.upem;
      if (!upem || upem <= 0) {
        (face as unknown as { destroy?: () => void }).destroy?.();
        (blob as unknown as { destroy?: () => void }).destroy?.();
        return false;
      }
      const font = new hb.Font(face);
      this.unregisterCustomFont(cleanFamily);
      this.fonts.set(cleanFamily, { blob, face, font, upem });
      this.normalizedFontKeys.set(normalizeFontFamilyKey(cleanFamily), cleanFamily);
      this.clearGlyphCacheForFamily(cleanFamily);
      this.harfbuzzReady = this.fonts.size > 0;
      this.atlasVersion++;
      return true;
    } catch {
      return false;
    }
  }

  public unregisterCustomFont(family: string): void {
    const norm = normalizeFontFamilyKey(family);
    const existingKey = this.normalizedFontKeys.get(norm) ?? family;
    const entry = this.fonts.get(existingKey);
    if (!entry) return;
    // Never destroy bundled fallback fonts when clearing session uploads
    if (existingKey in FONT_PATHS && normalizeFontFamilyKey(existingKey) === norm) {
      return;
    }
    try {
      (entry.font as unknown as { destroy?: () => void })?.destroy?.();
      (entry.face as unknown as { destroy?: () => void })?.destroy?.();
      (entry.blob as unknown as { destroy?: () => void })?.destroy?.();
    } catch {
      // ignore destroy errors
    }
    this.fonts.delete(existingKey);
    this.normalizedFontKeys.delete(norm);
    this.clearGlyphCacheForFamily(existingKey);
    this.harfbuzzReady = this.fonts.size > 0;
    this.atlasVersion++;
  }

  public clearGlyphCacheForFamily(family: string): void {
    const prefix = `${family}:`;
    for (const key of this.glyphCache.keys()) {
      if (key.startsWith(prefix)) {
        this.glyphCache.delete(key);
      }
    }
  }

  public hasLoadedFonts(): boolean {
    return this.fonts.size > 0;
  }

  public resolveFont(requestedFamily: string): { key: string; loaded: LoadedFontLike | null } {
    const direct = this.fonts.get(requestedFamily);
    if (direct) return { key: requestedFamily, loaded: direct };

    const normKey = this.normalizedFontKeys.get(normalizeFontFamilyKey(requestedFamily));
    if (normKey) {
      const normalized = this.fonts.get(normKey);
      if (normalized) return { key: normKey, loaded: normalized };
    }

    const defaultFont = this.fonts.get('DejaVuSans-Bold');
    if (defaultFont) return { key: 'DejaVuSans-Bold', loaded: defaultFont };

    const firstEntry = this.fonts.entries().next();
    if (!firstEntry.done) {
      return { key: firstEntry.value[0], loaded: firstEntry.value[1] };
    }
    return { key: requestedFamily || 'DejaVuSans-Bold', loaded: null };
  }

  private resolveFallbackFontKey(): string | null {
    if (this.fonts.has('DejaVuSans-Bold')) return 'DejaVuSans-Bold';
    const first = this.fonts.keys().next();
    return first.done ? null : first.value;
  }

  public getAtlasTextureInfo(): { size: number; data: Uint8Array; version: number } {
    return { size: this.atlasSize, data: this.atlasData, version: this.atlasVersion };
  }

  public getCachedGlyphCount(): number {
    return this.glyphCache.size;
  }

  public shapeCue(cue: SubtitleCue, style: StyleRule): ShapedGlyphRunItem[] {
    const { loaded } = this.resolveFont(style.fontFamily);
    if (!loaded) return [];

    let fullText = '';
    const charSylMap: number[] = [];

    if (cue.syllables.length > 0) {
      cue.syllables.forEach((syl, sIdx) => {
        const chars = Array.from(syl.text);
        for (const ch of chars) {
          fullText += ch;
          charSylMap.push(sIdx);
        }
      });
    } else if (cue.rawText) {
      for (const ch of Array.from(cue.rawText)) {
        fullText += ch;
        charSylMap.push(0);
      }
    }

    if (!fullText) return [];

    const { visualText, visualSylMap, hasRtl } = reorderBidiRuns(fullText, charSylMap);
    const visualChars = Array.from(visualText);

    const visUtf16ToChar: number[] = [];
    let cIdx = 0;
    for (const ch of visualChars) {
      for (let k = 0; k < ch.length; k++) {
        visUtf16ToChar.push(cIdx);
      }
      cIdx++;
    }

    const buffer = new hb.Buffer();
    buffer.addText(visualText);
    buffer.guessSegmentProperties();
    hb.shape(loaded.font as unknown as hb.Font, buffer);

    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    const scale = style.fontSize / (loaded.upem || 2048);
    const cueStartSec = cue.startMs / 1000;
    const cueDurSec = Math.max(0.1, (cue.endMs - cue.startMs) / 1000);

    const items: ShapedGlyphRunItem[] = [];
    for (let i = 0; i < infos.length; i++) {
      const info = infos[i];
      const pos = positions[i];
      const clampedCluster = Math.max(
        0,
        Math.min(Math.max(0, visUtf16ToChar.length - 1), info.cluster)
      );
      const mappedCharIdx = visUtf16ToChar[clampedCluster] ?? 0;
      const sylIdx = visualSylMap[mappedCharIdx] ?? 0;
      const syl = cue.syllables[sylIdx] ?? cue.syllables[0];
      const textChar = visualChars[mappedCharIdx] ?? '';
      const isWhitespace = /^\s+$/.test(textChar);
      const isMissingGlyph = info.codepoint === 0 && !isWhitespace;

      const rawAdv = pos.xAdvance * scale;
      const safeAdv =
        isMissingGlyph && rawAdv <= 1
          ? style.fontSize * 0.58 + style.letterSpacing
          : rawAdv + style.letterSpacing;

      items.push({
        glyphId: info.codepoint,
        cluster: info.cluster,
        xAdvance: safeAdv,
        yAdvance: pos.yAdvance * scale,
        xOffset: pos.xOffset * scale,
        yOffset: pos.yOffset * scale,
        syllableIndex: sylIdx,
        sylStartSec: cueStartSec + (syl?.relStartMs ?? 0) / 1000,
        sylEndSec: cueStartSec + (syl?.relEndMs ?? cueDurSec * 1000) / 1000,
        charIndexInLine: i,
        isRtl: hasRtl,
        isWhitespace,
        isMissingGlyph,
        textChar,
      });
    }

    return items;
  }

  private packCoverageIntoAtlas(
    key: string,
    boxW: number,
    boxH: number,
    inside: Float32Array,
    bearingX: number,
    bearingY: number,
    isPlaceholder = false
  ): AtlasGlyph {
    if (this.shelfX + boxW + 2 >= this.atlasSize) {
      this.shelfX = 2;
      this.shelfY += this.shelfRowH + 2;
      this.shelfRowH = 0;
    }
    if (this.shelfY + boxH + 2 >= this.atlasSize) {
      this.atlasData.fill(0);
      this.glyphCache.clear();
      this.shelfX = 2;
      this.shelfY = 2;
      this.shelfRowH = 0;
    }

    const ax = this.shelfX;
    const ay = this.shelfY;
    this.shelfX += boxW + 2;
    if (boxH > this.shelfRowH) this.shelfRowH = boxH;

    const sdfSpread = 8.0;
    const rad = 8;
    for (let y = 0; y < boxH; y++) {
      for (let x = 0; x < boxW; x++) {
        const idx = y * boxW + x;
        const cov = inside[idx];
        const isIn = cov >= 0.5;
        let minDistSq = rad * rad;

        const y0 = Math.max(0, y - rad);
        const y1 = Math.min(boxH - 1, y + rad);
        const x0 = Math.max(0, x - rad);
        const x1 = Math.min(boxW - 1, x + rad);

        for (let ny = y0; ny <= y1; ny++) {
          const dy = ny - y;
          const dy2 = dy * dy;
          if (dy2 >= minDistSq) continue;
          const rowOff = ny * boxW;
          for (let nx = x0; nx <= x1; nx++) {
            const nIn = inside[rowOff + nx] >= 0.5;
            if (nIn !== isIn) {
              const dx = nx - x;
              const d2 = dx * dx + dy2;
              if (d2 < minDistSq) minDistSq = d2;
            }
          }
        }

        const dist = Math.sqrt(minDistSq);
        const signed = isIn ? dist + (cov - 0.5) * 0.5 : -dist + (cov - 0.5) * 0.5;
        const normSdf = Math.max(0, Math.min(1, 0.5 + signed / (2.0 * sdfSpread)));

        const dst = ((ay + y) * this.atlasSize + (ax + x)) * 2;
        this.atlasData[dst] = Math.round(normSdf * 255);
        this.atlasData[dst + 1] = Math.round(cov * 255);
      }
    }

    this.atlasVersion++;

    const glyph: AtlasGlyph = {
      key,
      u0: ax / this.atlasSize,
      v0: ay / this.atlasSize,
      u1: (ax + boxW) / this.atlasSize,
      v1: (ay + boxH) / this.atlasSize,
      width: boxW,
      height: boxH,
      bearingX,
      bearingY,
      advanceX: 0,
      isPlaceholder,
    };

    this.glyphCache.set(key, glyph);
    return glyph;
  }

  /**
   * Generates a crisp framed placeholder rectangle (.notdef tofu box) directly in SDF memory
   * when a font lacks coverage for a printable glyph.
   */
  public rasterizePlaceholderBoxGlyph(
    fontFamily: StyleRule['fontFamily'] | string,
    glyphId: number,
    rasterPx = 64
  ): AtlasGlyph {
    const key = `${fontFamily}:${glyphId}:${rasterPx}:notdef`;
    const existing = this.glyphCache.get(key);
    if (existing) return existing;

    const pad = 10;
    const gw = Math.max(16, Math.round(rasterPx * 0.5));
    const gh = Math.max(20, Math.round(rasterPx * 0.68));
    const stroke = Math.max(3, Math.round(rasterPx * 0.06));
    const boxW = gw + pad * 2;
    const boxH = gh + pad * 2;

    const inside = new Float32Array(boxW * boxH);
    for (let y = pad; y < pad + gh; y++) {
      for (let x = pad; x < pad + gw; x++) {
        const isEdge =
          x < pad + stroke ||
          x >= pad + gw - stroke ||
          y < pad + stroke ||
          y >= pad + gh - stroke;
        if (isEdge) {
          inside[y * boxW + x] = 1.0;
        }
      }
    }

    return this.packCoverageIntoAtlas(
      key,
      boxW,
      boxH,
      inside,
      2 - pad,
      gh + pad,
      true
    );
  }

  public getOrRasterizeGlyph(
    fontFamily: StyleRule['fontFamily'] | string,
    glyphId: number,
    rasterPx = 64,
    allowPlaceholder = false
  ): AtlasGlyph | null {
    const { key: resolvedFamily, loaded } = this.resolveFont(fontFamily);
    const key = `${resolvedFamily}:${glyphId}:${rasterPx}`;
    const existing = this.glyphCache.get(key);
    if (existing) {
      if (allowPlaceholder && (existing.width === 0 || existing.height === 0)) {
        return this.rasterizePlaceholderBoxGlyph(resolvedFamily, glyphId, rasterPx);
      }
      return existing;
    }

    if (!loaded) {
      return allowPlaceholder || glyphId === 0
        ? this.rasterizePlaceholderBoxGlyph(resolvedFamily, glyphId, rasterPx)
        : null;
    }

    const cmds = loaded.font.glyphToJson(glyphId);
    const extents = loaded.font.glyphExtents(glyphId);

    const pad = 10; // Padding for SDF & outline expansion
    const scale = rasterPx / (loaded.upem || 2048);

    if (!cmds || cmds.length === 0 || !extents || extents.width === 0 || extents.height === 0) {
      if (glyphId === 0 || allowPlaceholder) {
        return this.rasterizePlaceholderBoxGlyph(resolvedFamily, glyphId, rasterPx);
      }
      const empty: AtlasGlyph = {
        key,
        u0: 0,
        v0: 0,
        u1: 0,
        v1: 0,
        width: 0,
        height: 0,
        bearingX: 0,
        bearingY: 0,
        advanceX: 0,
      };
      this.glyphCache.set(key, empty);
      return empty;
    }

    const minX = extents.xBearing * scale;
    const maxY = extents.yBearing * scale;
    const gw = Math.ceil(Math.abs(extents.width) * scale);
    const gh = Math.ceil(Math.abs(extents.height) * scale);

    const boxW = Math.min(256, gw + pad * 2);
    const boxH = Math.min(256, gh + pad * 2);

    if (typeof document === 'undefined') {
      return this.rasterizePlaceholderBoxGlyph(resolvedFamily, glyphId, rasterPx);
    }

    const canvas = document.createElement('canvas');
    canvas.width = boxW;
    canvas.height = boxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, boxW, boxH);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const originX = pad - minX;
    const originY = pad + maxY;

    for (const cmd of cmds) {
      const v = cmd.values;
      if (cmd.type === 'M') {
        ctx.moveTo(originX + v[0] * scale, originY - v[1] * scale);
      } else if (cmd.type === 'L') {
        ctx.lineTo(originX + v[0] * scale, originY - v[1] * scale);
      } else if (cmd.type === 'Q') {
        ctx.quadraticCurveTo(
          originX + v[0] * scale,
          originY - v[1] * scale,
          originX + v[2] * scale,
          originY - v[3] * scale
        );
      } else if (cmd.type === 'C') {
        ctx.bezierCurveTo(
          originX + v[0] * scale,
          originY - v[1] * scale,
          originX + v[2] * scale,
          originY - v[3] * scale,
          originX + v[4] * scale,
          originY - v[5] * scale
        );
      } else if (cmd.type === 'Z') {
        ctx.closePath();
      }
    }
    ctx.fill('nonzero');

    const img = ctx.getImageData(0, 0, boxW, boxH).data;
    const inside = new Float32Array(boxW * boxH);
    for (let i = 0; i < boxW * boxH; i++) {
      inside[i] = img[i * 4 + 3] / 255.0;
    }

    return this.packCoverageIntoAtlas(
      key,
      boxW,
      boxH,
      inside,
      minX - pad,
      maxY + pad,
      false
    );
  }

  public evaluateGlyphAnimationWasm(
    timeSec: number,
    glyphIdx: number,
    totalGlyphs: number,
    sylStartSec: number,
    sylEndSec: number,
    lineStartSec: number,
    lineEndSec: number,
    effect: EffectId,
    intensity: number,
    speed: number
  ): WasmAnimResult {
    if (!this.computeGlyphFn || !this.animMemF32) {
      return evaluateGlyphAnimationFallback(
        timeSec,
        glyphIdx,
        sylStartSec,
        sylEndSec,
        lineStartSec,
        lineEndSec,
        effect,
        intensity,
        speed
      );
    }

    this.computeGlyphFn(
      timeSec,
      glyphIdx,
      totalGlyphs,
      sylStartSec,
      sylEndSec,
      lineStartSec,
      lineEndSec,
      EFFECT_MAP[effect] ?? 0,
      intensity,
      speed,
      0
    );

    const out = this.animMemF32;
    return {
      dx: out[0],
      dy: out[1],
      scale: out[2],
      rot: out[3],
      karaokeProgress: out[4],
      glowIntensity: out[5],
      alpha: out[6],
      chromaSplit: out[7],
    };
  }
}
