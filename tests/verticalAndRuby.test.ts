import assert from 'node:assert/strict';
import test from 'node:test';
import { convertAssToCsSub } from '../src/converter/assToCsSub';
import { Canvas2DFallbackRenderer } from '../src/engine/canvas2dFallbackRenderer';
import {
  RUBY_FONT_SCALE,
  computeHorizontalRubyPlacements,
  computeVerticalCueLayout,
  resolveEffectiveWritingMode,
  shouldRotateCharInVertical,
} from '../src/engine/cueLayout';
import { WasmTextPipeline } from '../src/engine/wasmTextPipeline';
import {
  DEFAULT_BODY_STYLE,
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('Vertical class parses case-insensitively solo or combined, without unknown selector warnings', () => {
  const src = `<doctype csSub>
<body>
  <span id="c1" class="Vertical">縦書き
    time = 00:00.000, 3.000
  </span>
  <span id="c2" class="vertical">小文字縦書き
    time = 00:03.000, 3.000
  </span>
  <span id="c3" class="hero VERTICAL">複合クラス
    time = 00:06.000, 3.000
  </span>
  <span id="c4" class="css-vert">CSS指定
    time = 00:09.000, 3.000
  </span>
</body>
<styles>
body {
  font-family: DejaVuSans-Bold;
}
.hero {
  color: #EAB308;
}
.css-vert {
  writing-mode: vertical-rl;
}
.bad-mode {
  writing-mode: diagonal-oops;
}
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.cues.length, 4);
  assert.equal(doc.cues[0].writingMode, 'vertical-rl');
  assert.equal(doc.cues[1].writingMode, 'vertical-rl');
  assert.equal(doc.cues[2].selector, '.hero');
  assert.equal(doc.cues[2].writingMode, 'vertical-rl');
  assert.equal(doc.cues[3].writingMode, 'vertical-rl');
  assert.equal(doc.styles['.css-vert'].writingMode, 'vertical-rl');
  assert.equal(doc.styles['.bad-mode'].writingMode, 'horizontal-tb');

  // No unknown selector warning for Vertical
  assert.equal(
    doc.diagnostics.some((d) => d.message.toLowerCase().includes('vertical')),
    false
  );
  // Invalid writing-mode emits warning
  assert.ok(doc.diagnostics.some((d) => d.message.includes('diagonal-oops')));
});

test('ruby property maps space-separated furigana to syllables, skips _, and round-trips cleanly', () => {
  const src = `<doctype csSub>
<body>
  <span id="c1" class="Vertical">日本語テスト
    time = 00:01.000, 4.000
    syllable = 2 1 3
    syllabletime = 1.20 0.80 1.40
    ruby = にほん ご _
  </span>
  <span id="c2" class="body">漢字かな
    time = 00:06.000, 3.000
    syllable = 2 2
    syllabletime = 1.20 1.20
    ruby = かんじ _
  </span>
</body>
<styles>
body { font-family: DejaVuSans-Bold; }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.cues[0].syllables.length, 3);
  assert.equal(doc.cues[0].syllables[0].ruby, 'にほん');
  assert.equal(doc.cues[0].syllables[1].ruby, 'ご');
  assert.equal(doc.cues[0].syllables[2].ruby, undefined);

  assert.equal(doc.cues[1].syllables[0].ruby, 'かんじ');
  assert.equal(doc.cues[1].syllables[1].ruby, undefined);

  // Round-trip serialization preserves Vertical class and ruby = ... _
  const serialized = serializeCsSubDocument(doc);
  assert.ok(serialized.includes('class="Vertical"'));
  assert.ok(serialized.includes('ruby = にほん ご _'));
  assert.ok(serialized.includes('ruby = かんじ _'));

  const reparsed = parseCsSubSource(serialized);
  assert.equal(reparsed.cues[0].writingMode, 'vertical-rl');
  assert.equal(reparsed.cues[0].syllables[0].ruby, 'にほん');
  assert.equal(reparsed.cues[0].syllables[1].ruby, 'ご');
  assert.equal(reparsed.cues[0].syllables[2].ruby, undefined);
});

test('vertical-rl layout stacks glyphs top-to-bottom, columns right-to-left, and places ruby on the right side at 50% size', () => {
  const cue = {
    id: 'c1',
    startMs: 0,
    endMs: 4000,
    selector: 'body',
    rawText: '日本語ーA',
    writingMode: 'vertical-rl' as const,
    syllables: [
      { id: 's0', text: '日本', relStartMs: 0, relEndMs: 1500, ruby: 'にほん' },
      { id: 's1', text: '語ーA', relStartMs: 1500, relEndMs: 4000 },
    ],
  };

  assert.equal(resolveEffectiveWritingMode(cue, DEFAULT_BODY_STYLE), 'vertical-rl');
  assert.equal(shouldRotateCharInVertical('ー'), true);
  assert.equal(shouldRotateCharInVertical('A'), true);
  assert.equal(shouldRotateCharInVertical('日'), false);

  const items = Array.from(cue.rawText).map((ch, idx) => ({
    syllableIndex: idx < 2 ? 0 : 1,
    textChar: ch,
    isWhitespace: false,
  }));

  const col0 = computeVerticalCueLayout({
    width: 1920,
    height: 1080,
    resScale: 1,
    scaledFontPx: 64,
    stackIdx: 0,
    timeMs: 1000,
    cue,
    style: DEFAULT_BODY_STYLE,
    items,
  });

  const col1 = computeVerticalCueLayout({
    width: 1920,
    height: 1080,
    resScale: 1,
    scaledFontPx: 64,
    stackIdx: 1,
    timeMs: 1000,
    cue,
    style: DEFAULT_BODY_STYLE,
    items,
  });

  // Top-to-bottom progression
  assert.ok(col0.itemOffsets[1].centerY > col0.itemOffsets[0].centerY);
  assert.ok(col0.itemOffsets[2].centerY > col0.itemOffsets[1].centerY);
  // Second vertical column shifts left (RTL stacking)
  assert.ok(col1.columnCenterX < col0.columnCenterX);
  // Rotation for long vowel mark ー and Latin A
  assert.equal(col0.itemOffsets[3].rotRad, Math.PI * 0.5);
  assert.equal(col0.itemOffsets[4].rotRad, Math.PI * 0.5);
  assert.equal(col0.itemOffsets[0].rotRad, 0);

  // Only syllable 0 has ruby, sized at 50%, placed strictly to the RIGHT of the base column
  assert.equal(col0.rubyPlacements.length, 1);
  const rt = col0.rubyPlacements[0];
  assert.equal(rt.text, 'にほん');
  assert.equal(rt.isVertical, true);
  assert.equal(rt.fontPx, col0.cellH * RUBY_FONT_SCALE);
  assert.ok(rt.centerX > col0.columnCenterX + col0.cellW * 0.5);
});

test('horizontal ruby placements center above base syllables at 50% font size and skip empty ruby', () => {
  const cue = {
    id: 'h1',
    startMs: 0,
    endMs: 3000,
    selector: 'body',
    rawText: '日本語です',
    syllables: [
      { id: 's0', text: '日本', relStartMs: 0, relEndMs: 1200, ruby: 'にほん' },
      { id: 's1', text: '語', relStartMs: 1200, relEndMs: 2000, ruby: 'ご' },
      { id: 's2', text: 'です', relStartMs: 2000, relEndMs: 3000 },
    ],
  };

  const rubies = computeHorizontalRubyPlacements({
    cue,
    spans: [
      { syllableIndex: 0, start: 400, end: 520 },
      { syllableIndex: 1, start: 520, end: 580 },
      { syllableIndex: 2, start: 580, end: 700 },
    ],
    baselineY: 900,
    baseFontPx: 60,
  });

  assert.equal(rubies.length, 2);
  assert.equal(rubies[0].centerX, 460);
  assert.equal(rubies[0].fontPx, 30);
  assert.ok(rubies[0].anchorY < 900);
  assert.equal(rubies[1].centerX, 550);
  assert.equal(rubies[1].text, 'ご');
});

test('Canvas2D fallback renders vertical cues and right-side ruby glyphs cleanly', () => {
  const drawn: Array<{ text: string; x: number; y: number; font: string }> = [];
  const fakeCtx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    filter: 'none',
    clearRect() {},
    save() {},
    restore() {},
    translate(x: number, y: number) {
      this._tx = x;
      this._ty = y;
    },
    rotate() {},
    scale() {},
    measureText(text: string) {
      return { width: text.length * 40 };
    },
    strokeText() {},
    fillText(text: string, x: number, y: number) {
      drawn.push({
        text,
        x: x + (this._tx ?? 0),
        y: y + (this._ty ?? 0),
        font: this.font,
      });
    },
    _tx: 0,
    _ty: 0,
  };

  const renderer = new Canvas2DFallbackRenderer();
  const pipeline = new WasmTextPipeline();
  const cue = {
    id: 'v1',
    startMs: 0,
    endMs: 4000,
    selector: 'body',
    rawText: '日本',
    writingMode: 'vertical-rl' as const,
    syllables: [
      { id: 's0', text: '日本', relStartMs: 0, relEndMs: 4000, ruby: 'にほん' },
    ],
  };

  const res = renderer.renderFrame(
    fakeCtx as unknown as CanvasRenderingContext2D,
    1920,
    1080,
    1000,
    'bauhaus-grid',
    [cue],
    { body: DEFAULT_BODY_STYLE },
    pipeline,
    false,
    { bass: 0, mid: 0, treble: 0, rms: 0 }
  );

  // 2 base chars + 3 ruby chars = 5 rendered glyphs
  assert.equal(res.renderedGlyphs, 5);
  assert.equal(drawn.length, 5);
  const baseFirst = drawn.find((d) => d.text === '日');
  const rubyFirst = drawn.find((d) => d.text === 'に');
  assert.ok(baseFirst && rubyFirst);
  assert.ok(rubyFirst.x > baseFirst.x);
});

test('ASS converter maps @font with -90° style angle or \\frz-90 override to Vertical class and writing-mode: vertical-rl', () => {
  const ass = `[Script Info]
Title: Vertical Sign Test
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans-Bold,64,&H00FFFFFF,&H0000FFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,3,2,2,40,40,100,1
Style: VertSign,@DejaVuSans-Bold,60,&H00FFFFFF,&H0000FFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,-90,1,3,0,8,40,40,80,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:03.00,VertSign,,0,0,0,,日本語サイン
Dialogue: 0,0:00:03.50,0:00:06.50,Default,,0,0,0,,{\\fn@DejaVuSerif-Bold\\frz-90\\pos(1720,400)}縦テロップ
`;

  const result = convertAssToCsSub(ass);
  assert.ok(result.cssubSource.includes('writing-mode: vertical-rl;'));
  assert.ok(result.cssubSource.includes('Vertical'));
  // Leading @ stripped from emitted font-family
  assert.equal(result.cssubSource.includes('font-family: @'), false);

  const reparsed = parseCsSubSource(result.cssubSource);
  assert.equal(reparsed.cues.length, 2);
  assert.equal(reparsed.cues[0].writingMode, 'vertical-rl');
  assert.equal(reparsed.cues[1].writingMode, 'vertical-rl');
  assert.equal(reparsed.styles['.vertsign'].fontFamily, 'DejaVuSans-Bold');
  // No spurious "Stripped unsupported override tag \frz" warning on the vertical -90 line
  assert.equal(
    result.diagnostics.some((d) => d.message.includes('\\frz')),
    false
  );
});
