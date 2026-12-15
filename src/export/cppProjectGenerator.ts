import JSZip from 'jszip';
import {
  BACKDROP_FRAG_SRC,
  BACKDROP_VERT_SRC,
  GLYPH_VERT_SRC,
} from '../shaders/glslShaders';
import type { ShaderUniformParams } from '../types/subtitle';

export interface CppSourceFile {
  path: string;
  language: 'cmake' | 'json' | 'cpp' | 'glsl' | 'markdown' | 'csssub';
  summary: string;
  content: string;
}

const DEFAULT_UNIFORMS: ShaderUniformParams = {
  glowRadius: 1.0,
  outlineSoftness: 1.0,
  chromaOffset: 1.0,
  waveAmp: 1.0,
};

const FONT_ASSET_FILES = [
  'DejaVuSans-Bold.ttf',
  'DejaVuSans.ttf',
  'DejaVuSerif-Bold.ttf',
  'JetBrainsMono-Bold.ttf',
];

function fmtFloat(val: number): string {
  return `${val.toFixed(2)}f`;
}

export function generateCppSourceFiles(
  activeCssSubSource: string,
  activeGlyphFragSrc: string,
  uniformParams: ShaderUniformParams = DEFAULT_UNIFORMS
): CppSourceFile[] {
  return [
    {
      path: 'CMakeLists.txt',
      language: 'cmake',
      summary: 'CMake 3.24+ build configuration targeting Windows MSVC SDL3 + OpenGL ES 3.0 and Emscripten WASM.',
      content: `cmake_minimum_required(VERSION 3.24)
project(csSub VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(EMSCRIPTEN)
  set(CMAKE_EXECUTABLE_SUFFIX ".html")
endif()

find_package(SDL3 CONFIG REQUIRED)
find_package(Freetype REQUIRED)
find_package(harfbuzz CONFIG REQUIRED)
find_package(PkgConfig QUIET)

# FriBidi lookup (vcpkg exposes unofficial-fribidi or pkg-config fribidi)
find_package(fribidi CONFIG QUIET)
if(NOT fribidi_FOUND)
  find_path(FRIBIDI_INCLUDE_DIR fribidi/fribidi.h)
  find_library(FRIBIDI_LIBRARY NAMES fribidi libfribidi)
endif()

add_executable(cssub
  src/main.cpp
  src/parser/CssSubParser.cpp
  src/text/TextPipeline.cpp
  src/render/ShaderProgram.cpp
  src/render/SubtitleRenderer.cpp
  src/ui/SeekbarEditor.cpp
)

target_include_directories(cssub PRIVATE
  \${CMAKE_CURRENT_SOURCE_DIR}/src
  \${FREETYPE_INCLUDE_DIRS}
)

if(FRIBIDI_INCLUDE_DIR)
  target_include_directories(cssub PRIVATE \${FRIBIDI_INCLUDE_DIR})
endif()

target_link_libraries(cssub PRIVATE
  SDL3::SDL3
  Freetype::Freetype
  harfbuzz::harfbuzz
)

if(TARGET fribidi::fribidi)
  target_link_libraries(cssub PRIVATE fribidi::fribidi)
elseif(FRIBIDI_LIBRARY)
  target_link_libraries(cssub PRIVATE \${FRIBIDI_LIBRARY})
endif()

if(WIN32)
  target_compile_definitions(cssub PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN)
  # Angle / WGL_EXT_create_context_es_profile OpenGL ES 3.0 support via SDL3
  target_link_libraries(cssub PRIVATE opengl32)
endif()

# Copy shared GLSL ES 3.00 shaders, fonts, and sample .csssub beside binary
add_custom_command(TARGET cssub POST_BUILD
  COMMAND \${CMAKE_COMMAND} -E copy_directory
    \${CMAKE_CURRENT_SOURCE_DIR}/shaders $<TARGET_FILE_DIR:cssub>/shaders
  COMMAND \${CMAKE_COMMAND} -E copy_directory
    \${CMAKE_CURRENT_SOURCE_DIR}/assets $<TARGET_FILE_DIR:cssub>/assets
)
`,
    },
    {
      path: 'vcpkg.json',
      language: 'json',
      summary: 'vcpkg manifest provisioning SDL3, FreeType, HarfBuzz, and FriBidi for Windows x64.',
      content: JSON.stringify(
        {
          $schema:
            'https://raw.githubusercontent.com/microsoft/vcpkg-tool/main/docs/vcpkg.schema.json',
          name: 'cssub',
          version: '1.0.0',
          description:
            'Custom SDL3 OpenGL ES 3.0 subtitle and karaoke shader renderer with FriBidi, HarfBuzz, and FreeType.',
          dependencies: ['sdl3', 'freetype', 'harfbuzz', 'fribidi'],
        },
        null,
        2
      ),
    },
    {
      path: 'CMakePresets.json',
      language: 'json',
      summary: 'Preset configurations for Windows MSVC x64 with vcpkg toolchain integration.',
      content: JSON.stringify(
        {
          version: 6,
          configurePresets: [
            {
              name: 'windows-x64-vcpkg',
              displayName: 'Windows x64 MSVC + vcpkg',
              generator: 'Ninja',
              binaryDir: '${sourceDir}/build/windows-x64',
              architecture: { value: 'x64', strategy: 'external' },
              cacheVariables: {
                CMAKE_BUILD_TYPE: 'Release',
                CMAKE_TOOLCHAIN_FILE: '$env{VCPKG_ROOT}/scripts/buildsystems/vcpkg.cmake',
                VCPKG_TARGET_TRIPLET: 'x64-windows',
              },
            },
            {
              name: 'wasm-emscripten',
              displayName: 'WebAssembly + WebGL2 (Emscripten)',
              binaryDir: '${sourceDir}/build/wasm',
              cacheVariables: {
                CMAKE_BUILD_TYPE: 'Release',
              },
            },
          ],
          buildPresets: [
            { name: 'windows-x64-vcpkg', configurePreset: 'windows-x64-vcpkg' },
            { name: 'wasm-emscripten', configurePreset: 'wasm-emscripten' },
          ],
        },
        null,
        2
      ),
    },
    {
      path: 'README.md',
      language: 'markdown',
      summary: 'Build instructions for Windows 11/10 MSVC with vcpkg and Emscripten WebAssembly.',
      content: `# csSub Desktop (SDL3 + OpenGL ES 3.0)

Native C++20 custom subtitle & karaoke shader renderer synchronized with your WebGL2 studio session:
- **SDL3** windowing, input hotkeys, and **OpenGL ES 3.0** context
- **FriBidi** for Unicode Bidirectional (BiDi) visual reordering & cluster preservation
- **HarfBuzz** for OpenType shaping across bundled fonts (\`DejaVuSans-Bold\`, \`DejaVuSans\`, \`DejaVuSerif-Bold\`, \`JetBrainsMono-Bold\`)
- **FreeType** for glyph rasterization + 8px Euclidean SDF & coverage atlas packing
- **GLSL ES 3.00** shaders identical to the csSub WebGL2 preview, including live Shader Lab uniform presets

## Windows MSVC Build (CMake + vcpkg)

1. Ensure \`VCPKG_ROOT\` points to your vcpkg installation and run inside a **x64 Native Tools Command Prompt for VS 2022**:

\`\`\`powershell
cmake --preset windows-x64-vcpkg
cmake --build --preset windows-x64-vcpkg
.\\build\\windows-x64\\cssub.exe assets\\demo.csssub
\`\`\`

Pass \`--no-backdrop\` to disable Pass 1 \`RenderTestBackdrop()\` and composite transparent subtitles over an external video pass.

## Hotkeys inside Desktop Window
- \`Space\`: Play / Pause timeline
- \`Left\` / \`Right\`: Seek -100ms / +100ms (\`Shift\` for +-1000ms)
- \`[\` / \`]\`: Snap active cue Start / End timestamp to playhead
- \`Alt + Left\` / \`Alt + Right\`: Nudge active cue +-50ms
- \`Alt + Up\` / \`Alt + Down\`: Select previous / next dialog line
- \`Ctrl + Enter\`: Insert new subtitle cue at playhead
- \`Ctrl + D\`: Duplicate selected dialog line
- \`Ctrl + R\`: Hot-reload GLSL ES 3.00 shaders from \`shaders/\`
- \`Ctrl + S\`: Save edited \`.csssub\` script to disk
- \`B\`: Cycle procedural GLSL test pattern backdrop
- \`T\`: Toggle \`RenderTestBackdrop()\` debug scene on/off
- \`L\`: Toggle timeline loop
- \`1\` / \`2\` / \`3\`: Set playback speed (\`0.5x\` / \`1.0x\` / \`1.5x\`)
- \`Escape\`: Deselect active cue (empty backdrop clicks also deselect)
`,
    },
    {
      path: 'src/main.cpp',
      language: 'cpp',
      summary: 'SDL3 entry point creating an OpenGL ES 3.0 context, loading fonts/.csssub, and gating RenderTestBackdrop().',
      content: `#include <SDL3/SDL.h>
#include <SDL3/SDL_opengles2.h>
#include <iostream>
#include <string>

#include "parser/CssSubParser.hpp"
#include "text/TextPipeline.hpp"
#include "render/SubtitleRenderer.hpp"
#include "ui/SeekbarEditor.hpp"

int main(int argc, char* argv[]) {
  if (!SDL_Init(SDL_INIT_VIDEO)) {
    std::cerr << "SDL_Init failed: " << SDL_GetError() << "\\n";
    return 1;
  }

  // Request OpenGL ES 3.0 context via SDL3
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_ES);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 0);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);

  SDL_Window* window = SDL_CreateWindow(
    "csSub — SDL3 OpenGL ES 3.0 Subtitle Studio",
    1600, 960,
    SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY
  );
  if (!window) {
    std::cerr << "SDL_CreateWindow failed: " << SDL_GetError() << "\\n";
    SDL_Quit();
    return 1;
  }

  SDL_GLContext glCtx = SDL_GL_CreateContext(window);
  if (!glCtx) {
    std::cerr << "SDL_GL_CreateContext(ES 3.0) failed: " << SDL_GetError() << "\\n";
    SDL_DestroyWindow(window);
    SDL_Quit();
    return 1;
  }
  SDL_GL_SetSwapInterval(1);

  std::string cssSubPath = "assets/demo.csssub";
  bool debugTestBackdrop = true;
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--no-backdrop") {
      debugTestBackdrop = false;
    } else {
      cssSubPath = arg;
    }
  }
  CssSubDocument doc = CssSubParser::LoadFromFile(cssSubPath);

  TextPipeline textPipeline;
  if (!textPipeline.Init("assets/fonts", "DejaVuSans-Bold")) {
    std::cerr << "Failed to initialize FreeType/HarfBuzz font pipeline from assets/fonts\\n";
    return 1;
  }

  SubtitleRenderer renderer;
  if (!renderer.Init("shaders/backdrop.vert", "shaders/backdrop.frag",
                     "shaders/glyph.vert", "shaders/glyph.frag")) {
    std::cerr << "Failed to initialize OpenGL ES 3.0 shaders.\\n";
    return 1;
  }
  renderer.SetDebugTestBackdrop(debugTestBackdrop);

  // Exported live GLSL ES 3.00 uniform tuning from Shader Lab
  ShaderUniformParams uniforms{};
  uniforms.glowRadius = ${fmtFloat(uniformParams.glowRadius)};
  uniforms.outlineSoftness = ${fmtFloat(uniformParams.outlineSoftness)};
  uniforms.chromaOffset = ${fmtFloat(uniformParams.chromaOffset)};
  uniforms.waveAmp = ${fmtFloat(uniformParams.waveAmp)};

  SeekbarEditor editor(doc, cssSubPath);
  bool running = true;
  Uint64 lastTick = SDL_GetTicks();

  while (running) {
    SDL_Event ev;
    while (SDL_PollEvent(&ev)) {
      if (ev.type == SDL_EVENT_QUIT) {
        running = false;
      } else {
        editor.HandleEvent(ev, renderer);
      }
    }

    Uint64 now = SDL_GetTicks();
    double dtSec = static_cast<double>(now - lastTick) / 1000.0;
    lastTick = now;

    editor.Update(dtSec);

    int w = 0, h = 0;
    SDL_GetWindowSizeInPixels(window, &w, &h);
    renderer.RenderFrame(w, h, editor.CurrentTimeMs(), editor.ActivePattern(),
                         doc, textPipeline, uniforms);
    editor.RenderOverlayHud(w, h);

    SDL_GL_SwapWindow(window);
  }

  renderer.Shutdown();
  textPipeline.Shutdown();
  SDL_GL_DestroyContext(glCtx);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return 0;
}
`,
    },
    {
      path: 'src/text/TextPipeline.hpp',
      language: 'cpp',
      summary: 'Multi-font FriBidi + HarfBuzz + FreeType glyph shaping, BiDi visual reordering, and 8px SDF atlas header.',
      content: `#pragma once
#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

#include <ft2build.h>
#include FT_FREETYPE_H
#include <hb.h>
#include <hb-ft.h>
#include <fribidi/fribidi.h>

#include "parser/CssSubParser.hpp"

struct AtlasGlyph {
  float u0 = 0.0f, v0 = 0.0f, u1 = 0.0f, v1 = 0.0f;
  int width = 0, height = 0;
  int bearingX = 0, bearingY = 0;
};

struct ShapedGlyph {
  uint32_t glyphId = 0;
  float xAdvance = 0.0f, yAdvance = 0.0f;
  float xOffset = 0.0f, yOffset = 0.0f;
  float sylStartSec = 0.0f, sylEndSec = 0.0f;
};

class TextPipeline {
public:
  bool Init(const std::string& fontsDir, const std::string& defaultFamily = "DejaVuSans-Bold");
  void Shutdown();

  std::vector<ShapedGlyph> ShapeCue(const SubtitleCue& cue, const StyleRule& style);
  const AtlasGlyph* GetOrRasterizeGlyph(const std::string& fontFamily, uint32_t glyphId, int pixelSize = 64);

  int AtlasSize() const { return kAtlasSize; }
  const std::vector<uint8_t>& AtlasDataRG() const { return atlasRG_; }
  uint64_t AtlasVersion() const { return atlasVersion_; }

private:
  struct LoadedFont {
    FT_Face ftFace = nullptr;
    hb_font_t* hbFont = nullptr;
  };

  const LoadedFont* GetOrLoadFont(const std::string& family);

  static constexpr int kAtlasSize = 1024;
  FT_Library ftLib_ = nullptr;
  std::string fontsDir_;
  std::string defaultFamily_ = "DejaVuSans-Bold";
  std::unordered_map<std::string, LoadedFont> fonts_;

  std::vector<uint8_t> atlasRG_;
  uint64_t atlasVersion_ = 1;
  int shelfX_ = 2;
  int shelfY_ = 2;
  int shelfRowH_ = 0;
  std::unordered_map<std::string, AtlasGlyph> cache_;
};
`,
    },
    {
      path: 'src/text/TextPipeline.cpp',
      language: 'cpp',
      summary: 'Implements multi-font FreeType/HarfBuzz caching, FriBidi V-to-L syllable mapping, and 8px Euclidean SDF packing.',
      content: `#include "text/TextPipeline.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>

bool TextPipeline::Init(const std::string& fontsDir, const std::string& defaultFamily) {
  if (FT_Init_FreeType(&ftLib_) != 0) return false;
  fontsDir_ = fontsDir;
  defaultFamily_ = defaultFamily;
  atlasRG_.assign(kAtlasSize * kAtlasSize * 2, 0);
  atlasVersion_ = 1;
  return GetOrLoadFont(defaultFamily_) != nullptr;
}

void TextPipeline::Shutdown() {
  for (auto& [_, lf] : fonts_) {
    if (lf.hbFont) hb_font_destroy(lf.hbFont);
    if (lf.ftFace) FT_Done_Face(lf.ftFace);
  }
  fonts_.clear();
  cache_.clear();
  if (ftLib_) {
    FT_Done_FreeType(ftLib_);
    ftLib_ = nullptr;
  }
}

const TextPipeline::LoadedFont* TextPipeline::GetOrLoadFont(const std::string& family) {
  std::string key = family.empty() ? defaultFamily_ : family;
  auto it = fonts_.find(key);
  if (it != fonts_.end()) return &it->second;

  std::string path = fontsDir_ + "/" + key + ".ttf";
  FT_Face face = nullptr;
  if (FT_New_Face(ftLib_, path.c_str(), 0, &face) != 0) {
    if (key != defaultFamily_) {
      return GetOrLoadFont(defaultFamily_);
    }
    return nullptr;
  }

  FT_Set_Pixel_Sizes(face, 0, 64);
  hb_font_t* hbFont = hb_ft_font_create_referenced(face);
  if (!hbFont) {
    FT_Done_Face(face);
    return nullptr;
  }

  auto [inserted, _] = fonts_.emplace(key, LoadedFont{ face, hbFont });
  return &inserted->second;
}

std::vector<ShapedGlyph> TextPipeline::ShapeCue(const SubtitleCue& cue, const StyleRule& style) {
  const LoadedFont* font = GetOrLoadFont(style.fontFamily);
  if (!font || !font->hbFont) return {};

  // Build UTF-32 codepoints directly per syllable so FriBidi V_to_L preserves exact cluster timing
  std::vector<FriBidiChar> logical;
  std::vector<int> charToSyl;

  for (size_t s = 0; s < cue.syllables.size(); ++s) {
    const std::string& utf8 = cue.syllables[s].text;
    if (utf8.empty()) continue;
    std::vector<FriBidiChar> cpBuf(utf8.size() + 1);
    FriBidiStrIndex cpLen = fribidi_charset_to_unicode(
      FRIBIDI_CHAR_SET_UTF8, utf8.c_str(),
      static_cast<FriBidiStrIndex>(utf8.size()), cpBuf.data()
    );
    for (FriBidiStrIndex k = 0; k < cpLen; ++k) {
      logical.push_back(cpBuf[k]);
      charToSyl.push_back(static_cast<int>(s));
    }
  }
  if (logical.empty()) return {};

  const FriBidiStrIndex len = static_cast<FriBidiStrIndex>(logical.size());
  std::vector<FriBidiChar> visual(len + 1);
  std::vector<FriBidiStrIndex> positionsVtoL(len);
  FriBidiParType baseDir = FRIBIDI_PAR_ON;

  fribidi_log2vis(
    logical.data(), len, &baseDir, visual.data(),
    nullptr, positionsVtoL.data(), nullptr
  );

  std::vector<int> visualSylMap(len, 0);
  for (FriBidiStrIndex v = 0; v < len; ++v) {
    FriBidiStrIndex lIdx = positionsVtoL[v];
    if (lIdx >= 0 && lIdx < len) {
      visualSylMap[v] = charToSyl[lIdx];
    }
  }

  // HarfBuzz OpenType shaping directly over visual UTF-32 codepoints (cluster == visual index)
  hb_buffer_t* buf = hb_buffer_create();
  hb_buffer_add_utf32(buf, reinterpret_cast<const uint32_t*>(visual.data()), len, 0, -1);
  hb_buffer_guess_segment_properties(buf);
  hb_shape(font->hbFont, buf, nullptr, 0);

  unsigned int count = 0;
  hb_glyph_info_t* infos = hb_buffer_get_glyph_infos(buf, &count);
  hb_glyph_position_t* pos = hb_buffer_get_glyph_positions(buf, &count);

  const float scale = style.fontSize / 64.0f;
  const float cueStartSec = static_cast<float>(cue.startMs) / 1000.0f;

  std::vector<ShapedGlyph> result;
  result.reserve(count);
  for (unsigned int i = 0; i < count; ++i) {
    int sylIdx = 0;
    if (infos[i].cluster < visualSylMap.size()) {
      sylIdx = visualSylMap[infos[i].cluster];
    }
    const auto& syl = cue.syllables[std::min<size_t>(sylIdx, cue.syllables.size() - 1)];

    ShapedGlyph sg{};
    sg.glyphId = infos[i].codepoint;
    sg.xAdvance = (pos[i].x_advance / 64.0f) * scale + style.letterSpacing;
    sg.yAdvance = (pos[i].y_advance / 64.0f) * scale;
    sg.xOffset = (pos[i].x_offset / 64.0f) * scale;
    sg.yOffset = (pos[i].y_offset / 64.0f) * scale;
    sg.sylStartSec = cueStartSec + syl.relStartMs / 1000.0f;
    sg.sylEndSec = cueStartSec + syl.relEndMs / 1000.0f;
    result.push_back(sg);
  }

  hb_buffer_destroy(buf);
  return result;
}

const AtlasGlyph* TextPipeline::GetOrRasterizeGlyph(
    const std::string& fontFamily, uint32_t glyphId, int pixelSize) {
  std::string familyKey = fontFamily.empty() ? defaultFamily_ : fontFamily;
  std::string key = familyKey + ":" + std::to_string(glyphId) + ":" + std::to_string(pixelSize);
  auto it = cache_.find(key);
  if (it != cache_.end()) return &it->second;

  const LoadedFont* font = GetOrLoadFont(familyKey);
  if (!font || !font->ftFace) return nullptr;

  FT_Set_Pixel_Sizes(font->ftFace, 0, pixelSize);
  if (FT_Load_Glyph(font->ftFace, glyphId, FT_LOAD_RENDER) != 0) return nullptr;

  FT_GlyphSlot slot = font->ftFace->glyph;
  int bw = static_cast<int>(slot->bitmap.width);
  int bh = static_cast<int>(slot->bitmap.rows);

  if (bw <= 0 || bh <= 0) {
    AtlasGlyph empty{};
    auto [inserted, _] = cache_.emplace(key, empty);
    return &inserted->second;
  }

  constexpr int pad = 10;
  int boxW = std::min(256, bw + pad * 2);
  int boxH = std::min(256, bh + pad * 2);

  if (shelfX_ + boxW + 2 >= kAtlasSize) {
    shelfX_ = 2;
    shelfY_ += shelfRowH_ + 2;
    shelfRowH_ = 0;
  }
  if (shelfY_ + boxH + 2 >= kAtlasSize) {
    std::fill(atlasRG_.begin(), atlasRG_.end(), 0);
    cache_.clear();
    shelfX_ = 2;
    shelfY_ = 2;
    shelfRowH_ = 0;
    atlasVersion_++;
  }

  int ax = shelfX_;
  int ay = shelfY_;
  shelfX_ += boxW + 2;
  shelfRowH_ = std::max(shelfRowH_, boxH);

  // Build normalized coverage grid for padded glyph box
  std::vector<float> inside(boxW * boxH, 0.0f);
  for (int y = 0; y < boxH; ++y) {
    int by = y - pad;
    if (by < 0 || by >= bh) continue;
    for (int x = 0; x < boxW; ++x) {
      int bx = x - pad;
      if (bx >= 0 && bx < bw) {
        inside[y * boxW + x] = slot->bitmap.buffer[by * slot->bitmap.pitch + bx] / 255.0f;
      }
    }
  }

  // Bounded 8px Euclidean Signed Distance Field (matches wasmTextPipeline.ts)
  constexpr int rad = 8;
  constexpr float sdfSpread = 8.0f;
  for (int y = 0; y < boxH; ++y) {
    for (int x = 0; x < boxW; ++x) {
      float cov = inside[y * boxW + x];
      bool isIn = cov >= 0.5f;
      int minDistSq = rad * rad;

      int y0 = std::max(0, y - rad);
      int y1 = std::min(boxH - 1, y + rad);
      int x0 = std::max(0, x - rad);
      int x1 = std::min(boxW - 1, x + rad);

      for (int ny = y0; ny <= y1; ++ny) {
        int dy = ny - y;
        int dy2 = dy * dy;
        if (dy2 >= minDistSq) continue;
        int rowOff = ny * boxW;
        for (int nx = x0; nx <= x1; ++nx) {
          bool nIn = inside[rowOff + nx] >= 0.5f;
          if (nIn != isIn) {
            int dx = nx - x;
            int d2 = dx * dx + dy2;
            if (d2 < minDistSq) minDistSq = d2;
          }
        }
      }

      float dist = std::sqrt(static_cast<float>(minDistSq));
      float signedDist = isIn
        ? (dist + (cov - 0.5f) * 0.5f)
        : (-dist + (cov - 0.5f) * 0.5f);
      float normSdf = std::clamp(0.5f + signedDist / (2.0f * sdfSpread), 0.0f, 1.0f);

      int dst = ((ay + y) * kAtlasSize + (ax + x)) * 2;
      atlasRG_[dst] = static_cast<uint8_t>(std::lround(normSdf * 255.0f));
      atlasRG_[dst + 1] = static_cast<uint8_t>(std::lround(cov * 255.0f));
    }
  }
  atlasVersion_++;

  AtlasGlyph g{};
  g.u0 = static_cast<float>(ax) / kAtlasSize;
  g.v0 = static_cast<float>(ay) / kAtlasSize;
  g.u1 = static_cast<float>(ax + boxW) / kAtlasSize;
  g.v1 = static_cast<float>(ay + boxH) / kAtlasSize;
  g.width = boxW;
  g.height = boxH;
  g.bearingX = slot->bitmap_left - pad;
  g.bearingY = slot->bitmap_top + pad;

  auto [inserted, _] = cache_.emplace(key, g);
  return &inserted->second;
}
`,
    },
    {
      path: 'src/parser/CssSubParser.hpp',
      language: 'cpp',
      summary: 'CSS-like .csssub subtitle AST definitions and parser interface synced with web studio.',
      content: `#pragma once
#include <string>
#include <unordered_map>
#include <vector>

struct StyleRule {
  std::string selector = "base";
  std::string fontFamily = "DejaVuSans-Bold";
  float fontSize = 64.0f;
  float letterSpacing = 0.5f;
  std::string color = "#F4F2ED";
  std::string karaokeColor = "#EAB308";
  std::string outlineColor = "#141413";
  float outlineWidth = 3.4f;
  float shadowOffsetX = 3.0f;
  float shadowOffsetY = 4.0f;
  std::string shadowColor = "#09090B";
  std::string effect = "wipe-glow";
  float effectIntensity = 1.0f;
  float effectSpeed = 1.0f;
  std::string align = "center";
  float bottomMargin = 112.0f;
};

struct KaraokeSyllable {
  std::string text;
  int relStartMs = 0;
  int relEndMs = 500;
};

struct SubtitleCue {
  int startMs = 0;
  int endMs = 3000;
  std::string selector = "base";
  std::string rawText;
  std::vector<KaraokeSyllable> syllables;
};

struct CssSubDocument {
  std::unordered_map<std::string, StyleRule> styles;
  std::vector<std::string> styleOrder;
  std::vector<SubtitleCue> cues;
};

class CssSubParser {
public:
  static CssSubDocument LoadFromFile(const std::string& path);
  static CssSubDocument Parse(const std::string& source);
  static bool SaveToFile(const std::string& path, const CssSubDocument& doc);
  static std::vector<KaraokeSyllable> ParseKaraokeText(const std::string& rawText, int totalDurationMs);
  static std::string SerializeKaraokeSyllables(const std::vector<KaraokeSyllable>& syllables);
  static std::string FormatTimestampMs(int ms);
};
`,
    },
    {
      path: 'src/parser/CssSubParser.cpp',
      language: 'cpp',
      summary: 'Parses comments, all @style CSS properties, @cue MM:SS.mmm ranges, and serializes full .csssub documents.',
      content: `#include "parser/CssSubParser.hpp"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <regex>
#include <sstream>

static std::string TrimCopy(const std::string& s) {
  size_t first = 0;
  while (first < s.size() && std::isspace(static_cast<unsigned char>(s[first]))) ++first;
  size_t last = s.size();
  while (last > first && (std::isspace(static_cast<unsigned char>(s[last - 1])) || s[last - 1] == ';')) {
    --last;
  }
  return s.substr(first, last - first);
}

static float ParseFloatSafe(const std::string& s, float fallback) {
  char* end = nullptr;
  float v = std::strtof(s.c_str(), &end);
  if (end == s.c_str()) return fallback;
  return std::isfinite(v) ? v : fallback;
}

static int ParseTsMs(const std::string& s) {
  std::stringstream ss(TrimCopy(s));
  std::string part;
  std::vector<double> vals;
  while (std::getline(ss, part, ':')) {
    vals.push_back(std::strtod(part.c_str(), nullptr));
  }
  if (vals.size() == 2) return std::max(0, static_cast<int>(std::llround((vals[0] * 60.0 + vals[1]) * 1000.0)));
  if (vals.size() == 3) return std::max(0, static_cast<int>(std::llround((vals[0] * 3600.0 + vals[1] * 60.0 + vals[2]) * 1000.0)));
  return vals.empty() ? 0 : std::max(0, static_cast<int>(std::llround(vals[0] * 1000.0)));
}

static std::string StripComments(const std::string& src) {
  std::string out = src;
  size_t i = 0;
  while (i + 1 < out.size()) {
    if (out[i] == '/' && out[i + 1] == '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < out.size()) {
        if (i + 1 < out.size() && out[i] == '*' && out[i + 1] == '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          break;
        }
        if (out[i] != '\\n') out[i] = ' ';
        ++i;
      }
    } else {
      ++i;
    }
  }
  return out;
}

std::string CssSubParser::FormatTimestampMs(int ms) {
  int clamped = std::max(0, ms);
  int totalSec = clamped / 1000;
  int remMs = clamped % 1000;
  int mins = totalSec / 60;
  int secs = totalSec % 60;
  std::ostringstream oss;
  oss << std::setw(2) << std::setfill('0') << mins << ":"
      << std::setw(2) << std::setfill('0') << secs << "."
      << std::setw(3) << std::setfill('0') << remMs;
  return oss.str();
}

std::vector<KaraokeSyllable> CssSubParser::ParseKaraokeText(const std::string& rawText, int totalDurationMs) {
  std::string trimmed = TrimCopy(rawText);
  if (trimmed.empty()) return {};

  std::regex sylToken(R"(\\[(\\d+(?:\\.\\d+)?)\\s*->\\s*(\\d+(?:\\.\\d+)?)\\]([^\\[]*))");
  std::vector<KaraokeSyllable> result;
  auto begin = std::sregex_iterator(trimmed.begin(), trimmed.end(), sylToken);
  auto end = std::sregex_iterator();
  for (auto it = begin; it != end; ++it) {
    KaraokeSyllable ks;
    ks.relStartMs = static_cast<int>(std::llround(ParseFloatSafe((*it)[1].str(), 0.0f) * 1000.0f));
    ks.relEndMs = static_cast<int>(std::llround(ParseFloatSafe((*it)[2].str(), 0.5f) * 1000.0f));
    ks.text = (*it)[3].str();
    result.push_back(ks);
  }
  if (result.empty()) {
    result.push_back({ trimmed, 0, std::max(100, totalDurationMs) });
  }
  return result;
}

std::string CssSubParser::SerializeKaraokeSyllables(const std::vector<KaraokeSyllable>& syllables) {
  std::ostringstream oss;
  oss << std::fixed << std::setprecision(2);
  for (const auto& s : syllables) {
    oss << "[" << (s.relStartMs / 1000.0) << "->" << (s.relEndMs / 1000.0) << "]" << s.text;
  }
  return oss.str();
}

CssSubDocument CssSubParser::LoadFromFile(const std::string& path) {
  std::ifstream in(path);
  if (!in) return {};
  std::stringstream buf;
  buf << in.rdbuf();
  return Parse(buf.str());
}

CssSubDocument CssSubParser::Parse(const std::string& source) {
  CssSubDocument doc;
  doc.styles["base"] = StyleRule{};
  doc.styleOrder.push_back("base");

  std::string cleaned = StripComments(source);
  std::istringstream stream(cleaned);
  std::string line;
  std::regex cueHeader(R"(^@cue\\s+([\\d:.]+)\\s*->\\s*([\\d:.]+)(?:\\s+([.\\w-]+))?\\s*\\{$)");
  std::regex styleHeader(R"(^@style\\s+([.\\w-]+)\\s*\\{$)");

  while (std::getline(stream, line)) {
    std::string trimmedLine = TrimCopy(line);
    if (trimmedLine.empty()) continue;

    std::smatch m;
    if (std::regex_search(trimmedLine, m, styleHeader)) {
      std::string sel = m[1].str();
      StyleRule rule = (sel == "base") ? StyleRule{} : doc.styles["base"];
      rule.selector = sel;

      while (std::getline(stream, line)) {
        std::string body = TrimCopy(line);
        if (body == "}") break;
        if (body.empty()) continue;
        auto colon = body.find(':');
        if (colon == std::string::npos) continue;
        std::string k = TrimCopy(body.substr(0, colon));
        std::string v = TrimCopy(body.substr(colon + 1));

        if (k == "font-family") {
          v.erase(std::remove(v.begin(), v.end(), '\\''), v.end());
          v.erase(std::remove(v.begin(), v.end(), '"'), v.end());
          if (!v.empty()) rule.fontFamily = v;
        } else if (k == "font-size") {
          rule.fontSize = std::clamp(ParseFloatSafe(v, rule.fontSize), 16.0f, 180.0f);
        } else if (k == "letter-spacing") {
          rule.letterSpacing = ParseFloatSafe(v, rule.letterSpacing);
        } else if (k == "color") {
          rule.color = v;
        } else if (k == "karaoke-color") {
          rule.karaokeColor = v;
        } else if (k == "outline-color") {
          rule.outlineColor = v;
        } else if (k == "outline-width") {
          rule.outlineWidth = std::clamp(ParseFloatSafe(v, rule.outlineWidth), 0.0f, 10.0f);
        } else if (k == "shadow-offset") {
          std::istringstream ss(v);
          std::string p1, p2;
          if (ss >> p1 >> p2) {
            rule.shadowOffsetX = ParseFloatSafe(p1, rule.shadowOffsetX);
            rule.shadowOffsetY = ParseFloatSafe(p2, rule.shadowOffsetY);
          }
        } else if (k == "shadow-color") {
          rule.shadowColor = v;
        } else if (k == "effect") {
          rule.effect = v;
        } else if (k == "effect-intensity") {
          rule.effectIntensity = std::clamp(ParseFloatSafe(v, rule.effectIntensity), 0.0f, 3.0f);
        } else if (k == "effect-speed") {
          rule.effectSpeed = std::clamp(ParseFloatSafe(v, rule.effectSpeed), 0.1f, 4.0f);
        } else if (k == "align") {
          if (v == "left" || v == "center" || v == "right") rule.align = v;
        } else if (k == "bottom-margin") {
          rule.bottomMargin = std::clamp(ParseFloatSafe(v, rule.bottomMargin), 20.0f, 800.0f);
        }
      }

      if (doc.styles.find(sel) == doc.styles.end()) {
        doc.styleOrder.push_back(sel);
      }
      doc.styles[sel] = rule;
    } else if (std::regex_search(trimmedLine, m, cueHeader)) {
      SubtitleCue cue;
      cue.startMs = ParseTsMs(m[1].str());
      cue.endMs = std::max(cue.startMs + 100, ParseTsMs(m[2].str()));
      cue.selector = m[3].matched ? m[3].str() : "base";
      if (doc.styles.find(cue.selector) == doc.styles.end()) {
        cue.selector = "base";
      }

      std::string joined;
      while (std::getline(stream, line)) {
        std::string body = TrimCopy(line);
        if (body == "}") break;
        if (!body.empty()) {
          if (!joined.empty()) joined += " ";
          joined += body;
        }
      }
      cue.rawText = joined;
      cue.syllables = ParseKaraokeText(cue.rawText, cue.endMs - cue.startMs);
      doc.cues.push_back(cue);
    }
  }
  return doc;
}

bool CssSubParser::SaveToFile(const std::string& path, const CssSubDocument& doc) {
  std::ofstream out(path);
  if (!out) return false;

  out << "/* csSub CSS-like Subtitle & Karaoke Format (.csssub) */\\n\\n";
  const auto baseIt = doc.styles.find("base");
  const StyleRule base = (baseIt != doc.styles.end()) ? baseIt->second : StyleRule{};

  std::vector<std::string> keys = doc.styleOrder;
  if (std::find(keys.begin(), keys.end(), "base") == keys.end()) {
    keys.insert(keys.begin(), "base");
  }
  for (const auto& kv : doc.styles) {
    if (std::find(keys.begin(), keys.end(), kv.first) == keys.end()) {
      keys.push_back(kv.first);
    }
  }

  for (const auto& sel : keys) {
    auto it = doc.styles.find(sel);
    if (it == doc.styles.end()) continue;
    const StyleRule& r = it->second;
    const bool isBase = (sel == "base");
    out << "@style " << sel << " {\\n";
    if (isBase || r.fontFamily != base.fontFamily) out << "  font-family: " << r.fontFamily << ";\\n";
    if (isBase || r.fontSize != base.fontSize) out << "  font-size: " << r.fontSize << "px;\\n";
    if (isBase || r.letterSpacing != base.letterSpacing) out << "  letter-spacing: " << r.letterSpacing << "px;\\n";
    if (isBase || r.color != base.color) out << "  color: " << r.color << ";\\n";
    if (isBase || r.karaokeColor != base.karaokeColor) out << "  karaoke-color: " << r.karaokeColor << ";\\n";
    if (isBase || r.outlineColor != base.outlineColor) out << "  outline-color: " << r.outlineColor << ";\\n";
    if (isBase || r.outlineWidth != base.outlineWidth) out << "  outline-width: " << r.outlineWidth << ";\\n";
    if (isBase || r.shadowOffsetX != base.shadowOffsetX || r.shadowOffsetY != base.shadowOffsetY) {
      out << "  shadow-offset: " << r.shadowOffsetX << "px " << r.shadowOffsetY << "px;\\n";
    }
    if (isBase || r.shadowColor != base.shadowColor) out << "  shadow-color: " << r.shadowColor << ";\\n";
    if (isBase || r.effect != base.effect) out << "  effect: " << r.effect << ";\\n";
    if (isBase || r.effectIntensity != base.effectIntensity) out << "  effect-intensity: " << r.effectIntensity << ";\\n";
    if (isBase || r.effectSpeed != base.effectSpeed) out << "  effect-speed: " << r.effectSpeed << ";\\n";
    if (isBase || r.align != base.align) out << "  align: " << r.align << ";\\n";
    if (isBase || r.bottomMargin != base.bottomMargin) out << "  bottom-margin: " << r.bottomMargin << "px;\\n";
    out << "}\\n\\n";
  }

  for (const auto& cue : doc.cues) {
    std::string body = cue.syllables.empty() ? cue.rawText : SerializeKaraokeSyllables(cue.syllables);
    out << "@cue " << FormatTimestampMs(cue.startMs) << " -> " << FormatTimestampMs(cue.endMs)
        << " " << cue.selector << " {\\n  " << body << "\\n}\\n\\n";
  }
  return true;
}
`,
    },
    {
      path: 'src/render/ShaderProgram.hpp',
      language: 'cpp',
      summary: 'OpenGL ES 3.0 shader compiler, linker, and hot-reload helper.',
      content: `#pragma once
#include <SDL3/SDL_opengles2.h>
#include <string>

class ShaderProgram {
public:
  bool LoadFromFiles(const std::string& vertPath, const std::string& fragPath);
  void Use() const { glUseProgram(program_); }
  GLuint Id() const { return program_; }
  void Destroy();

private:
  GLuint program_ = 0;
  GLuint Compile(GLenum type, const std::string& src);
};
`,
    },
    {
      path: 'src/render/ShaderProgram.cpp',
      language: 'cpp',
      summary: 'Compiles and links GLSL ES 3.00 shaders with compiler log diagnostics.',
      content: `#include "render/ShaderProgram.hpp"
#include <fstream>
#include <iostream>
#include <sstream>

static std::string ReadFile(const std::string& path) {
  std::ifstream f(path);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

GLuint ShaderProgram::Compile(GLenum type, const std::string& src) {
  GLuint s = glCreateShader(type);
  const char* ptr = src.c_str();
  glShaderSource(s, 1, &ptr, nullptr);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[1024];
    glGetShaderInfoLog(s, sizeof(log), nullptr, log);
    std::cerr << "GLSL ES 3.00 compile error: " << log << "\\n";
    glDeleteShader(s);
    return 0;
  }
  return s;
}

bool ShaderProgram::LoadFromFiles(const std::string& vertPath, const std::string& fragPath) {
  GLuint vs = Compile(GL_VERTEX_SHADER, ReadFile(vertPath));
  GLuint fs = Compile(GL_FRAGMENT_SHADER, ReadFile(fragPath));
  if (!vs || !fs) return false;

  GLuint prog = glCreateProgram();
  glAttachShader(prog, vs);
  glAttachShader(prog, fs);
  glLinkProgram(prog);
  glDeleteShader(vs);
  glDeleteShader(fs);

  GLint linked = 0;
  glGetProgramiv(prog, GL_LINK_STATUS, &linked);
  if (!linked) {
    char log[1024];
    glGetProgramInfoLog(prog, sizeof(log), nullptr, log);
    std::cerr << "GLSL ES 3.00 link error: " << log << "\\n";
    glDeleteProgram(prog);
    return false;
  }

  Destroy();
  program_ = prog;
  return true;
}

void ShaderProgram::Destroy() {
  if (program_) glDeleteProgram(program_);
  program_ = 0;
}
`,
    },
    {
      path: 'src/render/SubtitleRenderer.hpp',
      language: 'cpp',
      summary: 'Instanced OpenGL ES 3.0 subtitle and procedural backdrop renderer with full uniform state.',
      content: `#pragma once
#include <cstdint>
#include <string>
#include "parser/CssSubParser.hpp"
#include "render/ShaderProgram.hpp"
#include "text/TextPipeline.hpp"

struct ShaderUniformParams {
  float glowRadius = 1.0f;
  float outlineSoftness = 1.0f;
  float chromaOffset = 1.0f;
  float waveAmp = 1.0f;
};

class SubtitleRenderer {
public:
  bool Init(const std::string& bVert, const std::string& bFrag,
            const std::string& gVert, const std::string& gFrag);
  bool ReloadShaders();
  void SetDebugTestBackdrop(bool enabled) { debugTestBackdrop_ = enabled; }
  bool DebugTestBackdrop() const { return debugTestBackdrop_; }
  void RenderTestBackdrop(int width, int height, double timeMs, int pattern);
  void RenderFrame(int width, int height, double timeMs, int pattern,
                   const CssSubDocument& doc, TextPipeline& pipeline,
                   const ShaderUniformParams& uniforms);
  void Shutdown();

private:
  static constexpr size_t kMaxInstances = 2048;

  bool debugTestBackdrop_ = true;
  ShaderProgram backdropProg_;
  ShaderProgram glyphProg_;
  std::string bVert_, bFrag_, gVert_, gFrag_;
  GLuint emptyVao_ = 0;
  GLuint glyphVao_ = 0;
  GLuint quadVbo_ = 0;
  GLuint instanceVbo_ = 0;
  GLuint atlasTex_ = 0;
  uint64_t uploadedAtlasVersion_ = 0;
};
`,
    },
    {
      path: 'src/render/SubtitleRenderer.cpp',
      language: 'cpp',
      summary: 'Executes dual-pass OpenGL ES 3.0 rendering with all 5 sub_kernel animations and all 13 GLSL uniforms.',
      content: `#include "render/SubtitleRenderer.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <vector>

namespace {

constexpr float kPi = 3.14159265358979323846f;

struct GlyphAnimState {
  float dx = 0.0f;
  float dy = 0.0f;
  float scale = 1.0f;
  float rot = 0.0f;
  float karaokeProgress = 0.0f;
  float glowIntensity = 0.0f;
  float alpha = 1.0f;
  float chromaSplit = 0.0f;
};

float Smoothstep01(float x) {
  float t = std::clamp(x, 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

GlyphAnimState EvaluateGlyphAnim(
    float timeSec,
    size_t glyphIdx,
    float sylStartSec,
    float sylEndSec,
    float lineStartSec,
    float lineEndSec,
    const std::string& effect,
    float intensity,
    float speed) {
  GlyphAnimState out{};
  float sylDur = std::max(0.001f, sylEndSec - sylStartSec);
  float kProg = std::clamp((timeSec - sylStartSec) / sylDur, 0.0f, 1.0f);
  float pulse = std::sin(kProg * kPi);

  float fadeIn = std::clamp((timeSec - lineStartSec) / 0.14f, 0.0f, 1.0f);
  float fadeOut = std::clamp((lineEndSec - timeSec) / 0.14f, 0.0f, 1.0f);

  out.karaokeProgress = kProg;
  out.glowIntensity = pulse * intensity;
  out.alpha = fadeIn * fadeOut;

  if (effect == "kinetic-wave") {
    float phase = timeSec * 4.2f * speed - static_cast<float>(glyphIdx) * 0.45f;
    out.dy = std::sin(phase) * 9.0f * intensity * (0.35f + 0.65f * pulse);
    out.dx = std::cos(phase * 0.5f) * 2.5f * intensity;
    out.rot = std::sin(phase) * 0.06f * intensity;
    out.scale = 1.0f + 0.10f * pulse * intensity;
  } else if (effect == "elastic-pop") {
    float s = Smoothstep01(kProg);
    float pop = std::sin(s * kPi);
    out.scale = 1.0f + 0.28f * pop * intensity;
    out.dy = -12.0f * pop * intensity;
    out.glowIntensity = pop * 1.20f * intensity;
  } else if (effect == "chromatic-split") {
    float phase1 = timeSec * 24.0f * speed + static_cast<float>(glyphIdx) * 1.7f;
    float phase2 = timeSec * 19.0f * speed + static_cast<float>(glyphIdx) * 2.2f;
    out.dx = std::sin(phase1) * 1.5f * pulse * intensity;
    out.dy = std::cos(phase2) * 1.8f * pulse * intensity;
    out.chromaSplit = 1.5f + 6.5f * pulse * intensity;
    out.glowIntensity = pulse * 0.90f * intensity;
  } else if (effect == "bauhaus-slide") {
    float enter = std::clamp((timeSec - lineStartSec) / 0.28f, 0.0f, 1.0f);
    float slide = 1.0f - std::pow(1.0f - Smoothstep01(enter), 2.0f);
    out.dx = -28.0f * (1.0f - slide) * intensity;
    out.dy = -4.0f * pulse * intensity;
    out.alpha *= slide;
    out.glowIntensity = pulse * 0.75f * intensity;
  } else {
    // wipe-glow
    out.dy = -3.0f * pulse * intensity;
    out.scale = 1.0f + 0.08f * pulse * intensity;
  }
  return out;
}

std::array<float, 4> HexToRgba(const std::string& hex, float defaultAlpha = 1.0f) {
  std::string clean;
  clean.reserve(hex.size());
  for (char c : hex) {
    if (c != '#' && c != ' ') clean.push_back(c);
  }
  auto parseByte = [](const std::string& sub) -> float {
    return static_cast<float>(std::strtoul(sub.c_str(), nullptr, 16)) / 255.0f;
  };
  if (clean.size() == 3) {
    return {
      parseByte(std::string(2, clean[0])),
      parseByte(std::string(2, clean[1])),
      parseByte(std::string(2, clean[2])),
      defaultAlpha
    };
  }
  if (clean.size() >= 6) {
    float a = (clean.size() >= 8) ? parseByte(clean.substr(6, 2)) : defaultAlpha;
    return {
      parseByte(clean.substr(0, 2)),
      parseByte(clean.substr(2, 2)),
      parseByte(clean.substr(4, 2)),
      a
    };
  }
  return { 1.0f, 1.0f, 1.0f, defaultAlpha };
}

} // namespace

bool SubtitleRenderer::Init(const std::string& bVert, const std::string& bFrag,
                            const std::string& gVert, const std::string& gFrag) {
  bVert_ = bVert; bFrag_ = bFrag; gVert_ = gVert; gFrag_ = gFrag;
  if (!ReloadShaders()) return false;

  glGenVertexArrays(1, &emptyVao_);
  glGenVertexArrays(1, &glyphVao_);
  glBindVertexArray(glyphVao_);

  const float quad[8] = { 0,0, 1,0, 0,1, 1,1 };
  glGenBuffers(1, &quadVbo_);
  glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
  glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);

  glGenBuffers(1, &instanceVbo_);
  glBindBuffer(GL_ARRAY_BUFFER, instanceVbo_);
  glBufferData(GL_ARRAY_BUFFER, kMaxInstances * 14 * sizeof(float), nullptr, GL_DYNAMIC_DRAW);

  constexpr GLsizei stride = 14 * sizeof(float);
  glEnableVertexAttribArray(1);
  glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, stride, (void*)0);
  glVertexAttribDivisor(1, 1);
  glEnableVertexAttribArray(2);
  glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, stride, (void*)16);
  glVertexAttribDivisor(2, 1);
  glEnableVertexAttribArray(3);
  glVertexAttribPointer(3, 4, GL_FLOAT, GL_FALSE, stride, (void*)32);
  glVertexAttribDivisor(3, 1);
  glEnableVertexAttribArray(4);
  glVertexAttribPointer(4, 2, GL_FLOAT, GL_FALSE, stride, (void*)48);
  glVertexAttribDivisor(4, 1);

  glBindVertexArray(0);

  glGenTextures(1, &atlasTex_);
  glBindTexture(GL_TEXTURE_2D, atlasTex_);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  return true;
}

bool SubtitleRenderer::ReloadShaders() {
  return backdropProg_.LoadFromFiles(bVert_, bFrag_) &&
         glyphProg_.LoadFromFiles(gVert_, gFrag_);
}

void SubtitleRenderer::RenderTestBackdrop(int width, int height, double timeMs, int pattern) {
  backdropProg_.Use();
  glBindVertexArray(emptyVao_);
  glUniform2f(glGetUniformLocation(backdropProg_.Id(), "u_resolution"), (float)width, (float)height);
  glUniform1f(glGetUniformLocation(backdropProg_.Id(), "u_time"), (float)(timeMs / 1000.0));
  glUniform1i(glGetUniformLocation(backdropProg_.Id(), "u_pattern"), pattern);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
}

void SubtitleRenderer::RenderFrame(int width, int height, double timeMs, int pattern,
                                   const CssSubDocument& doc, TextPipeline& pipeline,
                                   const ShaderUniformParams& uniforms) {
  glViewport(0, 0, width, height);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_BLEND);

  // Optional Pass 1: Procedural Test Backdrop (disable when compositing over decoded video)
  if (debugTestBackdrop_) {
    RenderTestBackdrop(width, height, timeMs, pattern);
  } else {
    glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
    glClear(GL_COLOR_BUFFER_BIT);
  }

  glEnable(GL_BLEND);
  glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);

  const float timeSec = static_cast<float>(timeMs / 1000.0);
  const float resScale = static_cast<float>(height) / 1080.0f;
  const StyleRule defaultBase{};
  auto baseIt = doc.styles.find("base");
  const StyleRule& baseStyle = (baseIt != doc.styles.end()) ? baseIt->second : defaultBase;

  int stackIdx = 0;
  for (const auto& cue : doc.cues) {
    if (timeMs < cue.startMs || timeMs > cue.endMs) continue;
    auto it = doc.styles.find(cue.selector);
    const StyleRule& style = (it != doc.styles.end()) ? it->second : baseStyle;

    auto shaped = pipeline.ShapeCue(cue, style);
    if (shaped.empty()) {
      ++stackIdx;
      continue;
    }

    float totalW = 0.0f;
    for (const auto& sg : shaped) totalW += sg.xAdvance * resScale;

    float cursorX = (width - totalW) * 0.5f;
    if (style.align == "left") cursorX = width * 0.08f;
    else if (style.align == "right") cursorX = width * 0.92f - totalW;

    float baselineY = height - (style.bottomMargin + stackIdx * (style.fontSize * 1.35f)) * resScale;
    const float lineStartSec = static_cast<float>(cue.startMs) / 1000.0f;
    const float lineEndSec = static_cast<float>(cue.endMs) / 1000.0f;

    std::vector<float> instances;
    instances.reserve(std::min(shaped.size(), kMaxInstances) * 14);
    for (size_t i = 0; i < shaped.size() && (instances.size() / 14) < kMaxInstances; ++i) {
      const auto& sg = shaped[i];
      const AtlasGlyph* g = pipeline.GetOrRasterizeGlyph(style.fontFamily, sg.glyphId, 64);
      GlyphAnimState anim = EvaluateGlyphAnim(
        timeSec, i, sg.sylStartSec, sg.sylEndSec,
        lineStartSec, lineEndSec, style.effect,
        style.effectIntensity, style.effectSpeed
      );

      if (g && g->width > 0 && g->height > 0) {
        float scale = (style.fontSize * resScale) / 64.0f;
        float x = cursorX + (sg.xOffset * resScale + g->bearingX * scale) + anim.dx * resScale;
        float y = baselineY - (sg.yOffset * resScale + g->bearingY * scale) + anim.dy * resScale;
        instances.insert(instances.end(), {
          x, y, g->width * scale, g->height * scale,
          g->u0, g->v0, g->u1, g->v1,
          anim.karaokeProgress, anim.glowIntensity, anim.alpha, anim.chromaSplit,
          anim.rot, anim.scale
        });
      }
      cursorX += sg.xAdvance * resScale;
    }

    if (!instances.empty()) {
      glActiveTexture(GL_TEXTURE0);
      glBindTexture(GL_TEXTURE_2D, atlasTex_);
      if (uploadedAtlasVersion_ != pipeline.AtlasVersion()) {
        glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RG8, pipeline.AtlasSize(), pipeline.AtlasSize(),
                     0, GL_RG, GL_UNSIGNED_BYTE, pipeline.AtlasDataRG().data());
        uploadedAtlasVersion_ = pipeline.AtlasVersion();
      }

      glyphProg_.Use();
      glBindVertexArray(glyphVao_);
      glBindBuffer(GL_ARRAY_BUFFER, instanceVbo_);
      glBufferSubData(GL_ARRAY_BUFFER, 0, instances.size() * sizeof(float), instances.data());

      GLuint pid = glyphProg_.Id();
      glUniform2f(glGetUniformLocation(pid, "u_resolution"), (float)width, (float)height);
      glUniform1i(glGetUniformLocation(pid, "u_atlas"), 0);
      float invAtlas = 1.0f / static_cast<float>(pipeline.AtlasSize());
      glUniform2f(glGetUniformLocation(pid, "u_atlasTexel"), invAtlas, invAtlas);

      auto baseCol = HexToRgba(style.color, 1.0f);
      auto karCol = HexToRgba(style.karaokeColor, 1.0f);
      auto outCol = HexToRgba(style.outlineColor, 1.0f);
      auto shCol = HexToRgba(style.shadowColor, 0.72f);

      glUniform4f(glGetUniformLocation(pid, "u_baseColor"), baseCol[0], baseCol[1], baseCol[2], baseCol[3]);
      glUniform4f(glGetUniformLocation(pid, "u_karaokeColor"), karCol[0], karCol[1], karCol[2], karCol[3]);
      glUniform4f(glGetUniformLocation(pid, "u_outlineColor"), outCol[0], outCol[1], outCol[2], outCol[3]);
      glUniform4f(glGetUniformLocation(pid, "u_shadowColor"), shCol[0], shCol[1], shCol[2], shCol[3]);
      glUniform1f(glGetUniformLocation(pid, "u_outlineWidth"), style.outlineWidth);
      glUniform1f(glGetUniformLocation(pid, "u_outlineSoftness"), uniforms.outlineSoftness);
      glUniform2f(glGetUniformLocation(pid, "u_shadowOffset"), style.shadowOffsetX, style.shadowOffsetY);
      glUniform1f(glGetUniformLocation(pid, "u_glowRadius"), uniforms.glowRadius);
      glUniform1f(glGetUniformLocation(pid, "u_chromaOffset"), uniforms.chromaOffset);

      glDrawArraysInstanced(GL_TRIANGLE_STRIP, 0, 4, static_cast<GLsizei>(instances.size() / 14));
    }
    ++stackIdx;
  }

  glBindVertexArray(0);
}

void SubtitleRenderer::Shutdown() {
  backdropProg_.Destroy();
  glyphProg_.Destroy();
  if (emptyVao_) glDeleteVertexArrays(1, &emptyVao_);
  if (glyphVao_) glDeleteVertexArrays(1, &glyphVao_);
  if (quadVbo_) glDeleteBuffers(1, &quadVbo_);
  if (instanceVbo_) glDeleteBuffers(1, &instanceVbo_);
  if (atlasTex_) glDeleteTextures(1, &atlasTex_);
}
`,
    },
    {
      path: 'src/ui/SeekbarEditor.hpp',
      language: 'cpp',
      summary: 'SDL3 interactive dual-scope seekbar, 20% backdrop hover GUI bar, cue management, and full hotkey parity.',
      content: `#pragma once
#include <SDL3/SDL.h>
#include <string>
#include "parser/CssSubParser.hpp"
#include "render/SubtitleRenderer.hpp"

class SeekbarEditor {
public:
  SeekbarEditor(CssSubDocument& doc, std::string filePath);
  void HandleEvent(const SDL_Event& ev, SubtitleRenderer& renderer);
  void Update(double dtSec);
  void RenderOverlayHud(int width, int height);

  double CurrentTimeMs() const { return currentTimeMs_; }
  int ActivePattern() const { return pattern_; }
  int SelectedCueIndex() const { return selectedCue_; }

private:
  void RecomputeDuration();
  void AddCueAtPlayhead();
  void DuplicateSelectedCue();

  CssSubDocument& doc_;
  std::string filePath_;
  double currentTimeMs_ = 650.0;
  double durationMs_ = 21000.0;
  bool playing_ = true;
  bool loopEnabled_ = false;
  double playbackRate_ = 1.0;
  int selectedCue_ = 0; // -1 when deselected
  int pattern_ = 0;
  bool backdropHovered_ = false;
  bool scrubbingBackdrop_ = false;
  int lastWindowW_ = 1600;
  int lastWindowH_ = 960;
};
`,
    },
    {
      path: 'src/ui/SeekbarEditor.cpp',
      language: 'cpp',
      summary: 'Handles hover-activated 20% backdrop GUI seekbar, zoomed cue HUD strip, empty-click deselection, and studio hotkeys.',
      content: `#include "ui/SeekbarEditor.hpp"
#include <algorithm>
#include <utility>

SeekbarEditor::SeekbarEditor(CssSubDocument& doc, std::string filePath)
  : doc_(doc), filePath_(std::move(filePath)) {
  if (doc_.cues.empty()) selectedCue_ = -1;
  RecomputeDuration();
}

void SeekbarEditor::RecomputeDuration() {
  int maxEnd = 0;
  for (const auto& c : doc_.cues) {
    maxEnd = std::max(maxEnd, c.endMs);
  }
  durationMs_ = std::max(21000.0, static_cast<double>(maxEnd) + 1200.0);
}

void SeekbarEditor::AddCueAtPlayhead() {
  SubtitleCue cue;
  cue.startMs = static_cast<int>(currentTimeMs_);
  cue.endMs = cue.startMs + 2800;
  cue.selector = "base";
  cue.rawText = "[0.00->0.85]New [0.85->1.75]sub[1.75->2.65]title";
  cue.syllables = CssSubParser::ParseKaraokeText(cue.rawText, cue.endMs - cue.startMs);

  doc_.cues.push_back(std::move(cue));
  std::sort(doc_.cues.begin(), doc_.cues.end(),
            [](const SubtitleCue& a, const SubtitleCue& b) { return a.startMs < b.startMs; });

  for (size_t i = 0; i < doc_.cues.size(); ++i) {
    if (doc_.cues[i].startMs == static_cast<int>(currentTimeMs_)) {
      selectedCue_ = static_cast<int>(i);
      break;
    }
  }
  RecomputeDuration();
}

void SeekbarEditor::DuplicateSelectedCue() {
  if (selectedCue_ < 0 || selectedCue_ >= static_cast<int>(doc_.cues.size())) return;
  SubtitleCue copy = doc_.cues[selectedCue_];
  int dur = std::max(100, copy.endMs - copy.startMs);
  copy.startMs = copy.endMs + 150;
  copy.endMs = copy.startMs + dur;

  int targetStart = copy.startMs;
  doc_.cues.push_back(std::move(copy));
  std::sort(doc_.cues.begin(), doc_.cues.end(),
            [](const SubtitleCue& a, const SubtitleCue& b) { return a.startMs < b.startMs; });

  for (size_t i = 0; i < doc_.cues.size(); ++i) {
    if (doc_.cues[i].startMs == targetStart) {
      selectedCue_ = static_cast<int>(i);
      break;
    }
  }
  RecomputeDuration();
}

void SeekbarEditor::HandleEvent(const SDL_Event& ev, SubtitleRenderer& renderer) {
  if (ev.type == SDL_EVENT_WINDOW_RESIZED) {
    lastWindowW_ = ev.window.data1;
    lastWindowH_ = ev.window.data2;
    return;
  }

  if (ev.type == SDL_EVENT_MOUSE_MOTION) {
    backdropHovered_ = (ev.motion.x >= 0 && ev.motion.x <= lastWindowW_ &&
                        ev.motion.y >= 0 && ev.motion.y <= lastWindowH_);
    if (scrubbingBackdrop_ && lastWindowW_ > 0) {
      float left = lastWindowW_ * 0.04f;
      float right = lastWindowW_ * 0.96f;
      float t = std::clamp((ev.motion.x - left) / std::max(1.0f, right - left), 0.0f, 1.0f);
      currentTimeMs_ = t * durationMs_;
    }
    return;
  }

  if (ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT) {
    // Match glScissor bottom-up 20% height coordinates in top-down SDL event space
    float barYBottomGl = lastWindowH_ * 0.20f;
    float barH = std::max(16.0f, lastWindowH_ * 0.026f);
    float barTop = lastWindowH_ - (barYBottomGl + barH);
    float barBottom = lastWindowH_ - barYBottomGl;
    float left = lastWindowW_ * 0.04f;
    float right = lastWindowW_ * 0.96f;

    if (ev.button.y >= barTop && ev.button.y <= barBottom &&
        ev.button.x >= left && ev.button.x <= right) {
      float t = std::clamp((ev.button.x - left) / std::max(1.0f, right - left), 0.0f, 1.0f);
      double clickMs = t * durationMs_;
      for (size_t i = 0; i < doc_.cues.size(); ++i) {
        if (clickMs >= doc_.cues[i].startMs && clickMs <= doc_.cues[i].endMs) {
          selectedCue_ = static_cast<int>(i);
          break;
        }
      }
      scrubbingBackdrop_ = true;
      currentTimeMs_ = clickMs;
    } else {
      // Clicking any empty backdrop area deselects the active cue line
      selectedCue_ = -1;
    }
    return;
  }

  if (ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT) {
    scrubbingBackdrop_ = false;
    return;
  }

  if (ev.type != SDL_EVENT_KEY_DOWN) return;
  const bool alt = (ev.key.mod & SDL_KMOD_ALT) != 0;
  const bool shift = (ev.key.mod & SDL_KMOD_SHIFT) != 0;
  const bool ctrl = (ev.key.mod & SDL_KMOD_CTRL) != 0;

  switch (ev.key.key) {
    case SDLK_ESCAPE:
      selectedCue_ = -1;
      break;
    case SDLK_SPACE:
      if (!playing_ && currentTimeMs_ >= durationMs_ - 10.0) {
        currentTimeMs_ = 0.0;
      }
      playing_ = !playing_;
      break;
    case SDLK_LEFT:
      if (alt && selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
        auto& c = doc_.cues[selectedCue_];
        c.startMs = std::max(0, c.startMs - 50);
        c.endMs = std::max(c.startMs + 100, c.endMs - 50);
        RecomputeDuration();
      } else {
        currentTimeMs_ = std::max(0.0, currentTimeMs_ - (shift ? 1000.0 : 100.0));
      }
      break;
    case SDLK_RIGHT:
      if (alt && selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
        auto& c = doc_.cues[selectedCue_];
        c.startMs += 50;
        c.endMs += 50;
        RecomputeDuration();
      } else {
        currentTimeMs_ = std::min(durationMs_, currentTimeMs_ + (shift ? 1000.0 : 100.0));
      }
      break;
    case SDLK_UP:
      if (alt && !doc_.cues.empty()) {
        selectedCue_ = (selectedCue_ <= 0) ? 0 : (selectedCue_ - 1);
        currentTimeMs_ = doc_.cues[selectedCue_].startMs + 25.0;
      }
      break;
    case SDLK_DOWN:
      if (alt && !doc_.cues.empty()) {
        int maxIdx = static_cast<int>(doc_.cues.size()) - 1;
        selectedCue_ = (selectedCue_ < 0) ? 0 : std::min(maxIdx, selectedCue_ + 1);
        currentTimeMs_ = doc_.cues[selectedCue_].startMs + 25.0;
      }
      break;
    case SDLK_RETURN:
      if (ctrl) AddCueAtPlayhead();
      break;
    case SDLK_D:
      if (ctrl) DuplicateSelectedCue();
      break;
    case SDLK_LEFTBRACKET:
      if (selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
        auto& c = doc_.cues[selectedCue_];
        c.startMs = std::min(static_cast<int>(currentTimeMs_), c.endMs - 100);
        c.syllables = CssSubParser::ParseKaraokeText(c.rawText, c.endMs - c.startMs);
      }
      break;
    case SDLK_RIGHTBRACKET:
      if (selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
        auto& c = doc_.cues[selectedCue_];
        c.endMs = std::max(c.startMs + 100, static_cast<int>(currentTimeMs_));
        c.syllables = CssSubParser::ParseKaraokeText(c.rawText, c.endMs - c.startMs);
        RecomputeDuration();
      }
      break;
    case SDLK_R:
      if (ctrl) renderer.ReloadShaders();
      break;
    case SDLK_S:
      if (ctrl) CssSubParser::SaveToFile(filePath_, doc_);
      break;
    case SDLK_B:
      pattern_ = (pattern_ + 1) % 4;
      break;
    case SDLK_T:
      renderer.SetDebugTestBackdrop(!renderer.DebugTestBackdrop());
      break;
    case SDLK_L:
      loopEnabled_ = !loopEnabled_;
      break;
    case SDLK_1:
      playbackRate_ = 0.5;
      break;
    case SDLK_2:
      playbackRate_ = 1.0;
      break;
    case SDLK_3:
      playbackRate_ = 1.5;
      break;
    default:
      break;
  }
}

void SeekbarEditor::Update(double dtSec) {
  if (!playing_) return;
  currentTimeMs_ += dtSec * 1000.0 * playbackRate_;
  if (currentTimeMs_ >= durationMs_) {
    if (loopEnabled_) {
      currentTimeMs_ = 0.0;
    } else {
      currentTimeMs_ = durationMs_;
      playing_ = false;
    }
  }
}

void SeekbarEditor::RenderOverlayHud(int width, int height) {
  lastWindowW_ = width;
  lastWindowH_ = height;
  if (!backdropHovered_ && !scrubbingBackdrop_) return;

  const int barX = static_cast<int>(width * 0.04f);
  const int barW = static_cast<int>(width * 0.92f);

  glEnable(GL_SCISSOR_TEST);

  // 1. Hover-activated full-duration GUI seekbar strip at 20% backdrop height
  const int barY = static_cast<int>(height * 0.20f);
  const int barH = std::max(16, static_cast<int>(height * 0.026f));

  glScissor(barX, barY, barW, barH);
  glClearColor(0.08f, 0.08f, 0.075f, 0.90f);
  glClear(GL_COLOR_BUFFER_BIT);

  for (size_t i = 0; i < doc_.cues.size(); ++i) {
    const auto& cue = doc_.cues[i];
    int cx = barX + static_cast<int>((cue.startMs / durationMs_) * barW);
    int cw = std::max(3, static_cast<int>(((cue.endMs - cue.startMs) / durationMs_) * barW));
    glScissor(cx, barY + 2, cw, barH - 4);
    if (static_cast<int>(i) == selectedCue_) {
      glClearColor(0.11f, 0.31f, 0.85f, 1.0f);
    } else {
      glClearColor(0.85f, 0.47f, 0.02f, 0.85f);
    }
    glClear(GL_COLOR_BUFFER_BIT);
  }

  int px = barX + static_cast<int>((currentTimeMs_ / durationMs_) * barW);
  glScissor(std::clamp(px - 1, barX, barX + barW - 3), barY, 3, barH);
  glClearColor(0.85f, 0.22f, 0.12f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);

  // 2. When a cue is selected, show its zoomed karaoke syllable blocks along bottom HUD edge
  if (selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
    const auto& sel = doc_.cues[selectedCue_];
    const double cueDur = std::max(100.0, static_cast<double>(sel.endMs - sel.startMs));
    const int zoomY = static_cast<int>(height * 0.04f);
    const int zoomH = std::max(12, static_cast<int>(height * 0.020f));

    glScissor(barX, zoomY, barW, zoomH);
    glClearColor(0.08f, 0.08f, 0.075f, 0.88f);
    glClear(GL_COLOR_BUFFER_BIT);

    for (size_t s = 0; s < sel.syllables.size(); ++s) {
      const auto& syl = sel.syllables[s];
      int sx = barX + static_cast<int>((syl.relStartMs / cueDur) * barW);
      int sw = std::max(2, static_cast<int>(((syl.relEndMs - syl.relStartMs) / cueDur) * barW) - 2);
      double absStart = sel.startMs + syl.relStartMs;
      double absEnd = sel.startMs + syl.relEndMs;
      glScissor(sx, zoomY + 2, sw, zoomH - 4);
      if (currentTimeMs_ >= absStart && currentTimeMs_ <= absEnd) {
        glClearColor(0.85f, 0.47f, 0.02f, 0.95f);
      } else {
        glClearColor(0.24f, 0.23f, 0.22f, 0.90f);
      }
      glClear(GL_COLOR_BUFFER_BIT);
    }

    if (currentTimeMs_ >= sel.startMs && currentTimeMs_ <= sel.endMs) {
      int zpx = barX + static_cast<int>(((currentTimeMs_ - sel.startMs) / cueDur) * barW);
      glScissor(std::clamp(zpx - 1, barX, barX + barW - 3), zoomY, 3, zoomH);
      glClearColor(0.85f, 0.22f, 0.12f, 1.0f);
      glClear(GL_COLOR_BUFFER_BIT);
    }
  }

  glDisable(GL_SCISSOR_TEST);
}
`,
    },
    {
      path: 'shaders/backdrop.vert',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 fullscreen triangle-strip vertex shader for test backdrops.',
      content: BACKDROP_VERT_SRC,
    },
    {
      path: 'shaders/backdrop.frag',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 procedural test patterns (Bauhaus Grid, SMPTE Bars, Radial Reticle, Chroma).',
      content: BACKDROP_FRAG_SRC,
    },
    {
      path: 'shaders/glyph.vert',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 instanced quad vertex shader with per-glyph rotation and scale.',
      content: GLYPH_VERT_SRC,
    },
    {
      path: 'shaders/glyph.frag',
      language: 'glsl',
      summary: 'Active GLSL ES 3.00 SDF glyph fragment shader with karaoke wipe, halo glow, and chroma split.',
      content: activeGlyphFragSrc,
    },
    {
      path: 'assets/demo.csssub',
      language: 'csssub',
      summary: 'Current CSS-like subtitle script from your active csSub studio session.',
      content: activeCssSubSource,
    },
  ];
}

export async function downloadCppSourceZip(
  activeCssSubSource: string,
  activeGlyphFragSrc: string,
  uniformParams: ShaderUniformParams = DEFAULT_UNIFORMS
): Promise<void> {
  const zip = new JSZip();
  const files = generateCppSourceFiles(
    activeCssSubSource,
    activeGlyphFragSrc,
    uniformParams
  );
  for (const file of files) {
    zip.file(file.path, file.content);
  }

  // Bundle the 4 studio TrueType fonts into assets/fonts/ for turnkey Windows execution
  await Promise.all(
    FONT_ASSET_FILES.map(async (fontFile) => {
      try {
        const resp = await fetch(`/fonts/${fontFile}`);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          zip.file(`assets/fonts/${fontFile}`, buf);
        }
      } catch {
        // Ignore offline fetch failures; source bundle remains valid
      }
    })
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'csSub-SDL3-Windows.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
