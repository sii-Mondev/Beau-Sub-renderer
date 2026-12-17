import assert from 'node:assert/strict';
import test from 'node:test';
import { GRAMMAR_PRESETS } from '../src/grammar/csSubGrammarPresets';
import { compileGrammarJs, runCorpusSuite } from '../src/grammar/treeSitterDsl';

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
