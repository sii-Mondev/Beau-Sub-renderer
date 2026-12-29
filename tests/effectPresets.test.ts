import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_EFFECT_PRESETS,
  CANVAS_SCENE_PRESETS,
  CUE_EFFECT_IDS,
  CUE_EFFECT_PRESETS,
  SCENE_EFFECT_IDS,
  SCENE_EFFECT_INDEX,
  SVG_SCENE_EFFECT_PRESETS,
  groupCueEffectPresets,
  isSvgSceneEffect,
  resolveActiveSceneEffect,
} from '../src/engine/effectPresets';
import { evaluateCue3DEffect } from '../src/engine/transform3d';
import { evaluateGlyphAnimationFallback } from '../src/engine/wasmTextPipeline';
import { parseCsSubSource, serializeCsSubDocument } from '../src/parser/csSubParser';
import { SCENE_EFFECT_FRAG_SRC } from '../src/shaders/glslShaders';
import type { SceneEffectId, StyleRule, SubtitleCue } from '../src/types/subtitle';

const EXPECTED_CANVAS_EFFECTS: SceneEffectId[] = [
  'snow',
  'rain',
  'starfield',
  'fireflies',
  'confetti',
  'hearts',
  'matrix',
  'old-movie',
];

const EXPECTED_SVG_SCENE_EFFECTS: SceneEffectId[] = [
  'light-spell-gemini',
  'light-element-2-axis',
  'light-element-3-axis',
  'light-element-4-axis',
];

test('preset registry contains all CSS cue effects, built-ins, 8 GLSL scene effects, and 4 SVG light-element overlays with unique IDs', () => {
  const cssSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'tests/advanced-effects.css'),
    'utf8'
  );
  const classMatches = Array.from(
    cssSrc.matchAll(/\.ass-effect-([a-z0-9-]+)/g),
    (m) => m[1]
  );
  const uniqueCssEffects = Array.from(new Set(classMatches)).filter(
    (name) => name !== 'rtl'
  );

  // Every CSS effect must appear either as a cue preset or canvas-wide preset
  for (const name of uniqueCssEffects) {
    const inCue = CUE_EFFECT_IDS.has(name as never);
    const inCanvas = SCENE_EFFECT_IDS.has(name as SceneEffectId);
    assert.ok(inCue || inCanvas, `Missing preset from advanced-effects.css: ${name}`);
    assert.ok(!(inCue && inCanvas), `Preset ${name} should not belong to both cue and canvas`);
  }

  assert.equal(CUE_EFFECT_PRESETS.length, 52);
  assert.equal(CUE_EFFECT_IDS.size, 52);
  assert.equal(CANVAS_SCENE_PRESETS.length, 13); // none + 8 GLSL scene effects + 4 SVG light-element overlays
  assert.equal(SVG_SCENE_EFFECT_PRESETS.length, 4);
  assert.equal(SCENE_EFFECT_IDS.size, 13);
  assert.equal(ALL_EFFECT_PRESETS.length, 65);

  for (const id of EXPECTED_CANVAS_EFFECTS) {
    assert.ok(SCENE_EFFECT_IDS.has(id), `Missing canvas effect: ${id}`);
    assert.ok(SCENE_EFFECT_INDEX[id] >= 1 && SCENE_EFFECT_INDEX[id] <= 8);
    assert.equal(isSvgSceneEffect(id), false);
  }
  for (const id of EXPECTED_SVG_SCENE_EFFECTS) {
    assert.ok(SCENE_EFFECT_IDS.has(id), `Missing SVG scene effect: ${id}`);
    assert.equal(SCENE_EFFECT_INDEX[id], 0);
    assert.equal(isSvgSceneEffect(id), true);
  }
  assert.equal(SCENE_EFFECT_INDEX.none, 0);

  const grouped = groupCueEffectPresets();
  const groupedCount = grouped.reduce((sum, g) => sum + g.items.length, 0);
  assert.equal(groupedCount, CUE_EFFECT_PRESETS.length);
});

test('csSubParser accepts all 52 cue effects and round-trips scene-effect properties', () => {
  for (const preset of CUE_EFFECT_PRESETS) {
    const src = `
<body>
  <span id="c1" class="c1">
    Hello world
    time = 00:00.00, 2.000
  </span>
</body>
<styles>
  body { font-size: 48px; }
  .c1 { effect: ${preset.id}; }
</styles>
`;
    const parsed = parseCsSubSource(src);
    assert.equal(parsed.styles['.c1'].effect, preset.id, `Failed to parse effect: ${preset.id}`);
    assert.equal(
      parsed.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning').length,
      0,
      `Unexpected diagnostic for effect ${preset.id}: ${JSON.stringify(parsed.diagnostics)}`
    );
  }

  for (const scene of [...EXPECTED_CANVAS_EFFECTS, ...EXPECTED_SVG_SCENE_EFFECTS]) {
    const src = `
<body>
  <span id="c1" class="c1">
    Scene test
    time = 00:00.00, 2.000
  </span>
</body>
<styles>
  body { font-size: 48px; scene-effect: ${scene}; scene-intensity: 1.35; scene-speed: 2.2; }
  .c1 { effect: slide-in-left; }
</styles>
`;
    const parsed = parseCsSubSource(src);
    assert.equal(parsed.styles.body.sceneEffect, scene);
    assert.equal(parsed.styles.body.sceneIntensity, 1.35);
    assert.equal(parsed.styles.body.sceneSpeed, 2.2);

    const serialized = serializeCsSubDocument(parsed);
    assert.ok(serialized.includes(`scene-effect: ${scene};`));
    assert.ok(serialized.includes('scene-intensity: 1.35;'));
    assert.ok(serialized.includes('scene-speed: 2.2;'));

    const reparsed = parseCsSubSource(serialized);
    assert.equal(reparsed.styles.body.sceneEffect, scene);
    assert.equal(reparsed.styles.body.sceneIntensity, 1.35);
    assert.equal(reparsed.styles.body.sceneSpeed, 2.2);
  }

  // Unknown scene-effect should warn and fall back to 'none'
  const bad = parseCsSubSource(`
<body>
  <span id="c1" class="body">
    Oops
    time = 00:00.00, 1.000
  </span>
</body>
<styles>
  body { scene-effect: volcanic-lava; }
</styles>
`);
  assert.equal(bad.styles.body.sceneEffect, 'none');
  assert.ok(bad.diagnostics.some((d) => d.severity === 'warning'));
});

test('resolveActiveSceneEffect prioritizes active cue over body fallback', () => {
  const cue: SubtitleCue = {
    id: 'c1',
    selector: 'cueA',
    startMs: 0,
    endMs: 2000,
    rawText: 'Test',
    syllables: [],
  };

  const baseStyle: StyleRule = {
    selector: 'body',
    fontFamily: 'Inter',
    fontSize: 48,
    letterSpacing: 0,
    color: '#FFFFFF',
    karaokeColor: '#EAB308',
    outlineColor: '#141413',
    outlineWidth: 2,
    shadowColor: '#000000',
    shadowOffset: [2, 2],
    shadowBlur: 4,
    align: 'center',
    bottomMargin: 60,
    effect: 'wipe-glow',
    effectIntensity: 1,
    effectSpeed: 1,
    sceneEffect: 'snow',
    sceneIntensity: 0.8,
    sceneSpeed: 1.2,
  };

  const styles: Record<string, StyleRule> = {
    body: { ...baseStyle },
    cueA: {
      ...baseStyle,
      selector: 'cueA',
      sceneEffect: 'matrix',
      sceneIntensity: 1.5,
      sceneSpeed: 2.0,
    },
  };

  assert.deepEqual(resolveActiveSceneEffect([cue], styles), {
    effect: 'matrix',
    intensity: 1.5,
    speed: 2.0,
  });

  // Falls back to body when cue has none
  styles.cueA.sceneEffect = 'none';
  assert.deepEqual(resolveActiveSceneEffect([cue], styles), {
    effect: 'snow',
    intensity: 0.8,
    speed: 1.2,
  });

  // Returns none when neither is set
  styles.body.sceneEffect = 'none';
  assert.deepEqual(resolveActiveSceneEffect([cue], styles), {
    effect: 'none',
    intensity: 1,
    speed: 1,
  });
});

test('all cue effect presets produce finite animation and transform outputs', () => {
  for (const preset of CUE_EFFECT_PRESETS) {
    const anim = evaluateGlyphAnimationFallback(
      0.75,
      2,
      0.4,
      1.1,
      0.0,
      2.0,
      preset.id,
      1.0,
      1.0
    );
    for (const [k, v] of Object.entries(anim)) {
      if (v !== undefined) {
        assert.ok(Number.isFinite(v), `Non-finite ${k} for ${preset.id}: ${v}`);
      }
    }

    const tr = evaluateCue3DEffect(750, 0, 2000, preset.id, 1.0, 1.0, 1080);
    if (tr) {
      for (const [k, v] of Object.entries(tr)) {
        if (typeof v === 'number') {
          assert.ok(Number.isFinite(v), `Non-finite transform ${k} for ${preset.id}: ${v}`);
        }
      }
    }
  }

  // Spot-check key behaviors
  const fadeStart = evaluateGlyphAnimationFallback(0.0, 0, 0, 1, 0, 2, 'fade-in', 1, 1);
  const fadeEnd = evaluateGlyphAnimationFallback(2.0, 0, 0, 1, 0, 2, 'fade-in', 1, 1);
  assert.equal(fadeStart.alpha, 0);
  assert.equal(fadeEnd.alpha, 1);

  const typeEarly = evaluateGlyphAnimationFallback(0.1, 4, 0.8, 1.2, 0, 2, 'typewriter', 1, 1);
  const typeLate = evaluateGlyphAnimationFallback(1.0, 4, 0.8, 1.2, 0, 2, 'typewriter', 1, 1);
  assert.equal(typeEarly.alpha, 0);
  assert.ok(typeLate.alpha > 0.9);

  const glitch = evaluateGlyphAnimationFallback(0.75, 1, 0.4, 1.1, 0, 2, 'glitch', 1, 1);
  assert.ok(glitch.chromaSplit > 0);

  const starWars = evaluateCue3DEffect(1000, 0, 4000, 'star-wars-scroll', 1, 1, 1080);
  assert.ok(starWars && (starWars.rotateXDeg ?? 0) > 20);

  const slideLeft = evaluateCue3DEffect(0, 0, 2000, 'slide-in-left', 1, 1, 1080);
  assert.ok(slideLeft && (slideLeft.translateXPx ?? 0) < -100);
});

test('SCENE_EFFECT_FRAG_SRC declares all required uniforms and balanced braces', () => {
  const requiredTokens = [
    '#version 300 es',
    'uniform vec2 u_resolution;',
    'uniform float u_time;',
    'uniform int u_sceneEffect;',
    'uniform float u_sceneIntensity;',
    'uniform float u_sceneSpeed;',
    'uniform vec4 u_audioBands;',
    'fragColor = vec4(rgb, alpha);',
  ];
  for (const token of requiredTokens) {
    assert.ok(SCENE_EFFECT_FRAG_SRC.includes(token), `Missing shader token: ${token}`);
  }
  const opens = (SCENE_EFFECT_FRAG_SRC.match(/\{/g) ?? []).length;
  const closes = (SCENE_EFFECT_FRAG_SRC.match(/\}/g) ?? []).length;
  assert.equal(opens, closes, 'Unbalanced braces in SCENE_EFFECT_FRAG_SRC');
  for (let i = 1; i <= 8; i++) {
    assert.ok(
      SCENE_EFFECT_FRAG_SRC.includes(`u_sceneEffect == ${i}`),
      `Missing shader branch for u_sceneEffect == ${i}`
    );
  }
});

test('light-element SVG overlay CSS and component define all four presets with valid xmlns', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  const comp = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LightSpellSvgOverlay.tsx'),
    'utf8'
  );
  assert.ok(comp.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!comp.includes('xmlns="http://w3.org"'));
  for (const cls of [
    'light-spell-stage-overlay--gemini',
    'light-element-spell--2-axis',
    'light-element-spell--3-axis',
    'light-element-spell--4-axis',
    '@keyframes geminiDrawStroke',
    '@keyframes geminiInkToLight',
    '@keyframes geminiIgniteGlow',
    '@keyframes geminiSlowSpin',
    '@keyframes light-spell-draw',
    '@keyframes light-spell-arrive',
    '@keyframes light-spell-breathe',
    '@keyframes light-spell-core',
  ]) {
    assert.ok(css.includes(cls), `Missing CSS token: ${cls}`);
  }
});
