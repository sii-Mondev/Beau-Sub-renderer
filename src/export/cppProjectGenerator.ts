import JSZip from 'jszip';
import { DEFAULT_BAUHAUS_SVG } from '../engine/vectorOverlayRasterizer';
import {
  BACKDROP_FRAG_SRC,
  BACKDROP_VERT_SRC,
  GLYPH_VERT_SRC,
  OVERLAY_FRAG_SRC,
  OVERLAY_VERT_SRC,
} from '../shaders/glslShaders';
import { GL_LOADER_CPP, GL_LOADER_HPP } from './glLoaderTemplate';
import {
  generateLibmpvExportFiles,
  type ExportedSourceFileSpec,
} from './libmpvTemplates';
import { generateVlcPluginExportFiles } from './vlcPluginTemplates';
import type { ShaderUniformParams, VectorOverlayConfig } from '../types/subtitleModel';

export type ExportModuleId = ExportedSourceFileSpec['module'];

export type CppSourceFile = ExportedSourceFileSpec;

const DEFAULT_UNIFORMS: ShaderUniformParams = {
  glowRadius: 1.0,
  outlineSoftness: 1.0,
  chromaOffset: 1.0,
  waveAmp: 1.0,
};

const DEFAULT_VECTOR_OVERLAY: VectorOverlayConfig = {
  enabled: true,
  svgSource: DEFAULT_BAUHAUS_SVG,
  x: 0.5,
  y: 0.87,
  scale: 1.0,
  opacity: 0.85,
  audioScaleReact: 0.3,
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
  uniformParams: ShaderUniformParams = DEFAULT_UNIFORMS,
  vectorOverlay: VectorOverlayConfig = DEFAULT_VECTOR_OVERLAY
): CppSourceFile[] {
  return [
    {
      path: 'CMakeLists.txt',
      module: 'root',
      language: 'cmake',
      summary: 'Root CMake orchestrating 01-core-glsl-renderer, 02-libmpv-export, and 03-vlc-plugin-export with independent flags.',
      content: `cmake_minimum_required(VERSION 3.24)
project(csSubMediaPlayerExport VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(CSSUB_BUILD_VIEWER "Build optional standalone SDL3 viewer inside 01-core-glsl-renderer" ON)
option(CSSUB_BUILD_LIBMPV "Build reusable libmpv C adapter library (02-libmpv-export)" OFF)
option(CSSUB_BUILD_VLC_PLUGIN "Build VLC 3.x video filter plugin scaffold (03-vlc-plugin-export)" OFF)

set(CSSUB_SHARED_ASSETS_DIR "\${CMAKE_CURRENT_SOURCE_DIR}/assets" CACHE PATH "Shared studio assets directory")
set(CSSUB_SHARED_SHADERS_DIR "\${CMAKE_CURRENT_SOURCE_DIR}/shaders" CACHE PATH "Shared GLSL ES 3.00 shaders directory")

include(CTest)

add_subdirectory(01-core-glsl-renderer)

if(CSSUB_BUILD_LIBMPV)
  add_subdirectory(02-libmpv-export)
endif()

if(CSSUB_BUILD_VLC_PLUGIN)
  add_subdirectory(03-vlc-plugin-export)
endif()
`,
    },
    {
      path: 'vcpkg.json',
      module: 'root',
      language: 'json',
      summary: 'vcpkg manifest provisioning FreeType, HarfBuzz, FriBidi, KissFFT, ThorVG, and optional SDL3 viewer feature.',
      content: JSON.stringify(
        {
          $schema:
            'https://raw.githubusercontent.com/microsoft/vcpkg-tool/main/docs/vcpkg.schema.json',
          name: 'cssub',
          version: '1.0.0',
          description:
            'Modular C++20 subtitle renderer SDK: SDL3-free OpenGL ES 3.0 core, libmpv C adapter, and VLC 3.x plugin scaffold.',
          dependencies: [
            'freetype',
            'harfbuzz',
            'fribidi',
            'kissfft',
            'thorvg',
          ],
          features: {
            viewer: {
              description: 'Optional standalone SDL3 studio preview viewer',
              dependencies: ['sdl3'],
            },
          },
        },
        null,
        2
      ),
    },
    {
      path: 'CMakePresets.json',
      module: 'root',
      language: 'json',
      summary: 'CMake presets for full core + SDL3 viewer, libmpv adapter, and VLC 3.x plugin builds.',
      content: JSON.stringify(
        {
          version: 6,
          configurePresets: [
            {
              name: 'windows-x64-vcpkg',
              displayName: 'Windows x64 MSVC + vcpkg (Core + SDL3 Viewer)',
              generator: 'Ninja',
              binaryDir: '${sourceDir}/build/windows-x64',
              architecture: { value: 'x64', strategy: 'external' },
              cacheVariables: {
                CMAKE_BUILD_TYPE: 'Release',
                CMAKE_TOOLCHAIN_FILE: '$env{VCPKG_ROOT}/scripts/buildsystems/vcpkg.cmake',
                VCPKG_TARGET_TRIPLET: 'x64-windows',
                CSSUB_BUILD_VIEWER: 'ON',
                CSSUB_BUILD_LIBMPV: 'OFF',
                CSSUB_BUILD_VLC_PLUGIN: 'OFF',
              },
            },
            {
              name: 'libmpv-adapter',
              displayName: 'Core + libmpv C Adapter (No SDL3)',
              binaryDir: '${sourceDir}/build/libmpv',
              cacheVariables: {
                CMAKE_BUILD_TYPE: 'Release',
                CSSUB_BUILD_VIEWER: 'OFF',
                CSSUB_BUILD_LIBMPV: 'ON',
                CSSUB_BUILD_VLC_PLUGIN: 'OFF',
              },
            },
            {
              name: 'vlc3-plugin',
              displayName: 'Core + VLC 3.x Plugin (No SDL3)',
              binaryDir: '${sourceDir}/build/vlc3',
              cacheVariables: {
                CMAKE_BUILD_TYPE: 'Release',
                CSSUB_BUILD_VIEWER: 'OFF',
                CSSUB_BUILD_LIBMPV: 'OFF',
                CSSUB_BUILD_VLC_PLUGIN: 'ON',
              },
            },
          ],
          buildPresets: [
            { name: 'windows-x64-vcpkg', configurePreset: 'windows-x64-vcpkg' },
            { name: 'libmpv-adapter', configurePreset: 'libmpv-adapter' },
            { name: 'vlc3-plugin', configurePreset: 'vlc3-plugin' },
          ],
        },
        null,
        2
      ),
    },
    {
      path: 'README.md',
      module: 'root',
      language: 'markdown',
      summary: 'Overview of the three-folder media player export workspace and independent CMake flags.',
      content: `# csSub Media Player Export SDK

Modular C++20 subtitle, karaoke shader, KissFFT audio-reactive, and ThorVG SVG vector overlay SDK organized into three sibling folders with shared \`shaders/\` and \`assets/\`:

1. **\`01-core-glsl-renderer/\`** — Host-agnostic, **SDL3-free** OpenGL ES 3.0 renderer library (\`libcssub\`) with built-in GL proc-address loader, public C ABI, headless CTest resilience suite, and opt-in standalone SDL3 preview viewer (\`viewer/\`).
2. **\`02-libmpv-export/\`** — Reusable C adapter library (\`cssub_mpv_adapter\`) wrapping \`mpv_render_context\` and \`mpv_opengl_fbo\` compositing for existing libmpv host applications.
3. **\`03-vlc-plugin-export/\`** — VLC 3.x video filter plugin scaffold (\`cssub_vlc_plugin\`) with \`vlc_plugin.h\` config options, frame PTS sync, and an OpenGL context bridge hook.

## Quick Build Commands

### 1. Core GLSL Renderer + Optional SDL3 Viewer (Windows MSVC + vcpkg)
\`\`\`powershell
cmake --preset windows-x64-vcpkg
cmake --build --preset windows-x64-vcpkg
ctest --test-dir build/windows-x64 --output-on-failure
\`\`\`

### 2. Core + libmpv C Adapter (Zero SDL3 dependency)
\`\`\`bash
cmake --preset libmpv-adapter
cmake --build --preset libmpv-adapter
\`\`\`

### 3. Core + VLC 3.x Plugin Scaffold (Zero SDL3 dependency)
\`\`\`bash
cmake --preset vlc3-plugin
cmake --build --preset vlc3-plugin
\`\`\`

Pass \`-DCSSUB_BUILD_VIEWER=OFF\` anytime to build \`cssub_core\` purely for media player integration without SDL3 installed.
`,
    },
    {
      path: '01-core-glsl-renderer/CMakeLists.txt',
      module: 'core',
      language: 'cmake',
      summary: 'Builds SDL3-free libcssub core library, optional SDL3 viewer, and headless CTest resilience suite.',
      content: `cmake_minimum_required(VERSION 3.24)
project(csSubCore VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(CSSUB_BUILD_VIEWER "Build optional standalone SDL3 viewer" OFF)
set(CSSUB_SHARED_ASSETS_DIR "\${CMAKE_CURRENT_SOURCE_DIR}/../assets" CACHE PATH "Shared assets directory")
set(CSSUB_SHARED_SHADERS_DIR "\${CMAKE_CURRENT_SOURCE_DIR}/../shaders" CACHE PATH "Shared shaders directory")

find_package(Freetype REQUIRED)
find_package(harfbuzz CONFIG REQUIRED)
find_package(kissfft CONFIG REQUIRED)
find_package(PkgConfig QUIET)

# ThorVG lookup (CMake config package, pkg-config, or direct library lookup)
find_package(thorvg CONFIG QUIET)
if(NOT thorvg_FOUND AND PkgConfig_FOUND)
  pkg_check_modules(THORVG QUIET IMPORTED_TARGET thorvg)
endif()
if(NOT TARGET thorvg::thorvg AND NOT TARGET ThorVG::thorvg AND NOT TARGET PkgConfig::THORVG)
  find_path(THORVG_INCLUDE_DIR thorvg.h)
  find_library(THORVG_LIBRARY NAMES thorvg libthorvg thorvg-1 thorvg-0)
  if(NOT THORVG_INCLUDE_DIR OR NOT THORVG_LIBRARY)
    message(FATAL_ERROR "ThorVG not found. Install via vcpkg ('thorvg') or pkg-config.")
  endif()
endif()

# FriBidi lookup (vcpkg exposes unofficial-fribidi or pkg-config fribidi)
find_package(fribidi CONFIG QUIET)
if(NOT fribidi_FOUND)
  find_path(FRIBIDI_INCLUDE_DIR fribidi/fribidi.h)
  find_library(FRIBIDI_LIBRARY NAMES fribidi libfribidi)
endif()

if(TARGET kissfft::kissfft-float)
  set(CSSUB_KISSFFT_TARGET kissfft::kissfft-float)
elseif(TARGET kissfft::kissfft)
  set(CSSUB_KISSFFT_TARGET kissfft::kissfft)
endif()

if(TARGET thorvg::thorvg)
  set(CSSUB_THORVG_TARGET thorvg::thorvg)
elseif(TARGET ThorVG::thorvg)
  set(CSSUB_THORVG_TARGET ThorVG::thorvg)
elseif(TARGET PkgConfig::THORVG)
  set(CSSUB_THORVG_TARGET PkgConfig::THORVG)
endif()

# Host-agnostic, SDL3-free C/C++20 Core Subtitle, KissFFT Audio & ThorVG Vector Renderer (libcssub)
add_library(cssub_core STATIC
  src/parser/CssSubParser.cpp
  src/text/TextPipeline.cpp
  src/audio/AudioAnalyzer.cpp
  src/vector/VectorOverlay.cpp
  src/render/GlLoader.cpp
  src/render/ShaderProgram.cpp
  src/render/SubtitleRenderer.cpp
  src/c_api/CssSubCApi.cpp
)
set_target_properties(cssub_core PROPERTIES
  OUTPUT_NAME cssub
  POSITION_INDEPENDENT_CODE ON
)

target_include_directories(cssub_core
  PUBLIC \${CMAKE_CURRENT_SOURCE_DIR}/include
  PRIVATE \${CMAKE_CURRENT_SOURCE_DIR}/src \${FREETYPE_INCLUDE_DIRS}
)

if(FRIBIDI_INCLUDE_DIR)
  target_include_directories(cssub_core PRIVATE \${FRIBIDI_INCLUDE_DIR})
endif()

if(THORVG_INCLUDE_DIR)
  target_include_directories(cssub_core PRIVATE \${THORVG_INCLUDE_DIR})
endif()

target_link_libraries(cssub_core PUBLIC
  Freetype::Freetype
  harfbuzz::harfbuzz
  \${CSSUB_KISSFFT_TARGET}
)

if(CSSUB_THORVG_TARGET)
  target_link_libraries(cssub_core PUBLIC \${CSSUB_THORVG_TARGET})
elseif(THORVG_LIBRARY)
  target_link_libraries(cssub_core PUBLIC \${THORVG_LIBRARY})
endif()

if(TARGET fribidi::fribidi)
  target_link_libraries(cssub_core PUBLIC fribidi::fribidi)
elseif(FRIBIDI_LIBRARY)
  target_link_libraries(cssub_core PUBLIC \${FRIBIDI_LIBRARY})
endif()

if(WIN32)
  target_compile_definitions(cssub_core PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN)
endif()

# Optional standalone SDL3 + OpenGL ES 3.0 Studio Viewer Executable
if(CSSUB_BUILD_VIEWER)
  find_package(SDL3 CONFIG REQUIRED)
  add_executable(cssub_viewer
    viewer/main.cpp
    viewer/SeekbarEditor.cpp
  )
  target_include_directories(cssub_viewer PRIVATE
    \${CMAKE_CURRENT_SOURCE_DIR}/src
    \${CMAKE_CURRENT_SOURCE_DIR}/viewer
  )
  target_link_libraries(cssub_viewer PRIVATE cssub_core SDL3::SDL3)
  if(WIN32)
    target_link_libraries(cssub_viewer PRIVATE opengl32)
  endif()

  add_custom_command(TARGET cssub_viewer POST_BUILD
    COMMAND \${CMAKE_COMMAND} -E copy_directory
      \${CSSUB_SHARED_SHADERS_DIR} $<TARGET_FILE_DIR:cssub_viewer>/shaders
    COMMAND \${CMAKE_COMMAND} -E copy_directory
      \${CSSUB_SHARED_ASSETS_DIR} $<TARGET_FILE_DIR:cssub_viewer>/assets
  )
endif()

# Headless CTest resilience verification (parser, timing, SVG fallbacks, layer sorting)
include(CTest)
if(BUILD_TESTING)
  add_executable(cssub_tests
    tests/CssSubTests.cpp
    src/parser/CssSubParser.cpp
  )
  target_include_directories(cssub_tests PRIVATE \${CMAKE_CURRENT_SOURCE_DIR}/src)
  add_test(NAME CssSubResilienceTests COMMAND cssub_tests)
endif()
`,
    },
    {
      path: '01-core-glsl-renderer/README.md',
      module: 'core',
      language: 'markdown',
      summary: 'Documentation for the SDL3-free libcssub core renderer, GL proc-address loader, and optional viewer.',
      content: `# 01 — Core GLSL Renderer (\`libcssub\`)

Host-agnostic, **SDL3-free** C++20 subtitle renderer exposing \`include/cssub/cssub.h\`:
- **Built-in GL ES 3.0 Loader (\`src/render/GlLoader.hpp\`)**: Populated via host \`get_proc_address(ctx, name)\` — compatible with SDL3, libmpv, VLC, Qt, GLFW, or Win32/WGL.
- **KissFFT (\`kissfft\`)**: Real-time 1024-pt Hann-windowed PCM spectrum analyzer computing smoothed \`u_audioBands\` (\`bass\`, \`mid\`, \`treble\`, \`rms\`).
- **ThorVG (\`thorvg\`)**: Portable C++ vector graphics engine rasterizing SVGs into straight-alpha RGBA8 textures.
- **FriBidi + HarfBuzz + FreeType**: Unicode BiDi visual reordering, OpenType shaping, and 8px Euclidean SDF glyph atlas packing.
- **Composite Blending Mode**: Call \`cssub_set_composite_mode(engine, 1)\` to overlay subtitles without clearing underlying video frames.
- **Vertex Attribute Parity**: 15-float instanced glyph layout matching the studio \`glyph.vert\` shader (including italic \`a_skew\` at location 5).

## Optional Standalone Viewer Hotkeys (\`viewer/\`)
- \`Space\`: Play / Pause timeline
- \`Left\` / \`Right\`: Seek -100ms / +100ms (\`Shift\` for +-1000ms)
- \`[\` / \`]\`: Snap active cue Start / End timestamp to playhead
- \`Alt + Left\` / \`Alt + Right\`: Nudge active cue +-50ms
- \`Alt + Up\` / \`Alt + Down\`: Select previous / next dialog line
- \`Ctrl + Enter\`: Insert new subtitle cue at playhead
- \`Ctrl + D\`: Duplicate selected dialog line
- \`Ctrl + R\`: Hot-reload GLSL ES 3.00 shaders from \`shaders/\`
- \`Ctrl + S\`: Save edited \`.cssub\` script to disk
- \`B\`: Cycle procedural GLSL test pattern backdrop
- \`T\`: Toggle \`RenderTestBackdrop()\` debug scene on/off
- \`M\`: Toggle synthesized test-beat PCM signal into KissFFT \`AudioAnalyzer\`
- \`V\`: Toggle ThorVG \`VectorOverlay\` visibility
- \`L\`: Toggle timeline loop
- \`1\` / \`2\` / \`3\`: Set playback speed (\`0.5x\` / \`1.0x\` / \`1.5x\`)
- \`Escape\`: Deselect active cue
`,
    },
    {
      path: '01-core-glsl-renderer/include/cssub/cssub.h',
      module: 'core',
      language: 'cpp',
      summary: 'Public SDL3-free extern "C" ABI with GL proc-address loader and composite mode control.',
      content: `#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef struct CssSubEngine CssSubEngine;

/* Host-supplied OpenGL ES 3.0 / OpenGL 3.3+ symbol resolver (e.g. SDL_GL_GetProcAddress, glfwGetProcAddress). */
typedef void* (*CssSubGlGetProcAddressFn)(void* ctx, const char* name);

typedef struct CssSubAudioBands {
  float bass;
  float mid;
  float treble;
  float rms;
} CssSubAudioBands;

typedef struct CssSubVectorTransform {
  float x;                 /* Normalized center X (0.0 - 1.0) */
  float y;                 /* Normalized center Y (0.0 - 1.0) */
  float scale;             /* Uniform scale multiplier */
  float opacity;           /* Alpha multiplier (0.0 - 1.0) */
  float audio_scale_react; /* Bass reactivity factor (0.0+) */
  int visible;             /* Non-zero to draw SVG overlay */
} CssSubVectorTransform;

/* Recommended entry point: loads GL entry points via host callback and creates engine. */
CssSubEngine* cssub_create_with_gl(const char* fonts_dir,
                                   const char* shader_dir,
                                   CssSubGlGetProcAddressFn get_proc_address,
                                   void* get_proc_address_ctx);

/* Legacy convenience entry point (requires GL symbols to already be loaded via cssub_gl::Load). */
CssSubEngine* cssub_create(const char* fonts_dir, const char* shader_dir);
void cssub_destroy(CssSubEngine* engine);

int cssub_load_script_file(CssSubEngine* engine, const char* cssub_path);
int cssub_load_script_memory(CssSubEngine* engine, const char* cssub_utf8);

void cssub_set_debug_backdrop(CssSubEngine* engine, int enabled, int pattern);

/* When enabled (1), skips glClear so subtitles composite cleanly over existing video pixels. */
void cssub_set_composite_mode(CssSubEngine* engine, int preserve_target_color);

/* Feed mono float PCM [-1.0, 1.0] into KissFFT spectrum analyzer (populates u_audioBands) */
void cssub_push_audio_pcm(CssSubEngine* engine, const float* mono_samples, int sample_count, int sample_rate_hz);
void cssub_set_audio_gain(CssSubEngine* engine, float gain);
void cssub_set_audio_bands(CssSubEngine* engine, CssSubAudioBands bands);
CssSubAudioBands cssub_get_audio_bands(const CssSubEngine* engine);

/* Parse & rasterize SVG artwork via ThorVG into RGBA8 GPU overlay pass */
int cssub_load_svg_file(CssSubEngine* engine, const char* svg_path);
int cssub_load_svg_memory(CssSubEngine* engine, const char* svg_xml_utf8);
void cssub_set_svg_transform(CssSubEngine* engine, CssSubVectorTransform transform);

/* Execute Pass 1 (optional backdrop / preserve target) -> Pass 1.5 (ThorVG) -> Pass 2 (SDF Subtitles) */
void cssub_render_frame(CssSubEngine* engine, int width, int height, double time_ms, double dt_sec);

#ifdef __cplusplus
}
#endif
`,
    },
    {
      path: '01-core-glsl-renderer/src/render/GlLoader.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'Minimal host-agnostic OpenGL ES 3.0 function pointer table and constants (zero SDL3 dependency).',
      content: GL_LOADER_HPP,
    },
    {
      path: '01-core-glsl-renderer/src/render/GlLoader.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Resolves OpenGL ES 3.0 symbols at runtime via host get_proc_address callback.',
      content: GL_LOADER_CPP,
    },
    {
      path: '01-core-glsl-renderer/src/audio/AudioAnalyzer.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'KissFFT real-FFT audio spectrum analyzer converting PCM samples into smoothed u_audioBands (bass, mid, treble, rms).',
      content: `#pragma once
#include <array>
#include <cstddef>
#include <vector>

#if __has_include(<kissfft/kiss_fftr.h>)
  #include <kissfft/kiss_fftr.h>
#else
  #include <kiss_fftr.h>
#endif

struct AudioBands {
  float bass = 0.0f;
  float mid = 0.0f;
  float treble = 0.0f;
  float rms = 0.0f;
};

class AudioAnalyzer {
public:
  static constexpr int kFftSize = 1024;

  AudioAnalyzer() = default;
  ~AudioAnalyzer();

  AudioAnalyzer(const AudioAnalyzer&) = delete;
  AudioAnalyzer& operator=(const AudioAnalyzer&) = delete;

  bool Init();
  void Shutdown();

  void PushPcm(const float* monoSamples, size_t count, int sampleRateHz = 48000);
  void PushInterleavedPcm(const float* samples, size_t frames, int channels, int sampleRateHz = 48000);

  void SetGain(float gain);
  void SetOverrideBands(const AudioBands& bands);
  void Update(double dtSec);

  const AudioBands& Bands() const { return smoothed_; }

private:
  void RunFftAnalysis();

  kiss_fftr_cfg fftCfg_ = nullptr;
  std::vector<float> window_;
  std::vector<float> ringBuf_;
  std::vector<float> windowed_;
  std::vector<kiss_fft_cpx> spectrum_;
  int lastSampleRate_ = 48000;
  float gain_ = 1.0f;
  bool hasOverride_ = false;
  AudioBands target_{};
  AudioBands smoothed_{};
};
`,
    },
    {
      path: '01-core-glsl-renderer/src/audio/AudioAnalyzer.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Implements 1024-pt Hann-windowed KissFFT spectrum binning and fast-attack / moderate-decay smoothing.',
      content: `#include "audio/AudioAnalyzer.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace {
constexpr float kTwoPi = 6.28318530717958647692f;
}

AudioAnalyzer::~AudioAnalyzer() {
  Shutdown();
}

bool AudioAnalyzer::Init() {
  Shutdown();
  fftCfg_ = kiss_fftr_alloc(kFftSize, 0, nullptr, nullptr);
  if (!fftCfg_) return false;

  window_.resize(kFftSize);
  ringBuf_.assign(kFftSize, 0.0f);
  windowed_.assign(kFftSize, 0.0f);
  spectrum_.resize(kFftSize / 2 + 1);

  for (int i = 0; i < kFftSize; ++i) {
    window_[i] = 0.5f * (1.0f - std::cos((kTwoPi * static_cast<float>(i)) / static_cast<float>(kFftSize - 1)));
  }
  return true;
}

void AudioAnalyzer::Shutdown() {
  if (fftCfg_) {
    kiss_fft_free(fftCfg_);
    fftCfg_ = nullptr;
  }
  window_.clear();
  ringBuf_.clear();
  windowed_.clear();
  spectrum_.clear();
}

void AudioAnalyzer::SetGain(float gain) {
  gain_ = std::clamp(gain, 0.1f, 3.0f);
}

void AudioAnalyzer::SetOverrideBands(const AudioBands& bands) {
  hasOverride_ = true;
  target_ = bands;
}

void AudioAnalyzer::PushPcm(const float* monoSamples, size_t count, int sampleRateHz) {
  if (!fftCfg_ || !monoSamples || count == 0) return;
  hasOverride_ = false;
  lastSampleRate_ = std::max(8000, sampleRateHz);

  if (count >= static_cast<size_t>(kFftSize)) {
    std::memcpy(ringBuf_.data(), monoSamples + (count - kFftSize), kFftSize * sizeof(float));
  } else {
    size_t keep = static_cast<size_t>(kFftSize) - count;
    std::memmove(ringBuf_.data(), ringBuf_.data() + count, keep * sizeof(float));
    std::memcpy(ringBuf_.data() + keep, monoSamples, count * sizeof(float));
  }

  RunFftAnalysis();
}

void AudioAnalyzer::PushInterleavedPcm(const float* samples, size_t frames, int channels, int sampleRateHz) {
  if (!samples || frames == 0 || channels <= 0) return;
  if (channels == 1) {
    PushPcm(samples, frames, sampleRateHz);
    return;
  }
  std::vector<float> mono(frames);
  const float invCh = 1.0f / static_cast<float>(channels);
  for (size_t i = 0; i < frames; ++i) {
    float acc = 0.0f;
    for (int ch = 0; ch < channels; ++ch) {
      acc += samples[i * channels + ch];
    }
    mono[i] = acc * invCh;
  }
  PushPcm(mono.data(), frames, sampleRateHz);
}

void AudioAnalyzer::RunFftAnalysis() {
  double sqSum = 0.0;
  for (int i = 0; i < kFftSize; ++i) {
    float s = ringBuf_[i];
    sqSum += static_cast<double>(s) * static_cast<double>(s);
    windowed_[i] = s * window_[i];
  }

  kiss_fftr(fftCfg_, windowed_.data(), spectrum_.data());

  const float binHz = static_cast<float>(lastSampleRate_) / static_cast<float>(kFftSize);
  const int maxBin = kFftSize / 2;
  const float invScale = 1.0f / (static_cast<float>(kFftSize) * 0.25f);

  auto avgBand = [&](float minHz, float maxHz) -> float {
    int b0 = std::max(1, static_cast<int>(std::floor(minHz / binHz)));
    int b1 = std::min(maxBin, static_cast<int>(std::ceil(maxHz / binHz)));
    if (b1 < b0) return 0.0f;
    float sum = 0.0f;
    for (int b = b0; b <= b1; ++b) {
      float re = spectrum_[b].r;
      float im = spectrum_[b].i;
      float mag = std::sqrt(re * re + im * im) * invScale;
      sum += std::min(1.5f, mag * gain_);
    }
    return sum / static_cast<float>(b1 - b0 + 1);
  };

  target_.bass = avgBand(20.0f, 250.0f);
  target_.mid = avgBand(250.0f, 2000.0f);
  target_.treble = avgBand(2000.0f, 8000.0f);
  target_.rms = std::min(1.5f, static_cast<float>(std::sqrt(sqSum / kFftSize)) * 2.8f * gain_);
}

void AudioAnalyzer::Update(double dtSec) {
  float dt = static_cast<float>(std::clamp(dtSec, 0.001, 0.1));
  auto stepSmooth = [&](float cur, float tgt) -> float {
    float rate = (tgt > cur) ? 28.0f : 8.5f;
    float alpha = 1.0f - std::exp(-dt * rate);
    float next = cur + (tgt - cur) * alpha;
    return (next < 0.002f) ? 0.0f : std::clamp(next, 0.0f, 1.5f);
  };

  smoothed_.bass = stepSmooth(smoothed_.bass, target_.bass);
  smoothed_.mid = stepSmooth(smoothed_.mid, target_.mid);
  smoothed_.treble = stepSmooth(smoothed_.treble, target_.treble);
  smoothed_.rms = stepSmooth(smoothed_.rms, target_.rms);

  if (!hasOverride_) {
    // Gentle decay of target between PCM callbacks so energy falls naturally on silence
    float holdDecay = std::exp(-dt * 4.0f);
    target_.bass *= holdDecay;
    target_.mid *= holdDecay;
    target_.treble *= holdDecay;
    target_.rms *= holdDecay;
  }
}
`,
    },
    {
      path: '01-core-glsl-renderer/src/vector/VectorOverlay.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'ThorVG vector overlay loader, RGBA8 CPU rasterizer, and host-agnostic GL ES 3.0 quad controller.',
      content: `#pragma once
#include "render/GlLoader.hpp"
#include <cstdint>
#include <string>
#include <vector>

struct VectorOverlayTransform {
  float x = 0.5f;
  float y = 0.87f;
  float scale = 1.0f;
  float opacity = 0.85f;
  float audioScaleReact = 0.30f;
  bool visible = true;
};

class VectorOverlay {
public:
  bool Init();
  void Shutdown();

  static bool RasterizeSvgXml(const std::string& svgXml,
                              std::vector<uint8_t>& outRgba,
                              int& outWidth,
                              int& outHeight);
  static void BuildFallbackRectRgba(int reqW,
                                    int reqH,
                                    std::vector<uint8_t>& outRgba,
                                    int& outWidth,
                                    int& outHeight);

  bool LoadFromFile(const std::string& svgPath);
  bool LoadFromMemory(const std::string& svgXml);
  void Clear();

  void SetTransform(const VectorOverlayTransform& t) { transform_ = t; }
  const VectorOverlayTransform& Transform() const { return transform_; }
  void SetVisible(bool v) { transform_.visible = v; }
  bool IsVisible() const { return transform_.visible; }

  void EnsureUploaded();
  void Draw(GLuint overlayProg, int width, int height, float bassEnergy, float rotationRad = 0.0f);

  int TexWidth() const { return texWidth_; }
  int TexHeight() const { return texHeight_; }

private:
  VectorOverlayTransform transform_{};
  std::vector<uint8_t> rgba_;
  int texWidth_ = 0;
  int texHeight_ = 0;
  bool dirtyUpload_ = false;
  bool thorvgInitialized_ = false;

  GLuint vao_ = 0;
  GLuint vbo_ = 0;
  GLuint tex_ = 0;
};
`,
    },
    {
      path: '01-core-glsl-renderer/src/vector/VectorOverlay.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Integrates ThorVG (SwCanvas + Picture) to rasterize SVGs into straight-alpha RGBA8 OpenGL ES 3.0 textures.',
      content: `#include "vector/VectorOverlay.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <fstream>
#include <sstream>
#include <thorvg.h>

namespace {
struct ScopedThorVgInit {
  bool active = false;
  ScopedThorVgInit() {
    active = (tvg::Initializer::init(0) == tvg::Result::Success);
  }
  ~ScopedThorVgInit() {
    if (active) {
      tvg::Initializer::term();
    }
  }
};
} // namespace

bool VectorOverlay::RasterizeSvgXml(const std::string& svgXml,
                                    std::vector<uint8_t>& outRgba,
                                    int& outWidth,
                                    int& outHeight) {
  if (svgXml.empty()) return false;

  ScopedThorVgInit guard;
  if (!guard.active) return false;

  tvg::Picture* picture = tvg::Picture::gen();
  if (!picture) return false;

  if (picture->load(svgXml.data(),
                    static_cast<uint32_t>(svgXml.size()),
                    "svg",
                    nullptr,
                    true) != tvg::Result::Success) {
    tvg::Paint::rel(picture);
    return false;
  }

  float rawW = 0.0f;
  float rawH = 0.0f;
  if (picture->size(&rawW, &rawH) != tvg::Result::Success ||
      !std::isfinite(rawW) || !std::isfinite(rawH) ||
      rawW <= 0.0f || rawH <= 0.0f) {
    tvg::Paint::rel(picture);
    return false;
  }

  constexpr float kMaxEdge = 1024.0f;
  float scale = std::min(kMaxEdge / std::max(rawW, rawH), 2.0f);
  int w = std::max(16, static_cast<int>(std::lround(rawW * scale)));
  int h = std::max(16, static_cast<int>(std::lround(rawH * scale)));
  if (picture->size(static_cast<float>(w), static_cast<float>(h)) != tvg::Result::Success) {
    tvg::Paint::rel(picture);
    return false;
  }

  tvg::SwCanvas* canvas = tvg::SwCanvas::gen();
  if (!canvas) {
    tvg::Paint::rel(picture);
    return false;
  }

  // Straight-alpha ABGR8888S maps to little-endian RGBA8 bytes expected by overlay.frag
  std::vector<uint32_t> surface(static_cast<size_t>(w) * static_cast<size_t>(h), 0);
  if (canvas->target(surface.data(),
                     static_cast<uint32_t>(w),
                     static_cast<uint32_t>(w),
                     static_cast<uint32_t>(h),
                     tvg::ColorSpace::ABGR8888S) != tvg::Result::Success) {
    tvg::Paint::rel(picture);
    delete canvas;
    return false;
  }

  if (canvas->add(picture) != tvg::Result::Success) {
    tvg::Paint::rel(picture);
    delete canvas;
    return false;
  }

  if (canvas->draw(true) != tvg::Result::Success ||
      canvas->sync() != tvg::Result::Success) {
    delete canvas;
    return false;
  }

  delete canvas;

  std::vector<uint8_t> pixels(static_cast<size_t>(w) * static_cast<size_t>(h) * 4);
  std::memcpy(pixels.data(), surface.data(), pixels.size());
  outRgba = std::move(pixels);
  outWidth = w;
  outHeight = h;
  return true;
}

void VectorOverlay::BuildFallbackRectRgba(int reqW,
                                          int reqH,
                                          std::vector<uint8_t>& outRgba,
                                          int& outWidth,
                                          int& outHeight) {
  int w = std::clamp(reqW, 16, 1024);
  int h = std::clamp(reqH, 16, 1024);
  std::vector<uint8_t> pixels(static_cast<size_t>(w) * static_cast<size_t>(h) * 4, 0);
  int insetX = std::max(2, static_cast<int>(std::lround(w * 0.12f)));
  int insetY = std::max(2, static_cast<int>(std::lround(h * 0.12f)));
  int border = std::max(2, static_cast<int>(std::lround(std::min(w, h) * 0.04f)));

  for (int y = insetY; y < h - insetY; ++y) {
    for (int x = insetX; x < w - insetX; ++x) {
      bool isBorder = (x < insetX + border || x >= w - insetX - border ||
                       y < insetY + border || y >= h - insetY - border);
      size_t idx = (static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)) * 4;
      if (isBorder) {
        pixels[idx] = 20;
        pixels[idx + 1] = 20;
        pixels[idx + 2] = 19;
        pixels[idx + 3] = 255;
      } else {
        pixels[idx] = 217;
        pixels[idx + 1] = 56;
        pixels[idx + 2] = 30;
        pixels[idx + 3] = 235;
      }
    }
  }
  outRgba = std::move(pixels);
  outWidth = w;
  outHeight = h;
}

bool VectorOverlay::Init() {
  if (!thorvgInitialized_) {
    thorvgInitialized_ = (tvg::Initializer::init(0) == tvg::Result::Success);
  }

  glGenVertexArrays(1, &vao_);
  glBindVertexArray(vao_);

  const float quad[8] = { 0,0, 1,0, 0,1, 1,1 };
  glGenBuffers(1, &vbo_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
  glBindVertexArray(0);

  glGenTextures(1, &tex_);
  glBindTexture(GL_TEXTURE_2D, tex_);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  return thorvgInitialized_;
}

void VectorOverlay::Shutdown() {
  if (vao_) glDeleteVertexArrays(1, &vao_);
  if (vbo_) glDeleteBuffers(1, &vbo_);
  if (tex_) glDeleteTextures(1, &tex_);
  vao_ = 0;
  vbo_ = 0;
  tex_ = 0;
  Clear();
  if (thorvgInitialized_) {
    tvg::Initializer::term();
    thorvgInitialized_ = false;
  }
}

void VectorOverlay::Clear() {
  rgba_.clear();
  texWidth_ = 0;
  texHeight_ = 0;
  dirtyUpload_ = false;
}

bool VectorOverlay::LoadFromFile(const std::string& svgPath) {
  std::ifstream in(svgPath);
  if (!in) return false;
  std::stringstream ss;
  ss << in.rdbuf();
  return LoadFromMemory(ss.str());
}

bool VectorOverlay::LoadFromMemory(const std::string& svgXml) {
  if (svgXml.empty()) {
    Clear();
    return false;
  }

  std::vector<uint8_t> pixels;
  int w = 0;
  int h = 0;
  if (!RasterizeSvgXml(svgXml, pixels, w, h)) {
    return false;
  }

  rgba_ = std::move(pixels);
  texWidth_ = w;
  texHeight_ = h;
  dirtyUpload_ = true;
  return true;
}

void VectorOverlay::EnsureUploaded() {
  if (!dirtyUpload_ || !tex_ || texWidth_ <= 0 || texHeight_ <= 0 || rgba_.empty()) {
    return;
  }
  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, tex_);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, texWidth_, texHeight_, 0,
               GL_RGBA, GL_UNSIGNED_BYTE, rgba_.data());
  dirtyUpload_ = false;
}

void VectorOverlay::Draw(GLuint overlayProg, int width, int height, float bassEnergy, float rotationRad) {
  if (!transform_.visible || overlayProg == 0 || vao_ == 0 || tex_ == 0) return;
  EnsureUploaded();
  if (texWidth_ <= 0 || texHeight_ <= 0) return;

  float resScale = static_cast<float>(height) / 1080.0f;
  float reactiveBoost = 1.0f + bassEnergy * transform_.audioScaleReact * 0.28f;
  float drawW = static_cast<float>(texWidth_) * transform_.scale * resScale * reactiveBoost;
  float drawH = static_cast<float>(texHeight_) * transform_.scale * resScale * reactiveBoost;
  float drawX = transform_.x * static_cast<float>(width) - drawW * 0.5f;
  float drawY = transform_.y * static_cast<float>(height) - drawH * 0.5f;

  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, tex_);
  glUseProgram(overlayProg);
  glBindVertexArray(vao_);
  glUniform2f(glGetUniformLocation(overlayProg, "u_resolution"), (float)width, (float)height);
  glUniform4f(glGetUniformLocation(overlayProg, "u_overlayRect"), drawX, drawY, drawW, drawH);
  glUniform1f(glGetUniformLocation(overlayProg, "u_rotation"), rotationRad);
  glUniform1i(glGetUniformLocation(overlayProg, "u_overlayTex"), 1);
  glUniform1f(glGetUniformLocation(overlayProg, "u_opacity"), transform_.opacity);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glBindVertexArray(0);
}
`,
    },
    {
      path: '01-core-glsl-renderer/src/c_api/CssSubCApi.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'C ABI wrapper connecting external C/C++ media players to CssSubParser, TextPipeline, AudioAnalyzer, VectorOverlay, and SubtitleRenderer.',
      content: `#include "cssub/cssub.h"
#include "audio/AudioAnalyzer.hpp"
#include "parser/CssSubParser.hpp"
#include "render/GlLoader.hpp"
#include "render/SubtitleRenderer.hpp"
#include "text/TextPipeline.hpp"
#include "vector/VectorOverlay.hpp"
#include <string>

struct CssSubEngine {
  std::string fontsDir;
  std::string shaderDir;
  CssSubDocument doc;
  TextPipeline textPipeline;
  AudioAnalyzer audioAnalyzer;
  VectorOverlay vectorOverlay;
  SubtitleRenderer renderer;
  ShaderUniformParams uniforms{};
  int pattern = 0;
};

extern "C" {

CssSubEngine* cssub_create_with_gl(const char* fonts_dir,
                                   const char* shader_dir,
                                   CssSubGlGetProcAddressFn get_proc_address,
                                   void* get_proc_address_ctx) {
  if (!get_proc_address || !cssub_gl::Load(get_proc_address, get_proc_address_ctx)) {
    return nullptr;
  }
  return cssub_create(fonts_dir, shader_dir);
}

CssSubEngine* cssub_create(const char* fonts_dir, const char* shader_dir) {
  if (!fonts_dir || !shader_dir || !cssub_gl::IsLoaded()) return nullptr;
  auto* engine = new CssSubEngine();
  engine->fontsDir = fonts_dir;
  engine->shaderDir = shader_dir;

  if (!engine->textPipeline.Init(engine->fontsDir, "DejaVuSans-Bold")) {
    delete engine;
    return nullptr;
  }
  if (!engine->audioAnalyzer.Init()) {
    engine->textPipeline.Shutdown();
    delete engine;
    return nullptr;
  }
  engine->vectorOverlay.Init();

  const std::string s = engine->shaderDir;
  if (!engine->renderer.Init(s + "/backdrop.vert", s + "/backdrop.frag",
                             s + "/overlay.vert", s + "/overlay.frag",
                             s + "/glyph.vert", s + "/glyph.frag")) {
    engine->vectorOverlay.Shutdown();
    engine->audioAnalyzer.Shutdown();
    engine->textPipeline.Shutdown();
    delete engine;
    return nullptr;
  }
  engine->renderer.SetDebugTestBackdrop(false);
  return engine;
}

void cssub_destroy(CssSubEngine* engine) {
  if (!engine) return;
  engine->renderer.Shutdown();
  engine->vectorOverlay.Shutdown();
  engine->audioAnalyzer.Shutdown();
  engine->textPipeline.Shutdown();
  delete engine;
}

int cssub_load_script_file(CssSubEngine* engine, const char* cssub_path) {
  if (!engine || !cssub_path) return 0;
  engine->doc = CssSubParser::LoadFromFile(cssub_path);
  return 1;
}

int cssub_load_script_memory(CssSubEngine* engine, const char* cssub_utf8) {
  if (!engine || !cssub_utf8) return 0;
  engine->doc = CssSubParser::Parse(cssub_utf8);
  return 1;
}

void cssub_set_debug_backdrop(CssSubEngine* engine, int enabled, int pattern) {
  if (!engine) return;
  engine->renderer.SetDebugTestBackdrop(enabled != 0);
  engine->pattern = pattern;
}

void cssub_set_composite_mode(CssSubEngine* engine, int preserve_target_color) {
  if (!engine) return;
  engine->renderer.SetCompositeOverExisting(preserve_target_color != 0);
}

void cssub_push_audio_pcm(CssSubEngine* engine, const float* mono_samples, int sample_count, int sample_rate_hz) {
  if (!engine || !mono_samples || sample_count <= 0) return;
  engine->audioAnalyzer.PushPcm(mono_samples, static_cast<size_t>(sample_count), sample_rate_hz);
}

void cssub_set_audio_gain(CssSubEngine* engine, float gain) {
  if (!engine) return;
  engine->audioAnalyzer.SetGain(gain);
}

void cssub_set_audio_bands(CssSubEngine* engine, CssSubAudioBands bands) {
  if (!engine) return;
  engine->audioAnalyzer.SetOverrideBands(AudioBands{ bands.bass, bands.mid, bands.treble, bands.rms });
}

CssSubAudioBands cssub_get_audio_bands(const CssSubEngine* engine) {
  if (!engine) return CssSubAudioBands{ 0.0f, 0.0f, 0.0f, 0.0f };
  const auto& b = engine->audioAnalyzer.Bands();
  return CssSubAudioBands{ b.bass, b.mid, b.treble, b.rms };
}

int cssub_load_svg_file(CssSubEngine* engine, const char* svg_path) {
  if (!engine || !svg_path) return 0;
  return engine->vectorOverlay.LoadFromFile(svg_path) ? 1 : 0;
}

int cssub_load_svg_memory(CssSubEngine* engine, const char* svg_xml_utf8) {
  if (!engine || !svg_xml_utf8) return 0;
  return engine->vectorOverlay.LoadFromMemory(svg_xml_utf8) ? 1 : 0;
}

void cssub_set_svg_transform(CssSubEngine* engine, CssSubVectorTransform transform) {
  if (!engine) return;
  VectorOverlayTransform t{};
  t.x = transform.x;
  t.y = transform.y;
  t.scale = transform.scale;
  t.opacity = transform.opacity;
  t.audioScaleReact = transform.audio_scale_react;
  t.visible = (transform.visible != 0);
  engine->vectorOverlay.SetTransform(t);
}

void cssub_render_frame(CssSubEngine* engine, int width, int height, double time_ms, double dt_sec) {
  if (!engine) return;
  engine->audioAnalyzer.Update(dt_sec);
  engine->renderer.RenderFrame(
    width, height, time_ms, engine->pattern,
    engine->doc, engine->textPipeline, engine->uniforms,
    engine->audioAnalyzer.Bands(), &engine->vectorOverlay
  );
}

} // extern "C"
`,
    },
    {
      path: '01-core-glsl-renderer/viewer/main.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Optional standalone SDL3 viewer creating an OpenGL ES 3.0 context and supplying SDL_GL_GetProcAddress to libcssub.',
      content: `#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <string>
#include <vector>

#include "audio/AudioAnalyzer.hpp"
#include "parser/CssSubParser.hpp"
#include "render/GlLoader.hpp"
#include "render/SubtitleRenderer.hpp"
#include "text/TextPipeline.hpp"
#include "SeekbarEditor.hpp"
#include "vector/VectorOverlay.hpp"

namespace {
void* SdlGetProcBridge(void*, const char* name) {
  return reinterpret_cast<void*>(SDL_GL_GetProcAddress(name));
}
constexpr float kTwoPi = 6.28318530717958647692f;

// Generates 48kHz test beat PCM frames so desktop users can preview KissFFT reactivity via hotkey [M]
void PushTestBeatFrame(AudioAnalyzer& analyzer, double timeSec, double dtSec) {
  constexpr int kSampleRate = 48000;
  int n = std::clamp(static_cast<int>(dtSec * kSampleRate), 128, 2048);
  std::vector<float> pcm(n);
  double phaseSec = std::fmod(timeSec, 0.5); // 120 BPM beat
  float beatEnv = static_cast<float>(std::exp(-phaseSec * 14.0));
  float midEnv = static_cast<float>(std::exp(-std::fmod(timeSec + 0.25, 0.5) * 16.0));
  for (int i = 0; i < n; ++i) {
    double t = timeSec + static_cast<double>(i) / kSampleRate;
    float kick = std::sin(kTwoPi * 68.0f * static_cast<float>(t)) * beatEnv * 0.72f;
    float chord = std::sin(kTwoPi * 440.0f * static_cast<float>(t)) * midEnv * 0.26f;
    float spark = std::sin(kTwoPi * 3600.0f * static_cast<float>(t)) * midEnv * 0.16f;
    pcm[i] = kick + chord + spark;
  }
  analyzer.PushPcm(pcm.data(), pcm.size(), kSampleRate);
}
} // namespace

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

  if (!cssub_gl::Load(SdlGetProcBridge, nullptr)) {
    std::cerr << "Failed to resolve OpenGL ES 3.0 entry points via SDL_GL_GetProcAddress.\\n";
    SDL_GL_DestroyContext(glCtx);
    SDL_DestroyWindow(window);
    SDL_Quit();
    return 1;
  }

  std::string csSubPath = "assets/demo.cssub";
  std::string svgPath = "assets/overlay.svg";
  bool debugTestBackdrop = true;
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--no-backdrop") {
      debugTestBackdrop = false;
    } else if (arg == "--svg" && i + 1 < argc) {
      svgPath = argv[++i];
    } else {
      csSubPath = arg;
    }
  }
  CssSubDocument doc = CssSubParser::LoadFromFile(csSubPath);

  TextPipeline textPipeline;
  if (!textPipeline.Init("assets/fonts", "DejaVuSans-Bold")) {
    std::cerr << "Failed to initialize FreeType/HarfBuzz font pipeline from assets/fonts\\n";
    return 1;
  }

  AudioAnalyzer audioAnalyzer;
  audioAnalyzer.Init();

  VectorOverlay vectorOverlay;
  vectorOverlay.Init();
  VectorOverlayTransform vt{};
  vt.x = ${fmtFloat(vectorOverlay.x)};
  vt.y = ${fmtFloat(vectorOverlay.y)};
  vt.scale = ${fmtFloat(vectorOverlay.scale)};
  vt.opacity = ${fmtFloat(vectorOverlay.opacity)};
  vt.audioScaleReact = ${fmtFloat(vectorOverlay.audioScaleReact)};
  vt.visible = ${vectorOverlay.enabled ? 'true' : 'false'};
  vectorOverlay.SetTransform(vt);
  vectorOverlay.LoadFromFile(svgPath);

  SubtitleRenderer renderer;
  if (!renderer.Init("shaders/backdrop.vert", "shaders/backdrop.frag",
                     "shaders/overlay.vert", "shaders/overlay.frag",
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

  SeekbarEditor editor(doc, csSubPath);
  bool running = true;
  Uint64 lastTick = SDL_GetTicks();
  double synthClockSec = 0.0;

  while (running) {
    SDL_Event ev;
    while (SDL_PollEvent(&ev)) {
      if (ev.type == SDL_EVENT_QUIT) {
        running = false;
      } else {
        editor.HandleEvent(ev, renderer, &vectorOverlay);
      }
    }

    Uint64 now = SDL_GetTicks();
    double dtSec = static_cast<double>(now - lastTick) / 1000.0;
    lastTick = now;
    synthClockSec += dtSec;

    editor.Update(dtSec);
    if (editor.TestBeatEnabled()) {
      PushTestBeatFrame(audioAnalyzer, synthClockSec, dtSec);
    }
    audioAnalyzer.Update(dtSec);

    int w = 0, h = 0;
    SDL_GetWindowSizeInPixels(window, &w, &h);
    renderer.RenderFrame(w, h, editor.CurrentTimeMs(), editor.ActivePattern(),
                         doc, textPipeline, uniforms, audioAnalyzer.Bands(), &vectorOverlay);
    editor.RenderOverlayHud(w, h);

    SDL_GL_SwapWindow(window);
  }

  renderer.Shutdown();
  vectorOverlay.Shutdown();
  audioAnalyzer.Shutdown();
  textPipeline.Shutdown();
  SDL_GL_DestroyContext(glCtx);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return 0;
}
`,
    },
    {
      path: '01-core-glsl-renderer/src/text/TextPipeline.hpp',
      module: 'core',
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
  bool isPlaceholder = false;
};

struct ShapedGlyph {
  uint32_t glyphId = 0;
  float xAdvance = 0.0f, yAdvance = 0.0f;
  float xOffset = 0.0f, yOffset = 0.0f;
  float sylStartSec = 0.0f, sylEndSec = 0.0f;
  bool isWhitespace = false;
  bool isMissingGlyph = false;
};

class TextPipeline {
public:
  bool Init(const std::string& fontsDir, const std::string& defaultFamily = "DejaVuSans-Bold");
  void Shutdown();

  std::vector<ShapedGlyph> ShapeCue(const SubtitleCue& cue, const StyleRule& style);
  const AtlasGlyph* GetOrRasterizeGlyph(const std::string& fontFamily,
                                          uint32_t glyphId,
                                          int pixelSize = 64,
                                          bool allowPlaceholder = false);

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
      path: '01-core-glsl-renderer/src/text/TextPipeline.cpp',
      module: 'core',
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
  std::vector<std::string> candidates;
  if (!family.empty()) candidates.push_back(family);
  if (std::find(candidates.begin(), candidates.end(), defaultFamily_) == candidates.end()) {
    candidates.push_back(defaultFamily_);
  }
  const char* kFallbackFamilies[] = { "DejaVuSans-Bold", "DejaVuSans", "DejaVuSerif-Bold", "JetBrainsMono-Bold" };
  for (const char* fb : kFallbackFamilies) {
    if (std::find(candidates.begin(), candidates.end(), fb) == candidates.end()) {
      candidates.emplace_back(fb);
    }
  }

  for (const std::string& key : candidates) {
    auto it = fonts_.find(key);
    if (it != fonts_.end()) return &it->second;

    std::string path = fontsDir_ + "/" + key + ".ttf";
    FT_Face face = nullptr;
    if (FT_New_Face(ftLib_, path.c_str(), 0, &face) != 0) {
      continue;
    }

    FT_Set_Pixel_Sizes(face, 0, 64);
    hb_font_t* hbFont = hb_ft_font_create_referenced(face);
    if (!hbFont) {
      FT_Done_Face(face);
      continue;
    }

    auto [inserted, _] = fonts_.emplace(key, LoadedFont{ face, hbFont });
    return &inserted->second;
  }
  return nullptr;
}

static bool IsWhitespaceCp(FriBidiChar cp) {
  return cp == ' ' || cp == '\\t' || cp == '\\n' || cp == '\\r' ||
         cp == 0x00A0 || (cp >= 0x2000 && cp <= 0x200B) || cp == 0x3000;
}

std::vector<ShapedGlyph> TextPipeline::ShapeCue(const SubtitleCue& cue, const StyleRule& style) {
  const LoadedFont* font = GetOrLoadFont(style.fontFamily);
  if (!font || !font->hbFont) return {};

  std::vector<KaraokeSyllable> fallbackSyls;
  const std::vector<KaraokeSyllable>* sylSource = &cue.syllables;
  if (sylSource->empty()) {
    fallbackSyls = CssSubParser::BuildSyllablesFromCounts(
      cue.rawText, {}, {}, std::max(100, cue.endMs - cue.startMs)
    );
    sylSource = &fallbackSyls;
  }
  if (sylSource->empty()) return {};

  // Build UTF-32 codepoints directly per syllable so FriBidi V_to_L preserves exact cluster timing
  std::vector<FriBidiChar> logical;
  std::vector<int> charToSyl;

  for (size_t s = 0; s < sylSource->size(); ++s) {
    const std::string& utf8 = (*sylSource)[s].text;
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
    FriBidiChar cp = 0;
    if (infos[i].cluster < visualSylMap.size()) {
      sylIdx = visualSylMap[infos[i].cluster];
      cp = visual[infos[i].cluster];
    }
    const auto& syl = (*sylSource)[std::min<size_t>(sylIdx, sylSource->size() - 1)];

    ShapedGlyph sg{};
    sg.glyphId = infos[i].codepoint;
    sg.isWhitespace = IsWhitespaceCp(cp);
    sg.isMissingGlyph = (sg.glyphId == 0 && !sg.isWhitespace);
    float rawAdv = (pos[i].x_advance / 64.0f) * scale;
    if (sg.isMissingGlyph && rawAdv <= 1.0f) {
      rawAdv = style.fontSize * 0.62f;
    }
    sg.xAdvance = rawAdv + style.letterSpacing;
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
    const std::string& fontFamily, uint32_t glyphId, int pixelSize, bool allowPlaceholder) {
  std::string familyKey = fontFamily.empty() ? defaultFamily_ : fontFamily;
  std::string key = familyKey + ":" + std::to_string(glyphId) + ":" + std::to_string(pixelSize)
                  + (allowPlaceholder ? ":ph" : "");
  auto it = cache_.find(key);
  if (it != cache_.end()) return &it->second;

  const LoadedFont* font = GetOrLoadFont(familyKey);
  int bw = 0;
  int bh = 0;
  int bearingX = 0;
  int bearingY = 0;
  int pitch = 0;
  const uint8_t* bitmapBuf = nullptr;
  bool usePlaceholder = false;

  if (font && font->ftFace) {
    FT_Set_Pixel_Sizes(font->ftFace, 0, pixelSize);
    if (FT_Load_Glyph(font->ftFace, glyphId, FT_LOAD_RENDER) == 0) {
      FT_GlyphSlot slot = font->ftFace->glyph;
      bw = static_cast<int>(slot->bitmap.width);
      bh = static_cast<int>(slot->bitmap.rows);
      bearingX = slot->bitmap_left;
      bearingY = slot->bitmap_top;
      pitch = slot->bitmap.pitch;
      bitmapBuf = slot->bitmap.buffer;
    }
  }

  if (bw <= 0 || bh <= 0 || !bitmapBuf) {
    if (glyphId == 0 || allowPlaceholder) {
      usePlaceholder = true;
      bw = std::max(16, static_cast<int>(std::lround(pixelSize * 0.50f)));
      bh = std::max(20, static_cast<int>(std::lround(pixelSize * 0.68f)));
      bearingX = 2;
      bearingY = bh;
    } else {
      AtlasGlyph empty{};
      auto [inserted, _] = cache_.emplace(key, empty);
      return &inserted->second;
    }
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

  // Build normalized coverage grid for padded glyph box (or framed .notdef placeholder)
  std::vector<float> inside(boxW * boxH, 0.0f);
  if (usePlaceholder) {
    int stroke = std::max(3, static_cast<int>(std::lround(pixelSize * 0.06f)));
    for (int y = pad; y < pad + bh && y < boxH; ++y) {
      for (int x = pad; x < pad + bw && x < boxW; ++x) {
        if (x < pad + stroke || x >= pad + bw - stroke ||
            y < pad + stroke || y >= pad + bh - stroke) {
          inside[y * boxW + x] = 1.0f;
        }
      }
    }
  } else {
    for (int y = 0; y < boxH; ++y) {
      int by = y - pad;
      if (by < 0 || by >= bh) continue;
      for (int x = 0; x < boxW; ++x) {
        int bx = x - pad;
        if (bx >= 0 && bx < bw) {
          inside[y * boxW + x] = bitmapBuf[by * pitch + bx] / 255.0f;
        }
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
  g.bearingX = bearingX - pad;
  g.bearingY = bearingY + pad;
  g.isPlaceholder = usePlaceholder;

  auto [inserted, _] = cache_.emplace(key, g);
  return &inserted->second;
}
`,
    },
    {
      path: '01-core-glsl-renderer/src/parser/CssSubParser.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'HTML-like .cssub subtitle AST definitions and parser interface synced with web studio.',
      content: `#pragma once
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

struct StyleRule {
  std::string selector = "body";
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
  std::optional<float> layer;
  std::optional<float> x;
  std::optional<float> y;

  // CSS 3D transform state (synced with web transform3d.ts)
  bool hasTransform3d = false;
  float perspectivePx = 0.0f;
  float rotateXDeg = 0.0f;
  float rotateYDeg = 0.0f;
  float rotateZDeg = 0.0f;
  float translateXPx = 0.0f;
  float translateYPx = 0.0f;
  float translateZPx = 0.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  bool hasTransformOrigin = false;
  float transformOriginX = 0.5f;
  float transformOriginY = 0.5f;

  // CSS-driven SVG element rules
  std::string svgShape;
  std::string svgViewBox;
  std::optional<float> svgWidth;
  std::optional<float> svgHeight;
  std::optional<float> svgX;
  std::optional<float> svgY;
  std::optional<float> svgCx;
  std::optional<float> svgCy;
  std::optional<float> svgR;
  std::optional<float> svgRx;
  std::optional<float> svgRy;
  std::string svgPoints;
  std::string svgPath;
  std::string svgFill;
  std::optional<float> svgFillOpacity;
  std::string svgStroke;
  std::optional<float> svgStrokeWidth;
  std::optional<float> svgStrokeOpacity;
  std::optional<float> svgOpacity;
  std::optional<float> svgScale;
};

struct KaraokeSyllable {
  std::string text;
  int relStartMs = 0;
  int relEndMs = 500;
};

struct SubtitleCue {
  std::string id = "cue#001";
  int startMs = 0;
  int endMs = 3000;
  std::string selector = "body";
  std::string rawText;
  std::vector<KaraokeSyllable> syllables;
};

struct SvgCue {
  std::string id = "svg#001";
  int startMs = 0;
  int endMs = 3000;
  std::string selector = "body";
  std::optional<float> layer;
};

struct CssSubDocument {
  std::unordered_map<std::string, StyleRule> styles;
  std::vector<std::string> styleOrder;
  std::vector<SubtitleCue> cues;
  std::vector<SvgCue> svgCues;
};

class CssSubParser {
public:
  static CssSubDocument LoadFromFile(const std::string& path);
  static CssSubDocument Parse(const std::string& source);
  static bool SaveToFile(const std::string& path, const CssSubDocument& doc);
  static float ResolveCueLayer(const SubtitleCue& cue, const std::unordered_map<std::string, StyleRule>& styles);
  static float ResolveSvgLayer(const SvgCue& svgCue, const std::unordered_map<std::string, StyleRule>& styles);
  static std::string SanitizeCssColor(const std::string& raw, const std::string& fallback, bool allowNone = true);
  static bool IsValidSvgPathData(const std::string& d);
  static bool IsValidSvgPoints(const std::string& pts);
  static bool IsValidSvgViewBox(const std::string& vb);
  static std::string CompileFallbackRectSvgMarkup(int w, int h, const std::string& fill, const std::string& stroke, const StyleRule& style);
  static std::string CompileStyleToSvgMarkup(const StyleRule& style);
  static int CountNonWhitespaceCodepoints(const std::string& text);
  static std::vector<KaraokeSyllable> BuildSyllablesFromCounts(
    const std::string& plainText,
    const std::vector<int>& sylCounts,
    const std::vector<double>& sylTimesSec,
    int totalDurationMs
  );
  static std::vector<KaraokeSyllable> BuildAutoWordSyllables(
    const std::string& plainText,
    int totalDurationMs
  );
  static std::string FormatSyllableCounts(const std::vector<KaraokeSyllable>& syllables);
  static std::string FormatSyllableTimes(const std::vector<KaraokeSyllable>& syllables);
  static std::string FormatTimestampMs(int ms);
};
`,
    },
    {
      path: '01-core-glsl-renderer/src/parser/CssSubParser.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Parses <doctype csSub>, explicit <body>/<span>/<svg>/<styles> tags, CSS SVG shape rules, layer ordering, and whitespace-attaching syllables.',
      content: `#include "parser/CssSubParser.hpp"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <sstream>

static std::string TrimCopy(const std::string& s) {
  size_t first = 0;
  while (first < s.size() && std::isspace(static_cast<unsigned char>(s[first]))) ++first;
  size_t last = s.size();
  while (last > first && std::isspace(static_cast<unsigned char>(s[last - 1]))) --last;
  return s.substr(first, last - first);
}

static std::string ToLowerCopy(std::string s) {
  for (char& ch : s) {
    ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
  }
  return s;
}

static std::string StripOuterQuotes(const std::string& val) {
  std::string t = TrimCopy(val);
  if (t.size() >= 2 && ((t.front() == '"' && t.back() == '"') || (t.front() == '\\'' && t.back() == '\\''))) {
    return TrimCopy(t.substr(1, t.size() - 2));
  }
  return t;
}

static float ParseFloatSafe(const std::string& s, float fallback) {
  char* end = nullptr;
  float v = std::strtof(s.c_str(), &end);
  if (end == s.c_str()) return fallback;
  return std::isfinite(v) ? v : fallback;
}

static std::optional<float> ParseOptionalFloat(const std::string& s) {
  char* end = nullptr;
  float v = std::strtof(s.c_str(), &end);
  if (end == s.c_str() || !std::isfinite(v)) return std::nullopt;
  return v;
}

static std::optional<float> ParseNormalizedScreenPos(const std::string& val, float axisSize) {
  std::string clean = TrimCopy(val);
  auto n = ParseOptionalFloat(clean);
  if (!n.has_value()) return std::nullopt;
  if (!clean.empty() && clean.back() == '%') {
    return std::clamp(*n / 100.0f, 0.02f, 0.98f);
  }
  if (*n > 1.5f) {
    return std::clamp(*n / axisSize, 0.02f, 0.98f);
  }
  return std::clamp(*n, 0.02f, 0.98f);
}

static std::string StripUtf8Bom(const std::string& s) {
  if (s.size() >= 3 &&
      static_cast<unsigned char>(s[0]) == 0xEF &&
      static_cast<unsigned char>(s[1]) == 0xBB &&
      static_cast<unsigned char>(s[2]) == 0xBF) {
    return s.substr(3);
  }
  return s;
}

static bool ParseStrictDouble(const std::string& s, double& outVal) {
  std::string t = TrimCopy(s);
  if (t.empty()) return false;
  char* end = nullptr;
  double v = std::strtod(t.c_str(), &end);
  if (end == t.c_str() || !std::isfinite(v)) return false;
  while (*end && std::isspace(static_cast<unsigned char>(*end))) ++end;
  if (*end != '\\0') return false;
  outVal = v;
  return true;
}

static bool ParseStrictPositiveInt(const std::string& s, int& outVal) {
  std::string t = TrimCopy(s);
  if (t.empty()) return false;
  for (char ch : t) {
    if (!std::isdigit(static_cast<unsigned char>(ch))) return false;
  }
  char* end = nullptr;
  long v = std::strtol(t.c_str(), &end, 10);
  if (end == t.c_str() || *end != '\\0' || v <= 0 || v > 1000000) return false;
  outVal = static_cast<int>(v);
  return true;
}

static int BoundedLevenshtein(const std::string& a, const std::string& b, int maxDist) {
  int diff = static_cast<int>(a.size()) - static_cast<int>(b.size());
  if (diff > maxDist || diff < -maxDist) return maxDist + 1;
  std::vector<int> prev(b.size() + 1);
  std::vector<int> curr(b.size() + 1);
  for (size_t j = 0; j <= b.size(); ++j) prev[j] = static_cast<int>(j);
  for (size_t i = 1; i <= a.size(); ++i) {
    curr[0] = static_cast<int>(i);
    int rowMin = curr[0];
    for (size_t j = 1; j <= b.size(); ++j) {
      int cost = (a[i - 1] == b[j - 1]) ? 0 : 1;
      curr[j] = std::min({ prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost });
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev.swap(curr);
  }
  return prev[b.size()];
}

enum class CuePropKind { None, Time, Syllable, SyllableTime };

static CuePropKind ClassifyCuePropertyKey(const std::string& rawKey) {
  std::string t = TrimCopy(rawKey);
  if (t.empty()) return CuePropKind::None;
  unsigned char first = static_cast<unsigned char>(t[0]);
  if (!std::isalpha(first) && t[0] != '_') return CuePropKind::None;
  std::string norm;
  norm.reserve(t.size());
  for (char ch : t) {
    unsigned char uc = static_cast<unsigned char>(ch);
    if (!std::isalnum(uc) && ch != '_' && ch != '-') return CuePropKind::None;
    if (ch != '_' && ch != '-') norm.push_back(static_cast<char>(std::tolower(uc)));
  }
  if (norm == "time") return CuePropKind::Time;
  if (norm == "layer" || norm == "zindex") return CuePropKind::None;
  if (norm == "syllable") return CuePropKind::Syllable;
  if (norm == "syllabletime") return CuePropKind::SyllableTime;

  static const char* kSylTimeAliases[] = {
    "syltime", "syltimes", "sylabtime", "sylabletime", "syllabletimes",
    "syllabeltime", "syllabltime", "sylltime", "sylbtime", "syllatime",
    "syllatimes", "sylt", "syllt", "syllablet", "sylablet", "syltim",
    "syllabletim", "sllabletime"
  };
  for (const char* alias : kSylTimeAliases) {
    if (norm == alias) return CuePropKind::SyllableTime;
  }

  static const char* kSylAliases[] = {
    "syl", "syls", "sylab", "sylabs", "syllab", "syllabs", "sylable",
    "sylables", "syllables", "syllabel", "syllabels", "syllabl", "syllabls",
    "sylb", "sylla", "sylbl", "syllble", "sllable"
  };
  for (const char* alias : kSylAliases) {
    if (norm == alias) return CuePropKind::Syllable;
  }

  if (norm.size() >= 4) {
    int distTime = BoundedLevenshtein(norm, "syllabletime", 2);
    int distSyl = BoundedLevenshtein(norm, "syllable", 2);
    if (distTime <= 2 && distTime <= distSyl) return CuePropKind::SyllableTime;
    if (distSyl <= 2) return CuePropKind::Syllable;
  }
  return CuePropKind::None;
}

static int ParseTsMs(const std::string& s) {
  constexpr int kMaxTimelineMs = 86400000;
  std::string clean = TrimCopy(s);
  if (clean.empty()) return 0;
  std::stringstream ss(clean);
  std::string part;
  std::vector<double> vals;
  while (std::getline(ss, part, ':')) {
    double v = 0.0;
    if (!ParseStrictDouble(part, v)) return 0;
    vals.push_back(v);
  }
  double sec = 0.0;
  if (vals.size() == 2) sec = vals[0] * 60.0 + vals[1];
  else if (vals.size() == 3) sec = vals[0] * 3600.0 + vals[1] * 60.0 + vals[2];
  else if (vals.size() == 1) sec = vals[0];
  if (!std::isfinite(sec)) return 0;
  long long ms = std::llround(sec * 1000.0);
  if (ms < 0) return 0;
  if (ms > kMaxTimelineMs) return kMaxTimelineMs;
  return static_cast<int>(ms);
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

static uint32_t NextUtf8Codepoint(const std::string& s, size_t& pos) {
  if (pos >= s.size()) return 0;
  uint8_t b0 = static_cast<uint8_t>(s[pos]);
  if ((b0 & 0x80) == 0) {
    pos += 1;
    return b0;
  }
  if ((b0 & 0xE0) == 0xC0 && pos + 1 < s.size()) {
    uint32_t cp = ((b0 & 0x1F) << 6) | (static_cast<uint8_t>(s[pos + 1]) & 0x3F);
    pos += 2;
    return cp;
  }
  if ((b0 & 0xF0) == 0xE0 && pos + 2 < s.size()) {
    uint32_t cp = ((b0 & 0x0F) << 12)
                | ((static_cast<uint8_t>(s[pos + 1]) & 0x3F) << 6)
                | (static_cast<uint8_t>(s[pos + 2]) & 0x3F);
    pos += 3;
    return cp;
  }
  if ((b0 & 0xF8) == 0xF0 && pos + 3 < s.size()) {
    uint32_t cp = ((b0 & 0x07) << 18)
                | ((static_cast<uint8_t>(s[pos + 1]) & 0x3F) << 12)
                | ((static_cast<uint8_t>(s[pos + 2]) & 0x3F) << 6)
                | (static_cast<uint8_t>(s[pos + 3]) & 0x3F);
    pos += 4;
    return cp;
  }
  pos += 1;
  return b0;
}

static bool IsUnicodeWhitespace(uint32_t cp) {
  return cp == ' ' || cp == '\\t' || cp == '\\n' || cp == '\\r' ||
         cp == '\\v' || cp == '\\f' || cp == 0x00A0 ||
         (cp >= 0x2000 && cp <= 0x200B) || cp == 0x3000;
}

float CssSubParser::ResolveCueLayer(const SubtitleCue& cue, const std::unordered_map<std::string, StyleRule>& styles) {
  auto it = styles.find(cue.selector);
  if (it != styles.end() && it->second.layer.has_value()) {
    return *it->second.layer;
  }
  auto bodyIt = styles.find("body");
  if (bodyIt != styles.end() && bodyIt->second.layer.has_value()) {
    return *bodyIt->second.layer;
  }
  return 1.0f;
}

float CssSubParser::ResolveSvgLayer(const SvgCue& svgCue, const std::unordered_map<std::string, StyleRule>& styles) {
  if (svgCue.layer.has_value()) return *svgCue.layer;
  auto it = styles.find(svgCue.selector);
  if (it != styles.end() && it->second.layer.has_value()) {
    return *it->second.layer;
  }
  auto bodyIt = styles.find("body");
  if (bodyIt != styles.end() && bodyIt->second.layer.has_value()) {
    return *bodyIt->second.layer;
  }
  return 2.0f;
}

std::string CssSubParser::SanitizeCssColor(const std::string& raw, const std::string& fallback, bool allowNone) {
  std::string clean = StripOuterQuotes(raw);
  std::string lower = ToLowerCopy(clean);
  if (lower.empty()) return fallback;
  if (allowNone && lower == "none") return "none";
  if (lower == "transparent" || lower == "black" || lower == "white" ||
      lower == "red" || lower == "blue" || lower == "yellow" ||
      lower == "green" || lower == "cyan" || lower == "orange") {
    return lower;
  }
  if (clean[0] == '#') {
    size_t hexLen = clean.size() - 1;
    bool allHex = (hexLen == 3 || hexLen == 4 || hexLen == 6 || hexLen == 8);
    for (size_t i = 1; i < clean.size() && allHex; ++i) {
      if (!std::isxdigit(static_cast<unsigned char>(clean[i]))) allHex = false;
    }
    if (allHex) return clean;
  }
  return fallback;
}

bool CssSubParser::IsValidSvgPathData(const std::string& d) {
  std::string t = TrimCopy(d);
  if (t.empty()) return false;
  char first = static_cast<char>(std::toupper(static_cast<unsigned char>(t[0])));
  if (first != 'M') return false;
  int numCount = 0;
  for (size_t i = 0; i < t.size(); ++i) {
    unsigned char ch = static_cast<unsigned char>(t[i]);
    if (std::isspace(ch) || ch == ',' || ch == '.' || ch == '-' || ch == '+') continue;
    if (std::isdigit(ch)) { ++numCount; continue; }
    char up = static_cast<char>(std::toupper(ch));
    if (std::string("MLHVCSQTAZ").find(up) != std::string::npos) continue;
    return false;
  }
  return numCount >= 2;
}

bool CssSubParser::IsValidSvgPoints(const std::string& pts) {
  std::string t = TrimCopy(pts);
  if (t.empty()) return false;
  for (char& ch : t) {
    if (ch == ',') ch = ' ';
  }
  std::istringstream ss(t);
  std::string tok;
  int count = 0;
  while (ss >> tok) {
    double v = 0.0;
    if (!ParseStrictDouble(tok, v)) return false;
    ++count;
  }
  return count >= 6 && (count % 2 == 0);
}

bool CssSubParser::IsValidSvgViewBox(const std::string& vb) {
  std::string t = TrimCopy(vb);
  if (t.empty()) return false;
  for (char& ch : t) {
    if (ch == ',') ch = ' ';
  }
  std::istringstream ss(t);
  std::string tok;
  std::vector<double> nums;
  while (ss >> tok) {
    double v = 0.0;
    if (!ParseStrictDouble(tok, v)) return false;
    nums.push_back(v);
  }
  return nums.size() == 4 && nums[2] > 0.0 && nums[3] > 0.0;
}

static std::string BuildSvgPaintAttrs(const StyleRule& style, const std::string& fill, const std::string& stroke) {
  std::ostringstream paint;
  paint << "fill=\\"" << fill << "\\"";
  if (style.svgFillOpacity.has_value()) {
    paint << " fill-opacity=\\"" << std::fixed << std::setprecision(2) << *style.svgFillOpacity << "\\"";
  }
  paint << " stroke=\\"" << stroke << "\\"";
  if (style.svgStrokeWidth.has_value()) {
    paint << " stroke-width=\\"" << *style.svgStrokeWidth << "\\"";
  }
  if (style.svgStrokeOpacity.has_value()) {
    paint << " stroke-opacity=\\"" << std::fixed << std::setprecision(2) << *style.svgStrokeOpacity << "\\"";
  }
  return paint.str();
}

std::string CssSubParser::CompileFallbackRectSvgMarkup(
    int w, int h, const std::string& fill, const std::string& stroke, const StyleRule& style) {
  float sx = style.svgX.value_or(std::round(w * 0.12f));
  float sy = style.svgY.value_or(std::round(h * 0.12f));
  float rw = std::max(4.0f, static_cast<float>(w) - sx * 2.0f);
  float rh = std::max(4.0f, static_cast<float>(h) - sy * 2.0f);
  std::ostringstream svg;
  svg << "<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"" << w << "\\" height=\\"" << h
      << "\\" viewBox=\\"0 0 " << w << " " << h << "\\"><rect x=\\"" << sx << "\\" y=\\"" << sy
      << "\\" width=\\"" << rw << "\\" height=\\"" << rh << "\\"";
  if (style.svgRx.has_value()) svg << " rx=\\"" << *style.svgRx << "\\"";
  if (style.svgRy.has_value()) svg << " ry=\\"" << *style.svgRy << "\\"";
  svg << " " << BuildSvgPaintAttrs(style, fill, stroke) << " /></svg>";
  return svg.str();
}

std::string CssSubParser::CompileStyleToSvgMarkup(const StyleRule& style) {
  if (style.svgShape.empty() || style.svgShape == "none") return "";

  int w = std::clamp(static_cast<int>(std::lround(style.svgWidth.value_or(140.0f))), 16, 1920);
  int h = std::clamp(static_cast<int>(std::lround(style.svgHeight.value_or(140.0f))), 16, 1080);
  std::string vb = (!style.svgViewBox.empty() && IsValidSvgViewBox(style.svgViewBox))
    ? style.svgViewBox
    : ("0 0 " + std::to_string(w) + " " + std::to_string(h));
  std::string fill = SanitizeCssColor(style.svgFill, "#D9381E", true);
  std::string stroke = SanitizeCssColor(style.svgStroke, "none", true);
  std::string paintAttrs = BuildSvgPaintAttrs(style, fill, stroke);

  std::ostringstream inner;
  if (style.svgShape == "rect") {
    return CompileFallbackRectSvgMarkup(w, h, fill, stroke, style);
  } else if (style.svgShape == "circle") {
    float cx = style.svgCx.value_or(w * 0.5f);
    float cy = style.svgCy.value_or(h * 0.5f);
    float r = std::max(1.0f, style.svgR.value_or(std::min(w, h) * 0.38f));
    inner << "<circle cx=\\"" << cx << "\\" cy=\\"" << cy << "\\" r=\\"" << r << "\\" " << paintAttrs << " />";
  } else if (style.svgShape == "ellipse") {
    float cx = style.svgCx.value_or(w * 0.5f);
    float cy = style.svgCy.value_or(h * 0.5f);
    float rx = std::max(1.0f, style.svgRx.value_or(w * 0.40f));
    float ry = std::max(1.0f, style.svgRy.value_or(h * 0.28f));
    inner << "<ellipse cx=\\"" << cx << "\\" cy=\\"" << cy << "\\" rx=\\"" << rx << "\\" ry=\\"" << ry << "\\" " << paintAttrs << " />";
  } else if (style.svgShape == "polygon") {
    if (!style.svgPoints.empty() && !IsValidSvgPoints(style.svgPoints)) {
      return CompileFallbackRectSvgMarkup(w, h, fill, stroke, style);
    }
    std::string pts = !style.svgPoints.empty()
      ? style.svgPoints
      : (std::to_string(static_cast<int>(std::lround(w * 0.5f))) + "," + std::to_string(static_cast<int>(std::lround(h * 0.1f))) + " " +
         std::to_string(static_cast<int>(std::lround(w * 0.9f))) + "," + std::to_string(static_cast<int>(std::lround(h * 0.86f))) + " " +
         std::to_string(static_cast<int>(std::lround(w * 0.1f))) + "," + std::to_string(static_cast<int>(std::lround(h * 0.86f))));
    inner << "<polygon points=\\"" << pts << "\\" " << paintAttrs << " />";
  } else if (style.svgShape == "path") {
    if (!style.svgPath.empty() && !IsValidSvgPathData(style.svgPath)) {
      return CompileFallbackRectSvgMarkup(w, h, fill, stroke, style);
    }
    std::string d = !style.svgPath.empty()
      ? style.svgPath
      : ("M " + std::to_string(static_cast<int>(std::lround(w * 0.5f))) + " " + std::to_string(static_cast<int>(std::lround(h * 0.1f))) +
         " L " + std::to_string(static_cast<int>(std::lround(w * 0.9f))) + " " + std::to_string(static_cast<int>(std::lround(h * 0.88f))) +
         " L " + std::to_string(static_cast<int>(std::lround(w * 0.1f))) + " " + std::to_string(static_cast<int>(std::lround(h * 0.88f))) + " Z");
    inner << "<path d=\\"" << d << "\\" " << paintAttrs << " />";
  } else {
    return CompileFallbackRectSvgMarkup(w, h, fill, stroke, style);
  }

  std::ostringstream svg;
  svg << "<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"" << w << "\\" height=\\"" << h
      << "\\" viewBox=\\"" << vb << "\\">" << inner.str() << "</svg>";
  return svg.str();
}

int CssSubParser::CountNonWhitespaceCodepoints(const std::string& text) {
  int count = 0;
  size_t pos = 0;
  while (pos < text.size()) {
    uint32_t cp = NextUtf8Codepoint(text, pos);
    if (!IsUnicodeWhitespace(cp)) ++count;
  }
  return count;
}

std::vector<KaraokeSyllable> CssSubParser::BuildSyllablesFromCounts(
    const std::string& plainText,
    const std::vector<int>& sylCounts,
    const std::vector<double>& sylTimesSec,
    int totalDurationMs) {
  std::string trimmed = TrimCopy(plainText);
  if (trimmed.empty()) return {};

  const int safeTotalMs = std::max(100, totalDurationMs);
  struct CpSlice { size_t start; size_t end; bool ws; };
  std::vector<CpSlice> cps;
  for (size_t pos = 0; pos < trimmed.size();) {
    size_t st = pos;
    uint32_t cp = NextUtf8Codepoint(trimmed, pos);
    cps.push_back({ st, pos, IsUnicodeWhitespace(cp) });
  }

  std::vector<std::string> segments;
  if (!sylCounts.empty()) {
    size_t idx = 0;
    for (int targetRaw : sylCounts) {
      int target = std::max(0, targetRaw);
      if (idx >= cps.size()) break;
      size_t segStart = cps[idx].start;
      int nonWs = 0;

      if (segments.empty()) {
        while (idx < cps.size() && cps[idx].ws) ++idx;
      }
      while (idx < cps.size() && nonWs < target) {
        if (!cps[idx].ws) ++nonWs;
        ++idx;
      }
      while (idx < cps.size() && cps[idx].ws) ++idx;

      size_t segEnd = (idx > 0 && idx <= cps.size()) ? cps[idx - 1].end : trimmed.size();
      if (segEnd > segStart) {
        segments.push_back(trimmed.substr(segStart, segEnd - segStart));
      }
    }
    if (idx < cps.size()) {
      segments.push_back(trimmed.substr(cps[idx].start));
    }
  } else if (sylTimesSec.size() > 1) {
    size_t i = 0;
    while (i < cps.size()) {
      size_t st = cps[i].start;
      while (i < cps.size() && !cps[i].ws) ++i;
      while (i < cps.size() && cps[i].ws) ++i;
      size_t en = (i > 0) ? cps[i - 1].end : trimmed.size();
      if (en > st) segments.push_back(trimmed.substr(st, en - st));
    }
  } else {
    segments.push_back(trimmed);
  }

  if (segments.empty()) segments.push_back(trimmed);

  std::vector<KaraokeSyllable> result;
  int accumMs = 0;
  for (size_t s = 0; s < segments.size(); ++s) {
    int durMs = 0;
    if (s < sylTimesSec.size() && sylTimesSec[s] > 0.0) {
      durMs = std::max(20, static_cast<int>(std::llround(sylTimesSec[s] * 1000.0)));
    } else {
      int remCount = static_cast<int>(segments.size() - s);
      int remBudget = std::max(remCount * 40, safeTotalMs - accumMs);
      durMs = std::max(40, remBudget / remCount);
    }
    KaraokeSyllable ks;
    ks.text = segments[s];
    ks.relStartMs = accumMs;
    ks.relEndMs = accumMs + durMs;
    accumMs = ks.relEndMs;
    result.push_back(std::move(ks));
  }
  return result;
}

std::vector<KaraokeSyllable> CssSubParser::BuildAutoWordSyllables(
    const std::string& plainText, int totalDurationMs) {
  std::string trimmed = TrimCopy(plainText);
  if (trimmed.empty()) return {};

  std::vector<int> counts;
  size_t pos = 0;
  while (pos < trimmed.size()) {
    int c = 0;
    while (pos < trimmed.size()) {
      size_t peek = pos;
      uint32_t cp = NextUtf8Codepoint(trimmed, peek);
      if (IsUnicodeWhitespace(cp)) break;
      pos = peek;
      ++c;
    }
    while (pos < trimmed.size()) {
      size_t peek = pos;
      uint32_t cp = NextUtf8Codepoint(trimmed, peek);
      if (!IsUnicodeWhitespace(cp)) break;
      pos = peek;
    }
    if (c > 0) counts.push_back(c);
  }
  return BuildSyllablesFromCounts(trimmed, counts, {}, totalDurationMs);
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

std::string CssSubParser::FormatSyllableCounts(const std::vector<KaraokeSyllable>& syllables) {
  std::ostringstream oss;
  for (size_t i = 0; i < syllables.size(); ++i) {
    if (i > 0) oss << " ";
    oss << std::max(1, CountNonWhitespaceCodepoints(syllables[i].text));
  }
  return oss.str();
}

std::string CssSubParser::FormatSyllableTimes(const std::vector<KaraokeSyllable>& syllables) {
  std::ostringstream oss;
  oss << std::fixed << std::setprecision(2);
  for (size_t i = 0; i < syllables.size(); ++i) {
    if (i > 0) oss << " ";
    double sec = std::max(0.02, (syllables[i].relEndMs - syllables[i].relStartMs) / 1000.0);
    oss << sec;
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

static size_t FindTagCaseInsensitive(const std::string& lower, const std::string& pat, size_t from) {
  return lower.find(pat, from);
}

static std::unordered_map<std::string, std::string> ParseAttrs(const std::string& attrStr) {
  std::unordered_map<std::string, std::string> attrs;
  size_t i = 0;
  while (i < attrStr.size()) {
    while (i < attrStr.size() && std::isspace(static_cast<unsigned char>(attrStr[i]))) ++i;
    if (i >= attrStr.size()) break;
    size_t kStart = i;
    while (i < attrStr.size() && attrStr[i] != '=' && !std::isspace(static_cast<unsigned char>(attrStr[i]))) ++i;
    std::string key = ToLowerCopy(TrimCopy(attrStr.substr(kStart, i - kStart)));
    while (i < attrStr.size() && std::isspace(static_cast<unsigned char>(attrStr[i]))) ++i;
    if (i < attrStr.size() && attrStr[i] == '=') {
      ++i;
      while (i < attrStr.size() && std::isspace(static_cast<unsigned char>(attrStr[i]))) ++i;
      std::string val;
      if (i < attrStr.size() && (attrStr[i] == '"' || attrStr[i] == '\\'')) {
        char q = attrStr[i++];
        size_t vStart = i;
        while (i < attrStr.size() && attrStr[i] != q) ++i;
        val = attrStr.substr(vStart, i - vStart);
        if (i < attrStr.size() && attrStr[i] == q) ++i;
      } else {
        size_t vStart = i;
        while (i < attrStr.size() && !std::isspace(static_cast<unsigned char>(attrStr[i]))) ++i;
        val = attrStr.substr(vStart, i - vStart);
      }
      if (!key.empty()) attrs[key] = TrimCopy(val);
    }
  }
  return attrs;
}

static std::string ResolveStyleSelectorName(
    const std::string& cls,
    const std::unordered_map<std::string, StyleRule>& styles) {
  if (styles.find(cls) != styles.end()) return cls;
  if (!cls.empty() && cls[0] != '.' && styles.find("." + cls) != styles.end()) return "." + cls;
  if (!cls.empty() && cls[0] == '.' && styles.find(cls.substr(1)) != styles.end()) return cls.substr(1);
  return "body";
}

static void ApplyCssProperty(StyleRule& rule, const std::string& k, std::string v) {
  if (k == "font-family") {
    v.erase(std::remove(v.begin(), v.end(), '\\''), v.end());
    v.erase(std::remove(v.begin(), v.end(), '"'), v.end());
    if (v == "DejaVuSans-Bold" || v == "DejaVuSans" || v == "DejaVuSerif-Bold" || v == "JetBrainsMono-Bold") {
      rule.fontFamily = v;
    } else if (!v.empty()) {
      rule.fontFamily = "DejaVuSans-Bold";
    }
  } else if (k == "font-size") {
    rule.fontSize = std::clamp(ParseFloatSafe(v, rule.fontSize), 16.0f, 180.0f);
  } else if (k == "letter-spacing") {
    rule.letterSpacing = std::clamp(ParseFloatSafe(v, rule.letterSpacing), -10.0f, 40.0f);
  } else if (k == "color") {
    rule.color = CssSubParser::SanitizeCssColor(v, rule.color, false);
  } else if (k == "karaoke-color") {
    rule.karaokeColor = CssSubParser::SanitizeCssColor(v, rule.karaokeColor, false);
  } else if (k == "outline-color") {
    rule.outlineColor = CssSubParser::SanitizeCssColor(v, rule.outlineColor, false);
  } else if (k == "outline-width") {
    rule.outlineWidth = std::clamp(ParseFloatSafe(v, rule.outlineWidth), 0.0f, 10.0f);
  } else if (k == "shadow-offset") {
    std::istringstream ss(v);
    std::string p1, p2;
    if (ss >> p1 >> p2) {
      rule.shadowOffsetX = std::clamp(ParseFloatSafe(p1, rule.shadowOffsetX), -32.0f, 32.0f);
      rule.shadowOffsetY = std::clamp(ParseFloatSafe(p2, rule.shadowOffsetY), -32.0f, 32.0f);
    }
  } else if (k == "shadow-color") {
    rule.shadowColor = CssSubParser::SanitizeCssColor(v, rule.shadowColor, false);
  } else if (k == "effect") {
    std::string cleanEff = ToLowerCopy(StripOuterQuotes(v));
    if (cleanEff == "wipe-glow" || cleanEff == "kinetic-wave" || cleanEff == "elastic-pop" ||
        cleanEff == "chromatic-split" || cleanEff == "bauhaus-slide" ||
        cleanEff == "tilt-crawl" || cleanEff == "flip-3d" || cleanEff == "carousel-3d" ||
        cleanEff == "svg-rotate" || cleanEff == "svg-swing") {
      rule.effect = cleanEff;
    } else {
      rule.effect = "wipe-glow";
    }
  } else if (k == "effect-intensity") {
    rule.effectIntensity = std::clamp(ParseFloatSafe(v, rule.effectIntensity), 0.0f, 3.0f);
  } else if (k == "effect-speed") {
    rule.effectSpeed = std::clamp(ParseFloatSafe(v, rule.effectSpeed), 0.1f, 4.0f);
  } else if (k == "transform") {
    std::string lower = ToLowerCopy(TrimCopy(v));
    if (lower == "none") {
      rule.hasTransform3d = false;
      rule.perspectivePx = 0.0f;
      rule.rotateXDeg = 0.0f;
      rule.rotateYDeg = 0.0f;
      rule.rotateZDeg = 0.0f;
      rule.translateXPx = 0.0f;
      rule.translateYPx = 0.0f;
      rule.translateZPx = 0.0f;
      rule.scaleX = 1.0f;
      rule.scaleY = 1.0f;
    } else {
      auto parseAngle = [](const std::string& raw) -> float {
        std::string s = ToLowerCopy(TrimCopy(raw));
        float val = ParseFloatSafe(s, 0.0f);
        if (s.find("turn") != std::string::npos) return val * 360.0f;
        if (s.find("rad") != std::string::npos) return val * 57.2957795f;
        return val;
      };
      auto parseLen = [](const std::string& raw, float vw, float vh, float fontPx) -> float {
        std::string s = ToLowerCopy(TrimCopy(raw));
        float val = ParseFloatSafe(s, 0.0f);
        if (s.find("vw") != std::string::npos) return (val / 100.0f) * vw;
        if (s.find("vh") != std::string::npos) return (val / 100.0f) * vh;
        if (s.find("em") != std::string::npos) return val * fontPx;
        return val;
      };
      size_t pos = 0;
      while (pos < lower.size()) {
        size_t lp = lower.find('(', pos);
        if (lp == std::string::npos) break;
        size_t rp = lower.find(')', lp + 1);
        if (rp == std::string::npos) break;
        std::string fn = TrimCopy(lower.substr(pos, lp - pos));
        size_t ws = fn.find_last_of(" \\t");
        if (ws != std::string::npos) fn = fn.substr(ws + 1);
        std::string argsStr = lower.substr(lp + 1, rp - lp - 1);
        std::vector<std::string> args;
        std::stringstream ass(argsStr);
        std::string part;
        while (std::getline(ass, part, ',')) args.push_back(TrimCopy(part));
        if (fn == "perspective" && !args.empty()) {
          rule.perspectivePx = std::max(0.0f, parseLen(args[0], 1920.0f, 1080.0f, rule.fontSize));
          rule.hasTransform3d = true;
        } else if (fn == "rotatex" && !args.empty()) {
          rule.rotateXDeg = parseAngle(args[0]);
          rule.hasTransform3d = true;
        } else if (fn == "rotatey" && !args.empty()) {
          rule.rotateYDeg = parseAngle(args[0]);
          rule.hasTransform3d = true;
        } else if ((fn == "rotatez" || fn == "rotate") && !args.empty()) {
          rule.rotateZDeg = parseAngle(args[0]);
          rule.hasTransform3d = true;
        } else if (fn == "translatex" && !args.empty()) {
          rule.translateXPx = parseLen(args[0], 1920.0f, 1080.0f, rule.fontSize);
          rule.hasTransform3d = true;
        } else if (fn == "translatey" && !args.empty()) {
          rule.translateYPx = parseLen(args[0], 1920.0f, 1080.0f, rule.fontSize);
          rule.hasTransform3d = true;
        } else if (fn == "translatez" && !args.empty()) {
          rule.translateZPx = parseLen(args[0], 1920.0f, 1080.0f, rule.fontSize);
          rule.hasTransform3d = true;
        } else if (fn == "translate3d" && args.size() >= 3) {
          rule.translateXPx = parseLen(args[0], 1920.0f, 1080.0f, rule.fontSize);
          rule.translateYPx = parseLen(args[1], 1920.0f, 1080.0f, rule.fontSize);
          rule.translateZPx = parseLen(args[2], 1920.0f, 1080.0f, rule.fontSize);
          rule.hasTransform3d = true;
        } else if (fn == "scale" && !args.empty()) {
          rule.scaleX = ParseFloatSafe(args[0], 1.0f);
          rule.scaleY = args.size() >= 2 ? ParseFloatSafe(args[1], rule.scaleX) : rule.scaleX;
          rule.hasTransform3d = true;
        } else if (fn == "scalex" && !args.empty()) {
          rule.scaleX = ParseFloatSafe(args[0], 1.0f);
          rule.hasTransform3d = true;
        } else if (fn == "scaley" && !args.empty()) {
          rule.scaleY = ParseFloatSafe(args[0], 1.0f);
          rule.hasTransform3d = true;
        }
        pos = rp + 1;
      }
    }
  } else if (k == "transform-origin") {
    std::string lower = ToLowerCopy(TrimCopy(v));
    std::istringstream ss(lower);
    std::string tok;
    std::vector<std::string> toks;
    while (ss >> tok) toks.push_back(tok);
    if (!toks.empty()) {
      auto parseOrig = [](const std::string& t, float fallback) -> float {
        if (t == "left" || t == "top") return 0.0f;
        if (t == "center") return 0.5f;
        if (t == "right" || t == "bottom") return 1.0f;
        if (!t.empty() && t.back() == '%') return std::clamp(ParseFloatSafe(t, fallback * 100.0f) / 100.0f, -1.0f, 2.0f);
        return fallback;
      };
      rule.transformOriginX = parseOrig(toks[0], 0.5f);
      rule.transformOriginY = toks.size() >= 2 ? parseOrig(toks[1], 0.5f) : 0.5f;
      rule.hasTransformOrigin = true;
    }
  } else if (k == "align") {
    if (v == "left" || v == "center" || v == "right") rule.align = v;
  } else if (k == "bottom-margin") {
    rule.bottomMargin = std::clamp(ParseFloatSafe(v, rule.bottomMargin), 20.0f, 800.0f);
  } else if (k == "layer" || k == "z-index") {
    if (auto n = ParseOptionalFloat(v)) rule.layer = std::clamp(*n, -1000.0f, 1000.0f);
  } else if (k == "left" || k == "pos-x") {
    if (auto pos = ParseNormalizedScreenPos(v, 1920.0f)) rule.x = *pos;
  } else if (k == "top" || k == "pos-y") {
    if (auto pos = ParseNormalizedScreenPos(v, 1080.0f)) rule.y = *pos;
  } else if (k == "shape" || k == "svg-shape") {
    std::string clean = ToLowerCopy(StripOuterQuotes(v));
    if (clean == "none" || clean == "rect" || clean == "circle" ||
        clean == "ellipse" || clean == "polygon" || clean == "path") {
      rule.svgShape = clean;
    } else if (!clean.empty()) {
      rule.svgShape = "rect";
    }
  } else if (k == "view-box" || k == "viewbox") {
    rule.svgViewBox = StripOuterQuotes(v);
  } else if (k == "width") {
    if (auto n = ParseOptionalFloat(v)) rule.svgWidth = std::clamp(*n, 16.0f, 1920.0f);
  } else if (k == "height") {
    if (auto n = ParseOptionalFloat(v)) rule.svgHeight = std::clamp(*n, 16.0f, 1080.0f);
  } else if (k == "shape-x") {
    if (auto n = ParseOptionalFloat(v)) rule.svgX = *n;
  } else if (k == "shape-y") {
    if (auto n = ParseOptionalFloat(v)) rule.svgY = *n;
  } else if (k == "x") {
    if (auto n = ParseOptionalFloat(v)) {
      if (v.find('%') != std::string::npos || (*n >= 0.0f && *n <= 1.0f)) {
        if (auto pos = ParseNormalizedScreenPos(v, 1920.0f)) rule.x = *pos;
      } else {
        rule.svgX = *n;
      }
    }
  } else if (k == "y") {
    if (auto n = ParseOptionalFloat(v)) {
      if (v.find('%') != std::string::npos || (*n >= 0.0f && *n <= 1.0f)) {
        if (auto pos = ParseNormalizedScreenPos(v, 1080.0f)) rule.y = *pos;
      } else {
        rule.svgY = *n;
      }
    }
  } else if (k == "cx") {
    if (auto n = ParseOptionalFloat(v)) rule.svgCx = *n;
  } else if (k == "cy") {
    if (auto n = ParseOptionalFloat(v)) rule.svgCy = *n;
  } else if (k == "r") {
    if (auto n = ParseOptionalFloat(v)) rule.svgR = std::max(1.0f, *n);
  } else if (k == "rx") {
    if (auto n = ParseOptionalFloat(v)) rule.svgRx = std::max(0.0f, *n);
  } else if (k == "ry") {
    if (auto n = ParseOptionalFloat(v)) rule.svgRy = std::max(0.0f, *n);
  } else if (k == "points") {
    rule.svgPoints = StripOuterQuotes(v);
  } else if (k == "d" || k == "path") {
    rule.svgPath = StripOuterQuotes(v);
  } else if (k == "fill") {
    rule.svgFill = CssSubParser::SanitizeCssColor(v, "#D9381E", true);
  } else if (k == "fill-opacity") {
    if (auto n = ParseOptionalFloat(v)) rule.svgFillOpacity = std::clamp(*n, 0.0f, 1.0f);
  } else if (k == "stroke") {
    rule.svgStroke = CssSubParser::SanitizeCssColor(v, "none", true);
  } else if (k == "stroke-width") {
    if (auto n = ParseOptionalFloat(v)) rule.svgStrokeWidth = std::clamp(*n, 0.0f, 64.0f);
  } else if (k == "stroke-opacity") {
    if (auto n = ParseOptionalFloat(v)) rule.svgStrokeOpacity = std::clamp(*n, 0.0f, 1.0f);
  } else if (k == "opacity") {
    if (auto n = ParseOptionalFloat(v)) rule.svgOpacity = std::clamp(*n, 0.0f, 1.0f);
  } else if (k == "scale") {
    if (auto n = ParseOptionalFloat(v)) rule.svgScale = std::clamp(*n, 0.1f, 6.0f);
  }
}

CssSubDocument CssSubParser::Parse(const std::string& source) {
  CssSubDocument doc;
  doc.styles["body"] = StyleRule{};
  doc.styleOrder.push_back("body");

  // Always decode as UTF-8: strip optional BOM and ignore <meta>/<doctype> header variations.
  std::string cleaned = StripComments(StripUtf8Bom(source));
  std::string lower = ToLowerCopy(cleaned);

  struct RawCssBlock {
    std::string selector;
    std::vector<std::pair<std::string, std::string>> props;
  };
  std::vector<RawCssBlock> rawStyles;

  // 1. Extract all <styles>...</styles> blocks
  size_t sPos = 0;
  while ((sPos = FindTagCaseInsensitive(lower, "<styles>", sPos)) != std::string::npos) {
    size_t contentStart = sPos + 8;
    size_t closePos = FindTagCaseInsensitive(lower, "</styles>", contentStart);
    size_t contentEnd = (closePos != std::string::npos) ? closePos : cleaned.size();
    std::string cssBody = cleaned.substr(contentStart, contentEnd - contentStart);

    size_t p = 0;
    while (p < cssBody.size()) {
      size_t openB = cssBody.find('{', p);
      if (openB == std::string::npos) break;
      std::string sel = TrimCopy(cssBody.substr(p, openB - p));
      size_t closeB = cssBody.find('}', openB + 1);
      if (closeB == std::string::npos) break;
      std::string decls = cssBody.substr(openB + 1, closeB - (openB + 1));

      RawCssBlock blk;
      blk.selector = sel;
      std::istringstream dStream(decls);
      std::string line;
      while (std::getline(dStream, line)) {
        std::istringstream stmtStream(line);
        std::string stmt;
        while (std::getline(stmtStream, stmt, ';')) {
          std::string t = TrimCopy(stmt);
          if (t.empty()) continue;
          auto col = t.find(':');
          if (col == std::string::npos) continue;
          std::string k = ToLowerCopy(TrimCopy(t.substr(0, col)));
          std::string v = TrimCopy(t.substr(col + 1));
          blk.props.emplace_back(k, v);
        }
      }
      if (!blk.selector.empty()) rawStyles.push_back(std::move(blk));
      p = closeB + 1;
    }

    sPos = (closePos != std::string::npos) ? (closePos + 9) : cleaned.size();
  }

  // Resolve body first, then class rules inheriting from body
  for (const auto& blk : rawStyles) {
    if (blk.selector == "body") {
      StyleRule bodyRule{};
      for (const auto& kv : blk.props) ApplyCssProperty(bodyRule, kv.first, kv.second);
      doc.styles["body"] = bodyRule;
    }
  }
  for (const auto& blk : rawStyles) {
    if (blk.selector == "body") continue;
    StyleRule rule = (doc.styles.find(blk.selector) != doc.styles.end())
      ? doc.styles[blk.selector]
      : doc.styles["body"];
    rule.selector = blk.selector;
    for (const auto& kv : blk.props) ApplyCssProperty(rule, kv.first, kv.second);
    if (doc.styles.find(blk.selector) == doc.styles.end()) {
      doc.styleOrder.push_back(blk.selector);
    }
    doc.styles[blk.selector] = rule;
  }

  // 2. Extract <body>...</body> and parse explicit <span>...</span> and <svg>...</svg> cues
  size_t bOpen = FindTagCaseInsensitive(lower, "<body>", 0);
  if (bOpen == std::string::npos) return doc;
  size_t bStart = bOpen + 6;
  size_t bClose = FindTagCaseInsensitive(lower, "</body>", bStart);
  size_t bEnd = (bClose != std::string::npos) ? bClose : cleaned.size();

  std::string bodyStr = cleaned.substr(bStart, bEnd - bStart);
  std::string bodyLower = lower.substr(bStart, bEnd - bStart);

  size_t cur = 0;
  while (cur < bodyStr.size()) {
    size_t spOpen = bodyLower.find("<span", cur);
    size_t svgOpen = bodyLower.find("<svg", cur);
    if (spOpen == std::string::npos && svgOpen == std::string::npos) break;

    const bool isSvg = (svgOpen != std::string::npos) && (spOpen == std::string::npos || svgOpen < spOpen);
    size_t tagOpen = isSvg ? svgOpen : spOpen;
    size_t tagNameLen = isSvg ? 4 : 5;
    size_t tagGt = bodyStr.find('>', tagOpen);
    if (tagGt == std::string::npos) break;

    std::string attrStr = bodyStr.substr(tagOpen + tagNameLen, tagGt - (tagOpen + tagNameLen));
    auto attrs = ParseAttrs(attrStr);

    size_t innerStart = tagGt + 1;
    std::string closeTag = isSvg ? "</svg>" : "</span>";
    size_t elClose = bodyLower.find(closeTag, innerStart);
    if (elClose == std::string::npos) break;

    std::string inner = bodyStr.substr(innerStart, elClose - innerStart);
    cur = elClose + closeTag.size();

    if (isSvg) {
      int startMs = 0;
      int endMs = 2500;
      std::optional<float> layerOverride;
      if (attrs.count("layer")) {
        layerOverride = ParseOptionalFloat(attrs["layer"]);
      } else if (attrs.count("z-index")) {
        layerOverride = ParseOptionalFloat(attrs["z-index"]);
      }

      std::istringstream is(inner);
      std::string ln;
      while (std::getline(is, ln)) {
        std::string t = TrimCopy(ln);
        if (t.empty()) continue;
        size_t eq = t.find('=');
        if (eq == std::string::npos) continue;
        std::string key = ToLowerCopy(TrimCopy(t.substr(0, eq)));
        std::string val = TrimCopy(t.substr(eq + 1));
        if (key == "time") {
          size_t arrow = val.find("->");
          if (arrow != std::string::npos) {
            startMs = ParseTsMs(val.substr(0, arrow));
            endMs = std::max(startMs + 100, ParseTsMs(val.substr(arrow + 2)));
          } else {
            size_t comma = val.find(',');
            if (comma != std::string::npos) {
              startMs = ParseTsMs(val.substr(0, comma));
              int durMs = std::max(100, ParseTsMs(val.substr(comma + 1)));
              endMs = startMs + durMs;
            }
          }
        } else if (key == "layer" || key == "z-index") {
          if (auto n = ParseOptionalFloat(val)) layerOverride = *n;
        }
      }

      SvgCue svgCue;
      if (attrs.count("id") && !attrs["id"].empty()) {
        svgCue.id = attrs["id"];
      } else {
        std::ostringstream idOss;
        idOss << "svg#" << std::setw(3) << std::setfill('0') << (doc.svgCues.size() + 1);
        svgCue.id = idOss.str();
      }
      std::string cls = attrs.count("class") ? attrs["class"] : "body";
      svgCue.selector = ResolveStyleSelectorName(cls, doc.styles);
      svgCue.startMs = startMs;
      svgCue.endMs = endMs;
      svgCue.layer = layerOverride;
      doc.svgCues.push_back(std::move(svgCue));
      continue;
    }

    std::istringstream is(inner);
    std::string ln;
    std::string dialogText;
    int startMs = 0;
    int endMs = 2500;
    std::vector<int> sylCounts;
    std::vector<double> sylTimes;

    while (std::getline(is, ln)) {
      std::string t = TrimCopy(ln);
      if (t.empty()) continue;

      size_t eq = t.find('=');
      bool handledProp = false;
      if (eq != std::string::npos) {
        std::string rawKey = TrimCopy(t.substr(0, eq));
        std::string val = TrimCopy(t.substr(eq + 1));
        CuePropKind kind = ClassifyCuePropertyKey(rawKey);
        if (kind == CuePropKind::Time) {
          handledProp = true;
          size_t arrow = val.find("->");
          if (arrow != std::string::npos) {
            startMs = ParseTsMs(val.substr(0, arrow));
            endMs = std::max(startMs + 100, ParseTsMs(val.substr(arrow + 2)));
          } else {
            size_t comma = val.find(',');
            if (comma != std::string::npos) {
              startMs = ParseTsMs(val.substr(0, comma));
              int durMs = std::max(100, ParseTsMs(val.substr(comma + 1)));
              endMs = startMs + durMs;
            }
          }
        } else if (kind == CuePropKind::Syllable) {
          handledProp = true;
          std::istringstream ns(val);
          std::string tok;
          while (ns >> tok) {
            int n = 0;
            if (ParseStrictPositiveInt(tok, n)) sylCounts.push_back(n);
          }
        } else if (kind == CuePropKind::SyllableTime) {
          handledProp = true;
          std::istringstream ds(val);
          std::string tok;
          while (ds >> tok) {
            double d = 0.0;
            if (ParseStrictDouble(tok, d) && d > 0.0) sylTimes.push_back(d);
          }
        }
      }

      if (!handledProp) {
        if (!dialogText.empty()) dialogText += " ";
        dialogText += t;
      }
    }

    SubtitleCue cue;
    if (attrs.count("id") && !attrs["id"].empty()) {
      cue.id = attrs["id"];
    } else {
      std::ostringstream idOss;
      idOss << "cue#" << std::setw(3) << std::setfill('0') << (doc.cues.size() + 1);
      cue.id = idOss.str();
    }

    std::string cls = attrs.count("class") ? attrs["class"] : "body";
    cue.selector = ResolveStyleSelectorName(cls, doc.styles);
    cue.startMs = startMs;
    cue.endMs = endMs;
    cue.rawText = TrimCopy(dialogText);
    cue.syllables = BuildSyllablesFromCounts(cue.rawText, sylCounts, sylTimes, endMs - startMs);
    doc.cues.push_back(std::move(cue));
  }

  return doc;
}

bool CssSubParser::SaveToFile(const std::string& path, const CssSubDocument& doc) {
  std::ofstream out(path);
  if (!out) return false;

  out << "/* csSub HTML-like Subtitle & Karaoke Format (.cssub) */\\n"
      << "<doctype csSub>\\n"
      << "<meta charset=utf-8>\\n\\n"
      << "<body>\\n";

  struct TimelineItem {
    bool isSvg = false;
    int startMs = 0;
    size_t idx = 0;
  };
  std::vector<TimelineItem> items;
  items.reserve(doc.cues.size() + doc.svgCues.size());
  for (size_t i = 0; i < doc.cues.size(); ++i) items.push_back({ false, doc.cues[i].startMs, i });
  for (size_t i = 0; i < doc.svgCues.size(); ++i) items.push_back({ true, doc.svgCues[i].startMs, i });
  std::stable_sort(items.begin(), items.end(), [](const TimelineItem& a, const TimelineItem& b) {
    return a.startMs < b.startMs;
  });

  for (const auto& item : items) {
    if (!item.isSvg) {
      const auto& cue = doc.cues[item.idx];
      std::string cls = (!cue.selector.empty() && cue.selector[0] == '.')
        ? cue.selector.substr(1)
        : (cue.selector.empty() ? "body" : cue.selector);
      std::string textBody;
      if (!cue.syllables.empty()) {
        for (const auto& s : cue.syllables) textBody += s.text;
      } else {
        textBody = cue.rawText;
      }
      double durSec = std::max(0.1, (cue.endMs - cue.startMs) / 1000.0);

      out << "  <span id=\\"" << cue.id << "\\" class=\\"" << cls << "\\">" << textBody << "\\n";
      out << "    time = " << FormatTimestampMs(cue.startMs) << ", "
          << std::fixed << std::setprecision(3) << durSec << "\\n";
      if (cue.syllables.size() > 1 ||
          (cue.syllables.size() == 1 &&
           cue.syllables[0].relEndMs - cue.syllables[0].relStartMs < cue.endMs - cue.startMs - 50)) {
        out << "    syllable = " << FormatSyllableCounts(cue.syllables) << "\\n";
        out << "    syllabletime = " << FormatSyllableTimes(cue.syllables) << "\\n";
      }
      out << "  </span>\\n\\n";
    } else {
      const auto& svg = doc.svgCues[item.idx];
      std::string cls = (!svg.selector.empty() && svg.selector[0] == '.')
        ? svg.selector.substr(1)
        : (svg.selector.empty() ? "body" : svg.selector);
      double durSec = std::max(0.1, (svg.endMs - svg.startMs) / 1000.0);

      out << "  <svg id=\\"" << svg.id << "\\" class=\\"" << cls << "\\">\\n";
      out << "    time = " << FormatTimestampMs(svg.startMs) << ", "
          << std::fixed << std::setprecision(3) << durSec << "\\n";
      if (svg.layer.has_value()) {
        out << "    layer = " << *svg.layer << "\\n";
      }
      out << "  </svg>\\n\\n";
    }
  }

  out << "</body>\\n\\n<styles>\\n";

  const auto bodyIt = doc.styles.find("body");
  const StyleRule body = (bodyIt != doc.styles.end()) ? bodyIt->second : StyleRule{};

  std::vector<std::string> keys = doc.styleOrder;
  if (std::find(keys.begin(), keys.end(), "body") == keys.end()) {
    keys.insert(keys.begin(), "body");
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
    const bool isBody = (sel == "body");
    const bool isSvgStyle = (!r.svgShape.empty() && r.svgShape != "none");
    out << sel << " {\\n";
    if (isBody || (!isSvgStyle && r.fontFamily != body.fontFamily)) out << "  font-family: " << r.fontFamily << ";\\n";
    if (isBody || (!isSvgStyle && r.fontSize != body.fontSize)) out << "  font-size: " << r.fontSize << "px;\\n";
    if (isBody || (!isSvgStyle && r.letterSpacing != body.letterSpacing)) out << "  letter-spacing: " << r.letterSpacing << "px;\\n";
    if (isBody || (!isSvgStyle && r.color != body.color)) out << "  color: " << r.color << ";\\n";
    if (isBody || (!isSvgStyle && r.karaokeColor != body.karaokeColor)) out << "  karaoke-color: " << r.karaokeColor << ";\\n";
    if (isBody || (!isSvgStyle && r.outlineColor != body.outlineColor)) out << "  outline-color: " << r.outlineColor << ";\\n";
    if (isBody || (!isSvgStyle && r.outlineWidth != body.outlineWidth)) out << "  outline-width: " << r.outlineWidth << ";\\n";
    if (isBody || (!isSvgStyle && (r.shadowOffsetX != body.shadowOffsetX || r.shadowOffsetY != body.shadowOffsetY))) {
      out << "  shadow-offset: " << r.shadowOffsetX << "px " << r.shadowOffsetY << "px;\\n";
    }
    if (isBody || (!isSvgStyle && r.shadowColor != body.shadowColor)) out << "  shadow-color: " << r.shadowColor << ";\\n";

    if (isSvgStyle) {
      out << "  shape: " << r.svgShape << ";\\n";
      if (!r.svgViewBox.empty()) out << "  view-box: " << r.svgViewBox << ";\\n";
      if (r.svgWidth.has_value()) out << "  width: " << *r.svgWidth << "px;\\n";
      if (r.svgHeight.has_value()) out << "  height: " << *r.svgHeight << "px;\\n";
      if (r.svgX.has_value()) out << "  shape-x: " << *r.svgX << ";\\n";
      if (r.svgY.has_value()) out << "  shape-y: " << *r.svgY << ";\\n";
      if (r.svgCx.has_value()) out << "  cx: " << *r.svgCx << ";\\n";
      if (r.svgCy.has_value()) out << "  cy: " << *r.svgCy << ";\\n";
      if (r.svgR.has_value()) out << "  r: " << *r.svgR << ";\\n";
      if (r.svgRx.has_value()) out << "  rx: " << *r.svgRx << ";\\n";
      if (r.svgRy.has_value()) out << "  ry: " << *r.svgRy << ";\\n";
      if (!r.svgPoints.empty()) out << "  points: " << r.svgPoints << ";\\n";
      if (!r.svgPath.empty()) out << "  d: " << r.svgPath << ";\\n";
      if (!r.svgFill.empty()) out << "  fill: " << r.svgFill << ";\\n";
      if (r.svgFillOpacity.has_value()) out << "  fill-opacity: " << *r.svgFillOpacity << ";\\n";
      if (!r.svgStroke.empty()) out << "  stroke: " << r.svgStroke << ";\\n";
      if (r.svgStrokeWidth.has_value()) out << "  stroke-width: " << *r.svgStrokeWidth << ";\\n";
      if (r.svgStrokeOpacity.has_value()) out << "  stroke-opacity: " << *r.svgStrokeOpacity << ";\\n";
      if (r.svgOpacity.has_value()) out << "  opacity: " << *r.svgOpacity << ";\\n";
      if (r.svgScale.has_value()) out << "  scale: " << *r.svgScale << ";\\n";
      if (r.x.has_value()) out << "  left: " << static_cast<int>(std::lround(*r.x * 100.0f)) << "%;\\n";
      if (r.y.has_value()) out << "  top: " << static_cast<int>(std::lround(*r.y * 100.0f)) << "%;\\n";
    }

    if (r.layer.has_value()) out << "  layer: " << *r.layer << ";\\n";

    if (r.hasTransform3d) {
      out << "  transform:";
      if (r.perspectivePx > 0.0f) out << " perspective(" << r.perspectivePx << "px)";
      if (r.translateXPx != 0.0f || r.translateYPx != 0.0f || r.translateZPx != 0.0f) {
        out << " translate3d(" << r.translateXPx << "px, " << r.translateYPx << "px, " << r.translateZPx << "px)";
      }
      if (r.rotateXDeg != 0.0f) out << " rotateX(" << r.rotateXDeg << "deg)";
      if (r.rotateYDeg != 0.0f) out << " rotateY(" << r.rotateYDeg << "deg)";
      if (r.rotateZDeg != 0.0f) out << " rotateZ(" << r.rotateZDeg << "deg)";
      if (r.scaleX != 1.0f || r.scaleY != 1.0f) out << " scale(" << r.scaleX << ", " << r.scaleY << ")";
      out << ";\\n";
    }
    if (r.hasTransformOrigin) {
      out << "  transform-origin: " << (r.transformOriginX * 100.0f) << "% " << (r.transformOriginY * 100.0f) << "%;\\n";
    }
    if (isBody || r.effect != body.effect) out << "  effect: " << r.effect << ";\\n";
    if (isBody || r.effectIntensity != body.effectIntensity) out << "  effect-intensity: " << r.effectIntensity << ";\\n";
    if (isBody || r.effectSpeed != body.effectSpeed) out << "  effect-speed: " << r.effectSpeed << ";\\n";
    if (isBody || (!isSvgStyle && r.align != body.align)) out << "  align: " << r.align << ";\\n";
    if (isBody || (!isSvgStyle && r.bottomMargin != body.bottomMargin)) out << "  bottom-margin: " << r.bottomMargin << "px;\\n";
    out << "}\\n\\n";
  }

  out << "</styles>\\n";
  return true;
}
`,
    },
    {
      path: '01-core-glsl-renderer/src/render/ShaderProgram.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'Host-agnostic OpenGL ES 3.0 shader compiler, linker, and hot-reload helper.',
      content: `#pragma once
#include "render/GlLoader.hpp"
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
      path: '01-core-glsl-renderer/src/render/ShaderProgram.cpp',
      module: 'core',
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
      path: '01-core-glsl-renderer/src/render/SubtitleRenderer.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'Instanced OpenGL ES 3.0 3-pass subtitle, ThorVG overlay, and composite-mode renderer.',
      content: `#pragma once
#include <cstdint>
#include <string>
#include <unordered_map>
#include "audio/AudioAnalyzer.hpp"
#include "parser/CssSubParser.hpp"
#include "render/ShaderProgram.hpp"
#include "text/TextPipeline.hpp"
#include "vector/VectorOverlay.hpp"

struct ShaderUniformParams {
  float glowRadius = 1.0f;
  float outlineSoftness = 1.0f;
  float chromaOffset = 1.0f;
  float waveAmp = 1.0f;
};

struct CachedSvgCueTexture {
  GLuint tex = 0;
  int width = 0;
  int height = 0;
  std::string xml;
};

class SubtitleRenderer {
public:
  bool Init(const std::string& bVert, const std::string& bFrag,
            const std::string& oVert, const std::string& oFrag,
            const std::string& gVert, const std::string& gFrag);
  bool ReloadShaders();
  void SetDebugTestBackdrop(bool enabled) { debugTestBackdrop_ = enabled; }
  bool DebugTestBackdrop() const { return debugTestBackdrop_; }
  void SetCompositeOverExisting(bool enabled) { compositeOverExisting_ = enabled; }
  bool CompositeOverExisting() const { return compositeOverExisting_; }
  void RenderTestBackdrop(int width, int height, double timeMs, int pattern,
                          const AudioBands& audioBands = AudioBands{});
  void RenderFrame(int width, int height, double timeMs, int pattern,
                   const CssSubDocument& doc, TextPipeline& pipeline,
                   const ShaderUniformParams& uniforms,
                   const AudioBands& audioBands = AudioBands{},
                   VectorOverlay* overlay = nullptr);
  void Shutdown();

private:
  static constexpr size_t kMaxInstances = 2048;

  bool debugTestBackdrop_ = true;
  bool compositeOverExisting_ = false;
  ShaderProgram backdropProg_;
  ShaderProgram overlayProg_;
  ShaderProgram glyphProg_;
  std::string bVert_, bFrag_, oVert_, oFrag_, gVert_, gFrag_;
  GLuint emptyVao_ = 0;
  GLuint svgQuadVao_ = 0;
  GLuint glyphVao_ = 0;
  GLuint quadVbo_ = 0;
  GLuint instanceVbo_ = 0;
  GLuint atlasTex_ = 0;
  uint64_t uploadedAtlasVersion_ = 0;
  std::unordered_map<std::string, CachedSvgCueTexture> svgCueTextures_;
};
`,
    },
    {
      path: '01-core-glsl-renderer/src/render/SubtitleRenderer.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Executes OpenGL ES 3.0 rendering with 18-float 3D vertex stride parity (a_skew, a_rot3d), u_cueTransform matrix, composite mode, and SDF karaoke text.',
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
  float rotX = 0.0f;
  float rotY = 0.0f;
  float tz = 0.0f;
};

struct Transform3DState {
  float perspectivePx = 0.0f;
  float rotateXDeg = 0.0f;
  float rotateYDeg = 0.0f;
  float rotateZDeg = 0.0f;
  float translateXPx = 0.0f;
  float translateYPx = 0.0f;
  float translateZPx = 0.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
};

std::array<float, 16> BuildCueTransformMatrix(
    int width,
    int height,
    float originPxX,
    float originPxY,
    const Transform3DState& st,
    float resScale) {
  const float W = std::max(1.0f, static_cast<float>(width));
  const float H = std::max(1.0f, static_cast<float>(height));
  constexpr float kDegToRad = kPi / 180.0f;
  const float rx = st.rotateXDeg * kDegToRad;
  const float ry = st.rotateYDeg * kDegToRad;
  const float rz = st.rotateZDeg * kDegToRad;
  const float tx = st.translateXPx * resScale;
  const float ty = st.translateYPx * resScale;
  const float tz = st.translateZPx * resScale;
  const float rawP = st.perspectivePx * resScale;
  const float invD = (rawP > 1.0f) ? (1.0f / rawP) : 0.0f;

  const float cx = std::cos(rx), sxr = std::sin(rx);
  const float cy = std::cos(ry), syr = std::sin(ry);
  const float cz = std::cos(rz), szr = std::sin(rz);

  const float r00 = cz * cy;
  const float r01 = cz * syr * sxr - szr * cx;
  const float r02 = cz * syr * cx + szr * sxr;
  const float r10 = szr * cy;
  const float r11 = szr * syr * sxr + cz * cx;
  const float r12 = szr * syr * cx - cz * sxr;
  const float r20 = -syr;
  const float r21 = cy * sxr;
  const float r22 = cy * cx;

  const float a00 = r00 * st.scaleX, a01 = r01 * st.scaleY, a02 = r02;
  const float a10 = r10 * st.scaleX, a11 = r11 * st.scaleY, a12 = r12;
  const float a20 = r20 * st.scaleX, a21 = r21 * st.scaleY, a22 = r22;

  const float bx = tx - (a00 * originPxX + a01 * originPxY);
  const float by = ty - (a10 * originPxX + a11 * originPxY);
  const float bz = tz - (a20 * originPxX + a21 * originPxY);

  const float ndcScaleX = 2.0f / W;
  const float ndcScaleY = -2.0f / H;
  const float ndcOx = ndcScaleX * originPxX - 1.0f;
  const float ndcOy = ndcScaleY * originPxY + 1.0f;

  const float w0 = -invD * a20;
  const float w1 = -invD * a21;
  const float w2 = -invD * a22;
  const float w3 = 1.0f - invD * bz;

  const float m00 = ndcOx * w0 + ndcScaleX * a00;
  const float m01 = ndcOx * w1 + ndcScaleX * a01;
  const float m02 = ndcOx * w2 + ndcScaleX * a02;
  const float m03 = ndcOx * w3 + ndcScaleX * bx;

  const float m10 = ndcOy * w0 + ndcScaleY * a10;
  const float m11 = ndcOy * w1 + ndcScaleY * a11;
  const float m12 = ndcOy * w2 + ndcScaleY * a12;
  const float m13 = ndcOy * w3 + ndcScaleY * by;

  const float zScale = -invD * 0.25f;
  const float m20 = zScale * a20;
  const float m21 = zScale * a21;
  const float m22 = zScale * a22;
  const float m23 = zScale * bz;

  return {
    m00, m10, m20, w0,
    m01, m11, m21, w1,
    m02, m12, m22, w2,
    m03, m13, m23, w3
  };
}

struct SvgEffectState {
  float rotationRad = 0.0f;
  float alpha = 1.0f;
};

float Smoothstep01(float x) {
  float t = std::clamp(x, 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

SvgEffectState EvaluateSvgEffect(
    double timeMs,
    int startMs,
    int endMs,
    const std::string& effect,
    float intensity,
    float speed) {
  float tSec = static_cast<float>(timeMs / 1000.0);
  float sSec = static_cast<float>(startMs) / 1000.0f;
  float eSec = static_cast<float>(endMs) / 1000.0f;
  float durSec = std::max(0.1f, eSec - sSec);
  float prog = std::clamp((tSec - sSec) / durSec, 0.0f, 1.0f);

  float fadeIn = std::clamp((tSec - sSec) / 0.14f, 0.0f, 1.0f);
  float fadeOut = std::clamp((eSec - tSec) / 0.14f, 0.0f, 1.0f);

  SvgEffectState out{};
  out.alpha = fadeIn * fadeOut;
  if (effect == "svg-rotate") {
    out.rotationRad = prog * kPi * 2.0f * intensity * speed;
  } else if (effect == "svg-swing") {
    out.rotationRad = std::sin(tSec * 3.4f * speed) * 0.42f * intensity;
  }
  return out;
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
  } else if (effect == "flip-3d") {
    float safeSpeed = std::clamp(speed, 0.1f, 4.0f);
    float stagger = std::min(0.65f, static_cast<float>(glyphIdx) * 0.032f / safeSpeed);
    float localDur = std::max(0.18f, 0.34f / safeSpeed);
    float enter = std::clamp((timeSec - lineStartSec - stagger) / localDur, 0.0f, 1.0f);
    float eased = 1.0f - std::pow(1.0f - Smoothstep01(enter), 2.0f);
    float angle = -(1.0f - eased) * (kPi * 0.5f) * intensity;
    out.rotX = angle + std::sin(kProg * kPi) * 0.14f * intensity;
    out.rotY = (1.0f - eased) * 0.18f * intensity * std::sin(static_cast<float>(glyphIdx) * 1.1f);
    out.tz = std::sin(eased * kPi) * 26.0f * intensity + pulse * 14.0f * intensity;
    out.dy = -6.0f * pulse * intensity;
    out.alpha *= std::clamp(enter * 1.6f, 0.0f, 1.0f);
    out.glowIntensity = pulse * 0.90f * intensity;
  } else {
    // wipe-glow (also baseline for cue-plane 3D presets tilt-crawl / carousel-3d)
    out.dy = -3.0f * pulse * intensity;
    out.scale = 1.0f + 0.08f * pulse * intensity;
  }
  return out;
}

std::array<float, 4> HexToRgba(const std::string& hex, float defaultAlpha = 1.0f) {
  std::string lower;
  lower.reserve(hex.size());
  for (char c : hex) {
    if (!std::isspace(static_cast<unsigned char>(c))) {
      lower.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(c))));
    }
  }
  if (lower == "black") return { 0.0f, 0.0f, 0.0f, defaultAlpha };
  if (lower == "white") return { 1.0f, 1.0f, 1.0f, defaultAlpha };
  if (lower == "red") return { 1.0f, 0.0f, 0.0f, defaultAlpha };
  if (lower == "blue") return { 0.0f, 0.0f, 1.0f, defaultAlpha };
  if (lower == "yellow") return { 1.0f, 1.0f, 0.0f, defaultAlpha };
  if (lower == "transparent" || lower == "none") return { 0.0f, 0.0f, 0.0f, 0.0f };

  std::string clean;
  clean.reserve(hex.size());
  for (char c : hex) {
    if (c != '#' && c != ' ') clean.push_back(c);
  }
  auto isAllHex = [](const std::string& s) {
    return !s.empty() && std::all_of(s.begin(), s.end(), [](unsigned char ch) {
      return std::isxdigit(ch) != 0;
    });
  };
  if (!isAllHex(clean)) return { 1.0f, 1.0f, 1.0f, defaultAlpha };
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
                            const std::string& oVert, const std::string& oFrag,
                            const std::string& gVert, const std::string& gFrag) {
  bVert_ = bVert; bFrag_ = bFrag;
  oVert_ = oVert; oFrag_ = oFrag;
  gVert_ = gVert; gFrag_ = gFrag;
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
  glBufferData(GL_ARRAY_BUFFER, kMaxInstances * 18 * sizeof(float), nullptr, GL_DYNAMIC_DRAW);

  constexpr GLsizei stride = 18 * sizeof(float);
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
  glEnableVertexAttribArray(5);
  glVertexAttribPointer(5, 1, GL_FLOAT, GL_FALSE, stride, (void*)56);
  glVertexAttribDivisor(5, 1);
  glEnableVertexAttribArray(6);
  glVertexAttribPointer(6, 3, GL_FLOAT, GL_FALSE, stride, (void*)60);
  glVertexAttribDivisor(6, 1);

  // Shared quad VAO for CSS-driven <svg> cues
  glGenVertexArrays(1, &svgQuadVao_);
  glBindVertexArray(svgQuadVao_);
  glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);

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
         overlayProg_.LoadFromFiles(oVert_, oFrag_) &&
         glyphProg_.LoadFromFiles(gVert_, gFrag_);
}

void SubtitleRenderer::RenderTestBackdrop(int width, int height, double timeMs, int pattern,
                                          const AudioBands& audioBands) {
  backdropProg_.Use();
  glBindVertexArray(emptyVao_);
  GLuint pid = backdropProg_.Id();
  glUniform2f(glGetUniformLocation(pid, "u_resolution"), (float)width, (float)height);
  glUniform1f(glGetUniformLocation(pid, "u_time"), (float)(timeMs / 1000.0));
  glUniform1i(glGetUniformLocation(pid, "u_pattern"), pattern);
  glUniform4f(glGetUniformLocation(pid, "u_audioBands"),
              audioBands.bass, audioBands.mid, audioBands.treble, audioBands.rms);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
}

void SubtitleRenderer::RenderFrame(int width, int height, double timeMs, int pattern,
                                   const CssSubDocument& doc, TextPipeline& pipeline,
                                   const ShaderUniformParams& uniforms,
                                   const AudioBands& audioBands,
                                   VectorOverlay* overlay) {
  glViewport(0, 0, width, height);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_BLEND);

  // Pass 1: Procedural Test Backdrop (skip clear when compositing over decoded video)
  if (debugTestBackdrop_) {
    RenderTestBackdrop(width, height, timeMs, pattern, audioBands);
  } else if (!compositeOverExisting_) {
    glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
    glClear(GL_COLOR_BUFFER_BIT);
  }

  glEnable(GL_BLEND);
  glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);

  const float timeSec = static_cast<float>(timeMs / 1000.0);
  const float resScale = static_cast<float>(height) / 1080.0f;
  const StyleRule defaultBody{};
  auto bodyIt = doc.styles.find("body");
  const StyleRule& baseStyle = (bodyIt != doc.styles.end()) ? bodyIt->second : defaultBody;

  enum class DrawKind { StudioOverlay, TextCue, SvgCue };
  struct DrawQueueItem {
    DrawKind kind;
    float layer;
    size_t order;
    size_t index;
    int stackIdx;
  };
  std::vector<DrawQueueItem> queue;
  size_t orderCounter = 0;

  if (overlay && overlay->IsVisible()) {
    queue.push_back({ DrawKind::StudioOverlay, 0.0f, orderCounter++, 0, 0 });
  }

  int activeTextStack = 0;
  for (size_t i = 0; i < doc.cues.size(); ++i) {
    const auto& cue = doc.cues[i];
    if (timeMs < cue.startMs || timeMs > cue.endMs) continue;
    float l = CssSubParser::ResolveCueLayer(cue, doc.styles);
    queue.push_back({ DrawKind::TextCue, l, orderCounter++, i, activeTextStack++ });
  }

  for (size_t i = 0; i < doc.svgCues.size(); ++i) {
    const auto& svgCue = doc.svgCues[i];
    if (timeMs < svgCue.startMs || timeMs > svgCue.endMs) continue;

    // Ensure CSS-driven SVG texture is rasterized & cached via ThorVG
    auto stIt = doc.styles.find(svgCue.selector);
    const StyleRule& style = (stIt != doc.styles.end()) ? stIt->second : baseStyle;
    std::string xml = CssSubParser::CompileStyleToSvgMarkup(style);
    if (!xml.empty()) {
      auto cacheIt = svgCueTextures_.find(svgCue.selector);
      if (cacheIt == svgCueTextures_.end() || cacheIt->second.xml != xml) {
        std::vector<uint8_t> rgba;
        int texW = 0;
        int texH = 0;
        if (!VectorOverlay::RasterizeSvgXml(xml, rgba, texW, texH)) {
          VectorOverlay::BuildFallbackRectRgba(
            static_cast<int>(std::lround(style.svgWidth.value_or(140.0f))),
            static_cast<int>(std::lround(style.svgHeight.value_or(140.0f))),
            rgba, texW, texH
          );
        }
        CachedSvgCueTexture& entry = svgCueTextures_[svgCue.selector];
        if (!entry.tex) {
          glGenTextures(1, &entry.tex);
          glBindTexture(GL_TEXTURE_2D, entry.tex);
          glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
          glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
          glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
          glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        }
        glActiveTexture(GL_TEXTURE1);
        glBindTexture(GL_TEXTURE_2D, entry.tex);
        glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, texW, texH, 0,
                     GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
        entry.width = texW;
        entry.height = texH;
        entry.xml = std::move(xml);
      }
    }

    float l = CssSubParser::ResolveSvgLayer(svgCue, doc.styles);
    queue.push_back({ DrawKind::SvgCue, l, orderCounter++, i, 0 });
  }

  std::stable_sort(queue.begin(), queue.end(), [](const DrawQueueItem& a, const DrawQueueItem& b) {
    if (a.layer != b.layer) return a.layer < b.layer;
    return a.order < b.order;
  });

  for (const auto& item : queue) {
    if (item.kind == DrawKind::StudioOverlay) {
      if (overlay) {
        overlay->Draw(overlayProg_.Id(), width, height, audioBands.bass, 0.0f);
      }
      continue;
    }

    if (item.kind == DrawKind::SvgCue) {
      const auto& svgCue = doc.svgCues[item.index];
      auto cacheIt = svgCueTextures_.find(svgCue.selector);
      if (cacheIt == svgCueTextures_.end() || !cacheIt->second.tex ||
          cacheIt->second.width <= 0 || cacheIt->second.height <= 0) {
        continue;
      }
      auto stIt = doc.styles.find(svgCue.selector);
      const StyleRule& style = (stIt != doc.styles.end()) ? stIt->second : baseStyle;

      float scale = style.svgScale.value_or(1.0f);
      float baseOpacity = style.svgOpacity.value_or(1.0f);
      float cxNorm = style.x.value_or(0.5f);
      float cyNorm = style.y.value_or(0.5f);
      SvgEffectState evalRes = EvaluateSvgEffect(
        timeMs, svgCue.startMs, svgCue.endMs,
        style.effect, style.effectIntensity, style.effectSpeed
      );

      float drawW = std::min(width * 0.9f, static_cast<float>(cacheIt->second.width) * scale * resScale);
      float drawH = std::min(height * 0.9f, static_cast<float>(cacheIt->second.height) * scale * resScale);
      float drawX = cxNorm * static_cast<float>(width) - drawW * 0.5f;
      float drawY = cyNorm * static_cast<float>(height) - drawH * 0.5f;

      GLuint opid = overlayProg_.Id();
      glActiveTexture(GL_TEXTURE1);
      glBindTexture(GL_TEXTURE_2D, cacheIt->second.tex);
      overlayProg_.Use();
      glBindVertexArray(svgQuadVao_);
      glUniform2f(glGetUniformLocation(opid, "u_resolution"), (float)width, (float)height);
      glUniform4f(glGetUniformLocation(opid, "u_overlayRect"), drawX, drawY, drawW, drawH);
      glUniform1f(glGetUniformLocation(opid, "u_rotation"), evalRes.rotationRad);
      glUniform1i(glGetUniformLocation(opid, "u_overlayTex"), 1);
      glUniform1f(glGetUniformLocation(opid, "u_opacity"), baseOpacity * evalRes.alpha);
      glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
      glBindVertexArray(0);
      continue;
    }

    // TextCue rendering
    const auto& cue = doc.cues[item.index];
    auto it = doc.styles.find(cue.selector);
    const StyleRule& style = (it != doc.styles.end()) ? it->second : baseStyle;

    auto shaped = pipeline.ShapeCue(cue, style);
    if (shaped.empty()) continue;

    float rawTotalW = 0.0f;
    for (const auto& sg : shaped) rawTotalW += sg.xAdvance * resScale;
    float maxLineW = width * 0.92f;
    float fitScale = (rawTotalW > maxLineW && rawTotalW > 0.0f) ? (maxLineW / rawTotalW) : 1.0f;
    float totalW = rawTotalW * fitScale;

    float cursorX = (width - totalW) * 0.5f;
    if (style.align == "left") cursorX = width * 0.08f;
    else if (style.align == "right") cursorX = width * 0.92f - totalW;
    cursorX = std::clamp(cursorX, width * 0.04f, std::max(width * 0.04f, width * 0.96f - totalW));

    float minBaselineY = style.fontSize * resScale * fitScale * 1.15f;
    float rawBaselineY = height - (style.bottomMargin + item.stackIdx * (style.fontSize * 1.35f)) * resScale;
    float baselineY = std::clamp(rawBaselineY, minBaselineY, std::max(minBaselineY, height - 16.0f * resScale));

    const float lineStartX = cursorX;
    const float lineStartSec = static_cast<float>(cue.startMs) / 1000.0f;
    const float lineEndSec = static_cast<float>(cue.endMs) / 1000.0f;

    std::vector<float> instances;
    instances.reserve(std::min(shaped.size(), kMaxInstances) * 18);
    for (size_t i = 0; i < shaped.size() && (instances.size() / 18) < kMaxInstances; ++i) {
      const auto& sg = shaped[i];
      const AtlasGlyph* g = pipeline.GetOrRasterizeGlyph(
        style.fontFamily, sg.glyphId, 64, sg.isMissingGlyph
      );
      GlyphAnimState anim = EvaluateGlyphAnim(
        timeSec, i, sg.sylStartSec, sg.sylEndSec,
        lineStartSec, lineEndSec, style.effect,
        style.effectIntensity, style.effectSpeed
      );

      if (g && g->width > 0 && g->height > 0 && !sg.isWhitespace) {
        float scale = (style.fontSize * resScale * fitScale) / 64.0f;
        float x = cursorX + (sg.xOffset * resScale * fitScale + g->bearingX * scale) + anim.dx * resScale * fitScale;
        float y = baselineY - (sg.yOffset * resScale * fitScale + g->bearingY * scale) + anim.dy * resScale * fitScale;
        instances.insert(instances.end(), {
          x, y, g->width * scale, g->height * scale,
          g->u0, g->v0, g->u1, g->v1,
          anim.karaokeProgress, anim.glowIntensity, anim.alpha, anim.chromaSplit,
          anim.rot, anim.scale, 0.0f,
          anim.rotX, anim.rotY, anim.tz * resScale * fitScale
        });
      }
      cursorX += sg.xAdvance * resScale * fitScale;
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
      Transform3DState cue3d{};
      if (style.hasTransform3d) {
        cue3d.perspectivePx = style.perspectivePx;
        cue3d.rotateXDeg = style.rotateXDeg;
        cue3d.rotateYDeg = style.rotateYDeg;
        cue3d.rotateZDeg = style.rotateZDeg;
        cue3d.translateXPx = style.translateXPx;
        cue3d.translateYPx = style.translateYPx;
        cue3d.translateZPx = style.translateZPx;
        cue3d.scaleX = style.scaleX;
        cue3d.scaleY = style.scaleY;
      }
      const float cueDurSec = std::max(0.1f, lineEndSec - lineStartSec);
      const float cueProg = std::clamp((timeSec - lineStartSec) / cueDurSec, 0.0f, 1.0f);
      const float safeInt = std::clamp(style.effectIntensity, 0.0f, 3.0f);
      const float safeSpd = std::clamp(style.effectSpeed, 0.1f, 4.0f);
      if (style.effect == "tilt-crawl") {
        const float crawlSpan = 1080.0f * 0.42f * safeInt;
        cue3d.perspectivePx = cue3d.perspectivePx > 0.0f ? std::min(cue3d.perspectivePx, 702.0f) : 702.0f;
        cue3d.rotateXDeg += 28.0f * safeInt;
        cue3d.translateYPx += (0.45f - cueProg) * crawlSpan * 2.0f;
        cue3d.scaleX *= (1.05f - cueProg * 0.25f * safeInt);
        cue3d.scaleY *= (1.05f - cueProg * 0.25f * safeInt);
      } else if (style.effect == "carousel-3d") {
        cue3d.perspectivePx = cue3d.perspectivePx > 0.0f ? std::min(cue3d.perspectivePx, 864.0f) : 864.0f;
        cue3d.rotateYDeg += std::sin(timeSec * 2.1f * safeSpd) * 32.0f * safeInt;
        cue3d.rotateXDeg += std::cos(timeSec * 1.4f * safeSpd) * 6.0f * safeInt;
      }
      const float tOrigX = style.hasTransformOrigin ? style.transformOriginX : 0.5f;
      const float tOrigY = style.hasTransformOrigin ? style.transformOriginY : 0.5f;
      const float pivotPxX = lineStartX + totalW * tOrigX;
      const float lineTopY = baselineY - style.fontSize * resScale * fitScale * 0.72f;
      const float pivotPxY = lineTopY + style.fontSize * resScale * fitScale * 0.85f * tOrigY;
      auto cueMat = BuildCueTransformMatrix(width, height, pivotPxX, pivotPxY, cue3d, resScale);
      GLint uCueTransformLoc = glGetUniformLocation(pid, "u_cueTransform");
      if (uCueTransformLoc >= 0) {
        glUniformMatrix4fv(uCueTransformLoc, 1, GL_FALSE, cueMat.data());
      }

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
      glUniform4f(glGetUniformLocation(pid, "u_audioBands"),
                  audioBands.bass, audioBands.mid, audioBands.treble, audioBands.rms);
      glUniform1f(glGetUniformLocation(pid, "u_time"), timeSec);

      glDrawArraysInstanced(GL_TRIANGLE_STRIP, 0, 4, static_cast<GLsizei>(instances.size() / 18));
    }
  }

  glBindVertexArray(0);
}

void SubtitleRenderer::Shutdown() {
  backdropProg_.Destroy();
  overlayProg_.Destroy();
  glyphProg_.Destroy();
  if (emptyVao_) glDeleteVertexArrays(1, &emptyVao_);
  if (svgQuadVao_) glDeleteVertexArrays(1, &svgQuadVao_);
  if (glyphVao_) glDeleteVertexArrays(1, &glyphVao_);
  if (quadVbo_) glDeleteBuffers(1, &quadVbo_);
  if (instanceVbo_) glDeleteBuffers(1, &instanceVbo_);
  if (atlasTex_) glDeleteTextures(1, &atlasTex_);
  for (auto& kv : svgCueTextures_) {
    if (kv.second.tex) glDeleteTextures(1, &kv.second.tex);
  }
  svgCueTextures_.clear();
}
`,
    },
    {
      path: '01-core-glsl-renderer/viewer/SeekbarEditor.hpp',
      module: 'core',
      language: 'cpp',
      summary: 'Optional SDL3 interactive dual-scope seekbar, 20% backdrop hover GUI bar, audio/SVG hotkeys, and cue controls.',
      content: `#pragma once
#include <SDL3/SDL.h>
#include <string>
#include "parser/CssSubParser.hpp"
#include "render/SubtitleRenderer.hpp"
#include "vector/VectorOverlay.hpp"

class SeekbarEditor {
public:
  SeekbarEditor(CssSubDocument& doc, std::string filePath);
  void HandleEvent(const SDL_Event& ev, SubtitleRenderer& renderer, VectorOverlay* overlay = nullptr);
  void Update(double dtSec);
  void RenderOverlayHud(int width, int height);

  double CurrentTimeMs() const { return currentTimeMs_; }
  int ActivePattern() const { return pattern_; }
  int SelectedCueIndex() const { return selectedCue_; }
  bool TestBeatEnabled() const { return testBeatEnabled_; }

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
  bool testBeatEnabled_ = false;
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
      path: '01-core-glsl-renderer/viewer/SeekbarEditor.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Handles hover-activated 20% backdrop GUI seekbar, zoomed cue HUD strip, audio/SVG toggles, and studio hotkeys.',
      content: `#include "SeekbarEditor.hpp"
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
  for (const auto& s : doc_.svgCues) {
    maxEnd = std::max(maxEnd, s.endMs);
  }
  durationMs_ = std::max(21000.0, static_cast<double>(maxEnd) + 1200.0);
}

void SeekbarEditor::AddCueAtPlayhead() {
  SubtitleCue cue;
  cue.id = "cue#" + std::to_string(doc_.cues.size() + 1);
  cue.startMs = static_cast<int>(currentTimeMs_);
  cue.endMs = cue.startMs + 2800;
  cue.selector = "body";
  cue.rawText = "New subtitle line";
  cue.syllables = CssSubParser::BuildAutoWordSyllables(cue.rawText, cue.endMs - cue.startMs);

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
  copy.id = "cue#" + std::to_string(doc_.cues.size() + 1);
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

void SeekbarEditor::HandleEvent(const SDL_Event& ev, SubtitleRenderer& renderer, VectorOverlay* overlay) {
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
      currentTimeMs_ = std::clamp(t * durationMs_, 0.0, durationMs_);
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
      double clickMs = std::clamp(t * durationMs_, 0.0, durationMs_);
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
        if (c.syllables.size() <= 1) {
          c.syllables = CssSubParser::BuildSyllablesFromCounts(c.rawText, {}, {}, c.endMs - c.startMs);
        }
      }
      break;
    case SDLK_RIGHTBRACKET:
      if (selectedCue_ >= 0 && selectedCue_ < static_cast<int>(doc_.cues.size())) {
        auto& c = doc_.cues[selectedCue_];
        c.endMs = std::max(c.startMs + 100, static_cast<int>(currentTimeMs_));
        if (c.syllables.size() <= 1) {
          c.syllables = CssSubParser::BuildSyllablesFromCounts(c.rawText, {}, {}, c.endMs - c.startMs);
        }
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
    case SDLK_M:
      testBeatEnabled_ = !testBeatEnabled_;
      break;
    case SDLK_V:
      if (overlay) overlay->SetVisible(!overlay->IsVisible());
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

  for (const auto& svg : doc_.svgCues) {
    int sx = barX + static_cast<int>((svg.startMs / durationMs_) * barW);
    int sw = std::max(3, static_cast<int>(((svg.endMs - svg.startMs) / durationMs_) * barW));
    glScissor(sx, barY + 2, sw, std::max(3, (barH - 4) / 3));
    glClearColor(0.05f, 0.58f, 0.53f, 0.90f);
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
    ...generateLibmpvExportFiles(),
    ...generateVlcPluginExportFiles(),
    {
      path: 'shaders/backdrop.vert',
      module: 'shared',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 fullscreen triangle-strip vertex shader for test backdrops.',
      content: BACKDROP_VERT_SRC,
    },
    {
      path: 'shaders/backdrop.frag',
      module: 'shared',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 procedural test patterns with u_audioBands reactivity.',
      content: BACKDROP_FRAG_SRC,
    },
    {
      path: 'shaders/overlay.vert',
      module: 'shared',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 vector overlay quad vertex shader positioned in canvas pixels.',
      content: OVERLAY_VERT_SRC,
    },
    {
      path: 'shaders/overlay.frag',
      module: 'shared',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 premultiplied RGBA8 vector overlay fragment shader.',
      content: OVERLAY_FRAG_SRC,
    },
    {
      path: 'shaders/glyph.vert',
      module: 'shared',
      language: 'glsl',
      summary: 'Shared GLSL ES 3.00 instanced quad vertex shader with per-glyph rotation, scale, and italic skew.',
      content: GLYPH_VERT_SRC,
    },
    {
      path: 'shaders/glyph.frag',
      module: 'shared',
      language: 'glsl',
      summary: 'Active GLSL ES 3.00 SDF glyph fragment shader including u_audioBands and u_time.',
      content: activeGlyphFragSrc,
    },
    {
      path: 'assets/demo.cssub',
      module: 'shared',
      language: 'cssub',
      summary: 'Current CSS-like subtitle script from your active csSub studio session.',
      content: activeCssSubSource,
    },
    {
      path: 'assets/overlay.svg',
      module: 'shared',
      language: 'svg',
      summary: 'Active SVG vector overlay artwork rasterized by ThorVG in C++ and Canvas2D in WebGL2.',
      content: vectorOverlay.svgSource,
    },
    {
      path: '01-core-glsl-renderer/tests/CssSubTests.cpp',
      module: 'core',
      language: 'cpp',
      summary: 'Headless CTest suite verifying parser resilience, timing clamps, layer sorting, SVG fallbacks, and complex-script slicing.',
      content: `#include "parser/CssSubParser.hpp"
#include <cassert>
#include <cmath>
#include <iostream>

int main() {
  // 1. Empty and malformed documents must parse safely without crashing
  {
    CssSubDocument emptyDoc = CssSubParser::Parse("");
    assert(emptyDoc.cues.empty());
    assert(emptyDoc.svgCues.empty());
    assert(emptyDoc.styles.count("body") == 1);

    CssSubDocument wsDoc = CssSubParser::Parse("   \\n\\t  ");
    assert(wsDoc.cues.empty());
    assert(wsDoc.svgCues.empty());
  }

  // 2. Negative, inverted, and out-of-range cue timings clamp cleanly
  {
    CssSubDocument doc = CssSubParser::Parse(R"(
      <doctype csSub>
      <body>
        <span id="bad1">Inverted line
          time = 00:05.000 -> 00:02.000
        </span>
        <span id="bad2">Negative dur
          time = -00:03.000, -5
        </span>
      </body>
    )");
    assert(doc.cues.size() == 2);
    assert(doc.cues[0].startMs == 5000);
    assert(doc.cues[0].endMs >= doc.cues[0].startMs + 100);
    assert(doc.cues[1].startMs >= 0);
    assert(doc.cues[1].endMs >= doc.cues[1].startMs + 100);
  }

  // 3. Layer z-index defaults (text=1, svg=2) & explicit overrides
  {
    CssSubDocument doc = CssSubParser::Parse(R"(
      <doctype csSub>
      <body>
        <span id="c1">Line</span>
        <svg id="s1" class="front"></svg>
        <svg id="s2" class="behind"></svg>
      </body>
      <styles>
        .front { shape: rect; }
        .behind { shape: circle; layer: 0; }
      </styles>
    )");
    assert(doc.cues.size() == 1);
    assert(doc.svgCues.size() == 2);
    assert(std::fabs(CssSubParser::ResolveCueLayer(doc.cues[0], doc.styles) - 1.0f) < 0.001f);
    assert(std::fabs(CssSubParser::ResolveSvgLayer(doc.svgCues[0], doc.styles) - 2.0f) < 0.001f);
    assert(std::fabs(CssSubParser::ResolveSvgLayer(doc.svgCues[1], doc.styles) - 0.0f) < 0.001f);
  }

  // 4. Unsupported styles, invalid hex colors, and invalid SVG paths fall back cleanly
  {
    CssSubDocument doc = CssSubParser::Parse(R"(
      <doctype csSub>
      <body>
        <span id="c1" class="weird">Text</span>
        <svg id="s1" class="bad-path"></svg>
        <svg id="s2" class="bad-poly"></svg>
      </body>
      <styles>
        .weird {
          font-family: NonExistentFont;
          color: not-a-hex;
          effect: unknown-sparkle;
        }
        .bad-path {
          shape: path;
          d: invalid-path-xyz;
          fill: notacolor;
        }
        .bad-poly {
          shape: polygon;
          points: 10,20,oops;
        }
      </styles>
    )");
    const StyleRule& weird = doc.styles.at(".weird");
    assert(weird.fontFamily == "DejaVuSans-Bold");
    assert(weird.color == "#F4F2ED");
    assert(weird.effect == "wipe-glow");

    std::string fallbackPathSvg = CssSubParser::CompileStyleToSvgMarkup(doc.styles.at(".bad-path"));
    assert(fallbackPathSvg.find("<rect ") != std::string::npos);
    assert(fallbackPathSvg.find("#D9381E") != std::string::npos);

    std::string fallbackPolySvg = CssSubParser::CompileStyleToSvgMarkup(doc.styles.at(".bad-poly"));
    assert(fallbackPolySvg.find("<rect ") != std::string::npos);
  }

  // 5. Mixed Latin + RTL Arabic UTF-8 codepoint counting and syllable building
  {
    std::string mixed = "HarfBuzz \\xD9\\x85\\xD8\\xB1\\xD8\\xAD\\xD8\\xA8\\xD8\\xA7 WASM";
    assert(CssSubParser::CountNonWhitespaceCodepoints(mixed) == 17);
    auto syls = CssSubParser::BuildSyllablesFromCounts(mixed, {8, 5, 4}, {1.0, 1.1, 1.2}, 3300);
    assert(syls.size() == 3);
    assert(syls[0].relStartMs == 0 && syls[0].relEndMs == 1000);
    assert(syls[2].relEndMs == 3300);
  }

  // 6. UTF-8 BOM, ignored charset/meta, forgiving doctype, and fuzzy optional syllable typos
  {
    std::string bomDoc = std::string("\\xEF\\xBB\\xBF") + R"(
      <DOCTYPE = "CSSUB">
      <meta charset =utf8 />
      <meta charset="shift_jis">
      <body>
        <span id="typo1">Equation 1 + 1 = 2
          time = 00:01.000, 2.000
          sylable = 8 bad -1 5
          syllabel_time = nope 0.5 0 -2 1.5
        </span>
        <span id="typo2">Fallback timing
          time = 00:04.000, 2.000
          syllables = abc ???
        </span>
      </body>
    )";
    CssSubDocument doc = CssSubParser::Parse(bomDoc);
    assert(doc.cues.size() == 2);
    assert(doc.cues[0].rawText == "Equation 1 + 1 = 2");
    assert(doc.cues[0].syllables.size() == 2);
    assert(doc.cues[0].syllables[0].relEndMs == 500);
    assert(doc.cues[1].rawText == "Fallback timing");
    assert(doc.cues[1].syllables.size() == 1);
    assert(doc.cues[1].syllables[0].relEndMs - doc.cues[1].syllables[0].relStartMs == 2000);
  }

  std::cout << "CssSubResilienceTests: ALL PASSED\\n";
  return 0;
}
`,
    },
  ];
}

export async function downloadCppSourceZip(
  activeCssSubSource: string,
  activeGlyphFragSrc: string,
  uniformParams: ShaderUniformParams = DEFAULT_UNIFORMS,
  vectorOverlay: VectorOverlayConfig = DEFAULT_VECTOR_OVERLAY
): Promise<void> {
  const zip = new JSZip();
  const files = generateCppSourceFiles(
    activeCssSubSource,
    activeGlyphFragSrc,
    uniformParams,
    vectorOverlay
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
  a.download = 'csSub-MediaPlayer-Export.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
