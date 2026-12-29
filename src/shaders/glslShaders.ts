export const BACKDROP_VERT_SRC = `#version 300 es
precision highp float;

out vec2 v_uv;

void main() {
  // Fullscreen triangle strip from vertex ID
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  v_uv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const BACKDROP_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform int u_pattern;
uniform vec4 u_audioBands;

float sdCircle(vec2 p, float r) {
  return length(p) - r;
}

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  vec3 col = vec3(0.066, 0.066, 0.062);

  if (u_pattern == 0) {
    // Pattern 0: Bauhaus Geometric Studio Grid
    vec2 grid = abs(fract(p * 8.0 - 0.5) - 0.5) / fwidth(p * 8.0);
    float line = 1.0 - min(min(grid.x, grid.y), 1.0);
    col = mix(col, vec3(0.14, 0.135, 0.125), line * 0.65);

    // Subtle moving geometric Bauhaus accents (low-key for high subtitle legibility)
    vec2 cPos = p - vec2(sin(u_time * 0.45) * 0.32, cos(u_time * 0.35) * 0.14);
    float cRad = 0.24 + u_audioBands.x * 0.035;
    float cMask = smoothstep(0.015, 0.0, abs(sdCircle(cPos, cRad)));
    float cFill = smoothstep(0.005, -0.005, sdCircle(cPos, cRad));
    col = mix(col, vec3(0.12, 0.20, 0.42), cFill * (0.32 + u_audioBands.w * 0.12));
    col = mix(col, vec3(0.24, 0.42, 0.85), cMask * (0.55 + u_audioBands.x * 0.25));

    vec2 bPos = p - vec2(-0.42 + cos(u_time * 0.3) * 0.08, 0.12);
    float bFill = smoothstep(0.004, -0.004, sdBox(bPos, vec2(0.16, 0.16)));
    col = mix(col, vec3(0.55, 0.16, 0.10), bFill * 0.28);

    vec2 yPos = p - vec2(0.48, -0.18 + sin(u_time * 0.5) * 0.06);
    float yFill = smoothstep(0.004, -0.004, sdCircle(yPos, 0.11));
    col = mix(col, vec3(0.62, 0.45, 0.08), yFill * 0.30);

    // Title-safe 90% architectural frame
    float safe90 = abs(sdBox(p, vec2(aspect * 0.45, 0.45)));
    float safeLine = smoothstep(0.003, 0.0, safe90);
    col = mix(col, vec3(0.28, 0.26, 0.24), safeLine * 0.45);
  } else if (u_pattern == 1) {
    // Pattern 1: SMPTE Broadcast Calibration Bars
    float idx = floor(uv.x * 7.0);
    vec3 bar = vec3(0.75);
    if (idx < 0.5) bar = vec3(0.72, 0.72, 0.72);
    else if (idx < 1.5) bar = vec3(0.72, 0.72, 0.10);
    else if (idx < 2.5) bar = vec3(0.10, 0.72, 0.72);
    else if (idx < 3.5) bar = vec3(0.10, 0.72, 0.10);
    else if (idx < 4.5) bar = vec3(0.72, 0.10, 0.72);
    else if (idx < 5.5) bar = vec3(0.72, 0.10, 0.10);
    else bar = vec3(0.10, 0.10, 0.72);

    if (uv.y < 0.25) {
      bar = mix(vec3(0.05), vec3(0.22), step(0.5, fract(uv.x * 4.0)));
    } else if (uv.y < 0.32) {
      bar = vec3(0.08, 0.12, 0.28);
    }
    // Keep brightness calibrated so white/amber subtitles remain readable
    col = bar * 0.36;
    float sweep = exp(-pow((uv.x - fract(u_time * 0.18)) * 28.0, 2.0));
    col += vec3(0.08) * sweep;
  } else if (u_pattern == 2) {
    // Pattern 2: Radial Motion Calibration Reticle
    float r = length(p);
    float rings = smoothstep(0.004, 0.0, abs(fract(r * 6.0) - 0.5) - 0.02);
    float crossHair = smoothstep(0.0025, 0.0, min(abs(p.x), abs(p.y)));
    float angle = atan(p.y, p.x);
    float sweepAng = mod(angle + u_time * 1.6, 6.2831853);
    float radar = smoothstep(1.2, 0.0, sweepAng) * 0.22;
    col = vec3(0.06, 0.065, 0.075);
    col += vec3(0.16, 0.28, 0.55) * radar * step(r, 0.46);
    col = mix(col, vec3(0.28, 0.29, 0.31), max(rings, crossHair) * 0.5);
  } else {
    // Pattern 3: Dark Chroma Studio Gradient
    float vignette = 1.0 - dot(p * 0.85, p * 0.85);
    col = mix(vec3(0.04, 0.042, 0.046), vec3(0.13, 0.14, 0.16), clamp(vignette, 0.0, 1.0));
    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    col += (dither - 0.5) * 0.012;
  }

  fragColor = vec4(col, 1.0);
}
`;

export const SCENE_EFFECT_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform int u_sceneEffect;
uniform float u_sceneIntensity;
uniform float u_sceneSpeed;
uniform vec4 u_audioBands;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) {
    return length(p - vec2(0.25, 0.75)) - 0.35355339;
  }
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)),
                  dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) *
         sign(p.x - p.y);
}

void main() {
  if (u_sceneEffect <= 0 || u_sceneIntensity <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 uv = v_uv;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = u_time * max(0.1, u_sceneSpeed);
  float intensity = clamp(u_sceneIntensity, 0.0, 3.0);
  vec3 rgb = vec3(0.0);
  float alpha = 0.0;

  if (u_sceneEffect == 1) {
    // 1: snow — 3 parallax layers of soft drifting flakes
    for (int layer = 0; layer < 3; layer++) {
      float fl = float(layer);
      float scale = 9.0 + fl * 5.0;
      float fall = 0.14 + fl * 0.07;
      vec2 sp = vec2(p.x + sin(t * 0.5 + fl * 2.1 + p.y * 1.4) * 0.06, p.y + t * fall);
      vec2 gv = fract(sp * scale) - 0.5;
      vec2 id = floor(sp * scale);
      float rnd = hash21(id + fl * 19.7);
      if (rnd > 0.35) {
        vec2 offset = vec2(hash21(id + 3.1) - 0.5, hash21(id + 9.4) - 0.5) * 0.55;
        float d = length(gv - offset);
        float r = 0.07 + 0.06 * fract(rnd * 7.3);
        float flake = smoothstep(r, r * 0.25, d) * (0.38 + 0.22 * (1.0 - fl * 0.25));
        alpha += flake;
        rgb += vec3(0.95, 0.97, 1.0) * flake;
      }
    }
    alpha = clamp(alpha * intensity, 0.0, 0.85);
    rgb = clamp(rgb * intensity, 0.0, alpha);
  } else if (u_sceneEffect == 2) {
    // 2: rain — angled high-speed translucent streaks
    vec2 rp = vec2(p.x + p.y * 0.26, p.y);
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      float cols = 38.0 + fl * 24.0;
      vec2 sp = vec2(rp.x * cols, rp.y * (5.5 + fl * 2.5) + t * (4.2 + fl * 2.2));
      vec2 id = floor(sp);
      vec2 gv = fract(sp);
      float rnd = hash21(id + fl * 31.3);
      if (rnd > 0.58) {
        float xPos = 0.2 + 0.6 * hash11(id.x + id.y * 13.7 + fl);
        float dx = abs(gv.x - xPos);
        float streak = smoothstep(0.06, 0.0, dx) * smoothstep(0.0, 0.3, gv.y) * smoothstep(1.0, 0.55, gv.y);
        float a = streak * (0.35 - fl * 0.1);
        alpha += a;
        rgb += vec3(0.72, 0.88, 1.0) * a;
      }
    }
    alpha = clamp(alpha * intensity, 0.0, 0.72);
    rgb = clamp(rgb * intensity, 0.0, alpha);
  } else if (u_sceneEffect == 3) {
    // 3: starfield — outward radial star warp
    vec2 cp = (uv - 0.5) * vec2(aspect, 1.0);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float depth = fract(fi * 0.25 + t * 0.16);
      float scale = mix(18.0, 2.2, depth);
      float fade = sin(depth * 3.14159265);
      vec2 gp = cp * scale;
      vec2 id = floor(gp);
      vec2 gv = fract(gp) - 0.5;
      float rnd = hash21(id + fi * 41.9);
      if (rnd > 0.72) {
        vec2 off = (vec2(hash21(id + 1.7), hash21(id + 6.3)) - 0.5) * 0.65;
        float d = length(gv - off);
        float s = smoothstep(0.11, 0.015, d) * fade;
        vec3 starCol = mix(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.96, 0.86), fract(rnd * 11.1));
        alpha += s * 0.75;
        rgb += starCol * s * 0.75;
      }
    }
    alpha = clamp(alpha * intensity, 0.0, 0.85);
    rgb = clamp(rgb * intensity, 0.0, alpha);
  } else if (u_sceneEffect == 4) {
    // 4: fireflies — warm softly pulsing bokeh sparks
    float scale = 7.0;
    vec2 drift = vec2(sin(t * 0.45) * 0.18, cos(t * 0.35) * 0.14);
    vec2 sp = (p + drift) * scale;
    vec2 id = floor(sp);
    vec2 gv = fract(sp) - 0.5;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 cell = vec2(float(x), float(y));
        vec2 cid = id + cell;
        float rnd = hash21(cid);
        if (rnd > 0.68) {
          vec2 off = vec2(
            sin(t * (0.9 + rnd) + rnd * 12.0) * 0.28,
            cos(t * (0.8 + rnd * 0.7) + rnd * 9.0) * 0.28
          );
          float pulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(t * (2.2 + rnd * 2.5) + rnd * 31.0));
          float d = length(gv - cell - off);
          float glow = exp(-d * d * 24.0) * pulse * (0.8 + u_audioBands.x * 0.45);
          alpha += glow * 0.55;
          rgb += vec3(1.0, 0.88, 0.38) * glow * 0.65;
        }
      }
    }
    alpha = clamp(alpha * intensity, 0.0, 0.85);
    rgb = clamp(rgb * intensity, 0.0, alpha);
  } else if (u_sceneEffect == 5) {
    // 5: confetti — colorful tumbling falling strips
    float scale = 11.0;
    vec2 sp = vec2(p.x + sin(t * 0.6 + p.y * 2.0) * 0.04, p.y + t * 0.26);
    vec2 id = floor(sp * scale);
    vec2 gv = fract(sp * scale) - 0.5;
    float rnd = hash21(id);
    if (rnd > 0.52) {
      float ang = t * (2.0 + rnd * 3.0) + rnd * 6.2831;
      mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
      vec2 q = rot * (gv - (vec2(hash21(id + 2.3), hash21(id + 8.7)) - 0.5) * 0.45);
      vec2 size = vec2(0.16, 0.075);
      vec2 bd = abs(q) - size;
      float m = smoothstep(0.02, 0.0, max(bd.x, bd.y));
      vec3 col = vec3(0.95, 0.28, 0.22);
      float cSel = fract(rnd * 5.7);
      if (cSel > 0.66) col = vec3(0.22, 0.68, 0.98);
      else if (cSel > 0.33) col = vec3(0.98, 0.82, 0.16);
      alpha = clamp(m * 0.78 * intensity, 0.0, 0.82);
      rgb = col * alpha;
    }
  } else if (u_sceneEffect == 6) {
    // 6: hearts — rising soft heart silhouettes
    float scale = 6.5;
    vec2 sp = vec2(p.x + sin(t * 0.7 + p.y * 1.5) * 0.05, p.y - t * 0.18);
    vec2 id = floor(sp * scale);
    vec2 gv = fract(sp * scale) - 0.5;
    float rnd = hash21(id);
    if (rnd > 0.66) {
      vec2 hp = (gv - (vec2(hash21(id + 4.1), hash21(id + 7.9)) - 0.5) * 0.35) * 3.4;
      hp.y = hp.y + 0.4;
      float d = sdHeart(hp);
      float m = smoothstep(0.06, -0.04, d) * 0.62;
      vec3 col = mix(vec3(1.0, 0.32, 0.54), vec3(1.0, 0.55, 0.72), fract(rnd * 3.3));
      alpha = clamp(m * intensity, 0.0, 0.78);
      rgb = col * alpha;
    }
  } else if (u_sceneEffect == 7) {
    // 7: matrix — cascading vertical digital rain columns
    float cols = 42.0;
    float colId = floor(uv.x * cols);
    float colX = fract(uv.x * cols) - 0.5;
    float speed = 0.25 + hash11(colId * 7.1) * 0.45;
    float headY = fract(1.0 - (t * speed + hash11(colId * 13.7)));
    float dy = fract(uv.y - headY);
    float trail = smoothstep(0.45, 0.0, dy) * smoothstep(0.0, 0.02, dy);
    float glyphCell = step(0.28, hash21(vec2(colId, floor(uv.y * 36.0 + t * 6.0))));
    float colMask = smoothstep(0.32, 0.08, abs(colX));
    float head = smoothstep(0.035, 0.0, dy) * colMask;
    float a = (trail * 0.48 * glyphCell * colMask + head * 0.7) * intensity;
    alpha = clamp(a, 0.0, 0.78);
    rgb = mix(vec3(0.08, 0.92, 0.36), vec3(0.82, 1.0, 0.88), clamp(head * 1.4, 0.0, 1.0)) * alpha;
  } else if (u_sceneEffect == 8) {
    // 8: old-movie — vignette, subtle grain, flicker, and vertical scratches
    vec2 cp = uv - 0.5;
    float r = length(cp * vec2(1.1, 1.0));
    float vignette = smoothstep(0.36, 0.78, r) * 0.62;
    float flickerTick = floor(t * 14.0);
    float flicker = 0.06 * (hash11(flickerTick) - 0.5);
    float grain = (hash21(gl_FragCoord.xy + flickerTick * 37.0) - 0.5) * 0.14;
    float scratchX = hash11(flickerTick * 3.7);
    float scratch = smoothstep(0.0025, 0.0, abs(uv.x - scratchX)) * step(0.55, hash11(flickerTick * 9.3)) * 0.32;
    float shade = clamp(vignette + flicker + abs(grain) * 0.45, 0.0, 0.75) * intensity;
    alpha = clamp(shade + scratch * intensity, 0.0, 0.82);
    vec3 sepia = vec3(0.11, 0.09, 0.06) * shade;
    vec3 scratchCol = vec3(0.85, 0.80, 0.70) * scratch * intensity;
    rgb = clamp(sepia + scratchCol, 0.0, alpha);
  }

  fragColor = vec4(rgb, alpha);
}
`;

export const GLYPH_VERT_SRC = `#version 300 es
precision highp float;

// Unit quad vertex (0..1)
layout(location = 0) in vec2 a_corner;

// Per-instance attributes
layout(location = 1) in vec4 a_rect;      // x, y, w, h in canvas pixels
layout(location = 2) in vec4 a_uvRect;    // u0, v0, u1, v1 in atlas
layout(location = 3) in vec4 a_anim;      // karaokeProg, glow, alpha, chromaSplit
layout(location = 4) in vec2 a_rotScale;  // rotationRad, scale
layout(location = 5) in float a_skew;     // horizontal italic skew factor (0 = normal)
layout(location = 6) in vec3 a_rot3d;     // per-glyph pitch(rx rad), yaw(ry rad), depth(tz px)

uniform vec2 u_resolution;
uniform mat4 u_cueTransform;

out vec2 v_uv;
out vec2 v_localUv;
out float v_karaokeProg;
out float v_glow;
out float v_alpha;
out float v_chromaSplit;

void main() {
  vec2 centered = (a_corner - 0.5) * a_rect.zw * a_rotScale.y;
  centered.x += (0.5 - a_corner.y) * a_rect.w * a_rotScale.y * a_skew;
  float cz = cos(a_rotScale.x);
  float sz = sin(a_rotScale.x);
  vec3 p3 = vec3(
    centered.x * cz - centered.y * sz,
    centered.x * sz + centered.y * cz,
    0.0
  );

  // Per-glyph 3D pitch (X) and yaw (Y) around each glyph center
  float cx = cos(a_rot3d.x);
  float sx = sin(a_rot3d.x);
  p3 = vec3(p3.x, p3.y * cx - p3.z * sx, p3.y * sx + p3.z * cx);

  float cy = cos(a_rot3d.y);
  float sy = sin(a_rot3d.y);
  p3 = vec3(p3.x * cy + p3.z * sy, p3.y, -p3.x * sy + p3.z * cy);

  vec2 centerPos = a_rect.xy + a_rect.zw * 0.5;
  vec3 worldPos = vec3(centerPos + p3.xy, p3.z + a_rot3d.z);

  vec4 clipPos = u_cueTransform * vec4(worldPos, 1.0);
  float safeW = max(clipPos.w, 0.05);

  v_uv = mix(a_uvRect.xy, a_uvRect.zw, a_corner);
  v_localUv = a_corner;
  v_karaokeProg = a_anim.x;
  v_glow = a_anim.y;
  v_alpha = a_anim.z;
  v_chromaSplit = a_anim.w;

  gl_Position = vec4(clipPos.xy, clipPos.z, safeW);
}
`;

export const GLYPH_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localUv;
in float v_karaokeProg;
in float v_glow;
in float v_alpha;
in float v_chromaSplit;

out vec4 fragColor;

uniform sampler2D u_atlas;
uniform vec2 u_atlasTexel;
uniform vec4 u_baseColor;
uniform vec4 u_karaokeColor;
uniform vec4 u_outlineColor;
uniform vec4 u_shadowColor;
uniform float u_outlineWidth;
uniform float u_outlineSoftness;
uniform vec2 u_shadowOffset;
uniform float u_glowRadius;
uniform float u_chromaOffset;
uniform vec4 u_audioBands; // bass, mid, treble, rms
uniform float u_time;

void main() {
  vec2 sampleRG = texture(u_atlas, v_uv).rg;
  float sdf = sampleRG.r;
  float crispAlpha = sampleRG.g;

  // Anti-aliased SDF edge (0.5 is glyph boundary)
  float edgeWidth = max(fwidth(sdf), 0.025) * u_outlineSoftness;
  float fillMask = smoothstep(0.5 - edgeWidth, 0.5 + edgeWidth, sdf);
  fillMask = max(fillMask, crispAlpha * 0.92);

  // SDF Outline
  float outThreshold = clamp(0.5 - u_outlineWidth * 0.045, 0.06, 0.49);
  float outlineMask = smoothstep(outThreshold - edgeWidth, outThreshold + edgeWidth, sdf);

  // Soft Drop Shadow via UV offset
  vec2 shadowUv = v_uv - u_shadowOffset * u_atlasTexel * 0.45;
  float shadowSdf = texture(u_atlas, shadowUv).r;
  float shadowMask = smoothstep(outThreshold - 0.12, outThreshold + 0.08, shadowSdf);

  // Karaoke horizontal wipe inside each glyph + syllable glow pulse
  float wipeEdge = smoothstep(v_karaokeProg - 0.14, v_karaokeProg + 0.04, v_localUv.x);
  float kFill = 1.0 - wipeEdge;
  vec3 fillRgb = mix(u_baseColor.rgb, u_karaokeColor.rgb, kFill);

  // Chromatic aberration split when active
  float totalChroma = (v_chromaSplit + u_chromaOffset * v_glow) * u_atlasTexel.x * 1.4;
  if (totalChroma > 0.0001) {
    float rMask = texture(u_atlas, v_uv + vec2(totalChroma, 0.0)).r;
    float bMask = texture(u_atlas, v_uv - vec2(totalChroma, 0.0)).r;
    float rEdge = smoothstep(0.46, 0.54, rMask);
    float bEdge = smoothstep(0.46, 0.54, bMask);
    fillRgb.r = max(fillRgb.r, rEdge * 0.95);
    fillRgb.b = max(fillRgb.b, bEdge * 0.95);
    fillMask = max(fillMask, max(rEdge, bEdge) * 0.72);
  }

  // Halo glow around active karaoke syllables
  float haloStart = clamp(outThreshold - 0.18 * u_glowRadius, 0.02, outThreshold);
  float haloMask = smoothstep(haloStart, outThreshold, sdf) * v_glow;

  // Composite back-to-front: shadow -> halo glow -> outline -> fill
  vec4 outCol = vec4(0.0);

  vec4 sh = vec4(u_shadowColor.rgb, u_shadowColor.a * shadowMask);
  outCol = sh;

  vec4 glw = vec4(u_karaokeColor.rgb * 1.25, haloMask * 0.65);
  outCol.rgb = glw.rgb * glw.a + outCol.rgb * (1.0 - glw.a);
  outCol.a = glw.a + outCol.a * (1.0 - glw.a);

  float onlyOutline = clamp(outlineMask - fillMask, 0.0, 1.0);
  vec4 ol = vec4(u_outlineColor.rgb, u_outlineColor.a * onlyOutline);
  outCol.rgb = ol.rgb * ol.a + outCol.rgb * (1.0 - ol.a);
  outCol.a = ol.a + outCol.a * (1.0 - ol.a);

  vec4 fg = vec4(fillRgb + u_karaokeColor.rgb * (v_glow * 0.22), fillMask);
  outCol.rgb = fg.rgb * fg.a + outCol.rgb * (1.0 - fg.a);
  outCol.a = fg.a + outCol.a * (1.0 - fg.a);

  outCol.a *= v_alpha;
  outCol.rgb *= v_alpha;

  if (outCol.a < 0.004) discard;
  fragColor = outCol;
}
`;

export const OVERLAY_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner;

uniform vec2 u_resolution;
uniform vec4 u_overlayRect; // x, y, w, h in top-left canvas pixels
uniform float u_rotation;   // rotation radians around quad center

out vec2 v_uv;

void main() {
  vec2 center = u_overlayRect.xy + u_overlayRect.zw * 0.5;
  vec2 local = (a_corner - 0.5) * u_overlayRect.zw;
  float c = cos(u_rotation);
  float s = sin(u_rotation);
  vec2 rotated = vec2(
    local.x * c - local.y * s,
    local.x * s + local.y * c
  );
  vec2 pixelPos = center + rotated;
  vec2 ndc = (pixelPos / max(u_resolution, vec2(1.0))) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  v_uv = a_corner;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

export const OVERLAY_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_overlayTex;
uniform float u_opacity;

void main() {
  vec4 c = texture(u_overlayTex, v_uv);
  float a = c.a * clamp(u_opacity, 0.0, 1.0);
  if (a < 0.004) discard;
  fragColor = vec4(c.rgb * a, a);
}
`;

export interface ShaderPreset {
  id: string;
  name: string;
  description: string;
  fragSrc: string;
}

export const SHADER_PRESETS: ShaderPreset[] = [
  {
    id: 'default-sdf',
    name: 'Bauhaus SDF Karaoke',
    description: 'Clean SDF outline, soft drop shadow, horizontal karaoke wipe, and syllable halo glow.',
    fragSrc: GLYPH_FRAG_SRC,
  },
  {
    id: 'audio-pulse',
    name: 'Audio Pulse Reactive',
    description: 'Uses u_audioBands (x=bass, y=mid, z=treble, w=rms) + u_time to pulse halo radius, chroma split, and luminous sweep.',
    fragSrc: `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localUv;
in float v_karaokeProg;
in float v_glow;
in float v_alpha;
in float v_chromaSplit;

out vec4 fragColor;

uniform sampler2D u_atlas;
uniform vec2 u_atlasTexel;
uniform vec4 u_baseColor;
uniform vec4 u_karaokeColor;
uniform vec4 u_outlineColor;
uniform vec4 u_shadowColor;
uniform float u_outlineWidth;
uniform float u_outlineSoftness;
uniform vec2 u_shadowOffset;
uniform float u_glowRadius;
uniform float u_chromaOffset;
uniform vec4 u_audioBands; // bass, mid, treble, rms
uniform float u_time;

void main() {
  vec2 sampleRG = texture(u_atlas, v_uv).rg;
  float sdf = sampleRG.r;
  float crispAlpha = sampleRG.g;

  float bass = u_audioBands.x;
  float mid = u_audioBands.y;
  float treble = u_audioBands.z;
  float rms = u_audioBands.w;

  float edgeWidth = max(fwidth(sdf), 0.025) * u_outlineSoftness;
  float fillMask = max(smoothstep(0.5 - edgeWidth, 0.5 + edgeWidth, sdf), crispAlpha * 0.92);

  float outThreshold = clamp(0.5 - (u_outlineWidth + bass * 1.4) * 0.045, 0.05, 0.49);
  float outlineMask = smoothstep(outThreshold - edgeWidth, outThreshold + edgeWidth, sdf);

  // Beat-driven spatial shimmer sweep across glyphs
  float wave = 0.5 + 0.5 * sin(v_localUv.x * 6.2831 - u_time * 5.0);
  float wipe = 1.0 - smoothstep(v_karaokeProg - 0.14, v_karaokeProg + 0.05, v_localUv.x);
  vec3 reactiveTint = mix(u_baseColor.rgb, u_karaokeColor.rgb, clamp(wipe + mid * wave * 0.55, 0.0, 1.0));

  // Treble + RMS chromatic split
  float chroma = (v_chromaSplit + (u_chromaOffset * (0.35 + treble * 1.8))) * u_atlasTexel.x * 1.6;
  if (chroma > 0.0001) {
    float rEdge = smoothstep(0.45, 0.55, texture(u_atlas, v_uv + vec2(chroma, 0.0)).r);
    float bEdge = smoothstep(0.45, 0.55, texture(u_atlas, v_uv - vec2(chroma, 0.0)).r);
    reactiveTint.r = max(reactiveTint.r, rEdge * (0.85 + treble * 0.35));
    reactiveTint.b = max(reactiveTint.b, bEdge * (0.85 + bass * 0.35));
    fillMask = max(fillMask, max(rEdge, bEdge) * 0.72);
  }

  // Bass-expanded SDF outer halo
  float haloSpan = clamp(0.18 * u_glowRadius * (1.0 + bass * 1.35 + rms * 0.5), 0.02, 0.44);
  float haloStart = clamp(outThreshold - haloSpan, 0.02, outThreshold);
  float haloEnergy = max(v_glow, bass * 0.95 + rms * 0.45);
  float haloMask = smoothstep(haloStart, outThreshold, sdf) * haloEnergy;

  vec2 shadowUv = v_uv - u_shadowOffset * u_atlasTexel * 0.45;
  float shadowMask = smoothstep(outThreshold - 0.12, outThreshold + 0.08, texture(u_atlas, shadowUv).r);

  vec4 outCol = vec4(u_shadowColor.rgb * (u_shadowColor.a * shadowMask), u_shadowColor.a * shadowMask);

  vec4 glw = vec4(u_karaokeColor.rgb * (1.25 + mid * 0.6), clamp(haloMask * 0.78, 0.0, 0.95));
  outCol.rgb = glw.rgb * glw.a + outCol.rgb * (1.0 - glw.a);
  outCol.a = glw.a + outCol.a * (1.0 - glw.a);

  float onlyOutline = clamp(outlineMask - fillMask, 0.0, 1.0);
  vec4 ol = vec4(u_outlineColor.rgb, u_outlineColor.a * onlyOutline);
  outCol.rgb = ol.rgb * ol.a + outCol.rgb * (1.0 - ol.a);
  outCol.a = ol.a + outCol.a * (1.0 - ol.a);

  vec4 fg = vec4(reactiveTint + u_karaokeColor.rgb * (v_glow * 0.20 + rms * 0.32), fillMask);
  outCol.rgb = fg.rgb * fg.a + outCol.rgb * (1.0 - fg.a);
  outCol.a = fg.a + outCol.a * (1.0 - fg.a);

  outCol.a *= v_alpha;
  outCol.rgb *= v_alpha;
  if (outCol.a < 0.004) discard;
  fragColor = outCol;
}
`,
  },
  {
    id: 'neon-scanline',
    name: 'Broadcast Scanline Pulse',
    description: 'Adds crisp CRT scanline modulation and luminous rim highlight across active karaoke glyphs.',
    fragSrc: `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localUv;
in float v_karaokeProg;
in float v_glow;
in float v_alpha;
in float v_chromaSplit;

out vec4 fragColor;

uniform sampler2D u_atlas;
uniform vec2 u_atlasTexel;
uniform vec4 u_baseColor;
uniform vec4 u_karaokeColor;
uniform vec4 u_outlineColor;
uniform vec4 u_shadowColor;
uniform float u_outlineWidth;
uniform float u_outlineSoftness;
uniform vec2 u_shadowOffset;
uniform float u_glowRadius;
uniform float u_chromaOffset;
uniform vec4 u_audioBands;
uniform float u_time;

void main() {
  vec2 sampleRG = texture(u_atlas, v_uv).rg;
  float sdf = sampleRG.r;
  float crispAlpha = sampleRG.g;

  float edgeWidth = max(fwidth(sdf), 0.025) * u_outlineSoftness;
  float fillMask = max(smoothstep(0.5 - edgeWidth, 0.5 + edgeWidth, sdf), crispAlpha * 0.9);
  float outThreshold = clamp(0.5 - u_outlineWidth * 0.045, 0.06, 0.49);
  float outlineMask = smoothstep(outThreshold - edgeWidth, outThreshold + edgeWidth, sdf);

  float scan = 0.85 + 0.15 * sin(gl_FragCoord.y * 1.4);
  float wipe = 1.0 - smoothstep(v_karaokeProg - 0.12, v_karaokeProg + 0.05, v_localUv.x);
  vec3 fillRgb = mix(u_baseColor.rgb, u_karaokeColor.rgb * 1.15, wipe) * scan;

  float haloStart = clamp(outThreshold - 0.22 * u_glowRadius, 0.02, outThreshold);
  float haloMask = smoothstep(haloStart, outThreshold, sdf) * (v_glow + u_audioBands.x * 0.35);

  vec4 outCol = vec4(0.0);
  vec4 glw = vec4(u_karaokeColor.rgb * 1.2, clamp(haloMask * 0.72, 0.0, 0.95));
  outCol.rgb = glw.rgb * glw.a;
  outCol.a = glw.a;

  float onlyOutline = clamp(outlineMask - fillMask, 0.0, 1.0);
  vec4 ol = vec4(u_outlineColor.rgb, u_outlineColor.a * onlyOutline);
  outCol.rgb = ol.rgb * ol.a + outCol.rgb * (1.0 - ol.a);
  outCol.a = ol.a + outCol.a * (1.0 - ol.a);

  vec4 fg = vec4(fillRgb + u_karaokeColor.rgb * (v_glow * 0.25), fillMask);
  outCol.rgb = fg.rgb * fg.a + outCol.rgb * (1.0 - fg.a);
  outCol.a = fg.a + outCol.a * (1.0 - fg.a);

  outCol.a *= v_alpha;
  outCol.rgb *= v_alpha;

  if (outCol.a < 0.004) discard;
  fragColor = outCol;
}
`,
  },
  {
    id: 'gradient-duotone',
    name: 'Bauhaus Duotone Sweep',
    description: 'Vertical geometric gradient across glyphs that locks to the primary karaoke accent on beat.',
    fragSrc: `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localUv;
in float v_karaokeProg;
in float v_glow;
in float v_alpha;
in float v_chromaSplit;

out vec4 fragColor;

uniform sampler2D u_atlas;
uniform vec2 u_atlasTexel;
uniform vec4 u_baseColor;
uniform vec4 u_karaokeColor;
uniform vec4 u_outlineColor;
uniform vec4 u_shadowColor;
uniform float u_outlineWidth;
uniform float u_outlineSoftness;
uniform vec2 u_shadowOffset;
uniform float u_glowRadius;
uniform float u_chromaOffset;
uniform vec4 u_audioBands;
uniform float u_time;

void main() {
  vec2 sampleRG = texture(u_atlas, v_uv).rg;
  float sdf = sampleRG.r;
  float crispAlpha = sampleRG.g;

  float edgeWidth = max(fwidth(sdf), 0.025) * u_outlineSoftness;
  float fillMask = max(smoothstep(0.5 - edgeWidth, 0.5 + edgeWidth, sdf), crispAlpha * 0.92);
  float outThreshold = clamp(0.5 - u_outlineWidth * 0.045, 0.06, 0.49);
  float outlineMask = smoothstep(outThreshold - edgeWidth, outThreshold + edgeWidth, sdf);

  vec3 topCol = mix(u_baseColor.rgb, u_karaokeColor.rgb, 0.35 + u_audioBands.y * 0.25);
  vec3 gradCol = mix(topCol, u_baseColor.rgb * 0.78, v_localUv.y);
  float wipe = 1.0 - smoothstep(v_karaokeProg - 0.08, v_karaokeProg + 0.02, v_localUv.x);
  vec3 fillRgb = mix(gradCol, u_karaokeColor.rgb, wipe);

  vec2 shadowUv = v_uv - u_shadowOffset * u_atlasTexel * 0.5;
  float shadowMask = smoothstep(outThreshold - 0.1, outThreshold + 0.06, texture(u_atlas, shadowUv).r);

  vec4 outCol = vec4(u_shadowColor.rgb * (u_shadowColor.a * shadowMask), u_shadowColor.a * shadowMask);
  float onlyOutline = clamp(outlineMask - fillMask, 0.0, 1.0);
  vec4 ol = vec4(u_outlineColor.rgb, u_outlineColor.a * onlyOutline);
  outCol.rgb = ol.rgb * ol.a + outCol.rgb * (1.0 - ol.a);
  outCol.a = ol.a + outCol.a * (1.0 - ol.a);

  vec4 fg = vec4(fillRgb + vec3(v_glow * 0.18), fillMask);
  outCol.rgb = fg.rgb * fg.a + outCol.rgb * (1.0 - fg.a);
  outCol.a = fg.a + outCol.a * (1.0 - fg.a);

  outCol.a *= v_alpha;
  outCol.rgb *= v_alpha;
  if (outCol.a < 0.004) discard;
  fragColor = outCol;
}
`,
  },
];

