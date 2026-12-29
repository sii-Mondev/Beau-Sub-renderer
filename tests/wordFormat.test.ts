import assert from 'node:assert/strict';
import test from 'node:test';
import { convertAssToCsSub } from '../src/converter/assToCsSub';
import { Canvas2DFallbackRenderer } from '../src/engine/canvas2dFallbackRenderer';
import { buildCueCharFormatLookup } from '../src/engine/cueLayout';
import { WasmTextPipeline } from '../src/engine/wasmTextPipeline';
import {
  DEFAULT_BODY_STYLE,
  formatWordFormats,
  getWordCharRanges,
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('parses per-word format tokens alongside syllable and ruby and round-trips cleanly', () => {
  const src = `<doctype csSub>
<body>
  <span id="cue#001" class="protagonist">Oh no! im late for school
    time = 00:05.00, 2.500
    syllable = 2 3 2 4 3 6
    syllabletime = 0.2 0.3 0.25 0.2 0.3 0.4
    format = 2:i 4:bu
  </span>
  <span id="cue#002" class="body">alpha beta gamma
    time = 00:08.00, 2.000
    syllable = 5 4 5
    syllabletime = 0.6 0.6 0.6
    ruby = a _ g
    format = 3:S 1:ub 1:i
  </span>
</body>
<styles>
body { font-family: DejaVuSans-Bold; }
.protagonist { color: #FFFFFF; }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.equal(doc.cues.length, 2);

  const cue1 = doc.cues[0];
  assert.equal(cue1.rawText, 'Oh no! im late for school');
  assert.deepEqual(cue1.wordFormats, [
    { wordIndex: 2, italic: true },
    { wordIndex: 4, bold: true, underline: true },
  ]);

  const cue2 = doc.cues[1];
  assert.deepEqual(cue2.wordFormats, [
    { wordIndex: 1, bold: true, italic: true, underline: true },
    { wordIndex: 3, strikethrough: true },
  ]);
  assert.equal(cue2.syllables[0].ruby, 'a');
  assert.equal(cue2.syllables[2].ruby, 'g');

  // Verify word ranges match exact 1-based words
  const ranges = getWordCharRanges(cue1.rawText);
  assert.equal(ranges.length, 6);
  assert.equal(ranges[1].text, 'no!');
  assert.equal(ranges[3].text, 'late');

  // Round-trip serialization canonicalizes flag ordering (bius) and sort order
  const serialized = serializeCsSubDocument(doc);
  assert.ok(serialized.includes('format = 2:i 4:bu'));
  assert.ok(serialized.includes('format = 1:biu 3:s'));

  const reparsed = parseCsSubSource(serialized);
  assert.deepEqual(reparsed.cues[0].wordFormats, cue1.wordFormats);
  assert.deepEqual(reparsed.cues[1].wordFormats, cue2.wordFormats);
});

test('format property handles malformed tokens, unknown flags, and out-of-range indices with warnings', () => {
  const src = `<doctype csSub>
<body>
  <span id="c1" class="body">one two three
    time = 00:00.00, 2.000
    format = 0:b badtok 2:ix 9:u 3: 1:s
  </span>
</body>
<styles>
body { font-family: DejaVuSans; }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const warnings = doc.diagnostics.filter((d) => d.severity === 'warning');
  assert.ok(warnings.some((w) => w.message.includes('0:b')));
  assert.ok(warnings.some((w) => w.message.includes('badtok')));
  assert.ok(warnings.some((w) => w.message.includes('"x"')));
  assert.ok(warnings.some((w) => w.message.includes('word 9')));
  assert.ok(warnings.some((w) => w.message.includes('empty formatting flags')));

  assert.deepEqual(doc.cues[0].wordFormats, [
    { wordIndex: 1, strikethrough: true },
    { wordIndex: 2, italic: true },
  ]);
  assert.equal(formatWordFormats(doc.cues[0].wordFormats!), '1:s 2:i');
});

test('format works accurately when syllables split words or span multiple words', () => {
  const src = `<doctype csSub>
<body>
  <span id="c1" class="body">Hello world
    time = 00:00.00, 2.000
    syllable = 2 3 5
    syllabletime = 0.5 0.5 1.0
    format = 2:us
  </span>
</body>
<styles>
body { font-family: DejaVuSans; }
</styles>`;

  const doc = parseCsSubSource(src);
  const lookup = buildCueCharFormatLookup(doc.cues[0]);
  assert.equal(lookup.hasAnyFormat, true);
  assert.equal(lookup.hasAnyBold, false);
  // "Hello" (0..4) unformatted; space (5) unformatted; "world" (6..10) underline+strikethrough
  assert.equal(lookup.flagsByChar[0], undefined);
  assert.equal(lookup.flagsByChar[4], undefined);
  assert.equal(lookup.flagsByChar[6]?.underline, true);
  assert.equal(lookup.flagsByChar[6]?.strikethrough, true);
  assert.equal(lookup.flagsByChar[10]?.underline, true);
  assert.equal(lookup.wordIndexByChar[6], 2);
});

test('ASS converter maps inline \\b, \\i, \\u, \\s tags to per-word format property without warnings', () => {
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans,64,&H00FFFFFF,&H0000FFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3,2,2,40,40,100,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:05.00,0:00:07.50,Default,,0,0,0,,Oh {\\i1}no!{\\i0} im {\\b1\\u1}late{\\r} for {\\s1}school{\\s0}
Dialogue: 0,0:00:08.00,0:00:10.00,Default,,0,0,0,,{\\b700}Heavy {\\b400}light {\\k50}{\\i1}sing{\\k50}ing{\\i0}
`;

  const result = convertAssToCsSub(ass);
  assert.equal(result.summary.warningCount, 0, JSON.stringify(result.diagnostics));
  assert.ok(result.cssubSource.includes('format = 2:i 4:bu 6:s'));
  assert.ok(result.cssubSource.includes('format = 1:b 3:i'));

  const reparsed = parseCsSubSource(result.cssubSource);
  assert.equal(reparsed.cues.length, 2);
  assert.deepEqual(reparsed.cues[0].wordFormats, [
    { wordIndex: 2, italic: true },
    { wordIndex: 4, bold: true, underline: true },
    { wordIndex: 6, strikethrough: true },
  ]);
  assert.deepEqual(reparsed.cues[1].wordFormats, [
    { wordIndex: 1, bold: true },
    { wordIndex: 3, italic: true },
  ]);
});

test('Canvas2D fallback applies bold/italic font declarations and draws underline/strikethrough rects', () => {
  const fillTextCalls: Array<{ text: string; font: string }> = [];
  const fillRectCalls: Array<{ x: number; y: number; w: number; h: number }> = [];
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
    translate() {},
    rotate() {},
    scale() {},
    measureText(text: string) {
      return { width: text.length * 36 };
    },
    strokeText() {},
    fillText(text: string) {
      fillTextCalls.push({ text, font: this.font });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fillRectCalls.push({ x, y, w, h });
    },
  };

  const doc = parseCsSubSource(`<doctype csSub>
<body>
  <span id="cue#001" class="body">Oh no! im late for school
    time = 00:05.00, 2.500
    syllable = 2 3 2 4 3 6
    syllabletime = 0.2 0.3 0.25 0.2 0.3 0.4
    format = 2:i 4:bu 6:s
  </span>
</body>
<styles>
body { font-family: DejaVuSans; font-size: 64px; }
</styles>`);

  const renderer = new Canvas2DFallbackRenderer();
  const pipeline = new WasmTextPipeline();
  renderer.renderFrame(
    fakeCtx as unknown as CanvasRenderingContext2D,
    1920,
    1080,
    6000,
    'bauhaus-grid',
    doc.cues,
    doc.styles,
    pipeline,
    false,
    { bass: 0, mid: 0, treble: 0, rms: 0 }
  );

  const ohCall = fillTextCalls.find((c) => c.text === 'Oh');
  const noCall = fillTextCalls.find((c) => c.text === 'no!');
  const lateCall = fillTextCalls.find((c) => c.text === 'late');
  assert.ok(ohCall && noCall && lateCall);
  assert.ok(ohCall.font.startsWith('400 '));
  assert.ok(noCall.font.startsWith('italic 400 '));
  assert.ok(lateCall.font.startsWith('700 '));
  // Underline for "late" + strikethrough for "school" (each drawn with outline + fill rect)
  assert.equal(fillRectCalls.length, 4);

  // Vertical-rl cue with underline and strikethrough draws vertical decoration bars
  fillRectCalls.length = 0;
  renderer.renderFrame(
    fakeCtx as unknown as CanvasRenderingContext2D,
    1920,
    1080,
    1000,
    'bauhaus-grid',
    [
      {
        id: 'v1',
        startMs: 0,
        endMs: 4000,
        selector: 'body',
        rawText: 'AB CD',
        writingMode: 'vertical-rl',
        syllables: [{ id: 's0', text: 'AB CD', relStartMs: 0, relEndMs: 4000 }],
        wordFormats: [{ wordIndex: 1, italic: true, underline: true, strikethrough: true }],
      },
    ],
    { body: DEFAULT_BODY_STYLE },
    pipeline,
    false,
    { bass: 0, mid: 0, treble: 0, rms: 0 }
  );
  assert.equal(fillRectCalls.length, 2);
});
