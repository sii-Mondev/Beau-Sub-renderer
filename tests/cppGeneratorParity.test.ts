import assert from 'node:assert/strict';
import test from 'node:test';
import { generateCppSourceFiles } from '../src/export/cppProjectGenerator';
import { DEFAULT_CSSUB_SOURCE } from '../src/parser/csSubParser';
import { GLYPH_FRAG_SRC } from '../src/shaders/glslShaders';

test('exported C++20 libcssub project has canonical csSub/.cssub naming, resilience guards, and CTest suite', () => {
  const files = generateCppSourceFiles(DEFAULT_CSSUB_SOURCE, GLYPH_FRAG_SRC);
  const byPath = new Map(files.map((f) => [f.path, f]));

  assert.ok(byPath.has('CMakeLists.txt'));
  assert.ok(byPath.has('assets/demo.cssub'));
  assert.equal(byPath.get('assets/demo.cssub')?.language, 'cssub');
  assert.ok(byPath.has('tests/CssSubTests.cpp'));

  const cmake = byPath.get('CMakeLists.txt')!.content;
  assert.ok(cmake.includes('include(CTest)'));
  assert.ok(cmake.includes('add_executable(cssub_tests'));
  assert.ok(cmake.includes('add_test(NAME CssSubResilienceTests COMMAND cssub_tests)'));
  assert.ok(cmake.includes('find_package(thorvg CONFIG QUIET)'));

  const vcpkg = byPath.get('vcpkg.json')!.content;
  assert.ok(vcpkg.includes('"thorvg"'));
  assert.equal(/nanosvg/i.test(vcpkg), false);

  const vectorCpp = byPath.get('src/vector/VectorOverlay.cpp')!.content;
  assert.ok(vectorCpp.includes('#include <thorvg.h>'));
  assert.ok(vectorCpp.includes('tvg::ColorSpace::ABGR8888S'));
  assert.ok(vectorCpp.includes('tvg::Picture::gen()'));

  const rendererCpp = byPath.get('src/render/SubtitleRenderer.cpp')!.content;
  assert.ok(rendererCpp.includes('VectorOverlay::BuildFallbackRectRgba'));
  assert.ok(rendererCpp.includes('std::isxdigit'));
  assert.ok(rendererCpp.includes('fitScale'));

  const textCpp = byPath.get('src/text/TextPipeline.cpp')!.content;
  assert.ok(textCpp.includes('usePlaceholder'));
  assert.ok(textCpp.includes('kFallbackFamilies'));

  const parserCpp = byPath.get('src/parser/CssSubParser.cpp')!.content;
  assert.ok(parserCpp.includes('StripUtf8Bom'));
  assert.ok(parserCpp.includes('ClassifyCuePropertyKey'));
  assert.ok(parserCpp.includes('BoundedLevenshtein'));
  assert.ok(parserCpp.includes('ParseStrictPositiveInt'));

  const testsCpp = byPath.get('tests/CssSubTests.cpp')!.content;
  assert.ok(testsCpp.includes('sylable = 8 bad -1 5'));
  assert.ok(testsCpp.includes('Equation 1 + 1 = 2'));

  for (const f of files) {
    assert.equal(
      /csssub|cssSub|CSSSUB/.test(f.path),
      false,
      `Found 3-s typo in generated path ${f.path}`
    );
    assert.equal(
      /csssub|cssSub|CSSSUB/.test(f.content),
      false,
      `Found 3-s typo in generated file ${f.path}`
    );
    assert.equal(
      /nanosvg|nsvg/i.test(f.content),
      false,
      `Found leftover NanoSVG reference in generated file ${f.path}`
    );
  }
});
