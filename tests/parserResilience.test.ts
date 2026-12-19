import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CSSUB_SOURCE,
  MAX_TIMELINE_MS,
  buildSyllablesFromCounts,
  clampTimestampMs,
  compileCssRuleToSvgMarkup,
  parseCsSubSource,
  parseTimestampMs,
  resolveCueLayer,
  resolveSvgLayer,
  sanitizeCssColor,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

test('empty and whitespace-only documents parse cleanly without diagnostics', () => {
  for (const src of ['', '   \n\t  ', '/* only comment */']) {
    const doc = parseCsSubSource(src);
    assert.equal(doc.cues.length, 0);
    assert.equal(doc.svgCues.length, 0);
    assert.equal(doc.diagnostics.length, 0);
    assert.ok(doc.styles.body);
  }
});

test('negative, malformed, inverted, and out-of-range cue timings clamp cleanly', () => {
  assert.equal(clampTimestampMs(-500), 0);
  assert.equal(clampTimestampMs(Number.NaN), 0);
  assert.equal(clampTimestampMs(MAX_TIMELINE_MS + 99999), MAX_TIMELINE_MS);
  assert.equal(parseTimestampMs('not-a-time'), null);
  assert.equal(parseTimestampMs('-00:04.000'), 0);

  const src = `<doctype csSub>
<body>
  <span id="c1">Inverted
    time = 00:05.000 -> 00:02.000
  </span>
  <span id="c2">Malformed
    time = bad -> time
  </span>
  <span id="c3">Negative dur
    time = 00:01.000, -3.5
  </span>
  <span id="c4">Out of range
    time = 99999:00.000, 2.000
  </span>
</body>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.cues.length, 4);
  assert.equal(doc.cues[0].startMs, 5000);
  assert.ok(doc.cues[0].endMs >= doc.cues[0].startMs + 100);
  assert.equal(doc.cues[1].startMs, 0);
  assert.ok(doc.cues[1].endMs >= 100);
  assert.equal(doc.cues[2].startMs, 1000);
  assert.ok(doc.cues[2].endMs >= 1100);
  assert.ok(doc.cues[3].startMs <= MAX_TIMELINE_MS);
  assert.ok(doc.cues[3].endMs <= MAX_TIMELINE_MS);
  assert.ok(doc.diagnostics.length >= 3);
});

test('overlapping cues preserve timeline order and deterministic layer defaults', () => {
  const src = `<doctype csSub>
<body>
  <span id="c1" class="body">Line A
    time = 00:01.000, 3.000
  </span>
  <span id="c2" class="top">Line B
    time = 00:01.500, 2.000
  </span>
  <svg id="s1" class="front-badge">
    time = 00:01.000, 3.000
  </svg>
  <svg id="s2" class="back-badge">
    time = 00:01.000, 3.000
  </svg>
</body>
<styles>
  .top { layer: 3; }
  .front-badge { shape: circle; }
  .back-badge { shape: rect; layer: 0; }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.cues.length, 2);
  assert.equal(doc.svgCues.length, 2);
  assert.equal(resolveCueLayer(doc.cues[0], doc.styles), 1);
  assert.equal(resolveCueLayer(doc.cues[1], doc.styles), 3);
  assert.equal(resolveSvgLayer(doc.svgCues[0], doc.styles), 2);
  assert.equal(resolveSvgLayer(doc.svgCues[1], doc.styles), 0);
});

test('unsupported styles, invalid colors, and invalid SVG paths fall back predictably', () => {
  assert.equal(sanitizeCssColor('notacolor', '#F4F2ED', false).color, '#F4F2ED');
  assert.equal(sanitizeCssColor('#123456', '#F4F2ED', false).color, '#123456');
  assert.equal(sanitizeCssColor('none', '#D9381E', true).color, 'none');

  const src = `<doctype csSub>
<body>
  <span id="c1" class="weird">Text</span>
  <svg id="s1" class="bad-path"></svg>
  <svg id="s2" class="bad-poly"></svg>
</body>
<styles>
  .weird {
    font-family: UnknownFontXYZ;
    color: not-hex;
    effect: made-up-effect;
  }
  .bad-path {
    shape: path;
    d: ZZZ invalid-svg-commands 123;
    view-box: broken;
    fill: bogus;
  }
  .bad-poly {
    shape: polygon;
    points: 10,abc;
  }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.styles['.weird'].fontFamily, 'DejaVuSans-Bold');
  assert.equal(doc.styles['.weird'].color, '#F4F2ED');
  assert.equal(doc.styles['.weird'].effect, 'wipe-glow');

  const fallbackPathSvg = compileCssRuleToSvgMarkup(doc.styles['.bad-path']);
  assert.ok(fallbackPathSvg && fallbackPathSvg.includes('<rect '));
  assert.ok(fallbackPathSvg.includes('viewBox="0 0 140 140"'));
  assert.ok(fallbackPathSvg.includes('fill="#D9381E"'));

  const fallbackPolySvg = compileCssRuleToSvgMarkup(doc.styles['.bad-poly']);
  assert.ok(fallbackPolySvg && fallbackPolySvg.includes('<rect '));
});

test('default document and serialization strictly use csSub / .cssub naming', () => {
  const doc = parseCsSubSource(DEFAULT_CSSUB_SOURCE);
  assert.ok(doc.cues.length >= 5);
  assert.ok(doc.svgCues.length >= 2);
  const roundtrip = serializeCsSubDocument(doc);
  assert.ok(roundtrip.includes('<doctype csSub>'));
  assert.ok(roundtrip.includes('(.cssub)'));
  assert.equal(/csssub|cssSub/.test(roundtrip), false);

  const mixedSyls = buildSyllablesFromCounts('HarfBuzz مرحبا WASM', [8, 5, 4], [1, 1.1, 1.2], 3300);
  assert.equal(mixedSyls.length, 3);
  assert.equal(mixedSyls[1].text.trim(), 'مرحبا');
});

test('UTF-8 BOM, ignored charset/meta declarations, and forgiving doctype variants parse cleanly', () => {
  const bomAndHeaders = `\uFEFF<DOCTYPE = "CSSUB">
<meta charset= utf-8>
<meta charset =utf8 />
<meta charset="shift_jis">
<meta>
<body>
  <span id="c1">こんにちは世界
    time = 00:00.500, 2.000
  </span>
</body>
<styles>
  body { color: #FFFFFF; }
</styles>`;

  const doc = parseCsSubSource(bomAndHeaders);
  assert.equal(doc.cues.length, 1);
  assert.equal(doc.cues[0].rawText, 'こんにちは世界');
  assert.equal(doc.diagnostics.length, 0);

  const noHeader = `<body>
  <span id="c2">No doctype or charset
    time = 00:01.000, 2.000
  </span>
</body>
<styles>
  body { font-size: 48px; }
</styles>`;
  const docNoHeader = parseCsSubSource(noHeader);
  assert.equal(docNoHeader.cues.length, 1);
  assert.equal(docNoHeader.diagnostics.length, 0);

  const bangDoctype = `<!doctype csSub/>\n<body>\n<span id="c3">Bang</span>\n</body>\n<styles>body { }</styles>`;
  const docBang = parseCsSubSource(bangDoctype);
  assert.equal(docBang.cues.length, 1);
  assert.equal(docBang.diagnostics.filter((d) => d.severity === 'error').length, 0);
});

test('optional syllable typos suppress errors, hide typo lines, fall back cleanly, and preserve dialog "="', () => {
  const src = `<doctype = csSub>
<body>
  <span id="s1">Equation 1 + 1 = 2
    time = 00:01.000, 2.000
    sylable = 8 oops -1 5
    syllabel_time = bad 0.5 0 -2 1.5
  </span>
  <span id="s2">Pure fallback
    time = 00:04.000, 2.000
    syllables = abc ???
    syltime = nope
  </span>
  <span id="s3">Custom edit distance
    time = 00:07.000, 2.000
    sylbale = 6 12
  </span>
</body>
<styles>
  body { color: #F4F2ED; }
</styles>`;

  const doc = parseCsSubSource(src);
  assert.equal(doc.cues.length, 3);
  assert.equal(
    doc.diagnostics.filter((d) => d.severity === 'error').length,
    0,
    `Unexpected errors: ${JSON.stringify(doc.diagnostics)}`
  );
  assert.equal(
    doc.diagnostics.filter((d) => d.severity === 'warning').length,
    0,
    `Unexpected warnings: ${JSON.stringify(doc.diagnostics)}`
  );
  assert.ok(doc.diagnostics.some((d) => d.severity === 'info'));

  // Dialog text preserves legitimate "=" while hiding misspelled syllable lines
  assert.equal(doc.cues[0].rawText, 'Equation 1 + 1 = 2');
  assert.equal(doc.cues[0].syllables.length, 2);
  assert.equal(doc.cues[0].syllables[0].relEndMs, 500);
  assert.equal(doc.cues[0].syllables[1].relEndMs, 2000);

  // Entirely invalid optional syllable values fall back smoothly to cue duration
  assert.equal(doc.cues[1].rawText, 'Pure fallback');
  assert.equal(doc.cues[1].syllables.length, 1);
  assert.equal(
    doc.cues[1].syllables[0].relEndMs - doc.cues[1].syllables[0].relStartMs,
    2000
  );

  // Edit-distance match suppresses typo line and applies valid positive counts
  assert.equal(doc.cues[2].rawText, 'Custom edit distance');
  assert.equal(doc.cues[2].syllables.length, 2);
});

