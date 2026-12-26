import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assTimeToMs,
  compileAssCueToCss,
  computeAnimationSyncState,
} from '../src/converter/assCueCssCompiler';
import { resolveTextCuePlacement } from '../src/engine/webglSubtitleRenderer';
import {
  evaluateKeyframePosition,
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('compileAssCueToCss compiles \\move, \\fad, \\blur and \\t(\\blur) into single scoped CSS with normalized left/top %', () => {
  const compiled = compileAssCueToCss({
    id: 'cue-12',
    startTime: '0:00:10.00',
    endTime: '0:00:14.00',
    rawText:
      '{\\move(192,216,960,216,500,2500)\\fad(300,300)\\blur1\\t(1000,2000,\\blur5)}Hello',
    playResX: 1920,
    playResY: 1080,
    playbackTimeMs: 11500,
    isPlaying: false,
  });

  assert.equal(compiled.cueId, 'cue-12');
  assert.equal(compiled.durationMs, 4000);
  assert.equal(compiled.cleanText, 'Hello');
  assert.equal(compiled.hasMove, true);
  assert.equal(compiled.hasFade, true);
  assert.equal(compiled.hasBlur, true);
  assert.equal(compiled.hasBlurTransition, true);

  // Uses normalized left/top %, never transform: translate(px)
  assert.ok(compiled.keyframesCss.includes('left: 10%; top: 20%;'));
  assert.ok(compiled.keyframesCss.includes('left: 50%; top: 20%;'));
  assert.ok(!compiled.keyframesCss.includes('translate('));

  // Combined comma-separated animationCss
  assert.ok(compiled.animationCss.includes('assMove_cue-12 4000ms linear both'));
  assert.ok(compiled.animationCss.includes('assFade_cue-12 4000ms linear both'));
  assert.ok(compiled.animationCss.includes('assBlur_cue-12 4000ms linear both'));

  // Keyframe stop blocks for all three tracks
  assert.ok(compiled.keyframesCss.includes('@keyframes assMove_cue-12 {'));
  assert.ok(compiled.keyframesCss.includes('0%, 12.5% { left: 10%; top: 20%; }'));
  assert.ok(compiled.keyframesCss.includes('62.5%, 100% { left: 50%; top: 20%; }'));
  assert.ok(compiled.keyframesCss.includes('@keyframes assFade_cue-12 {'));
  assert.ok(compiled.keyframesCss.includes('7.5%, 92.5% { opacity: 1; }'));
  assert.ok(compiled.keyframesCss.includes('@keyframes assBlur_cue-12 {'));
  assert.ok(compiled.keyframesCss.includes('0%, 25% { filter: blur(1px); }'));
  assert.ok(compiled.keyframesCss.includes('50%, 100% { filter: blur(5px); }'));

  // Negative animation-delay & paused state when playback is paused mid-cue
  assert.equal(compiled.animationDelayMs, -1500);
  assert.equal(compiled.animationDelayCss, '-1500ms');
  assert.equal(compiled.animationPlayState, 'paused');
});

test('compileAssCueToCss handles overlapping \\fad(fadeIn, fadeOut) peak opacity math', () => {
  const compiled = compileAssCueToCss({
    id: 'overlap-1',
    startTime: '0:00:00.00',
    endTime: '0:00:04.00',
    rawText: '{\\fad(2500,2500)}Peak',
  });

  assert.equal(compiled.hasFade, true);
  assert.ok(compiled.keyframesCss.includes('0% { opacity: 0; }'));
  assert.ok(compiled.keyframesCss.includes('50% { opacity: 0.8; }'));
  assert.ok(compiled.keyframesCss.includes('100% { opacity: 0; }'));
  const stops = compiled.keyframes['assFade_overlap-1'];
  assert.equal(stops.length, 3);
  assert.equal(stops[1].offsetPct, 50);
  assert.equal(stops[1].opacity, 0.8);
});

test('compileAssCueToCss emits static left/top % and static filter blur when no animation exists', () => {
  const compiled = compileAssCueToCss({
    id: 'static-cue',
    startTime: '0:00:01.00',
    endTime: '0:00:03.00',
    rawText: '{\\pos(960,540)\\blur3.5}Static',
    playResX: 1920,
    playResY: 1080,
  });

  assert.equal(compiled.animationCss, '');
  assert.equal(compiled.keyframesCss, '');
  assert.equal(compiled.staticCss.left, '50%');
  assert.equal(compiled.staticCss.top, '50%');
  assert.equal(compiled.staticCss.filter, 'blur(3.5px)');
  assert.equal(compiled.staticBlurPx, 3.5);
  assert.deepEqual(compiled.staticPos, { x: 0.5, y: 0.5 });
});

test('assTimeToMs and computeAnimationSyncState clamp delays cleanly for pause/scrub sync', () => {
  assert.equal(assTimeToMs('0:00:10.00'), 10000);
  assert.equal(assTimeToMs('1:02:03.45'), 3723450);
  assert.throws(() => assTimeToMs('invalid'));

  const pausedMid = computeAnimationSyncState(10000, 4000, 11500, false);
  assert.deepEqual(pausedMid, {
    animationDelayMs: -1500,
    animationDelayCss: '-1500ms',
    animationPlayState: 'paused',
  });

  const beforeStart = computeAnimationSyncState(10000, 4000, 8000, false);
  assert.equal(beforeStart.animationDelayMs, 0);
  assert.equal(beforeStart.animationDelayCss, '0ms');

  const afterEnd = computeAnimationSyncState(10000, 4000, 18000, true);
  assert.equal(afterEnd.animationDelayMs, -4000);
  assert.equal(afterEnd.animationDelayCss, '-4000ms');
  assert.equal(afterEnd.animationPlayState, 'running');
});

test('csSubParser parses multi-animation lists, composites position/opacity/blur, and keeps fade-only cues in bottomMargin layout', () => {
  const src = `
<doctype csSub>
<body>
  <span id="c1" class="multi">Hello
    time = 00:10.000, 4.000
  </span>
  <span id="c2" class="fadeonly">Subtitle
    time = 00:10.000, 4.000
  </span>
</body>
<styles>
body {
  bottom-margin: 112px;
}
.multi {
  animation: assMove_c1 4s linear both, assFade_c1 4s linear both, assBlur_c1 4s linear both;
  animation-delay: -1500ms;
  animation-play-state: paused;
}
.fadeonly {
  animation: assFade_c2 4s linear both;
  filter: blur(2px);
}
@keyframes assMove_c1 {
  0%, 12.5% { left: 10%; top: 20%; }
  62.5%, 100% { left: 50%; top: 20%; }
}
@keyframes assFade_c1 {
  0% { opacity: 0; }
  25%, 75% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes assBlur_c1 {
  0%, 25% { filter: blur(1px); }
  50%, 100% { filter: blur(5px); }
}
@keyframes assFade_c2 {
  0% { opacity: 0; }
  50% { opacity: 1; }
  100% { opacity: 0; }
}
</styles>
`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.diagnostics.filter((d) => d.severity === 'error').length, 0);

  const multiStyle = doc.styles['.multi'];
  assert.equal(multiStyle.animations?.length, 3);
  assert.equal(multiStyle.animationDelayMs, -1500);
  assert.equal(multiStyle.animationPlayState, 'paused');

  // At t=11500ms (elapsed=1500ms -> 37.5%):
  // - move is halfway between 12.5% (10%) and 62.5% (50%) => x=0.30, y=0.20
  // - fade is inside 25%..75% hold => opacity=1
  // - blur is halfway between 25% (1px) and 50% (5px) => blurPx=3
  const state = evaluateKeyframePosition(11500, 10000, 14000, multiStyle, doc.keyframes);
  assert.ok(state);
  assert.ok(Math.abs((state.x ?? 0) - 0.3) < 0.001);
  assert.ok(Math.abs((state.y ?? 0) - 0.2) < 0.001);
  assert.ok(Math.abs((state.opacity ?? 0) - 1) < 0.001);
  assert.ok(Math.abs((state.blurPx ?? 0) - 3) < 0.001);

  // Fade-only cue must NOT snap to (0.5, 0.5) center
  const fadeCue = doc.cues[1];
  const fadeStyle = doc.styles['.fadeonly'];
  const placed = resolveTextCuePlacement(
    1920,
    1080,
    1,
    300,
    64,
    1,
    0,
    11000,
    fadeCue,
    fadeStyle,
    doc.keyframes
  );
  assert.ok(Math.abs(placed.baselineY - (1080 - 112)) < 1);
  assert.ok(Math.abs(placed.opacity - 0.5) < 0.01);
  assert.equal(placed.blurPx, 2);

  // Serialization round-trip preserves multi-animation list, delay, play-state, and blur filter
  const reserialized = serializeCsSubDocument(doc);
  assert.ok(
    reserialized.includes(
      'animation: assMove_c1 4s linear both, assFade_c1 4s linear both, assBlur_c1 4s linear both;'
    )
  );
  assert.ok(reserialized.includes('animation-delay: -1500ms;'));
  assert.ok(reserialized.includes('animation-play-state: paused;'));
  assert.ok(reserialized.includes('filter: blur(5px);'));
});
