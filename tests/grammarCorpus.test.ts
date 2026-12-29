import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORPUS_TEST_GROUPS,
  classifyCorpusTestItem,
  groupCorpusTestResults,
} from '../src/grammar/corpusTestGroups';
import { GRAMMAR_PRESETS } from '../src/grammar/csSubGrammarPresets';
import {
  compileGrammarJs,
  getCorpusCaseRawInput,
  parseCorpusSuite,
  runCorpusSuite,
  updateCorpusCaseInput,
} from '../src/grammar/treeSitterDsl';

test('csSub Tree-sitter grammar presets have canonical names and pass all corpus checks', () => {
  assert.ok(GRAMMAR_PRESETS.length >= 2);
  for (const preset of GRAMMAR_PRESETS) {
    assert.equal(/csssub|cssSub/.test(preset.grammarJs), false, `Found 3-s typo in ${preset.id}`);
    assert.equal(/csssub|cssSub/.test(preset.corpusTxt), false, `Found 3-s typo in ${preset.id}`);

    const compiled = compileGrammarJs(preset.grammarJs);
    assert.ok(compiled.name === 'cssub' || compiled.name === 'cssub_audio_draft');

    const results = runCorpusSuite(compiled, preset.corpusTxt);
    assert.ok(results.length >= 1, `Expected corpus tests in preset ${preset.id}`);
    for (const r of results) {
      assert.equal(
        r.passed,
        true,
        `Corpus test "${r.name}" failed in preset ${preset.id}: ${r.parseError || r.actualSexpr}`
      );
    }
  }
});

test('updateCorpusCaseInput edits only the targeted fixture and preserves raw whitespace and other cases', () => {
  const sampleCorpus = [
    '===',
    'First Case',
    '===',
    '<body>',
    '  <span id="c1">Hello</span>',
    '</body>',
    '---',
    '(source_file (body_block))',
    '',
    '===',
    'Second Case',
    ':error',
    '===',
    '<broken',
    '---',
    '(ERROR)',
  ].join('\n');

  const rawFirst = getCorpusCaseRawInput(sampleCorpus, 0);
  assert.equal(rawFirst, '<body>\n  <span id="c1">Hello</span>\n</body>');

  const edited = updateCorpusCaseInput(sampleCorpus, 0, '<body>  \n\n  <span id="c1">World</span>\n</body> ');
  assert.equal(
    getCorpusCaseRawInput(edited, 0),
    '<body>  \n\n  <span id="c1">World</span>\n</body> '
  );
  assert.equal(getCorpusCaseRawInput(edited, 1), '<broken');

  const parsed = parseCorpusSuite(edited);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'First Case');
  assert.equal(parsed[0].expectedSexpr, '(source_file (body_block))');
  assert.equal(parsed[1].name, 'Second Case');
  assert.equal(parsed[1].expectError, true);

  // Empty fixture remains editable without corrupting delimiter structure
  const emptied = updateCorpusCaseInput(edited, 0, '');
  assert.equal(getCorpusCaseRawInput(emptied, 0), '');
  assert.equal(parseCorpusSuite(emptied).length, 2);
  assert.equal(parseCorpusSuite(emptied)[1].input, '<broken');
});

test('corpus preparation groups existing items accurately across the 5 ordered categories', () => {
  assert.deepEqual(
    CORPUS_TEST_GROUPS.map((g) => g.id),
    [
      'tag-property',
      'combination-nesting',
      'malformed-input',
      'text-edge-cases',
      'timing-effects',
    ]
  );

  // Titles containing English "&" should still classify as tag-property rather than text-edge-cases
  assert.equal(
    classifyCorpusTestItem(
      'Valid csSub File with Explicit Closing Tags & Syllable Counts',
      '<body><span id="c1">Hello</span></body>',
      false
    ),
    'tag-property'
  );
  assert.equal(
    classifyCorpusTestItem('Unclosed Span Tag Expects Error', '<span id="x">', true),
    'malformed-input'
  );
  assert.equal(
    classifyCorpusTestItem('Arrow Timestamp Range Syntax', '00:00.00 --> 00:02.00', false),
    'timing-effects'
  );
  assert.equal(
    classifyCorpusTestItem('Vertical Writing Class & Optional Furigana Ruby Property', '東京', false),
    'text-edge-cases'
  );

  const preset = GRAMMAR_PRESETS[0];
  const compiled = compileGrammarJs(preset.grammarJs);
  const results = runCorpusSuite(compiled, preset.corpusTxt);
  const rawInputs = results.map((_, idx) => getCorpusCaseRawInput(preset.corpusTxt, idx));

  const grouped = groupCorpusTestResults(results, rawInputs);
  let totalGrouped = 0;
  for (const g of CORPUS_TEST_GROUPS) {
    totalGrouped += grouped.get(g.id)?.length ?? 0;
  }
  assert.equal(totalGrouped, results.length);

  // Override moves an item to a custom group
  const firstItem = results[0].name;
  const overridden = groupCorpusTestResults(results, rawInputs, {
    [firstItem]: 'timing-effects',
  });
  assert.ok(overridden.get('timing-effects')?.some((it) => it.result.name === firstItem && it.isOverridden));
});
