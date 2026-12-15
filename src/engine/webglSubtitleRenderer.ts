import {
  BACKDROP_FRAG_SRC,
  BACKDROP_VERT_SRC,
  GLYPH_VERT_SRC,
} from '../shaders/glslShaders';
import type {
  BackdropPattern,
  ShaderUniformParams,
  StyleRule,
  SubtitleCue,
} from '../types/subtitle';
import type { WasmTextPipeline } from './wasmTextPipeline';

const PATTERN_INDEX: Record<BackdropPattern, number> = {
  'bauhaus-grid': 0,
  'smpte-bars': 1,
  'radial-reticle': 2,
  'chroma-gradient': 3,
};

function hexToRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b, alpha];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : alpha;
    return [
      Number.isFinite(r) ? r : 1,
      Number.isFinite(g) ? g : 1,
      Number.isFinite(b) ? b : 1,
      Number.isFinite(a) ? a : alpha,
    ];
  }
  return [1, 1, 1, alpha];
}

export interface ShaderCompileResult {
  ok: boolean;
  error?: string;
}

export class WebGLSubtitleRenderer {
  private gl: WebGL2RenderingContext;
  private backdropProg: WebGLProgram | null = null;
  private glyphProg: WebGLProgram | null = null;
  private emptyVao: WebGLVertexArrayObject | null = null;
  private glyphVao: WebGLVertexArrayObject | null = null;
  private instanceBuffer: WebGLBuffer | null = null;
  private atlasTex: WebGLTexture | null = null;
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

  public init(initialGlyphFragSrc: string): ShaderCompileResult {
    const gl = this.gl;

    const backdropRes = this.buildProgram(BACKDROP_VERT_SRC, BACKDROP_FRAG_SRC);
    if (!backdropRes.program) {
      return { ok: false, error: backdropRes.error };
    }
    this.backdropProg = backdropRes.program;

    const glyphRes = this.updateGlyphShader(initialGlyphFragSrc);
    if (!glyphRes.ok) {
      return glyphRes;
    }

    this.emptyVao = gl.createVertexArray();
    this.glyphVao = gl.createVertexArray();
    gl.bindVertexArray(this.glyphVao);

    // Quad corner vertices (0..1)
    const quadVerts = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    const quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instanced buffer: 14 floats = 56 bytes stride
    this.instanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

    const stride = 14 * 4;
    // loc 1: a_rect (vec4)
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    // loc 2: a_uvRect (vec4)
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    // loc 3: a_anim (vec4)
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    // loc 4: a_rotScale (vec2)
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);

    gl.bindVertexArray(null);

    // Atlas texture (RG8)
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return { ok: true };
  }

  public updateGlyphShader(fragSrc: string): ShaderCompileResult {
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
    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, vertSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(vs) || 'Vertex shader compile error';
      gl.deleteShader(vs);
      return { program: null, error: log };
    }

    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, fragSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs) || 'Fragment shader compile error';
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { program: null, error: log };
    }

    const prog = gl.createProgram()!;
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
    pattern: BackdropPattern
  ): void {
    const gl = this.gl;
    if (!this.backdropProg) return;
    gl.useProgram(this.backdropProg);
    gl.bindVertexArray(this.emptyVao);
    gl.uniform2f(gl.getUniformLocation(this.backdropProg, 'u_resolution'), width, height);
    gl.uniform1f(gl.getUniformLocation(this.backdropProg, 'u_time'), timeMs / 1000);
    gl.uniform1i(
      gl.getUniformLocation(this.backdropProg, 'u_pattern'),
      PATTERN_INDEX[pattern] ?? 0
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
    debugTestBackdrop = true
  ): { renderedGlyphs: number } {
    const gl = this.gl;
    if (gl.canvas.width !== width || gl.canvas.height !== height) {
      gl.canvas.width = width;
      gl.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Optional Pass 1: Procedural Test Backdrop (disabled when compositing over decoded video)
    if (debugTestBackdrop) {
      this.renderTestBackdrop(width, height, timeMs, pattern);
    } else {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    const glyphProg = this.glyphProg;
    if (!pipeline.ready || !glyphProg || activeCues.length === 0) {
      return { renderedGlyphs: 0 };
    }

    // Pass 2: Shape & Evaluate WASM Animation Kernel per active cue
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let totalRendered = 0;
    const timeSec = timeMs / 1000;
    const rasterPx = 64;
    const resScale = height / 1080;

    // Stack multiple simultaneous cues cleanly upward
    activeCues.forEach((cue, stackIdx) => {
      const style = styles[cue.selector] ?? styles.base;
      if (!style) return;

      const shaped = pipeline.shapeCue(cue, style);
      if (shaped.length === 0) return;

      const scaledFontPx = style.fontSize * resScale;
      const glyphScale = scaledFontPx / rasterPx;
      const totalWidth = shaped.reduce((acc, g) => acc + g.xAdvance * resScale, 0);

      let cursorX = (width - totalWidth) * 0.5;
      if (style.align === 'left') cursorX = width * 0.08;
      if (style.align === 'right') cursorX = width * 0.92 - totalWidth;

      const baselineY =
        height - (style.bottomMargin + stackIdx * (style.fontSize * 1.35)) * resScale;

      let count = 0;
      for (let i = 0; i < shaped.length && count < this.maxInstances; i++) {
        const item = shaped[i];
        const glyph = pipeline.getOrRasterizeGlyph(style.fontFamily, item.glyphId, rasterPx);

        const anim = pipeline.evaluateGlyphAnimationWasm(
          timeSec,
          i,
          shaped.length,
          item.sylStartSec,
          item.sylEndSec,
          cue.startMs / 1000,
          cue.endMs / 1000,
          style.effect,
          style.effectIntensity,
          style.effectSpeed
        );

        if (glyph && glyph.width > 0 && glyph.height > 0) {
          const x = cursorX + (item.xOffset * resScale + glyph.bearingX * glyphScale) + anim.dx * resScale;
          const y = baselineY - (item.yOffset * resScale + glyph.bearingY * glyphScale) + anim.dy * resScale;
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

        cursorX += item.xAdvance * resScale;
      }

      if (count === 0) return;

      // Upload atlas whenever this WebGL context's texture is behind pipeline version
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
      gl.uniform1f(
        gl.getUniformLocation(glyphProg, 'u_outlineWidth'),
        style.outlineWidth
      );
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

      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      totalRendered += count;
    });

    gl.bindVertexArray(null);
    return { renderedGlyphs: totalRendered };
  }

  public dispose(): void {
    const gl = this.gl;
    if (this.backdropProg) gl.deleteProgram(this.backdropProg);
    if (this.glyphProg) gl.deleteProgram(this.glyphProg);
    if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
    if (this.glyphVao) gl.deleteVertexArray(this.glyphVao);
    if (this.instanceBuffer) gl.deleteBuffer(this.instanceBuffer);
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
  }
}
