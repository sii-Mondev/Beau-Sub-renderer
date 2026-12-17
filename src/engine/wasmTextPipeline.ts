import * as hb from 'harfbuzzjs';
import type { EffectId, StyleRule, SubtitleCue } from '../types/subtitle';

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

interface LoadedFont {
  blob: hb.Blob;
  face: hb.Face;
  font: hb.Font;
  upem: number;
}

const FONT_PATHS: Record<StyleRule['fontFamily'], string> = {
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

/**
 * FriBidi-compatible UAX#9 simplified visual run reordering:
 * Splits logical UTF-16 clusters into LTR and RTL directional segments
 * while preserving each character's exact syllable timing mapping.
 */
export function reorderBidiRuns(
  text: string,
  charSylMap: number[]
): { visualText: string; visualSylMap: number[]; hasRtl: boolean } {
  if (!text) return { visualText: '', visualSylMap: [], hasRtl: false };
  const chars = Array.from(text);
  let hasRtl = false;
  const dirs: ('L' | 'R' | 'N')[] = chars.map((ch) => {
    const cp = ch.codePointAt(0) ?? 0;
    if (isRtlChar(cp)) {
      hasRtl = true;
      return 'R';
    }
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0x30 && cp <= 0x39)) {
      return 'L';
    }
    return 'N';
  });

  if (!hasRtl) {
    return { visualText: text, visualSylMap: charSylMap, hasRtl: false };
  }

  // Resolve neutral characters to surrounding directional run
  let lastStrong: 'L' | 'R' = 'L';
  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i];
    if (dir === 'N') {
      dirs[i] = lastStrong;
    } else {
      lastStrong = dir;
    }
  }

  const outChars: string[] = [];
  const outMap: number[] = [];
  let i = 0;
  while (i < chars.length) {
    const d = dirs[i];
    let j = i;
    while (j < chars.length && dirs[j] === d) j++;
    const segChars = chars.slice(i, j);
    const segMap = charSylMap.slice(i, j);
    if (d === 'R') {
      segChars.reverse();
      segMap.reverse();
    }
    outChars.push(...segChars);
    outMap.push(...segMap);
    i = j;
  }

  return {
    visualText: outChars.join(''),
    visualSylMap: outMap,
    hasRtl: true,
  };
}

export class WasmTextPipeline {
  private fonts = new Map<string, LoadedFont>();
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

  async init(): Promise<void> {
    if (this.ready) return;

    // 1. Load custom compiled WebAssembly animation kernel
    const wasmResp = await fetch('/wasm/sub_kernel.wasm');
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

    // 2. Load bundled TTF fonts into HarfBuzz WebAssembly
    await Promise.all(
      (Object.keys(FONT_PATHS) as StyleRule['fontFamily'][]).map(async (family) => {
        const resp = await fetch(FONT_PATHS[family]);
        const buf = await resp.arrayBuffer();
        const blob = new hb.Blob(buf);
        const face = new hb.Face(blob, 0);
        const font = new hb.Font(face);
        const upem = face.upem || 2048;
        this.fonts.set(family, { blob, face, font, upem });
      })
    );

    this.ready = true;
  }

  public getAtlasTextureInfo(): { size: number; data: Uint8Array; version: number } {
    return { size: this.atlasSize, data: this.atlasData, version: this.atlasVersion };
  }

  public getCachedGlyphCount(): number {
    return this.glyphCache.size;
  }

  public shapeCue(cue: SubtitleCue, style: StyleRule): ShapedGlyphRunItem[] {
    const loaded = this.fonts.get(style.fontFamily) ?? this.fonts.get('DejaVuSans-Bold');
    if (!loaded) return [];

    // Build full text + character-to-syllable mapping
    let fullText = '';
    const charSylMap: number[] = [];
    const utf16ToCharIdx: number[] = [];

    cue.syllables.forEach((syl, sIdx) => {
      const chars = Array.from(syl.text);
      for (const ch of chars) {
        const startUtf16 = fullText.length;
        fullText += ch;
        const charPos = charSylMap.length;
        charSylMap.push(sIdx);
        for (let u = startUtf16; u < fullText.length; u++) {
          utf16ToCharIdx[u] = charPos;
        }
      }
    });

    if (!fullText) return [];

    const { visualText, visualSylMap, hasRtl } = reorderBidiRuns(fullText, charSylMap);

    // Recompute UTF-16 offset -> char index for visualText
    const visUtf16ToChar: number[] = [];
    let cIdx = 0;
    for (const ch of Array.from(visualText)) {
      for (let k = 0; k < ch.length; k++) {
        visUtf16ToChar.push(cIdx);
      }
      cIdx++;
    }

    const buffer = new hb.Buffer();
    buffer.addText(visualText);
    buffer.guessSegmentProperties();
    hb.shape(loaded.font, buffer);

    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    const scale = style.fontSize / loaded.upem;
    const cueStartSec = cue.startMs / 1000;

    const items: ShapedGlyphRunItem[] = [];
    for (let i = 0; i < infos.length; i++) {
      const info = infos[i];
      const pos = positions[i];
      const mappedCharIdx = visUtf16ToChar[info.cluster] ?? 0;
      const sylIdx = visualSylMap[mappedCharIdx] ?? 0;
      const syl = cue.syllables[sylIdx] ?? cue.syllables[0];

      items.push({
        glyphId: info.codepoint,
        cluster: info.cluster,
        xAdvance: pos.xAdvance * scale + style.letterSpacing,
        yAdvance: pos.yAdvance * scale,
        xOffset: pos.xOffset * scale,
        yOffset: pos.yOffset * scale,
        syllableIndex: sylIdx,
        sylStartSec: cueStartSec + (syl?.relStartMs ?? 0) / 1000,
        sylEndSec: cueStartSec + (syl?.relEndMs ?? cue.endMs - cue.startMs) / 1000,
        charIndexInLine: i,
        isRtl: hasRtl,
      });
    }

    return items;
  }

  public getOrRasterizeGlyph(
    fontFamily: StyleRule['fontFamily'],
    glyphId: number,
    rasterPx = 64
  ): AtlasGlyph | null {
    const key = `${fontFamily}:${glyphId}:${rasterPx}`;
    const existing = this.glyphCache.get(key);
    if (existing) return existing;

    const loaded = this.fonts.get(fontFamily) ?? this.fonts.get('DejaVuSans-Bold');
    if (!loaded) return null;

    const cmds = loaded.font.glyphToJson(glyphId);
    const extents = loaded.font.glyphExtents(glyphId);

    const pad = 10; // Padding for SDF & outline expansion
    const scale = rasterPx / loaded.upem;

    if (!cmds || cmds.length === 0 || !extents || extents.width === 0 || extents.height === 0) {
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

    // Rasterize crisp outline from HarfBuzz WASM path commands onto an offscreen canvas
    const canvas = document.createElement('canvas');
    canvas.width = boxW;
    canvas.height = boxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, boxW, boxH);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    // HarfBuzz font Y-axis is up; canvas Y-axis is down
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

    // Shelf-pack into 1024x1024 atlas
    if (this.shelfX + boxW + 2 >= this.atlasSize) {
      this.shelfX = 2;
      this.shelfY += this.shelfRowH + 2;
      this.shelfRowH = 0;
    }
    if (this.shelfY + boxH + 2 >= this.atlasSize) {
      // Atlas full: reset cleanly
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

    // Compute exact Euclidean distance transform (8SSEDT / bounded window) so GLSL gets smooth SDF + crisp alpha
    const sdfSpread = 8.0;
    const inside = new Float32Array(boxW * boxH);
    for (let i = 0; i < boxW * boxH; i++) {
      inside[i] = img[i * 4 + 3] / 255.0;
    }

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
        // Sub-pixel adjustment from alpha coverage at edge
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
      bearingX: minX - pad,
      bearingY: maxY + pad,
      advanceX: 0,
    };

    this.glyphCache.set(key, glyph);
    return glyph;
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
      return {
        dx: 0,
        dy: 0,
        scale: 1,
        rot: 0,
        karaokeProgress: 0,
        glowIntensity: 0,
        alpha: 1,
        chromaSplit: 0,
      };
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
