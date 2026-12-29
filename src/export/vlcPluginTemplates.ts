import type { ExportedSourceFileSpec } from './libmpvTemplates';

export function generateVlcPluginExportFiles(): ExportedSourceFileSpec[] {
  return [
    {
      path: '03-vlc-plugin-export/CMakeLists.txt',
      module: 'vlc',
      language: 'cmake',
      summary: 'CMake build for VLC 3.x shared module plugin linking cssub_core.',
      content: `cmake_minimum_required(VERSION 3.24)
project(cssub_vlc_plugin_export VERSION 1.0.0 LANGUAGES C CXX)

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
  pkg_check_modules(VLC_PLUGIN QUIET IMPORTED_TARGET vlc-plugin)
endif()

if(NOT TARGET PkgConfig::VLC_PLUGIN)
  find_path(VLC_INCLUDE_DIR vlc_plugin.h PATH_SUFFIXES vlc/plugins)
  find_library(VLC_CORE_LIBRARY NAMES vlccore libvlccore)
  if(NOT VLC_INCLUDE_DIR OR NOT VLC_CORE_LIBRARY)
    message(FATAL_ERROR "VLC 3.x plugin SDK not found. Install libvlccore-dev / vlc-plugin headers.")
  endif()
endif()

add_library(cssub_vlc_plugin MODULE
  src/cssub_vlc_plugin.cpp
)
set_target_properties(cssub_vlc_plugin PROPERTIES
  OUTPUT_NAME cssub_plugin
  POSITION_INDEPENDENT_CODE ON
)

target_compile_definitions(cssub_vlc_plugin PRIVATE
  MODULE_STRING="cssub"
  __PLUGIN__
)

target_include_directories(cssub_vlc_plugin
  PUBLIC \${CMAKE_CURRENT_SOURCE_DIR}/include
  PRIVATE \${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_link_libraries(cssub_vlc_plugin PRIVATE cssub_core)

if(TARGET PkgConfig::VLC_PLUGIN)
  target_link_libraries(cssub_vlc_plugin PRIVATE PkgConfig::VLC_PLUGIN)
else()
  target_include_directories(cssub_vlc_plugin PRIVATE \${VLC_INCLUDE_DIR})
  target_link_libraries(cssub_vlc_plugin PRIVATE \${VLC_CORE_LIBRARY})
endif()
`,
    },
    {
      path: '03-vlc-plugin-export/README.md',
      module: 'vlc',
      language: 'markdown',
      summary: 'VLC 3.x plugin build, installation, and OpenGL/subpicture hook guide.',
      content: `# csSub VLC 3.x Plugin Scaffold (\`cssub_vlc_plugin\`)

VLC 3.x video-filter module scaffold connecting VLC's \`filter_t\` pipeline and frame presentation timestamps to \`01-core-glsl-renderer\` (\`libcssub\`).

## Build

From the export root:

\`\`\`bash
cmake -B build -DCSSUB_BUILD_VLC_PLUGIN=ON -DCSSUB_BUILD_VIEWER=OFF
cmake --build build --target cssub_vlc_plugin
\`\`\`

Install the compiled shared module into VLC's video filter plugin directory (e.g. \`/usr/lib/x86_64-linux-gnu/vlc/plugins/video_filter/\` on Linux or \`plugins\\video_filter\\\` on Windows).

## Module Configuration Options

Registered via \`vlc_module_begin()\`:
- \`--cssub-script=<path>\`: Path to \`.cssub\` subtitle script file
- \`--cssub-fonts=<dir>\`: Directory containing studio TrueType fonts
- \`--cssub-shaders=<dir>\`: Directory containing GLSL ES 3.00 shaders (\`backdrop.*\`, \`overlay.*\`, \`glyph.*\`)
- \`--cssub-audio-gain=<float>\`: Audio reactivity gain multiplier for KissFFT bands

## OpenGL & Subpicture Hook Architecture

VLC 3.x video filters operate primarily on CPU \`picture_t\` buffers unless attached to a host OpenGL vout context. This scaffold isolates that boundary behind \`CssSubVlcGlBridge\`:
1. **OpenGL Context Path**: Register \`cssub_vlc_set_gl_bridge\` from a custom VLC vout/OpenGL interop hook to supply \`get_proc_address\` and composite csSub directly on top of the active video framebuffer (\`composite_mode = 1\`).
2. **Software Fallback Notice**: When no OpenGL bridge is registered, \`FilterVideo\` passes frames through untouched and logs a single diagnostic notice explaining that an OpenGL context or subpicture RGBA upload hook is required for rendering.
`,
    },
    {
      path: '03-vlc-plugin-export/include/cssub_vlc/cssub_vlc_bridge.h',
      module: 'vlc',
      language: 'cpp',
      summary: 'Host OpenGL context and audio PCM bridge header for the VLC 3.x plugin scaffold.',
      content: `#pragma once

#include "cssub/cssub.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Optional OpenGL context callback bridge supplied by a VLC 3.x vout/interop host. */
typedef struct CssSubVlcGlBridge {
  CssSubGlGetProcAddressFn get_proc_address;
  void* get_proc_address_ctx;
  /* Called when VLC wants to ensure the GL context is current before rendering (may be NULL). */
  int (*make_current)(void* ctx);
  void (*done_current)(void* ctx);
  void* gl_ctx;
} CssSubVlcGlBridge;

/* Registers or clears the active OpenGL bridge used by newly opened or active filter instances. */
void cssub_vlc_set_gl_bridge(const CssSubVlcGlBridge* bridge);

/* Feeds mono float PCM [-1.0, 1.0] from a VLC audio filter tap into active csSub instances. */
void cssub_vlc_push_audio_pcm(const float* mono_samples, int sample_count, int sample_rate_hz);

#ifdef __cplusplus
}
#endif
`,
    },
    {
      path: '03-vlc-plugin-export/src/cssub_vlc_plugin.cpp',
      module: 'vlc',
      language: 'cpp',
      summary: 'VLC 3.x video filter plugin module using vlc_plugin.h, vlc_filter.h, and libcssub hooks.',
      content: `#ifdef HAVE_CONFIG_H
# include "config.h"
#endif

#include <vlc_common.h>
#include <vlc_plugin.h>
#include <vlc_filter.h>
#include <vlc_picture.h>

#include <atomic>
#include <cstdlib>
#include <mutex>
#include <string>

#include "cssub_vlc/cssub_vlc_bridge.h"

#ifndef N_
#define N_(str) (str)
#endif

namespace {

std::mutex g_bridgeMutex;
CssSubVlcGlBridge g_glBridge{};
bool g_hasBridge = false;

std::mutex g_audioMutex;
CssSubEngine* g_activeEngine = nullptr;

struct filter_sys_t {
  CssSubEngine* engine = nullptr;
  std::string scriptPath;
  std::string fontsDir;
  std::string shaderDir;
  float audioGain = 1.0f;
  mtime_t lastPts = VLC_TS_INVALID;
  bool loggedNoGlWarning = false;
  bool scriptLoaded = false;
};

bool EnsureEngineReady(filter_t* p_filter, filter_sys_t* sys) {
  if (sys->engine) return true;

  CssSubVlcGlBridge bridge{};
  {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (!g_hasBridge || !g_glBridge.get_proc_address) {
      if (!sys->loggedNoGlWarning) {
        msg_Info(p_filter,
                 "csSub VLC 3.x plugin awaiting OpenGL bridge (cssub_vlc_set_gl_bridge); "
                 "passing video frames through unchanged.");
        sys->loggedNoGlWarning = true;
      }
      return false;
    }
    bridge = g_glBridge;
  }

  if (bridge.make_current && bridge.make_current(bridge.gl_ctx) != 0) {
    return false;
  }

  sys->engine = cssub_create_with_gl(
    sys->fontsDir.c_str(),
    sys->shaderDir.c_str(),
    bridge.get_proc_address,
    bridge.get_proc_address_ctx
  );

  if (sys->engine) {
    cssub_set_debug_backdrop(sys->engine, 0, 0);
    cssub_set_composite_mode(sys->engine, 1);
    cssub_set_audio_gain(sys->engine, sys->audioGain);
    if (!sys->scriptPath.empty()) {
      sys->scriptLoaded = (cssub_load_script_file(sys->engine, sys->scriptPath.c_str()) != 0);
    }
    std::lock_guard<std::mutex> audioLock(g_audioMutex);
    g_activeEngine = sys->engine;
  }

  if (bridge.done_current) {
    bridge.done_current(bridge.gl_ctx);
  }
  return sys->engine != nullptr;
}

picture_t* FilterVideo(filter_t* p_filter, picture_t* p_pic) {
  if (!p_pic) return nullptr;
  auto* sys = static_cast<filter_sys_t*>(p_filter->p_sys);
  if (!sys) return p_pic;

  /* Convert VLC microsecond presentation timestamp (mtime_t) to ms for csSub timeline */
  const double timeMs = (p_pic->date > VLC_TS_INVALID)
    ? static_cast<double>(p_pic->date) / 1000.0
    : 0.0;
  double dtSec = 1.0 / 60.0;
  if (sys->lastPts > VLC_TS_INVALID && p_pic->date > sys->lastPts) {
    dtSec = static_cast<double>(p_pic->date - sys->lastPts) / 1000000.0;
  }
  sys->lastPts = p_pic->date;

  if (!EnsureEngineReady(p_filter, sys)) {
    return p_pic;
  }

  CssSubVlcGlBridge bridge{};
  {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (!g_hasBridge) return p_pic;
    bridge = g_glBridge;
  }

  const int w = static_cast<int>(p_filter->fmt_out.video.i_visible_width);
  const int h = static_cast<int>(p_filter->fmt_out.video.i_visible_height);
  if (w <= 0 || h <= 0) return p_pic;

  if (bridge.make_current && bridge.make_current(bridge.gl_ctx) != 0) {
    return p_pic;
  }

  /* Composites csSub onto the active OpenGL framebuffer when bound by host vout */
  cssub_render_frame(sys->engine, w, h, timeMs, dtSec);

  if (bridge.done_current) {
    bridge.done_current(bridge.gl_ctx);
  }
  return p_pic;
}

int OpenFilter(vlc_object_t* p_this) {
  auto* p_filter = reinterpret_cast<filter_t*>(p_this);

  if (p_filter->fmt_in.video.i_chroma != p_filter->fmt_out.video.i_chroma) {
    return VLC_EGENERIC;
  }

  auto* sys = new filter_sys_t();

  char* scriptVal = var_InheritString(p_filter, "cssub-script");
  char* fontsVal = var_InheritString(p_filter, "cssub-fonts");
  char* shadersVal = var_InheritString(p_filter, "cssub-shaders");

  sys->scriptPath = scriptVal ? scriptVal : "assets/demo.cssub";
  sys->fontsDir = fontsVal ? fontsVal : "assets/fonts";
  sys->shaderDir = shadersVal ? shadersVal : "shaders";
  sys->audioGain = var_InheritFloat(p_filter, "cssub-audio-gain");

  free(scriptVal);
  free(fontsVal);
  free(shadersVal);

  p_filter->p_sys = sys;
  p_filter->pf_video_filter = FilterVideo;
  return VLC_SUCCESS;
}

void CloseFilter(vlc_object_t* p_this) {
  auto* p_filter = reinterpret_cast<filter_t*>(p_this);
  auto* sys = static_cast<filter_sys_t*>(p_filter->p_sys);
  if (!sys) return;

  if (sys->engine) {
    {
      std::lock_guard<std::mutex> audioLock(g_audioMutex);
      if (g_activeEngine == sys->engine) g_activeEngine = nullptr;
    }
    CssSubVlcGlBridge bridge{};
    bool hasBridge = false;
    {
      std::lock_guard<std::mutex> lock(g_bridgeMutex);
      hasBridge = g_hasBridge;
      bridge = g_glBridge;
    }
    if (hasBridge && bridge.make_current && bridge.make_current(bridge.gl_ctx) == 0) {
      cssub_destroy(sys->engine);
      if (bridge.done_current) bridge.done_current(bridge.gl_ctx);
    } else {
      cssub_destroy(sys->engine);
    }
    sys->engine = nullptr;
  }

  delete sys;
  p_filter->p_sys = nullptr;
}

} // namespace

extern "C" {

void cssub_vlc_set_gl_bridge(const CssSubVlcGlBridge* bridge) {
  std::lock_guard<std::mutex> lock(g_bridgeMutex);
  if (bridge && bridge->get_proc_address) {
    g_glBridge = *bridge;
    g_hasBridge = true;
  } else {
    g_glBridge = CssSubVlcGlBridge{};
    g_hasBridge = false;
  }
}

void cssub_vlc_push_audio_pcm(const float* mono_samples, int sample_count, int sample_rate_hz) {
  if (!mono_samples || sample_count <= 0) return;
  std::lock_guard<std::mutex> audioLock(g_audioMutex);
  if (g_activeEngine) {
    cssub_push_audio_pcm(g_activeEngine, mono_samples, sample_count, sample_rate_hz);
  }
}

} // extern "C"

vlc_module_begin()
  set_shortname("csSub")
  set_description(N_("csSub GLSL ES 3.0 subtitle and karaoke overlay filter"))
  set_category(CAT_VIDEO)
  set_subcategory(SUBCAT_VIDEO_VFILTER)
  set_capability("video filter", 0)
  add_string("cssub-script", "assets/demo.cssub",
             N_("csSub script path"), N_("Path to the .cssub subtitle script file."), false)
  add_string("cssub-fonts", "assets/fonts",
             N_("Fonts directory"), N_("Directory containing TrueType font files."), false)
  add_string("cssub-shaders", "shaders",
             N_("Shaders directory"), N_("Directory containing GLSL ES 3.00 shaders."), false)
  add_float("cssub-audio-gain", 1.0f,
            N_("Audio reactivity gain"), N_("KissFFT audio-reactive gain multiplier."), false)
  set_callbacks(OpenFilter, CloseFilter)
vlc_module_end()
`,
    },
  ];
}
