import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMoveKeyframes,
  convertAssToCsSub,
  parseAssMoveTag,
} from '../src/converter/assToCsSub';
import { resolveTextCuePlacement } from '../src/engine/webglSubtitleRenderer';
import {
  evaluateKeyframePosition,
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('ASS worked example \\move(200, 500, 800, 500, 500, 2500) maps to 12.5% and 62.5% @keyframes stops', () => {
  const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans-Bold,64,&H00FFFFFF,&H0000FFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,2,2,20,20,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:10.00,0:00:14.00,Default,,0,0,0,,{\\an7\\move(200, 500, 800, 500, 500, 2500)}Hello
`;

  const res = convertAssToCsSub(ass);
  assert.equal(res.document.diagnostics.filter((d) => d.severity === 'error').length, 0);

  // Verify exact emitted CSS stops from unified compiler
  assert.ok(res.cssubSource.includes('@keyframes assMove_cue-001 {'));
  assert.ok(res.cssubSource.includes('0%, 12.5% { left: 10.42%; top: 46.3%; }'));
  assert.ok(res.cssubSource.includes('62.5%, 100% { left: 41.67%; top: 46.3%; }'));
  assert.ok(res.cssubSource.includes('animation: assMove_cue-001 4s linear both;'));
  assert.ok(res.cssubSource.includes('vertical-align: top;'));

  const reparsed = parseCsSubSource(res.cssubSource);
  assert.equal(reparsed.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const stops = reparsed.keyframes?.['assMove_cue-001'];
  assert.ok(stops && stops.length === 4);
  assert.equal(stops[0].offsetPct, 0);
  assert.equal(stops[1].offsetPct, 12.5);
  assert.equal(stops[2].offsetPct, 62.5);
  assert.equal(stops[3].offsetPct, 100);
  assert.ok(Math.abs((stops[1].x ?? 0) - 0.1042) < 0.001);
  assert.ok(Math.abs((stops[2].x ?? 0) - 0.4167) < 0.001);
  assert.ok(Math.abs((stops[1].y ?? 0) - 0.463) < 0.001);

  const cue = reparsed.cues[0];
  const style = reparsed.styles[cue.selector];
  assert.equal(style.animationName, 'assMove_cue-001');
  assert.equal(style.animationDurationMs, 4000);
  assert.equal(style.animationFillMode, 'both');
  assert.equal(style.align, 'left');
  assert.equal(style.verticalAlign, 'top');

  // Hold start before P1 (t=10200ms -> 5%)
  const before = evaluateKeyframePosition(10200, 10000, 14000, style, reparsed.keyframes);
  assert.ok(before && before.x !== undefined);
  assert.ok(Math.abs(before.x - 0.1042) < 0.001);

  // Midpoint between P1 and P2 (t=11500ms -> 37.5%, halfway between 12.5% and 62.5%)
  const mid = evaluateKeyframePosition(11500, 10000, 14000, style, reparsed.keyframes);
  assert.ok(mid && mid.x !== undefined);
  assert.ok(Math.abs(mid.x - (0.1042 + 0.4167) / 2) < 0.001);

  // Hold end after P2 (t=13500ms -> 87.5%)
  const after = evaluateKeyframePosition(13500, 10000, 14000, style, reparsed.keyframes);
  assert.ok(after && after.x !== undefined);
  assert.ok(Math.abs(after.x - 0.4167) < 0.001);

  // Confirm \an7 top-left anchor placement in renderer helper
  const placed = resolveTextCuePlacement(
    1920,
    1080,
    1,
    200,
    64,
    1,
    0,
    11500,
    cue,
    style,
    reparsed.keyframes
  );
  assert.ok(Math.abs(placed.cursorX - ((0.1042 + 0.4167) / 2) * 1920) < 2);
  assert.ok(Math.abs(placed.baselineY - (0.463 * 1080 + 64 * 0.85)) < 2);

  // Round-trip serialization preserves @keyframes and animation shorthand
  const reserialized = serializeCsSubDocument(reparsed);
  assert.ok(reserialized.includes('@keyframes assMove_cue-001 {'));
  assert.ok(reserialized.includes('12.5% {'));
  assert.ok(reserialized.includes('62.5% {'));
  assert.ok(reserialized.includes('animation: assMove_cue-001 4s linear both;'));
  assert.ok(reserialized.includes('vertical-align: top;'));
});

test('4-arg \\move emits 0% and 100% stops and handles inverted/out-of-range timings with warnings', () => {
  const fourArg = parseAssMoveTag('(0, 100, 1920, 100)');
  assert.ok(fourArg);
  const full = buildMoveKeyframes(fourArg, 4000, 1920, 1080);
  assert.equal(full.warnings.length, 0);
  assert.equal(full.stops[0].offsetPct, 0);
  assert.equal(full.stops[1].offsetPct, 100);
  assert.equal(full.stops[0].x, 0);
  assert.equal(full.stops[1].x, 1);

  const invertedAndOutOfRange = parseAssMoveTag('(-192, 0, 2112, 0, 5000, 1000)');
  assert.ok(invertedAndOutOfRange);
  const clamped = buildMoveKeyframes(invertedAndOutOfRange, 4000, 1920, 1080);
  assert.equal(clamped.warnings.length, 2);
  assert.equal(clamped.stops[0].offsetPct, 25); // 1000 / 4000 = 25%
  assert.equal(clamped.stops[1].offsetPct, 100); // 5000 clamped to 4000 = 100%
  assert.ok(Math.abs((clamped.stops[0].x ?? 0) - -0.1) < 0.001); // off-screen slide-in allowed
  assert.ok(Math.abs((clamped.stops[1].x ?? 0) - 1.1) < 0.001);
});

test('ASS \\move animates vector drawing (<svg>) cues with @keyframes', () => {
  const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans,64,&H0008B3EA,&H00FFFFFF,&H00131414,&H00000000,0,0,0,0,100,100,0,0,1,3,0,5,20,20,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 2,0:00:00.00,0:00:04.00,Default,,0,0,0,,{\\move(192,540,1728,540,1000,3000)\\p1}m 0 0 l 60 0 l 30 60 c{\\p0}
`;

  const res = convertAssToCsSub(ass);
  assert.equal(res.document.svgCues.length, 1);
  assert.equal(res.document.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const svgCue = res.document.svgCues[0];
  const style = res.document.styles[svgCue.selector];
  assert.ok(style.animationName?.startsWith('assMove_ass-draw-'));
  const kf = res.document.keyframes?.[style.animationName!];
  assert.ok(kf && kf.length === 4);
  assert.equal(kf[0].offsetPct, 0);
  assert.equal(kf[1].offsetPct, 25);
  assert.equal(kf[2].offsetPct, 75);
  assert.equal(kf[3].offsetPct, 100);
  assert.ok(Math.abs((kf[1].x ?? 0) - 0.1) < 0.001);
  assert.ok(Math.abs((kf[2].x ?? 0) - 0.9) < 0.001);

  const mid = evaluateKeyframePosition(2000, svgCue.startMs, svgCue.endMs, style, res.document.keyframes);
  assert.ok(mid && mid.x !== undefined);
  assert.ok(Math.abs(mid.x - 0.5) < 0.001);
});

test('csSubParser handles from/to @keyframes, instant-jump stops, and preserves surrounding rules', () => {
  const src = `
<doctype csSub>
<body>
  <span id="c1" class="slide">Slide
    time = 00:00.000, 2.000
  </span>
  <span id="c2" class="static">Static
    time = 00:02.000, 2.000
  </span>
</body>
<styles>
@keyframes snap {
  from { left: 10%; top: 20%; }
  50% { left: 10%; top: 20%; }
  50% { left: 80%; top: 60%; }
  to { left: 80%; top: 60%; }
}
.slide {
  animation-name: snap;
  animation-duration: 2000ms;
  animation-timing-function: linear;
  animation-fill-mode: both;
}
.static {
  color: #EAB308;
}
</styles>
`;
  const doc = parseCsSubSource(src);
  assert.equal(doc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.equal(doc.styles['.static'].color, '#EAB308');
  assert.equal(doc.styles['.slide'].animationName, 'snap');
  assert.equal(doc.keyframes?.snap.length, 3);
  const atMid = evaluateKeyframePosition(1000, 0, 2000, doc.styles['.slide'], doc.keyframes);
  assert.ok(atMid);
  assert.ok(Number.isFinite(atMid.x) && Number.isFinite(atMid.y));
});
