export interface ExportedSourceFileSpec {
  path: string;
  module: 'root' | 'core' | 'libmpv' | 'vlc' | 'shared';
  language: 'cmake' | 'json' | 'cpp' | 'glsl' | 'markdown' | 'cssub' | 'svg';
  summary: string;
  content: string;
}

export function generateLibmpvExportFiles(): ExportedSourceFileSpec[] {
  return [
    {
      path: '02-libmpv-export/CMakeLists.txt',
      module: 'libmpv',
      language: 'cmake',
      summary: 'CMake build for reusable libmpv C adapter library (cssub_mpv_adapter) linking cssub_core.',
      content: `cmake_minimum_required(VERSION 3.24)
project(cssub_libmpv_export VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# When built standalone, pull in sibling 01-core-glsl-renderer
if(NOT TARGET cssub_core)
  set(CSSUB_BUILD_VIEWER OFF CACHE BOOL "" FORCE)
  add_subdirectory(\${CMAKE_CURRENT_SOURCE_DIR}/../01-core-glsl-renderer \${CMAKE_BINARY_DIR}/core)
endif()

find_package(PkgConfig QUIET)
if(PkgConfig_FOUND)
  pkg_check_modules(MPV QUIET IMPORTED_TARGET mpv)
endif()

if(NOT TARGET PkgConfig::MPV)
  find_path(MPV_INCLUDE_DIR mpv/client.h)
  find_library(MPV_LIBRARY NAMES mpv libmpv)
  if(NOT MPV_INCLUDE_DIR OR NOT MPV_LIBRARY)
    message(FATAL_ERROR "libmpv not found. Install mpv development headers (mpv/client.h, mpv/render_gl.h).")
  endif()
endif()

add_library(cssub_mpv_adapter STATIC
  src/CssSubMpvAdapter.cpp
)
set_target_properties(cssub_mpv_adapter PROPERTIES OUTPUT_NAME cssub_mpv)

target_include_directories(cssub_mpv_adapter
  PUBLIC \${CMAKE_CURRENT_SOURCE_DIR}/include
  PRIVATE \${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_link_libraries(cssub_mpv_adapter PUBLIC cssub_core)

if(TARGET PkgConfig::MPV)
  target_link_libraries(cssub_mpv_adapter PUBLIC PkgConfig::MPV)
else()
  target_include_directories(cssub_mpv_adapter PUBLIC \${MPV_INCLUDE_DIR})
  target_link_libraries(cssub_mpv_adapter PUBLIC \${MPV_LIBRARY})
endif()
`,
    },
    {
      path: '02-libmpv-export/README.md',
      module: 'libmpv',
      language: 'markdown',
      summary: 'Integration guide for embedding cssub_mpv_adapter into an existing libmpv OpenGL host.',
      content: `# csSub libmpv C Adapter Library (\`cssub_mpv_adapter\`)

Reusable C adapter library that composites **csSub GLSL ES 3.00 subtitles, karaoke shaders, and ThorVG vector overlays** directly over video frames rendered by \`libmpv\`'s OpenGL Render API (\`mpv/render_gl.h\`).

Because \`01-core-glsl-renderer\` is decoupled from SDL3, this adapter works inside any existing \`libmpv\` host (Qt, GTK, GLFW, SDL, Win32/WGL, or custom engine).

## Build

From the export root:

\`\`\`bash
cmake -B build -DCSSUB_BUILD_LIBMPV=ON -DCSSUB_BUILD_VIEWER=OFF
cmake --build build --target cssub_mpv_adapter
\`\`\`

## Minimal Host Integration Flow

\`\`\`c
#include <cssub_mpv/cssub_mpv.h>

static void* host_get_proc(void* ctx, const char* name) {
  return my_gl_get_proc_address(name);
}

/* 1. After creating your OpenGL context and mpv_handle: */
CssSubMpvConfig cfg = {
  .fonts_dir = "assets/fonts",
  .shader_dir = "shaders",
  .get_proc_address = host_get_proc,
  .get_proc_address_ctx = NULL,
  .flip_y = 1,
};

CssSubMpvAdapter* adapter = cssub_mpv_create(mpv, &cfg);
cssub_mpv_load_script_file(adapter, "assets/demo.cssub");

/* 2. Per frame (with host GL context current): */
cssub_mpv_render_fbo(adapter, target_fbo, viewport_w, viewport_h, dt_sec);

/* 3. Optional audio-reactive PCM feed from host audio tap: */
cssub_mpv_push_audio_pcm(adapter, mono_samples, count, sample_rate_hz);

/* 4. Shutdown: */
cssub_mpv_destroy(adapter);
\`\`\`

## Timestamp Synchronization

When \`time_ms_override < 0.0\`, \`cssub_mpv_render_fbo\` queries mpv's \`time-pos\` property automatically and converts it to milliseconds for karaoke and SVG cue sync. Hosts needing frame-exact timestamps can call \`cssub_mpv_render_fbo_at\`.
`,
    },
    {
      path: '02-libmpv-export/include/cssub_mpv/cssub_mpv.h',
      module: 'libmpv',
      language: 'cpp',
      summary: 'Public C ABI for compositing libcssub subtitles on top of mpv_render_context FBO output.',
      content: `#pragma once

#include <mpv/client.h>
#include <mpv/render_gl.h>
#include "cssub/cssub.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct CssSubMpvAdapter CssSubMpvAdapter;

typedef struct CssSubMpvConfig {
  const char* fonts_dir;
  const char* shader_dir;
  CssSubGlGetProcAddressFn get_proc_address;
  void* get_proc_address_ctx;
  /* Non-zero to pass MPV_RENDER_PARAM_FLIP_Y = 1 when rendering to target FBO */
  int flip_y;
} CssSubMpvConfig;

/* Creates mpv_render_context (OpenGL API) and initializes libcssub on the current GL context. */
CssSubMpvAdapter* cssub_mpv_create(mpv_handle* mpv, const CssSubMpvConfig* config);

/* Releases libcssub and frees the owned mpv_render_context (does NOT destroy mpv_handle). */
void cssub_mpv_destroy(CssSubMpvAdapter* adapter);

/* Access underlying mpv_render_context (e.g. to register a redraw update callback). */
mpv_render_context* cssub_mpv_get_render_context(CssSubMpvAdapter* adapter);

/* Access underlying CssSubEngine for advanced customization. */
CssSubEngine* cssub_mpv_get_engine(CssSubMpvAdapter* adapter);

/* Forward .cssub script loading. */
int cssub_mpv_load_script_file(CssSubMpvAdapter* adapter, const char* cssub_path);
int cssub_mpv_load_script_memory(CssSubMpvAdapter* adapter, const char* cssub_utf8);

/* Forward optional SVG overlay loading and transform control. */
int cssub_mpv_load_svg_file(CssSubMpvAdapter* adapter, const char* svg_path);
int cssub_mpv_load_svg_memory(CssSubMpvAdapter* adapter, const char* svg_xml_utf8);
void cssub_mpv_set_svg_transform(CssSubMpvAdapter* adapter, CssSubVectorTransform transform);

/* Forward KissFFT audio-reactive PCM samples or precomputed bands. */
void cssub_mpv_push_audio_pcm(CssSubMpvAdapter* adapter, const float* mono_samples, int sample_count, int sample_rate_hz);
void cssub_mpv_set_audio_gain(CssSubMpvAdapter* adapter, float gain);
void cssub_mpv_set_audio_bands(CssSubMpvAdapter* adapter, CssSubAudioBands bands);

/* Toggle csSub rendering pass (1 = enabled, 0 = mpv video only). */
void cssub_mpv_set_enabled(CssSubMpvAdapter* adapter, int enabled);

/* Renders mpv video frame into target_fbo, then composites csSub using mpv time-pos. */
void cssub_mpv_render_fbo(CssSubMpvAdapter* adapter, int target_fbo, int width, int height, double dt_sec);

/* Same as cssub_mpv_render_fbo, but uses an explicit subtitle timestamp in milliseconds. */
void cssub_mpv_render_fbo_at(CssSubMpvAdapter* adapter, int target_fbo, int width, int height, double time_ms, double dt_sec);

#ifdef __cplusplus
}
#endif
`,
    },
    {
      path: '02-libmpv-export/src/CssSubMpvAdapter.cpp',
      module: 'libmpv',
      language: 'cpp',
      summary: 'Implements mpv_render_context creation, FBO rendering, FLIP_Y control, and transparent csSub compositing.',
      content: `#include "cssub_mpv/cssub_mpv.h"
#include <algorithm>
#include <cstring>

struct CssSubMpvAdapter {
  mpv_handle* mpv = nullptr;
  mpv_render_context* mpvGl = nullptr;
  CssSubEngine* engine = nullptr;
  CssSubGlGetProcAddressFn hostGetProc = nullptr;
  void* hostGetProcCtx = nullptr;
  int flipY = 1;
  int enabled = 1;
};

namespace {
void* MpvGetProcAddressBridge(void* ctx, const char* name) {
  auto* adapter = static_cast<CssSubMpvAdapter*>(ctx);
  if (!adapter || !adapter->hostGetProc) return nullptr;
  return adapter->hostGetProc(adapter->hostGetProcCtx, name);
}

double QueryMpvTimeMs(mpv_handle* mpv) {
  if (!mpv) return 0.0;
  double posSec = 0.0;
  if (mpv_get_property(mpv, "time-pos", MPV_FORMAT_DOUBLE, &posSec) < 0) {
    return 0.0;
  }
  return std::max(0.0, posSec * 1000.0);
}
} // namespace

extern "C" {

CssSubMpvAdapter* cssub_mpv_create(mpv_handle* mpv, const CssSubMpvConfig* config) {
  if (!mpv || !config || !config->fonts_dir || !config->shader_dir || !config->get_proc_address) {
    return nullptr;
  }

  auto* adapter = new CssSubMpvAdapter();
  adapter->mpv = mpv;
  adapter->hostGetProc = config->get_proc_address;
  adapter->hostGetProcCtx = config->get_proc_address_ctx;
  adapter->flipY = config->flip_y ? 1 : 0;

  mpv_opengl_init_params glInit{};
  glInit.get_proc_address = MpvGetProcAddressBridge;
  glInit.get_proc_address_ctx = adapter;

  mpv_render_param params[] = {
    { MPV_RENDER_PARAM_API_TYPE, const_cast<char*>(MPV_RENDER_API_TYPE_OPENGL) },
    { MPV_RENDER_PARAM_OPENGL_INIT_PARAMS, &glInit },
    { MPV_RENDER_PARAM_INVALID, nullptr },
  };

  if (mpv_render_context_create(&adapter->mpvGl, mpv, params) < 0) {
    delete adapter;
    return nullptr;
  }

  adapter->engine = cssub_create_with_gl(
    config->fonts_dir,
    config->shader_dir,
    config->get_proc_address,
    config->get_proc_address_ctx
  );
  if (!adapter->engine) {
    mpv_render_context_free(adapter->mpvGl);
    delete adapter;
    return nullptr;
  }

  /* Composite directly onto the mpv video FBO without clearing underlying video pixels */
  cssub_set_debug_backdrop(adapter->engine, 0, 0);
  cssub_set_composite_mode(adapter->engine, 1);
  return adapter;
}

void cssub_mpv_destroy(CssSubMpvAdapter* adapter) {
  if (!adapter) return;
  if (adapter->engine) {
    cssub_destroy(adapter->engine);
    adapter->engine = nullptr;
  }
  if (adapter->mpvGl) {
    mpv_render_context_free(adapter->mpvGl);
    adapter->mpvGl = nullptr;
  }
  delete adapter;
}

mpv_render_context* cssub_mpv_get_render_context(CssSubMpvAdapter* adapter) {
  return adapter ? adapter->mpvGl : nullptr;
}

CssSubEngine* cssub_mpv_get_engine(CssSubMpvAdapter* adapter) {
  return adapter ? adapter->engine : nullptr;
}

int cssub_mpv_load_script_file(CssSubMpvAdapter* adapter, const char* cssub_path) {
  if (!adapter || !adapter->engine) return 0;
  return cssub_load_script_file(adapter->engine, cssub_path);
}

int cssub_mpv_load_script_memory(CssSubMpvAdapter* adapter, const char* cssub_utf8) {
  if (!adapter || !adapter->engine) return 0;
  return cssub_load_script_memory(adapter->engine, cssub_utf8);
}

int cssub_mpv_load_svg_file(CssSubMpvAdapter* adapter, const char* svg_path) {
  if (!adapter || !adapter->engine) return 0;
  return cssub_load_svg_file(adapter->engine, svg_path);
}

int cssub_mpv_load_svg_memory(CssSubMpvAdapter* adapter, const char* svg_xml_utf8) {
  if (!adapter || !adapter->engine) return 0;
  return cssub_load_svg_memory(adapter->engine, svg_xml_utf8);
}

void cssub_mpv_set_svg_transform(CssSubMpvAdapter* adapter, CssSubVectorTransform transform) {
  if (!adapter || !adapter->engine) return;
  cssub_set_svg_transform(adapter->engine, transform);
}

void cssub_mpv_push_audio_pcm(CssSubMpvAdapter* adapter, const float* mono_samples, int sample_count, int sample_rate_hz) {
  if (!adapter || !adapter->engine) return;
  cssub_push_audio_pcm(adapter->engine, mono_samples, sample_count, sample_rate_hz);
}

void cssub_mpv_set_audio_gain(CssSubMpvAdapter* adapter, float gain) {
  if (!adapter || !adapter->engine) return;
  cssub_set_audio_gain(adapter->engine, gain);
}

void cssub_mpv_set_audio_bands(CssSubMpvAdapter* adapter, CssSubAudioBands bands) {
  if (!adapter || !adapter->engine) return;
  cssub_set_audio_bands(adapter->engine, bands);
}

void cssub_mpv_set_enabled(CssSubMpvAdapter* adapter, int enabled) {
  if (!adapter) return;
  adapter->enabled = enabled ? 1 : 0;
}

void cssub_mpv_render_fbo_at(CssSubMpvAdapter* adapter, int target_fbo, int width, int height, double time_ms, double dt_sec) {
  if (!adapter || !adapter->mpvGl || width <= 0 || height <= 0) return;

  mpv_opengl_fbo fbo{};
  fbo.fbo = target_fbo;
  fbo.w = width;
  fbo.h = height;
  fbo.internal_format = 0;

  int flipY = adapter->flipY;
  mpv_render_param renderParams[] = {
    { MPV_RENDER_PARAM_OPENGL_FBO, &fbo },
    { MPV_RENDER_PARAM_FLIP_Y, &flipY },
    { MPV_RENDER_PARAM_INVALID, nullptr },
  };

  mpv_render_context_render(adapter->mpvGl, renderParams);

  if (adapter->enabled && adapter->engine) {
    cssub_render_frame(adapter->engine, width, height, time_ms, dt_sec);
  }
}

void cssub_mpv_render_fbo(CssSubMpvAdapter* adapter, int target_fbo, int width, int height, double dt_sec) {
  if (!adapter) return;
  const double timeMs = QueryMpvTimeMs(adapter->mpv);
  cssub_mpv_render_fbo_at(adapter, target_fbo, width, height, timeMs, dt_sec);
}

} // extern "C"
`,
    },
  ];
}
