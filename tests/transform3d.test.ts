import assert from 'node:assert/strict';
import test from 'node:test';
import { Canvas2DFallbackRenderer } from '../src/engine/canvas2dFallbackRenderer';
import {
  buildCueTransformMatrix,
  composeTransform3DWithPreview,
  evaluateCue3DEffect,
  hasActive3DTransform,
  parseCssTransform3D,
  parseCssTransformOrigin,
  projectPointWithMatrix,
} from '../src/engine/transform3d';
import { evaluateGlyphAnimationFallback, WasmTextPipeline } from '../src/engine/wasmTextPipeline';
import {
  evaluateKeyframePosition,
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('parseCssTransform3D parses CSS 3D functions, angle/length units, and none', () => {
  const parsed = parseCssTransform3D(
    'perspective(600px) rotateX(0.5rad) rotateY(0.25turn) rotateZ(-15deg) translate3d(10vw, 5vh, -2em) scale(1.2, 0.8)',
    1920,
    1080,
    50
  );
  assert.ok(parsed);
  assert.equal(parsed.perspectivePx, 600);
  assert.ok(Math.abs((parsed.rotateXDeg ?? 0) - 28.6479) < 0.01);
  assert.equal(parsed.rotateYDeg, 90);
  assert.equal(parsed.rotateZDeg, -15);
  assert.equal(parsed.translateXPx, 192);
  assert.equal(parsed.translateYPx, 54);
  assert.equal(parsed.translateZPx, -100);
  assert.equal(parsed.scaleX, 1.2);
  assert.equal(parsed.scaleY, 0.8);
  assert.equal(hasActive3DTransform(parsed), true);

  const reset = parseCssTransform3D('none');
  assert.ok(reset);
  assert.equal(hasActive3DTransform(reset), false);
});

test('parseCssTransformOrigin supports keywords, swapped order, and percentages', () => {
  assert.deepEqual(parseCssTransformOrigin('left top'), [0, 0]);
  assert.deepEqual(parseCssTransformOrigin('bottom right'), [1, 1]);
  assert.deepEqual(parseCssTransformOrigin('center'), [0.5, 0.5]);
  assert.deepEqual(parseCssTransformOrigin('25% 75%'), [0.25, 0.75]);
});

test('buildCueTransformMatrix matches 2D NDC when flat and foreshortens with perspective', () => {
  const W = 1920;
  const H = 1080;
  const flatMat = buildCueTransformMatrix(W, H, W / 2, H / 2, {}, 1);
  const p0 = projectPointWithMatrix(flatMat, W, H, 320, 740, 0);
  assert.ok(Math.abs(p0.x - 320) < 1e-3);
  assert.ok(Math.abs(p0.y - 740) < 1e-3);
  assert.ok(Math.abs(p0.w - 1) < 1e-4);

  // Perspective foreshortening: +Z toward viewer enlarges distance from pivot; -Z shrinks it
  const perspMat = buildCueTransformMatrix(
    W,
    H,
    W / 2,
    H / 2,
    { perspectivePx: 500, translateZPx: 0 },
    1
  );
  const near = projectPointWithMatrix(perspMat, W, H, W / 2 + 100, H / 2, 100);
  const far = projectPointWithMatrix(perspMat, W, H, W / 2 + 100, H / 2, -100);
  assert.ok(near.x - W / 2 > 100, 'Near point (+Z) should expand away from pivot');
  assert.ok(far.x - W / 2 < 100, 'Far point (-Z) should shrink toward pivot');

  // Behind-camera clamp prevents division by zero or negative w inversion
  const behind = projectPointWithMatrix(perspMat, W, H, W / 2 + 50, H / 2, 900);
  assert.ok(behind.w >= 0.05);
  assert.ok(Number.isFinite(behind.x) && Number.isFinite(behind.y));

  // Preview composition combines cue rotation with Shader Lab orbit
  const composed = composeTransform3DWithPreview(
    { perspectivePx: 800, rotateXDeg: 10 },
    { perspectivePx: 600, rotateXDeg: 20, rotateYDeg: -15, rotateZDeg: 5 }
  );
  assert.equal(composed.perspectivePx, 600);
  assert.equal(composed.rotateXDeg, 30);
  assert.equal(composed.rotateYDeg, -15);
  assert.equal(composed.rotateZDeg, 5);
});

test('csSubParser parses transform, transform-origin, @keyframes 3D tracks, and 3D presets', () => {
  const src = `<body>
  <span id="c1" class="crawl">
    Galaxy title
    time = 00:01.00, 3.000
  </span>
</body>
<styles>
body { font-family: DejaVuSans-Bold; font-size: 64px; }
.crawl {
  effect: tilt-crawl;
  transform: perspective(700px) rotateX(30deg);
  transform-origin: center bottom;
  animation: flyIn 2s linear both;
}
.flip {
  effect: flip-3d;
}
.spin {
  effect: carousel-3d;
}
@keyframes flyIn {
  from { transform: perspective(700px) rotateY(-40deg) translateZ(-120px); }
  to { transform: perspective(700px) rotateY(40deg) translateZ(120px); }
}
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.equal(doc.styles['.crawl'].effect, 'tilt-crawl');
  assert.equal(doc.styles['.flip'].effect, 'flip-3d');
  assert.equal(doc.styles['.spin'].effect, 'carousel-3d');
  assert.deepEqual(doc.styles['.crawl'].transformOrigin, [0.5, 1]);
  assert.equal(doc.styles['.crawl'].transform3d?.rotateXDeg, 30);

  const mid = evaluateKeyframePosition(2000, 1000, 3000, doc.styles['.crawl'], doc.keyframes);
  assert.ok(mid?.transform3d);
  assert.ok(Math.abs((mid.transform3d.rotateYDeg ?? 0) - 0) < 0.01);
  assert.ok(Math.abs((mid.transform3d.translateZPx ?? 0) - 0) < 0.01);

  const qtr = evaluateKeyframePosition(1500, 1000, 3000, doc.styles['.crawl'], doc.keyframes);
  assert.ok(qtr?.transform3d);
  assert.ok(Math.abs((qtr.transform3d.rotateYDeg ?? 0) - -20) < 0.5);
  assert.ok(Math.abs((qtr.transform3d.translateZPx ?? 0) - -60) < 0.5);

  // Round-trip serialization preserves transform, transform-origin, and 3D effect
  const out = serializeCsSubDocument(doc);
  assert.ok(out.includes('effect: tilt-crawl;'));
  assert.ok(out.includes('transform:'));
  assert.ok(out.includes('transform-origin: 50% 100%;'));

  // Built-in cue-plane 3D effect evaluation
  const tilt = evaluateCue3DEffect(2000, 1000, 4000, 'tilt-crawl', 1, 1, 1080);
  assert.ok(tilt && (tilt.perspectivePx ?? 0) > 0 && (tilt.rotateXDeg ?? 0) > 0);
  const carousel = evaluateCue3DEffect(2000, 1000, 4000, 'carousel-3d', 1, 1, 1080);
  assert.ok(carousel && (carousel.perspectivePx ?? 0) > 0);
});

test('flip-3d produces staggered per-glyph rotX/rotY/tz animation', () => {
  const start = evaluateGlyphAnimationFallback(1.02, 0, 1.0, 1.5, 1.0, 3.0, 'flip-3d', 1, 1);
  const later = evaluateGlyphAnimationFallback(1.6, 0, 1.0, 1.5, 1.0, 3.0, 'flip-3d', 1, 1);
  assert.ok((start.rotX ?? 0) < -0.5, 'Glyph should begin flipped back along X axis');
  assert.ok(Math.abs(later.rotX ?? 0) < 0.25, 'Glyph should settle flat after flip-in');
  assert.ok(typeof start.tz === 'number' && typeof start.rotY === 'number');
});

test('Canvas2DFallbackRenderer applies 2D affine approximation for 3D cues without throwing', () => {
  const ops: string[] = [];
  const fakeCtx = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: () => ops.push('translate'),
    rotate: () => ops.push('rotate'),
    scale: () => ops.push('scale'),
    clearRect: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    arc: () => {},
    fill: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (t: string) => ({ width: t.length * 24 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    filter: 'none',
  };

  const doc = parseCsSubSource(`<body>
  <span id="c3d" class="hero3d">
    Perspective Test
    time = 00:00.00, 4.000
  </span>
</body>
<styles>
body { font-family: DejaVuSans-Bold; font-size: 64px; }
.hero3d {
  effect: flip-3d;
  transform: perspective(700px) rotateX(24deg) rotateY(-18deg) rotateZ(4deg);
}
</styles>`);

  const renderer = new Canvas2DFallbackRenderer();
  const pipeline = new WasmTextPipeline();
  const res = renderer.renderFrame(
    fakeCtx as unknown as CanvasRenderingContext2D,
    1280,
    720,
    250,
    'bauhaus-grid',
    doc.cues,
    doc.styles,
    pipeline,
    false,
    { bass: 0, mid: 0, treble: 0, rms: 0 },
    undefined,
    undefined,
    doc.keyframes
  );

  assert.ok(res.renderedGlyphs > 0);
  assert.ok(ops.includes('scale'), 'Expected Canvas2D affine foreshortening scale call');
  assert.ok(ops.includes('rotate'), 'Expected Canvas2D affine roll rotate call');
});
