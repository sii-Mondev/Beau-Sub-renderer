import assert from 'node:assert/strict';
import test from 'node:test';
import { generateCppSourceFiles } from '../src/export/cppProjectGenerator';
import { DEFAULT_CSSUB_SOURCE } from '../src/parser/csSubParser';
import { GLYPH_FRAG_SRC } from '../src/shaders/glslShaders';

test('exported C++20 media player SDK has 3 sibling folders, SDL3-free core, libmpv adapter, VLC 3.x plugin, and parity guards', () => {
  const files = generateCppSourceFiles(DEFAULT_CSSUB_SOURCE, GLYPH_FRAG_SRC);
  const byPath = new Map(files.map((f) => [f.path, f]));

  // 1. Root workspace & shared assets
  assert.ok(byPath.has('CMakeLists.txt'));
  assert.ok(byPath.has('assets/demo.cssub'));
  assert.equal(byPath.get('assets/demo.cssub')?.language, 'cssub');
  assert.ok(byPath.has('shaders/glyph.vert'));

  const rootCmake = byPath.get('CMakeLists.txt')!.content;
  assert.ok(rootCmake.includes('CSSUB_BUILD_VIEWER'));
  assert.ok(rootCmake.includes('CSSUB_BUILD_LIBMPV'));
  assert.ok(rootCmake.includes('CSSUB_BUILD_VLC_PLUGIN'));
  assert.ok(rootCmake.includes('add_subdirectory(01-core-glsl-renderer)'));
  assert.ok(rootCmake.includes('add_subdirectory(02-libmpv-export)'));
  assert.ok(rootCmake.includes('add_subdirectory(03-vlc-plugin-export)'));
  assert.ok(rootCmake.includes('include(CTest)'));

  const vcpkg = byPath.get('vcpkg.json')!.content;
  assert.ok(vcpkg.includes('"thorvg"'));
  assert.equal(/nanosvg/i.test(vcpkg), false);

  // 2. Folder 1: Core GLSL Renderer (SDL3-free core library + optional viewer + CTest)
  assert.ok(byPath.has('01-core-glsl-renderer/CMakeLists.txt'));
  assert.ok(byPath.has('01-core-glsl-renderer/include/cssub/cssub.h'));
  assert.ok(byPath.has('01-core-glsl-renderer/src/render/GlLoader.hpp'));
  assert.ok(byPath.has('01-core-glsl-renderer/src/render/GlLoader.cpp'));
  assert.ok(byPath.has('01-core-glsl-renderer/tests/CssSubTests.cpp'));
  assert.ok(byPath.has('01-core-glsl-renderer/viewer/main.cpp'));

  const coreCmake = byPath.get('01-core-glsl-renderer/CMakeLists.txt')!.content;
  assert.ok(coreCmake.includes('add_executable(cssub_tests'));
  assert.ok(coreCmake.includes('add_test(NAME CssSubResilienceTests COMMAND cssub_tests)'));
  assert.ok(coreCmake.includes('find_package(thorvg CONFIG QUIET)'));
  assert.ok(coreCmake.includes('if(CSSUB_BUILD_VIEWER)'));
  assert.ok(coreCmake.includes('src/render/GlLoader.cpp'));

  // Core library headers & sources must NOT reference SDL3
  for (const f of files) {
    if (
      f.path.startsWith('01-core-glsl-renderer/src/') ||
      f.path.startsWith('01-core-glsl-renderer/include/')
    ) {
      assert.equal(
        /#include\s*<SDL3\//.test(f.content),
        false,
        `Core library file ${f.path} must be decoupled from SDL3`
      );
    }
  }

  const coreHeader = byPath.get('01-core-glsl-renderer/include/cssub/cssub.h')!.content;
  assert.ok(coreHeader.includes('CssSubGlGetProcAddressFn'));
  assert.ok(coreHeader.includes('cssub_create_with_gl'));
  assert.ok(coreHeader.includes('cssub_set_composite_mode'));

  const vectorCpp = byPath.get('01-core-glsl-renderer/src/vector/VectorOverlay.cpp')!.content;
  assert.ok(vectorCpp.includes('#include <thorvg.h>'));
  assert.ok(vectorCpp.includes('tvg::ColorSpace::ABGR8888S'));
  assert.ok(vectorCpp.includes('tvg::Picture::gen()'));

  const rendererCpp = byPath.get('01-core-glsl-renderer/src/render/SubtitleRenderer.cpp')!.content;
  assert.ok(rendererCpp.includes('VectorOverlay::BuildFallbackRectRgba'));
  assert.ok(rendererCpp.includes('std::isxdigit'));
  assert.ok(rendererCpp.includes('fitScale'));
  assert.ok(rendererCpp.includes('18 * sizeof(float)'));
  assert.ok(rendererCpp.includes('glEnableVertexAttribArray(5)'));
  assert.ok(rendererCpp.includes('glEnableVertexAttribArray(6)'));
  assert.ok(rendererCpp.includes('u_cueTransform'));
  assert.ok(rendererCpp.includes('glUniformMatrix4fv'));
  assert.ok(rendererCpp.includes('compositeOverExisting_'));

  const glLoaderHpp = byPath.get('01-core-glsl-renderer/src/render/GlLoader.hpp')!.content;
  assert.ok(glLoaderHpp.includes('UniformMatrix4fv'));

  const textCpp = byPath.get('01-core-glsl-renderer/src/text/TextPipeline.cpp')!.content;
  assert.ok(textCpp.includes('usePlaceholder'));
  assert.ok(textCpp.includes('kFallbackFamilies'));

  const parserCpp = byPath.get('01-core-glsl-renderer/src/parser/CssSubParser.cpp')!.content;
  assert.ok(parserCpp.includes('StripUtf8Bom'));
  assert.ok(parserCpp.includes('ClassifyCuePropertyKey'));
  assert.ok(parserCpp.includes('BoundedLevenshtein'));
  assert.ok(parserCpp.includes('ParseStrictPositiveInt'));
  assert.ok(parserCpp.includes('tilt-crawl'));
  assert.ok(parserCpp.includes('flip-3d'));
  assert.ok(parserCpp.includes('carousel-3d'));

  const testsCpp = byPath.get('01-core-glsl-renderer/tests/CssSubTests.cpp')!.content;
  assert.ok(testsCpp.includes('sylable = 8 bad -1 5'));
  assert.ok(testsCpp.includes('Equation 1 + 1 = 2'));

  // 3. Folder 2: libmpv C Adapter Library
  assert.ok(byPath.has('02-libmpv-export/CMakeLists.txt'));
  assert.ok(byPath.has('02-libmpv-export/include/cssub_mpv/cssub_mpv.h'));
  assert.ok(byPath.has('02-libmpv-export/src/CssSubMpvAdapter.cpp'));
  const mpvCpp = byPath.get('02-libmpv-export/src/CssSubMpvAdapter.cpp')!.content;
  assert.ok(mpvCpp.includes('mpv_render_context_create'));
  assert.ok(mpvCpp.includes('mpv_render_context_render'));
  assert.ok(mpvCpp.includes('MPV_RENDER_PARAM_OPENGL_FBO'));
  assert.ok(mpvCpp.includes('MPV_RENDER_PARAM_FLIP_Y'));
  assert.ok(mpvCpp.includes('cssub_set_composite_mode'));

  // 4. Folder 3: VLC 3.x Plugin Scaffold
  assert.ok(byPath.has('03-vlc-plugin-export/CMakeLists.txt'));
  assert.ok(byPath.has('03-vlc-plugin-export/include/cssub_vlc/cssub_vlc_bridge.h'));
  assert.ok(byPath.has('03-vlc-plugin-export/src/cssub_vlc_plugin.cpp'));
  const vlcCpp = byPath.get('03-vlc-plugin-export/src/cssub_vlc_plugin.cpp')!.content;
  assert.ok(vlcCpp.includes('#include <vlc_plugin.h>'));
  assert.ok(vlcCpp.includes('#include <vlc_filter.h>'));
  assert.ok(vlcCpp.includes('vlc_module_begin()'));
  assert.ok(vlcCpp.includes('vlc_module_end()'));
  assert.ok(vlcCpp.includes('cssub_vlc_set_gl_bridge'));

  // 5. Global hygiene guards across every generated file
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
