import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CORPUS_TEST_GROUPS,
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

test('tests/item-test-corpus.txt passes all 20 cases against default grammar preset', () => {
  const corpusPath = path.resolve(process.cwd(), 'tests/item-test-corpus.txt');
  const corpus = fs.readFileSync(corpusPath, 'utf8');
  const compiled = compileGrammarJs(GRAMMAR_PRESETS[0].grammarJs);
  const results = runCorpusSuite(compiled, corpus);
  assert.equal(results.length, 20);
  for (const r of results) {
    assert.equal(
      r.passed,
      true,
      `Corpus test "${r.name}" failed: ${r.parseError || r.actualSexpr}`
    );
  }
});

test('CORPUS_TEST_GROUPS classifies all 20 item-test-corpus cases into 5 groups and honors overrides', () => {
  assert.equal(CORPUS_TEST_GROUPS.length, 5);

  const corpusPath = path.resolve(process.cwd(), 'tests/item-test-corpus.txt');
  const corpus = fs.readFileSync(corpusPath, 'utf8');
  const compiled = compileGrammarJs(GRAMMAR_PRESETS[0].grammarJs);
  const results = runCorpusSuite(compiled, corpus);
  const rawInputs = results.map((_, idx) => getCorpusCaseRawInput(corpus, idx));

  const grouped = groupCorpusTestResults(results, rawInputs);
  let total = 0;
  for (const group of CORPUS_TEST_GROUPS) {
    const items = grouped.get(group.id) ?? [];
    assert.ok(items.length >= 1, `Expected at least 1 case in group "${group.id}"`);
    total += items.length;
    for (const item of items) {
      assert.equal(item.result.passed, true);
      if (group.id === 'errors') {
        assert.equal(item.result.expectError, true);
      } else {
        assert.notEqual(item.result.expectError, true);
      }
    }
  }
  assert.equal(total, 20);

  // Verify manual group reassignment override works
  const targetName = results[0].name;
  const overridden = groupCorpusTestResults(results, rawInputs, {
    [targetName]: 'styles-keyframes',
  });
  const moved = (overridden.get('styles-keyframes') ?? []).some(
    (item) => item.result.name === targetName
  );
  assert.equal(moved, true, `Expected "${targetName}" to move into styles-keyframes`);
});
