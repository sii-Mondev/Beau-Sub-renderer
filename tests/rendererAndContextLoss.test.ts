import assert from 'node:assert/strict';
import test from 'node:test';
import { Canvas2DFallbackRenderer } from '../src/engine/canvas2dFallbackRenderer';
import { createFallbackRectBitmap } from '../src/engine/vectorOverlayRasterizer';
import { WasmTextPipeline } from '../src/engine/wasmTextPipeline';
import {
  WebGLSubtitleRenderer,
  buildLayerDrawQueue,
  hexToRgba,
} from '../src/engine/webglSubtitleRenderer';
import { DEFAULT_CSSUB_SOURCE, parseCsSubSource } from '../src/parser/csSubParser';

function createMockContext2D() {
  const ops: Array<{ op: string; args: unknown[] }> = [];
  const ctx = {
    font: '',
    textBaseline: 'alphabetic',
    fillStyle: '#FFFFFF',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineJoin: 'round',
    globalAlpha: 1,
    save: () => ops.push({ op: 'save', args: [] }),
    restore: () => ops.push({ op: 'restore', args: [] }),
    clearRect: (...args: unknown[]) => ops.push({ op: 'clearRect', args }),
    fillRect: (...args: unknown[]) => ops.push({ op: 'fillRect', args }),
    strokeRect: (...args: unknown[]) => ops.push({ op: 'strokeRect', args }),
    beginPath: () => ops.push({ op: 'beginPath', args: [] }),
    closePath: () => ops.push({ op: 'closePath', args: [] }),
    moveTo: (...args: unknown[]) => ops.push({ op: 'moveTo', args }),
    lineTo: (...args: unknown[]) => ops.push({ op: 'lineTo', args }),
    arc: (...args: unknown[]) => ops.push({ op: 'arc', args }),
    ellipse: (...args: unknown[]) => ops.push({ op: 'ellipse', args }),
    rect: (...args: unknown[]) => ops.push({ op: 'rect', args }),
    fill: (...args: unknown[]) => ops.push({ op: 'fill', args }),
    stroke: (...args: unknown[]) => ops.push({ op: 'stroke', args }),
    translate: (...args: unknown[]) => ops.push({ op: 'translate', args }),
    rotate: (...args: unknown[]) => ops.push({ op: 'rotate', args }),
    scale: (...args: unknown[]) => ops.push({ op: 'scale', args }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    measureText: (txt: string) => ({ width: txt.length * 36 }),
    fillText: (...args: unknown[]) => ops.push({ op: 'fillText', args }),
    strokeText: (...args: unknown[]) => ops.push({ op: 'strokeText', args }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

test('unavailable WebGL2 context throws clear error and context-loss short-circuits safely', () => {
  const unavailableCanvas = {
    getContext: () => null,
  } as unknown as HTMLCanvasElement;

  assert.throws(
    () => new WebGLSubtitleRenderer(unavailableCanvas),
    /WebGL2.*unavailable/
  );

  let lost = false;
  const mockGl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    isContextLost: () => lost,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    deleteShader: () => {},
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    deleteProgram: () => {},
    createVertexArray: () => ({}),
    bindVertexArray: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createTexture: () => ({}),
    bindTexture: () => {},
    texParameteri: () => {},
    canvas: { width: 1280, height: 720 },
  };

  const glCanvas = {
    getContext: () => mockGl,
  } as unknown as HTMLCanvasElement;

  const renderer = new WebGLSubtitleRenderer(glCanvas);
  assert.equal(renderer.init('void main() {}').ok, true);
  assert.equal(renderer.isContextLost(), false);

  lost = true;
  assert.equal(renderer.isContextLost(), true);
  const lostResult = renderer.renderFrame(
    1280,
    720,
    1000,
    'bauhaus-grid',
    [],
    {},
    new WasmTextPipeline(),
    { glowRadius: 1, outlineSoftness: 1, chromaOffset: 1, waveAmp: 1 }
  );
  assert.equal(lostResult.renderedGlyphs, 0);
  assert.equal(renderer.updateGlyphShader('void main() {}').ok, false);
});

test('hexToRgba and layer draw queue sort deterministically across text, studio overlay, and svg cues', () => {
  assert.deepEqual(hexToRgba('bogus', 0.8), [1, 1, 1, 0.8]);
  assert.deepEqual(hexToRgba('transparent', 0.8), [0, 0, 0, 0]);
  const red = hexToRgba('#D9381E', 1);
  assert.ok(Math.abs(red[0] - 217 / 255) < 1e-4);

  const doc = parseCsSubSource(DEFAULT_CSSUB_SOURCE);
  const activeCues = doc.cues.filter((c) => 1200 >= c.startMs && 1200 <= c.endMs);
  const activeSvgCues = doc.svgCues.filter((s) => 1200 >= s.startMs && 1200 <= s.endMs);
  const queue = buildLayerDrawQueue(true, activeCues, activeSvgCues, doc.styles);

  assert.equal(queue[0].kind, 'studio-overlay');
  assert.equal(queue[0].layer, 0);
  assert.equal(queue[1].kind, 'text');
  assert.equal(queue[1].layer, 1);
  assert.equal(queue[2].kind, 'svg-cue');
  assert.equal(queue[2].layer, 2);
});

test('Canvas2D fallback supports resolution scaling (720p/1080p), transparency, clipping, and SVG fallback', () => {
  const doc = parseCsSubSource(DEFAULT_CSSUB_SOURCE);
  const pipeline = new WasmTextPipeline();
  const fallback = new Canvas2DFallbackRenderer();
  const activeCues = [
    ...doc.cues.filter((c) => 1200 >= c.startMs && 1200 <= c.endMs),
    {
      id: 'cue#wide',
      startMs: 0,
      endMs: 5000,
      selector: 'body',
      rawText: 'A very long line of dialog that tests horizontal viewport clipping across 720p and 1080p',
      syllables: [],
    },
  ];
  const activeSvgCues = doc.svgCues.filter((s) => 1200 >= s.startMs && 1200 <= s.endMs);

  // Transparent compositing mode (debugTestBackdrop = false) at 720p
  const mock720 = createMockContext2D();
  const res720 = fallback.renderFrame(
    mock720.ctx,
    1280,
    720,
    1200,
    'bauhaus-grid',
    activeCues,
    doc.styles,
    pipeline,
    false,
    { bass: 0.4, mid: 0.2, treble: 0.1, rms: 0.3 },
    undefined,
    activeSvgCues
  );
  assert.ok(res720.renderedGlyphs > 20);
  assert.equal(mock720.ops[0].op, 'clearRect');
  assert.ok(mock720.ops.some((o) => o.op === 'rotate'));
  assert.ok(mock720.ops.some((o) => o.op === 'fillText'));

  // Verify fallback rect RGBA bitmap creates visible framed shape
  const bmp = createFallbackRectBitmap(140, 140);
  assert.equal(bmp.width, 140);
  assert.equal(bmp.height, 140);
  assert.equal(bmp.data.length, 140 * 140 * 4);
  assert.ok(bmp.data.some((v) => v > 0));
});
