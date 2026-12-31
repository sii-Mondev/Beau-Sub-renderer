import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WasmTextPipeline,
  evaluateGlyphAnimationFallback,
  reorderBidiRuns,
} from '../src/engine/wasmTextPipeline';
import { DEFAULT_BODY_STYLE } from '../src/parser/csSubParser';
import type { SubtitleCue } from '../src/types/subtitleModel';

test('missing WASM degrades cleanly to deterministic CPU glyph animation fallback', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404, statusText: 'Not Found' });

  try {
    const pipeline = new WasmTextPipeline();
    await pipeline.init();
    assert.equal(pipeline.ready, true);
    assert.equal(pipeline.wasmKernelReady, false);
    assert.ok(pipeline.initWarnings.length >= 1);

    const anim = pipeline.evaluateGlyphAnimationWasm(
      1.25,
      2,
      8,
      1.0,
      1.5,
      0.8,
      3.0,
      'kinetic-wave',
      1.1,
      1.0
    );
    const direct = evaluateGlyphAnimationFallback(
      1.25,
      2,
      1.0,
      1.5,
      0.8,
      3.0,
      'kinetic-wave',
      1.1,
      1.0
    );
    assert.deepEqual(anim, direct);
    assert.ok(anim.alpha > 0 && anim.alpha <= 1);
    assert.ok(Math.abs(anim.karaokeProgress - 0.5) < 1e-5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('missing fonts fall back to DejaVuSans-Bold and missing glyphs synthesize placeholder tofu box', () => {
  const pipeline = new WasmTextPipeline();
  pipeline.registerFontForTesting('DejaVuSans-Bold', {
    upem: 2048,
    font: {
      glyphToJson: (glyphId: number) =>
        glyphId === 0 ? [] : [{ type: 'M', values: [0, 0] }, { type: 'Z', values: [] }],
      glyphExtents: (glyphId: number) =>
        glyphId === 0 ? null : { xBearing: 10, yBearing: 700, width: 500, height: -700 },
    },
  });

  const resolved = pipeline.resolveFont('UnknownMissingFamily');
  assert.equal(resolved.key, 'DejaVuSans-Bold');
  assert.ok(resolved.loaded);

  const placeholder = pipeline.getOrRasterizeGlyph('UnknownMissingFamily', 0, 64, true);
  assert.ok(placeholder);
  assert.equal(placeholder.isPlaceholder, true);
  assert.ok(placeholder.width > 16 && placeholder.height > 20);
  assert.ok(placeholder.u1 > placeholder.u0 && placeholder.v1 > placeholder.v0);

  // Verify SDF coverage bytes were written into atlasData
  let nonZeroSdf = 0;
  const atlas = pipeline.getAtlasTextureInfo().data;
  for (let i = 0; i < atlas.length; i += 2) {
    if (atlas[i + 1] > 0) nonZeroSdf++;
  }
  assert.ok(nonZeroSdf > 10);
});

test('BiDi reordering keeps combining diacritics clustered with base characters and maps syllables accurately', () => {
  const cue: SubtitleCue = {
    id: 'cue#bidi',
    startMs: 0,
    endMs: 3000,
    selector: 'body',
    rawText: 'Hi مَرْحَبًا Go',
    syllables: [
      { id: 's0', text: 'Hi ', relStartMs: 0, relEndMs: 800 },
      { id: 's1', text: 'مَرْحَبًا ', relStartMs: 800, relEndMs: 2200 },
      { id: 's2', text: 'Go', relStartMs: 2200, relEndMs: 3000 },
    ],
  };

  let fullText = '';
  const charSylMap: number[] = [];
  cue.syllables.forEach((syl, idx) => {
    for (const ch of Array.from(syl.text)) {
      fullText += ch;
      charSylMap.push(idx);
    }
  });

  const reordered = reorderBidiRuns(fullText, charSylMap);
  assert.equal(reordered.hasRtl, true);
  // Check that Arabic fatHa/sukun combining marks remain immediately after their base letter
  const vis = reordered.visualText;
  assert.ok(vis.includes('مَ') || vis.includes('بً'));
  assert.equal(reordered.visualSylMap.length, Array.from(vis).length);

  // Ensure unsupported emoji/glyphs via shape fallback without fonts still don't crash
  const emptyPipeline = new WasmTextPipeline();
  assert.deepEqual(emptyPipeline.shapeCue(cue, DEFAULT_BODY_STYLE), []);
});
