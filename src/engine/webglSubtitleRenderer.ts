import {
  evaluateSvgEffect,
  resolveCueLayer,
  resolveSvgLayer,
  sanitizeCssColor,
} from '../parser/csSubParser';
import {
  BACKDROP_FRAG_SRC,
  BACKDROP_VERT_SRC,
  GLYPH_VERT_SRC,
  OVERLAY_FRAG_SRC,
  OVERLAY_VERT_SRC,
} from '../shaders/glslShaders';
import type {
  AudioBandLevels,
  BackdropPattern,
  ShaderUniformParams,
  StyleRule,
  SubtitleCue,
  SvgCue,
  VectorOverlayConfig,
} from '../types/subtitle';
import type { WasmTextPipeline } from './wasmTextPipeline';

const PATTERN_INDEX: Record<BackdropPattern, number> = {
  'bauhaus-grid': 0,
  'smpte-bars': 1,
  'radial-reticle': 2,
  'chroma-gradient': 3,
};

export function hexToRgba(
  hex: string,
  alpha = 1
): [number, number, number, number] {
  const sanitized = sanitizeCssColor(hex, '#FFFFFF', false).color;
  const clean = sanitized.replace('#', '');
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b, alpha];
  }
  if (clean.length >= 6 && /^[0-9a-fA-F]+$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const a =
      clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : alpha;
    return [
      Number.isFinite(r) ? r : 1,
      Number.isFinite(g) ? g : 1,
      Number.isFinite(b) ? b : 1,
      Number.isFinite(a) ? a : alpha,
    ];
  }
  return [1, 1, 1, alpha];
}

export type LayerQueueItem =
  | { kind: 'studio-overlay'; id: string; layer: number; order: number }
  | {
      kind: 'text';
      id: string;
      layer: number;
      order: number;
      cue: SubtitleCue;
      stackIdx: number;
    }
  | {
      kind: 'svg-cue';
      id: string;
      layer: number;
      order: number;
      svgCue: SvgCue;
    };

export function buildLayerDrawQueue(
  hasStudioOverlay: boolean,
  activeCues: SubtitleCue[],
  activeSvgCues: SvgCue[],
  styles: Record<string, StyleRule>
): LayerQueueItem[] {
  const queue: LayerQueueItem[] = [];
  let order = 0;

  if (hasStudioOverlay) {
    queue.push({
      kind: 'studio-overlay',
      id: 'studio-overlay',
      layer: 0,
      order: order++,
    });
  }

  activeCues.forEach((cue, stackIdx) => {
    queue.push({
      kind: 'text',
      id: cue.id,
      layer: resolveCueLayer(cue, styles),
      order: order++,
      cue,
      stackIdx,
    });
  });

  for (const svgCue of activeSvgCues) {
    queue.push({
      kind: 'svg-cue',
      id: svgCue.id,
      layer: resolveSvgLayer(svgCue, styles),
      order: order++,
      svgCue,
    });
  }

  queue.sort((a, b) => a.layer - b.layer || a.order - b.order);
  return queue;
}

export interface ShaderCompileResult {
  ok: boolean;
  error?: string;
}

interface CachedSvgTexture {
  tex: WebGLTexture;
  width: number;
  height: number;
  xml: string;
}

export class WebGLSubtitleRenderer {
  private gl: WebGL2RenderingContext;
  private backdropProg: WebGLProgram | null = null;
  private overlayProg: WebGLProgram | null = null;
  private glyphProg: WebGLProgram | null = null;
  private emptyVao: WebGLVertexArrayObject | null = null;
  private overlayVao: WebGLVertexArrayObject | null = null;
  private overlayQuadVbo: WebGLBuffer | null = null;
  private glyphVao: WebGLVertexArrayObject | null = null;
  private quadVbo: WebGLBuffer | null = null;
  private instanceBuffer: WebGLBuffer | null = null;
  private atlasTex: WebGLTexture | null = null;
  private overlayTex: WebGLTexture | null = null;
  private overlayTexWidth = 0;
  private overlayTexHeight = 0;
  private svgCueTextures = new Map<string, CachedSvgTexture>();
  private uploadedAtlasVersion = -1;
  private maxInstances = 2048;
  private instanceData = new Float32Array(2048 * 14); // 14 floats per glyph instance

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
    });
    if (!gl) {
      throw new Error('WebGL2 (OpenGL ES 3.0) context is unavailable in this browser.');
    }
    this.gl = gl;
  }

  public isContextLost(): boolean {
    return typeof this.gl.isContextLost === 'function' && this.gl.isContextLost();
  }

  public init(initialGlyphFragSrc: string): ShaderCompileResult {
    const gl = this.gl;
    if (this.isContextLost()) {
      return { ok: false, error: 'WebGL2 context lost during initialization' };
    }

    const backdropRes = this.buildProgram(BACKDROP_VERT_SRC, BACKDROP_FRAG_SRC);
    if (!backdropRes.program) {
      return { ok: false, error: backdropRes.error };
    }
    this.backdropProg = backdropRes.program;

    const overlayRes = this.buildProgram(OVERLAY_VERT_SRC, OVERLAY_FRAG_SRC);
    if (!overlayRes.program) {
      return { ok: false, error: overlayRes.error };
    }
    this.overlayProg = overlayRes.program;

    const glyphRes = this.updateGlyphShader(initialGlyphFragSrc);
    if (!glyphRes.ok) {
      return glyphRes;
    }

    this.emptyVao = gl.createVertexArray();
    this.glyphVao = gl.createVertexArray();
    gl.bindVertexArray(this.glyphVao);

    const quadVerts = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    this.quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.instanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

    const stride = 14 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);

    gl.bindVertexArray(null);

    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.overlayVao = gl.createVertexArray();
    gl.bindVertexArray(this.overlayVao);
    this.overlayQuadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.overlayQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.overlayTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return { ok: true };
  }

  public uploadOverlayBitmap(width: number, height: number, data: Uint8Array): void {
    const gl = this.gl;
    if (this.isContextLost() || !this.overlayTex || width <= 0 || height <= 0) return;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data
    );
    this.overlayTexWidth = width;
    this.overlayTexHeight = height;
  }

  public clearOverlayBitmap(): void {
    this.overlayTexWidth = 0;
    this.overlayTexHeight = 0;
  }

  public hasSvgCueTexture(selector: string, xml: string): boolean {
    const existing = this.svgCueTextures.get(selector);
    return existing !== undefined && existing.xml === xml;
  }

  public uploadSvgCueBitmap(
    selector: string,
    xml: string,
    width: number,
    height: number,
    data: Uint8Array
  ): void {
    const gl = this.gl;
    if (this.isContextLost() || width <= 0 || height <= 0) return;

    let entry = this.svgCueTextures.get(selector);
    if (!entry) {
      const tex = gl.createTexture();
      if (!tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      entry = { tex, width, height, xml };
      this.svgCueTextures.set(selector, entry);
    }

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, entry.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data
    );
    entry.width = width;
    entry.height = height;
    entry.xml = xml;
  }

  public pruneSvgCueTextures(validSelectors: Set<string>): void {
    const gl = this.gl;
    for (const [key, entry] of this.svgCueTextures.entries()) {
      if (!validSelectors.has(key)) {
        gl.deleteTexture(entry.tex);
        this.svgCueTextures.delete(key);
      }
    }
  }

  public updateGlyphShader(fragSrc: string): ShaderCompileResult {
    if (this.isContextLost()) {
      return { ok: false, error: 'WebGL2 context lost' };
    }
    const res = this.buildProgram(GLYPH_VERT_SRC, fragSrc);
    if (!res.program) {
      return { ok: false, error: res.error };
    }
    if (this.glyphProg) {
      this.gl.deleteProgram(this.glyphProg);
    }
    this.glyphProg = res.program;
    return { ok: true };
  }

  private buildProgram(
    vertSrc: string,
    fragSrc: string
  ): { program: WebGLProgram | null; error?: string } {
    const gl = this.gl;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    if (!vs) return { program: null, error: 'Unable to allocate vertex shader' };
    gl.shaderSource(vs, vertSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(vs) || 'Vertex shader compile error';
      gl.deleteShader(vs);
      return { program: null, error: log };
    }

    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!fs) {
      gl.deleteShader(vs);
      return { program: null, error: 'Unable to allocate fragment shader' };
    }
    gl.shaderSource(fs, fragSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs) || 'Fragment shader compile error';
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { program: null, error: log };
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { program: null, error: 'Unable to allocate shader program' };
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Shader link error';
      gl.deleteProgram(prog);
      return { program: null, error: log };
    }

    return { program: prog };
  }

  public renderTestBackdrop(
    width: number,
    height: number,
    timeMs: number,
    pattern: BackdropPattern,
    audioBands: AudioBandLevels = { bass: 0, mid: 0, treble: 0, rms: 0 }
  ): void {
    const gl = this.gl;
    if (!this.backdropProg || this.isContextLost()) return;
    gl.useProgram(this.backdropProg);
    gl.bindVertexArray(this.emptyVao);
    gl.uniform2f(gl.getUniformLocation(this.backdropProg, 'u_resolution'), width, height);
    gl.uniform1f(gl.getUniformLocation(this.backdropProg, 'u_time'), timeMs / 1000);
    gl.uniform1i(
      gl.getUniformLocation(this.backdropProg, 'u_pattern'),
      PATTERN_INDEX[pattern] ?? 0
    );
    gl.uniform4f(
      gl.getUniformLocation(this.backdropProg, 'u_audioBands'),
      audioBands.bass,
      audioBands.mid,
      audioBands.treble,
      audioBands.rms
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawOverlayQuad(
    tex: WebGLTexture,
    width: number,
    height: number,
    drawX: number,
    drawY: number,
    drawW: number,
    drawH: number,
    opacity: number,
    rotationRad: number
  ): void {
    const gl = this.gl;
    if (!this.overlayProg || !this.overlayVao || this.isContextLost()) return;

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.useProgram(this.overlayProg);
    gl.bindVertexArray(this.overlayVao);
    gl.uniform2f(gl.getUniformLocation(this.overlayProg, 'u_resolution'), width, height);
    gl.uniform4f(
      gl.getUniformLocation(this.overlayProg, 'u_overlayRect'),
      drawX,
      drawY,
      drawW,
      drawH
    );
    gl.uniform1f(gl.getUniformLocation(this.overlayProg, 'u_rotation'), rotationRad);
    gl.uniform1i(gl.getUniformLocation(this.overlayProg, 'u_overlayTex'), 1);
    gl.uniform1f(gl.getUniformLocation(this.overlayProg, 'u_opacity'), opacity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  public renderFrame(
    width: number,
    height: number,
    timeMs: number,
    pattern: BackdropPattern,
    activeCues: SubtitleCue[],
    styles: Record<string, StyleRule>,
    pipeline: WasmTextPipeline,
    uniformParams: ShaderUniformParams,
    debugTestBackdrop = true,
    audioBands: AudioBandLevels = { bass: 0, mid: 0, treble: 0, rms: 0 },
    vectorOverlay?: Pick<
      VectorOverlayConfig,
      'enabled' | 'x' | 'y' | 'scale' | 'opacity' | 'audioScaleReact'
    >,
    activeSvgCues: SvgCue[] = []
  ): { renderedGlyphs: number } {
    if (this.isContextLost() || width <= 0 || height <= 0) {
      return { renderedGlyphs: 0 };
    }

    const gl = this.gl;
    if (gl.canvas.width !== width || gl.canvas.height !== height) {
      gl.canvas.width = width;
      gl.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    if (debugTestBackdrop) {
      this.renderTestBackdrop(width, height, timeMs, pattern, audioBands);
    } else {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const timeSec = timeMs / 1000;
    const resScale = height / 1080;

    const hasStudioOverlay = Boolean(
      vectorOverlay?.enabled &&
        this.overlayTex &&
        this.overlayTexWidth > 0 &&
        this.overlayTexHeight > 0
    );

    const textCuesForQueue =
      pipeline.ready && pipeline.hasLoadedFonts() && this.glyphProg
        ? activeCues
        : [];
    const drawQueue = buildLayerDrawQueue(
      hasStudioOverlay,
      textCuesForQueue,
      activeSvgCues,
      styles
    );

    let totalRendered = 0;
    const rasterPx = 64;

    for (const item of drawQueue) {
      if (item.kind === 'studio-overlay') {
        if (vectorOverlay && this.overlayTex) {
          const reactiveBoost = 1 + audioBands.bass * vectorOverlay.audioScaleReact * 0.28;
          const drawW = Math.min(
            width * 0.96,
            this.overlayTexWidth * vectorOverlay.scale * resScale * reactiveBoost
          );
          const drawH = Math.min(
            height * 0.92,
            this.overlayTexHeight * vectorOverlay.scale * resScale * reactiveBoost
          );
          const drawX = Math.max(
            0,
            Math.min(width - drawW, vectorOverlay.x * width - drawW * 0.5)
          );
          const drawY = Math.max(
            0,
            Math.min(height - drawH, vectorOverlay.y * height - drawH * 0.5)
          );
          this.drawOverlayQuad(
            this.overlayTex,
            width,
            height,
            drawX,
            drawY,
            drawW,
            drawH,
            Math.max(0, Math.min(1, vectorOverlay.opacity)),
            0
          );
        }
        continue;
      }

      if (item.kind === 'svg-cue') {
        const texEntry = this.svgCueTextures.get(item.svgCue.selector);
        if (!texEntry) continue;
        const style = styles[item.svgCue.selector] ?? styles.body;
        const scale = style?.svgScale ?? 1.0;
        const baseOpacity = style?.svgOpacity ?? 1.0;
        const cxNorm = style?.x ?? 0.5;
        const cyNorm = style?.y ?? 0.5;
        const evalRes = evaluateSvgEffect(
          timeMs,
          item.svgCue.startMs,
          item.svgCue.endMs,
          style?.effect ?? 'svg-rotate',
          style?.effectIntensity ?? 1.0,
          style?.effectSpeed ?? 1.0
        );
        const drawW = Math.min(width * 0.9, texEntry.width * scale * resScale);
        const drawH = Math.min(height * 0.9, texEntry.height * scale * resScale);
        const drawX = cxNorm * width - drawW * 0.5;
        const drawY = cyNorm * height - drawH * 0.5;

        this.drawOverlayQuad(
          texEntry.tex,
          width,
          height,
          drawX,
          drawY,
          drawW,
          drawH,
          Math.max(0, Math.min(1, baseOpacity * evalRes.alpha)),
          evalRes.rotationRad
        );
        continue;
      }

      const glyphProg = this.glyphProg;
      if (!glyphProg) continue;
      const cue = item.cue;
      const style = styles[cue.selector] ?? styles.body;
      if (!style) continue;

      const shaped = pipeline.shapeCue(cue, style);
      if (shaped.length === 0) continue;

      const scaledFontPx = style.fontSize * resScale;
      const rawTotalWidth = shaped.reduce((acc, g) => acc + g.xAdvance * resScale, 0);
      const maxLineWidth = width * 0.92;
      const fitScale =
        rawTotalWidth > maxLineWidth && rawTotalWidth > 0
          ? maxLineWidth / rawTotalWidth
          : 1.0;
      const totalWidth = rawTotalWidth * fitScale;
      const glyphScale = (scaledFontPx / rasterPx) * fitScale;

      let cursorX = (width - totalWidth) * 0.5;
      if (style.align === 'left') cursorX = width * 0.08;
      if (style.align === 'right') cursorX = width * 0.92 - totalWidth;
      cursorX = Math.max(width * 0.04, Math.min(width * 0.96 - totalWidth, cursorX));

      const minBaselineY = scaledFontPx * fitScale * 1.15;
      const baselineY = Math.max(
        minBaselineY,
        Math.min(
          height - 16 * resScale,
          height -
            (style.bottomMargin + item.stackIdx * (style.fontSize * 1.35)) * resScale
        )
      );

      let count = 0;
      for (let i = 0; i < shaped.length && count < this.maxInstances; i++) {
        const sg = shaped[i];
        const glyph = pipeline.getOrRasterizeGlyph(
          style.fontFamily,
          sg.glyphId,
          rasterPx,
          Boolean(sg.isMissingGlyph)
        );

        const anim = pipeline.evaluateGlyphAnimationWasm(
          timeSec,
          i,
          shaped.length,
          sg.sylStartSec,
          sg.sylEndSec,
          cue.startMs / 1000,
          cue.endMs / 1000,
          style.effect,
          style.effectIntensity,
          style.effectSpeed
        );

        if (glyph && glyph.width > 0 && glyph.height > 0) {
          const x =
            cursorX +
            (sg.xOffset * resScale * fitScale + glyph.bearingX * glyphScale) +
            anim.dx * resScale * fitScale;
          const y =
            baselineY -
            (sg.yOffset * resScale * fitScale + glyph.bearingY * glyphScale) +
            anim.dy * resScale * fitScale;
          const w = glyph.width * glyphScale;
          const h = glyph.height * glyphScale;

          const base = count * 14;
          this.instanceData[base + 0] = x;
          this.instanceData[base + 1] = y;
          this.instanceData[base + 2] = w;
          this.instanceData[base + 3] = h;

          this.instanceData[base + 4] = glyph.u0;
          this.instanceData[base + 5] = glyph.v0;
          this.instanceData[base + 6] = glyph.u1;
          this.instanceData[base + 7] = glyph.v1;

          this.instanceData[base + 8] = anim.karaokeProgress;
          this.instanceData[base + 9] = anim.glowIntensity;
          this.instanceData[base + 10] = anim.alpha;
          this.instanceData[base + 11] = anim.chromaSplit;

          this.instanceData[base + 12] = anim.rot;
          this.instanceData[base + 13] = anim.scale;
          count++;
        }

        cursorX += sg.xAdvance * resScale * fitScale;
      }

      if (count === 0) continue;

      const atlas = pipeline.getAtlasTextureInfo();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      if (this.uploadedAtlasVersion !== atlas.version) {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RG8,
          atlas.size,
          atlas.size,
          0,
          gl.RG,
          gl.UNSIGNED_BYTE,
          atlas.data
        );
        this.uploadedAtlasVersion = atlas.version;
      }

      gl.useProgram(glyphProg);
      gl.bindVertexArray(this.glyphVao);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData.subarray(0, count * 14));

      gl.uniform2f(gl.getUniformLocation(glyphProg, 'u_resolution'), width, height);
      gl.uniform1i(gl.getUniformLocation(glyphProg, 'u_atlas'), 0);
      gl.uniform2f(
        gl.getUniformLocation(glyphProg, 'u_atlasTexel'),
        1 / atlas.size,
        1 / atlas.size
      );

      const baseCol = hexToRgba(style.color);
      const karCol = hexToRgba(style.karaokeColor);
      const outCol = hexToRgba(style.outlineColor);
      const shCol = hexToRgba(style.shadowColor, 0.72);

      gl.uniform4f(gl.getUniformLocation(glyphProg, 'u_baseColor'), ...baseCol);
      gl.uniform4f(gl.getUniformLocation(glyphProg, 'u_karaokeColor'), ...karCol);
      gl.uniform4f(gl.getUniformLocation(glyphProg, 'u_outlineColor'), ...outCol);
      gl.uniform4f(gl.getUniformLocation(glyphProg, 'u_shadowColor'), ...shCol);
      gl.uniform1f(gl.getUniformLocation(glyphProg, 'u_outlineWidth'), style.outlineWidth);
      gl.uniform1f(
        gl.getUniformLocation(glyphProg, 'u_outlineSoftness'),
        uniformParams.outlineSoftness
      );
      gl.uniform2f(
        gl.getUniformLocation(glyphProg, 'u_shadowOffset'),
        style.shadowOffset[0],
        style.shadowOffset[1]
      );
      gl.uniform1f(
        gl.getUniformLocation(glyphProg, 'u_glowRadius'),
        uniformParams.glowRadius
      );
      gl.uniform1f(
        gl.getUniformLocation(glyphProg, 'u_chromaOffset'),
        uniformParams.chromaOffset
      );
      gl.uniform4f(
        gl.getUniformLocation(glyphProg, 'u_audioBands'),
        audioBands.bass,
        audioBands.mid,
        audioBands.treble,
        audioBands.rms
      );
      gl.uniform1f(gl.getUniformLocation(glyphProg, 'u_time'), timeSec);

      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      totalRendered += count;
    }

    gl.bindVertexArray(null);
    return { renderedGlyphs: totalRendered };
  }

  public dispose(): void {
    const gl = this.gl;
    if (this.backdropProg) gl.deleteProgram(this.backdropProg);
    if (this.overlayProg) gl.deleteProgram(this.overlayProg);
    if (this.glyphProg) gl.deleteProgram(this.glyphProg);
    if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
    if (this.overlayVao) gl.deleteVertexArray(this.overlayVao);
    if (this.overlayQuadVbo) gl.deleteBuffer(this.overlayQuadVbo);
    if (this.glyphVao) gl.deleteVertexArray(this.glyphVao);
    if (this.quadVbo) gl.deleteBuffer(this.quadVbo);
    if (this.instanceBuffer) gl.deleteBuffer(this.instanceBuffer);
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    if (this.overlayTex) gl.deleteTexture(this.overlayTex);
    for (const entry of this.svgCueTextures.values()) {
      gl.deleteTexture(entry.tex);
    }
    this.svgCueTextures.clear();
  }
}
