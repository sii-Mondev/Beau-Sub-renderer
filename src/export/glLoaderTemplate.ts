export const GL_LOADER_HPP = `#pragma once
#include <cstddef>
#include <cstdint>

/*
 * Host-agnostic minimal OpenGL ES 3.0 / OpenGL 3.3+ Core function loader.
 * Allows libcssub (01-core-glsl-renderer) to run inside SDL3, libmpv, VLC,
 * Qt, GLFW, or any custom host without linking SDL3 or external loaders.
 */

#if defined(_WIN32)
  #ifndef APIENTRY
    #define APIENTRY __stdcall
  #endif
#else
  #ifndef APIENTRY
    #define APIENTRY
  #endif
#endif

typedef void GLvoid;
typedef unsigned int GLenum;
typedef unsigned char GLboolean;
typedef unsigned int GLbitfield;
typedef int GLint;
typedef int GLsizei;
typedef unsigned int GLuint;
typedef float GLfloat;
typedef char GLchar;
typedef std::ptrdiff_t GLsizeiptr;
typedef std::ptrdiff_t GLintptr;

/* GL Constants used by libcssub */
constexpr GLboolean GL_FALSE = 0;
constexpr GLboolean GL_TRUE = 1;
constexpr GLbitfield GL_COLOR_BUFFER_BIT = 0x00004000;
constexpr GLenum GL_DEPTH_TEST = 0x0B71;
constexpr GLenum GL_BLEND = 0x0BE2;
constexpr GLenum GL_SCISSOR_TEST = 0x0C11;
constexpr GLenum GL_UNPACK_ALIGNMENT = 0x0CF5;
constexpr GLenum GL_TEXTURE_2D = 0x0DE1;
constexpr GLenum GL_UNSIGNED_BYTE = 0x1401;
constexpr GLenum GL_FLOAT = 0x1406;
constexpr GLenum GL_RG = 0x8227;
constexpr GLenum GL_RG8 = 0x822B;
constexpr GLenum GL_RGBA = 0x1908;
constexpr GLenum GL_RGBA8 = 0x8058;
constexpr GLenum GL_ONE = 1;
constexpr GLenum GL_ONE_MINUS_SRC_ALPHA = 0x0303;
constexpr GLenum GL_LINEAR = 0x2601;
constexpr GLenum GL_TEXTURE_MAG_FILTER = 0x2800;
constexpr GLenum GL_TEXTURE_MIN_FILTER = 0x2801;
constexpr GLenum GL_TEXTURE_WRAP_S = 0x2802;
constexpr GLenum GL_TEXTURE_WRAP_T = 0x2803;
constexpr GLenum GL_CLAMP_TO_EDGE = 0x812F;
constexpr GLenum GL_TRIANGLE_STRIP = 0x0005;
constexpr GLenum GL_ARRAY_BUFFER = 0x8892;
constexpr GLenum GL_STATIC_DRAW = 0x88E4;
constexpr GLenum GL_DYNAMIC_DRAW = 0x88E8;
constexpr GLenum GL_FRAGMENT_SHADER = 0x8B30;
constexpr GLenum GL_VERTEX_SHADER = 0x8B31;
constexpr GLenum GL_COMPILE_STATUS = 0x8B81;
constexpr GLenum GL_LINK_STATUS = 0x8B82;
constexpr GLenum GL_TEXTURE0 = 0x84C0;
constexpr GLenum GL_TEXTURE1 = 0x84C1;
constexpr GLenum GL_FRAMEBUFFER = 0x8D40;
constexpr GLenum GL_FRAMEBUFFER_BINDING = 0x8CA6;
constexpr GLenum GL_CURRENT_PROGRAM = 0x8B8D;
constexpr GLenum GL_VERTEX_ARRAY_BINDING = 0x85B5;
constexpr GLenum GL_ACTIVE_TEXTURE = 0x84E0;

typedef void* (*CssSubGlGetProcFn)(void* ctx, const char* name);

namespace cssub_gl {

struct Functions {
  void (APIENTRY* ActiveTexture)(GLenum texture) = nullptr;
  void (APIENTRY* AttachShader)(GLuint program, GLuint shader) = nullptr;
  void (APIENTRY* BindBuffer)(GLenum target, GLuint buffer) = nullptr;
  void (APIENTRY* BindFramebuffer)(GLenum target, GLuint framebuffer) = nullptr;
  void (APIENTRY* BindTexture)(GLenum target, GLuint texture) = nullptr;
  void (APIENTRY* BindVertexArray)(GLuint array) = nullptr;
  void (APIENTRY* BlendFunc)(GLenum sfactor, GLenum dfactor) = nullptr;
  void (APIENTRY* BufferData)(GLenum target, GLsizeiptr size, const void* data, GLenum usage) = nullptr;
  void (APIENTRY* BufferSubData)(GLenum target, GLintptr offset, GLsizeiptr size, const void* data) = nullptr;
  void (APIENTRY* Clear)(GLbitfield mask) = nullptr;
  void (APIENTRY* ClearColor)(GLfloat red, GLfloat green, GLfloat blue, GLfloat alpha) = nullptr;
  void (APIENTRY* CompileShader)(GLuint shader) = nullptr;
  GLuint (APIENTRY* CreateProgram)() = nullptr;
  GLuint (APIENTRY* CreateShader)(GLenum type) = nullptr;
  void (APIENTRY* DeleteBuffers)(GLsizei n, const GLuint* buffers) = nullptr;
  void (APIENTRY* DeleteProgram)(GLuint program) = nullptr;
  void (APIENTRY* DeleteShader)(GLuint shader) = nullptr;
  void (APIENTRY* DeleteTextures)(GLsizei n, const GLuint* textures) = nullptr;
  void (APIENTRY* DeleteVertexArrays)(GLsizei n, const GLuint* arrays) = nullptr;
  void (APIENTRY* Disable)(GLenum cap) = nullptr;
  void (APIENTRY* DrawArrays)(GLenum mode, GLint first, GLsizei count) = nullptr;
  void (APIENTRY* DrawArraysInstanced)(GLenum mode, GLint first, GLsizei count, GLsizei instancecount) = nullptr;
  void (APIENTRY* Enable)(GLenum cap) = nullptr;
  void (APIENTRY* EnableVertexAttribArray)(GLuint index) = nullptr;
  void (APIENTRY* GenBuffers)(GLsizei n, GLuint* buffers) = nullptr;
  void (APIENTRY* GenTextures)(GLsizei n, GLuint* textures) = nullptr;
  void (APIENTRY* GenVertexArrays)(GLsizei n, GLuint* arrays) = nullptr;
  void (APIENTRY* GetIntegerv)(GLenum pname, GLint* data) = nullptr;
  void (APIENTRY* GetProgramInfoLog)(GLuint program, GLsizei bufSize, GLsizei* length, GLchar* infoLog) = nullptr;
  void (APIENTRY* GetProgramiv)(GLuint program, GLenum pname, GLint* params) = nullptr;
  void (APIENTRY* GetShaderInfoLog)(GLuint shader, GLsizei bufSize, GLsizei* length, GLchar* infoLog) = nullptr;
  void (APIENTRY* GetShaderiv)(GLuint shader, GLenum pname, GLint* params) = nullptr;
  GLint (APIENTRY* GetUniformLocation)(GLuint program, const GLchar* name) = nullptr;
  GLboolean (APIENTRY* IsEnabled)(GLenum cap) = nullptr;
  void (APIENTRY* LinkProgram)(GLuint program) = nullptr;
  void (APIENTRY* PixelStorei)(GLenum pname, GLint param) = nullptr;
  void (APIENTRY* Scissor)(GLint x, GLint y, GLsizei width, GLsizei height) = nullptr;
  void (APIENTRY* ShaderSource)(GLuint shader, GLsizei count, const GLchar* const* string, const GLint* length) = nullptr;
  void (APIENTRY* TexImage2D)(GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height, GLint border, GLenum format, GLenum type, const void* pixels) = nullptr;
  void (APIENTRY* TexParameteri)(GLenum target, GLenum pname, GLint param) = nullptr;
  void (APIENTRY* Uniform1f)(GLint location, GLfloat v0) = nullptr;
  void (APIENTRY* Uniform1i)(GLint location, GLint v0) = nullptr;
  void (APIENTRY* Uniform2f)(GLint location, GLfloat v0, GLfloat v1) = nullptr;
  void (APIENTRY* Uniform4f)(GLint location, GLfloat v0, GLfloat v1, GLfloat v2, GLfloat v3) = nullptr;
  void (APIENTRY* UniformMatrix4fv)(GLint location, GLsizei count, GLboolean transpose, const GLfloat* value) = nullptr;
  void (APIENTRY* UseProgram)(GLuint program) = nullptr;
  void (APIENTRY* VertexAttribDivisor)(GLuint index, GLuint divisor) = nullptr;
  void (APIENTRY* VertexAttribPointer)(GLuint index, GLint size, GLenum type, GLboolean normalized, GLsizei stride, const void* pointer) = nullptr;
  void (APIENTRY* Viewport)(GLint x, GLint y, GLsizei width, GLsizei height) = nullptr;
};

extern Functions fn;

bool Load(CssSubGlGetProcFn getProc, void* ctx);
bool IsLoaded();

} // namespace cssub_gl

/* Scoped aliases so core renderer modules read like standard OpenGL ES 3.0 */
#define glActiveTexture cssub_gl::fn.ActiveTexture
#define glAttachShader cssub_gl::fn.AttachShader
#define glBindBuffer cssub_gl::fn.BindBuffer
#define glBindFramebuffer cssub_gl::fn.BindFramebuffer
#define glBindTexture cssub_gl::fn.BindTexture
#define glBindVertexArray cssub_gl::fn.BindVertexArray
#define glBlendFunc cssub_gl::fn.BlendFunc
#define glBufferData cssub_gl::fn.BufferData
#define glBufferSubData cssub_gl::fn.BufferSubData
#define glClear cssub_gl::fn.Clear
#define glClearColor cssub_gl::fn.ClearColor
#define glCompileShader cssub_gl::fn.CompileShader
#define glCreateProgram cssub_gl::fn.CreateProgram
#define glCreateShader cssub_gl::fn.CreateShader
#define glDeleteBuffers cssub_gl::fn.DeleteBuffers
#define glDeleteProgram cssub_gl::fn.DeleteProgram
#define glDeleteShader cssub_gl::fn.DeleteShader
#define glDeleteTextures cssub_gl::fn.DeleteTextures
#define glDeleteVertexArrays cssub_gl::fn.DeleteVertexArrays
#define glDisable cssub_gl::fn.Disable
#define glDrawArrays cssub_gl::fn.DrawArrays
#define glDrawArraysInstanced cssub_gl::fn.DrawArraysInstanced
#define glEnable cssub_gl::fn.Enable
#define glEnableVertexAttribArray cssub_gl::fn.EnableVertexAttribArray
#define glGenBuffers cssub_gl::fn.GenBuffers
#define glGenTextures cssub_gl::fn.GenTextures
#define glGenVertexArrays cssub_gl::fn.GenVertexArrays
#define glGetIntegerv cssub_gl::fn.GetIntegerv
#define glGetProgramInfoLog cssub_gl::fn.GetProgramInfoLog
#define glGetProgramiv cssub_gl::fn.GetProgramiv
#define glGetShaderInfoLog cssub_gl::fn.GetShaderInfoLog
#define glGetShaderiv cssub_gl::fn.GetShaderiv
#define glGetUniformLocation cssub_gl::fn.GetUniformLocation
#define glIsEnabled cssub_gl::fn.IsEnabled
#define glLinkProgram cssub_gl::fn.LinkProgram
#define glPixelStorei cssub_gl::fn.PixelStorei
#define glScissor cssub_gl::fn.Scissor
#define glShaderSource cssub_gl::fn.ShaderSource
#define glTexImage2D cssub_gl::fn.TexImage2D
#define glTexParameteri cssub_gl::fn.TexParameteri
#define glUniform1f cssub_gl::fn.Uniform1f
#define glUniform1i cssub_gl::fn.Uniform1i
#define glUniform2f cssub_gl::fn.Uniform2f
#define glUniform4f cssub_gl::fn.Uniform4f
#define glUniformMatrix4fv cssub_gl::fn.UniformMatrix4fv
#define glUseProgram cssub_gl::fn.UseProgram
#define glVertexAttribDivisor cssub_gl::fn.VertexAttribDivisor
#define glVertexAttribPointer cssub_gl::fn.VertexAttribPointer
#define glViewport cssub_gl::fn.Viewport
`;

export const GL_LOADER_CPP = `#include "render/GlLoader.hpp"
#include <iostream>

namespace cssub_gl {

Functions fn{};
static bool g_loaded = false;

template <typename T>
static bool Resolve(CssSubGlGetProcFn getProc, void* ctx, const char* name, T& outPtr, bool required = true) {
  void* sym = getProc(ctx, name);
  outPtr = reinterpret_cast<T>(sym);
  if (!sym && required) {
    std::cerr << "[cssub_gl] Missing OpenGL ES 3.0 symbol: " << name << "\\n";
    return false;
  }
  return true;
}

bool Load(CssSubGlGetProcFn getProc, void* ctx) {
  if (!getProc) return false;
  Functions next{};
  bool ok = true;
  ok &= Resolve(getProc, ctx, "glActiveTexture", next.ActiveTexture);
  ok &= Resolve(getProc, ctx, "glAttachShader", next.AttachShader);
  ok &= Resolve(getProc, ctx, "glBindBuffer", next.BindBuffer);
  ok &= Resolve(getProc, ctx, "glBindFramebuffer", next.BindFramebuffer, false);
  ok &= Resolve(getProc, ctx, "glBindTexture", next.BindTexture);
  ok &= Resolve(getProc, ctx, "glBindVertexArray", next.BindVertexArray);
  ok &= Resolve(getProc, ctx, "glBlendFunc", next.BlendFunc);
  ok &= Resolve(getProc, ctx, "glBufferData", next.BufferData);
  ok &= Resolve(getProc, ctx, "glBufferSubData", next.BufferSubData);
  ok &= Resolve(getProc, ctx, "glClear", next.Clear);
  ok &= Resolve(getProc, ctx, "glClearColor", next.ClearColor);
  ok &= Resolve(getProc, ctx, "glCompileShader", next.CompileShader);
  ok &= Resolve(getProc, ctx, "glCreateProgram", next.CreateProgram);
  ok &= Resolve(getProc, ctx, "glCreateShader", next.CreateShader);
  ok &= Resolve(getProc, ctx, "glDeleteBuffers", next.DeleteBuffers);
  ok &= Resolve(getProc, ctx, "glDeleteProgram", next.DeleteProgram);
  ok &= Resolve(getProc, ctx, "glDeleteShader", next.DeleteShader);
  ok &= Resolve(getProc, ctx, "glDeleteTextures", next.DeleteTextures);
  ok &= Resolve(getProc, ctx, "glDeleteVertexArrays", next.DeleteVertexArrays);
  ok &= Resolve(getProc, ctx, "glDisable", next.Disable);
  ok &= Resolve(getProc, ctx, "glDrawArrays", next.DrawArrays);
  ok &= Resolve(getProc, ctx, "glDrawArraysInstanced", next.DrawArraysInstanced);
  ok &= Resolve(getProc, ctx, "glEnable", next.Enable);
  ok &= Resolve(getProc, ctx, "glEnableVertexAttribArray", next.EnableVertexAttribArray);
  ok &= Resolve(getProc, ctx, "glGenBuffers", next.GenBuffers);
  ok &= Resolve(getProc, ctx, "glGenTextures", next.GenTextures);
  ok &= Resolve(getProc, ctx, "glGenVertexArrays", next.GenVertexArrays);
  ok &= Resolve(getProc, ctx, "glGetIntegerv", next.GetIntegerv, false);
  ok &= Resolve(getProc, ctx, "glGetProgramInfoLog", next.GetProgramInfoLog);
  ok &= Resolve(getProc, ctx, "glGetProgramiv", next.GetProgramiv);
  ok &= Resolve(getProc, ctx, "glGetShaderInfoLog", next.GetShaderInfoLog);
  ok &= Resolve(getProc, ctx, "glGetShaderiv", next.GetShaderiv);
  ok &= Resolve(getProc, ctx, "glGetUniformLocation", next.GetUniformLocation);
  ok &= Resolve(getProc, ctx, "glIsEnabled", next.IsEnabled, false);
  ok &= Resolve(getProc, ctx, "glLinkProgram", next.LinkProgram);
  ok &= Resolve(getProc, ctx, "glPixelStorei", next.PixelStorei);
  ok &= Resolve(getProc, ctx, "glScissor", next.Scissor, false);
  ok &= Resolve(getProc, ctx, "glShaderSource", next.ShaderSource);
  ok &= Resolve(getProc, ctx, "glTexImage2D", next.TexImage2D);
  ok &= Resolve(getProc, ctx, "glTexParameteri", next.TexParameteri);
  ok &= Resolve(getProc, ctx, "glUniform1f", next.Uniform1f);
  ok &= Resolve(getProc, ctx, "glUniform1i", next.Uniform1i);
  ok &= Resolve(getProc, ctx, "glUniform2f", next.Uniform2f);
  ok &= Resolve(getProc, ctx, "glUniform4f", next.Uniform4f);
  ok &= Resolve(getProc, ctx, "glUniformMatrix4fv", next.UniformMatrix4fv);
  ok &= Resolve(getProc, ctx, "glUseProgram", next.UseProgram);
  ok &= Resolve(getProc, ctx, "glVertexAttribDivisor", next.VertexAttribDivisor);
  ok &= Resolve(getProc, ctx, "glVertexAttribPointer", next.VertexAttribPointer);
  ok &= Resolve(getProc, ctx, "glViewport", next.Viewport);
  if (ok) {
    fn = next;
    g_loaded = true;
  }
  return ok;
}

bool IsLoaded() {
  return g_loaded;
}

} // namespace cssub_gl
`;
