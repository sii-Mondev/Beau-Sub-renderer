import type {
  EffectId,
  LightSpellEffectId,
  SceneCue,
  SceneEffectId,
  StyleRule,
  SubtitleCue,
  SvgCue,
} from '../types/subtitleModel';

export type EffectScope = 'cue' | 'canvas';

export type EffectSubgroup =
  | 'Built-In'
  | 'Burn-In'
  | 'Motion & Entrance'
  | 'Word & Karaoke'
  | 'Stylized & Glitch'
  | '3D & Cinematic'
  | 'Light Spell'
  | 'SVG Vector'
  | 'Atmospheric & Overlay';

export interface EffectPresetMeta {
  id: EffectId | SceneEffectId;
  label: string;
  scope: EffectScope;
  subgroup: EffectSubgroup;
  summary: string;
}

export const CUE_EFFECT_PRESETS: readonly EffectPresetMeta[] = [
  // Built-In (8 text + 2 SVG)
  { id: 'wipe-glow', label: 'wipe-glow', scope: 'cue', subgroup: 'Built-In', summary: 'Baseline karaoke wipe with subtle lift and glow' },
  { id: 'kinetic-wave', label: 'kinetic-wave', scope: 'cue', subgroup: 'Built-In', summary: 'Continuous traveling glyph wave with mild tilt' },
  { id: 'elastic-pop', label: 'elastic-pop', scope: 'cue', subgroup: 'Built-In', summary: 'Smooth elastic syllable bounce and glow' },
  { id: 'chromatic-split', label: 'chromatic-split', scope: 'cue', subgroup: 'Built-In', summary: 'RGB chroma jitter driven by active syllable' },
  { id: 'bauhaus-slide', label: 'bauhaus-slide', scope: 'cue', subgroup: 'Built-In', summary: 'Crisp horizontal slide-in entrance' },
  { id: 'tilt-crawl', label: 'tilt-crawl', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Tilted perspective crawl plane' },
  { id: 'flip-3d', label: 'flip-3d', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Staggered per-glyph 3D pitch flip-in' },
  { id: 'carousel-3d', label: 'carousel-3d', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Gentle orbiting 3D yaw and pitch sway' },
  { id: 'svg-rotate', label: 'svg-rotate', scope: 'cue', subgroup: 'SVG Vector', summary: 'Continuous rotation for <svg> elements' },
  { id: 'svg-swing', label: 'svg-swing', scope: 'cue', subgroup: 'SVG Vector', summary: 'Pendulum swing for <svg> elements' },

  // Burn-In (8 presets from advanced-effects.css)
  { id: 'fade', label: 'fade', scope: 'cue', subgroup: 'Burn-In', summary: 'Normalized 10% fade-in and 10% fade-out' },
  { id: 'font-size-change', label: 'font-size-change', scope: 'cue', subgroup: 'Burn-In', summary: 'Grows smoothly from 100% to 120% scale' },
  { id: 'font-kerning', label: 'font-kerning', scope: 'cue', subgroup: 'Burn-In', summary: 'Expands letter tracking progressively' },
  { id: 'scroll-up', label: 'scroll-up', scope: 'cue', subgroup: 'Burn-In', summary: 'Rises upward into resting baseline' },
  { id: 'scroll-down', label: 'scroll-down', scope: 'cue', subgroup: 'Burn-In', summary: 'Drops downward into resting baseline' },
  { id: 'rotate-in', label: 'rotate-in', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Perspective X-axis pitch-in from -30° to 0°' },
  { id: 'tilt-bounce', label: 'tilt-bounce', scope: 'cue', subgroup: 'Burn-In', summary: 'Damped angular wobble (-10° to 0°)' },
  { id: 'font-size-bounce-in', label: 'font-size-bounce-in', scope: 'cue', subgroup: 'Burn-In', summary: 'Stepped scale pop (50% → 120% → 90% → 100%)' },

  // Motion & Entrance (9)
  { id: 'fade-in', label: 'fade-in', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Linear opacity fade from 0 to 1' },
  { id: 'fade-out', label: 'fade-out', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Linear opacity fade from 1 to 0' },
  { id: 'fade-in-out', label: 'fade-in-out', scope: 'cue', subgroup: 'Motion & Entrance', summary: '15% fade-in, hold, and 15% fade-out' },
  { id: 'slide-in-left', label: 'slide-in-left', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Enters swiftly from off-screen left' },
  { id: 'slide-in-right', label: 'slide-in-right', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Enters swiftly from off-screen right' },
  { id: 'bounce-in', label: 'bounce-in', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Scales from 0.25× with overshoot bounce' },
  { id: 'slow-zoom-in', label: 'slow-zoom-in', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Subtle cinematic zoom from 0.8× to 1.0×' },
  { id: 'slow-zoom-out', label: 'slow-zoom-out', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'Subtle pull-back from 1.2× to 1.0×' },
  { id: 'tv-close', label: 'tv-close', scope: 'cue', subgroup: 'Motion & Entrance', summary: 'CRT vertical collapse into a thin line' },

  // Word & Karaoke (14)
  { id: 'typewriter', label: 'typewriter', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Hard step-by-step character reveal' },
  { id: 'typewriter-highlight', label: 'typewriter-highlight', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Typewriter reveal with active glow flash' },
  { id: 'word-by-word', label: 'word-by-word', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Syllables rise sequentially into place' },
  { id: 'karaoke', label: 'karaoke', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Progressive horizontal karaoke color fill' },
  { id: 'fancy-karaoke', label: 'fancy-karaoke', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Karaoke fill with lifted arc and stronger glow' },
  { id: 'smooth-fill', label: 'smooth-fill', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Gentle smooth-eased color wipe' },
  { id: 'word-pop', label: 'word-pop', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Staggered pop-in bounce per syllable' },
  { id: 'single-word-pop', label: 'single-word-pop', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Focused punchy pop on active syllable only' },
  { id: 'highlight-box', label: 'highlight-box', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Active syllable glows inside a bright pulse' },
  { id: 'bold-captions', label: 'bold-captions', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Heavy high-impact caption presence' },
  { id: 'blur-in-words', label: 'blur-in-words', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Vertical stretch and blur-to-sharp reveal' },
  { id: 'scramble-reveal', label: 'scramble-reveal', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Stepped tracking and shimmer settle reveal' },
  { id: 'word-spacing', label: 'word-spacing', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Wide letter spacing converges to normal' },
  { id: 'audio-text-pulse', label: 'audio-text-pulse', scope: 'cue', subgroup: 'Word & Karaoke', summary: 'Rhythmic bass-reactive scale and glow pulse' },

  // Stylized & Glitch (5)
  { id: 'rainbow-pulse', label: 'rainbow-pulse', scope: 'cue', subgroup: 'Stylized & Glitch', summary: 'Alternating high-chroma shimmer wave' },
  { id: 'wave', label: 'wave', scope: 'cue', subgroup: 'Stylized & Glitch', summary: 'Vertical elastic wave across glyphs' },
  { id: 'wave-blue', label: 'wave-blue', scope: 'cue', subgroup: 'Stylized & Glitch', summary: 'Cool drifting glow wave with soft blur' },
  { id: 'glitch', label: 'glitch', scope: 'cue', subgroup: 'Stylized & Glitch', summary: 'Stepped RGB chromatic jitter burst' },
  { id: 'neon-burst', label: 'neon-burst', scope: 'cue', subgroup: 'Stylized & Glitch', summary: 'Scale-up pop with electric bloom flash' },

  // 3D & Cinematic (6 extra + 3 built-in above = 9 total in subgroup)
  { id: 'rolling-captions', label: 'rolling-captions', scope: 'cue', subgroup: '3D & Cinematic', summary: '3D X-axis roll-up entrance (70° → 0°)' },
  { id: 'word-flip-3d', label: 'word-flip-3d', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Per-glyph 3D flip from -90° to flat' },
  { id: 'cinematic-title', label: 'cinematic-title', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Tracking collapse with blur-to-crisp fade-in' },
  { id: 'lower-third', label: 'lower-third', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Broadcast lower-third slide from left' },
  { id: 'star-wars-scroll', label: 'star-wars-scroll', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Deep perspective Star Wars-style crawl' },
  { id: 'end-credits-scroll', label: 'end-credits-scroll', scope: 'cue', subgroup: '3D & Cinematic', summary: 'Full-height vertical end-credits scroll' },
];

export function getPresetDefaultDurationMs(
  _scope: 'cue' | 'scene',
  id: EffectId | SceneEffectId
): number {
  if (id === 'light-spell-gemini') return 6000;
  return 3000;
}

export const CANVAS_SCENE_PRESETS: readonly EffectPresetMeta[] = [
  { id: 'none', label: 'none', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Disable fullscreen ambient scene overlay' },
  { id: 'snow', label: 'snow', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Soft falling snowflakes with wind drift' },
  { id: 'rain', label: 'rain', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Angled streaking rain layers' },
  { id: 'starfield', label: 'starfield', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Outward radial starfield drift' },
  { id: 'fireflies', label: 'fireflies', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Warm glowing drifting sparks' },
  { id: 'confetti', label: 'confetti', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Multi-color falling confetti ribbons' },
  { id: 'hearts', label: 'hearts', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Floating rising heart silhouettes' },
  { id: 'matrix', label: 'matrix', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Vertical digital rain scan columns' },
  { id: 'old-movie', label: 'old-movie', scope: 'canvas', subgroup: 'Atmospheric & Overlay', summary: 'Film vignette, grain, flicker, and scratches' },

  // Light Spell (4 animated geometric SVG canvas-wide overlays)
  { id: 'light-spell-gemini', label: 'light-spell-gemini', scope: 'canvas', subgroup: 'Light Spell', summary: 'Hand-drawn ink-to-light 3-axis sigil (6.0s)' },
  { id: 'light-element-2-axis', label: 'light-element-2-axis', scope: 'canvas', subgroup: 'Light Spell', summary: 'Two-axis crossbeam light mandala' },
  { id: 'light-element-3-axis', label: 'light-element-3-axis', scope: 'canvas', subgroup: 'Light Spell', summary: 'Three-axis triangular prism light array' },
  { id: 'light-element-4-axis', label: 'light-element-4-axis', scope: 'canvas', subgroup: 'Light Spell', summary: 'Four-axis compass starlight seal' },
];

export const ALL_EFFECT_PRESETS: readonly EffectPresetMeta[] = [
  ...CUE_EFFECT_PRESETS,
  ...CANVAS_SCENE_PRESETS,
];

export const CUE_EFFECT_IDS = new Set<EffectId>(
  CUE_EFFECT_PRESETS.map((p) => p.id as EffectId)
);

export const SCENE_EFFECT_IDS = new Set<SceneEffectId>(
  CANVAS_SCENE_PRESETS.map((p) => p.id as SceneEffectId)
);

export const LIGHT_SPELL_EFFECT_IDS = new Set<LightSpellEffectId>([
  'light-spell-gemini',
  'light-element-2-axis',
  'light-element-3-axis',
  'light-element-4-axis',
]);

export function isLightSpellEffect(
  effect: SceneEffectId | undefined
): effect is LightSpellEffectId {
  return Boolean(effect && LIGHT_SPELL_EFFECT_IDS.has(effect as LightSpellEffectId));
}

export const SCENE_EFFECT_INDEX: Record<SceneEffectId, number> = {
  none: 0,
  snow: 1,
  rain: 2,
  starfield: 3,
  fireflies: 4,
  confetti: 5,
  hearts: 6,
  matrix: 7,
  'old-movie': 8,
  'light-spell-gemini': 9,
  'light-element-2-axis': 10,
  'light-element-3-axis': 11,
  'light-element-4-axis': 12,
};

export const CUE_EFFECT_SUBGROUP_ORDER: readonly EffectSubgroup[] = [
  'Built-In',
  'Burn-In',
  'Motion & Entrance',
  'Word & Karaoke',
  'Stylized & Glitch',
  '3D & Cinematic',
  'SVG Vector',
];

export function groupCueEffectPresets(): Array<{ subgroup: EffectSubgroup; items: EffectPresetMeta[] }> {
  return CUE_EFFECT_SUBGROUP_ORDER.map((subgroup) => ({
    subgroup,
    items: CUE_EFFECT_PRESETS.filter((p) => p.subgroup === subgroup),
  })).filter((g) => g.items.length > 0);
}

/**
 * Resolves the active canvas-wide scene effect for the current frame.
 * Priority:
 *   1. First active timed <scene> cue with a non-'none' `sceneEffect`
 *   2. First active dialog cue's explicit non-'none' `sceneEffect`
 *   3. Global `body.sceneEffect`
 */
export function resolveActiveSceneEffect(
  activeCues: SubtitleCue[],
  styles: Record<string, StyleRule>,
  activeSceneCues: SceneCue[] = []
): { effect: SceneEffectId; intensity: number; speed: number } {
  for (const sceneCue of activeSceneCues) {
    const st = styles[sceneCue.selector];
    if (st?.sceneEffect && st.sceneEffect !== 'none') {
      return {
        effect: st.sceneEffect,
        intensity: Math.max(0, Math.min(3, st.sceneIntensity ?? 1)),
        speed: Math.max(0.1, Math.min(4, st.sceneSpeed ?? 1)),
      };
    }
  }
  for (const cue of activeCues) {
    const st = styles[cue.selector];
    if (st?.sceneEffect && st.sceneEffect !== 'none') {
      return {
        effect: st.sceneEffect,
        intensity: Math.max(0, Math.min(3, st.sceneIntensity ?? 1)),
        speed: Math.max(0.1, Math.min(4, st.sceneSpeed ?? 1)),
      };
    }
  }
  const body = styles.body;
  if (body?.sceneEffect && body.sceneEffect !== 'none') {
    return {
      effect: body.sceneEffect,
      intensity: Math.max(0, Math.min(3, body.sceneIntensity ?? 1)),
      speed: Math.max(0.1, Math.min(4, body.sceneSpeed ?? 1)),
    };
  }
  return { effect: 'none', intensity: 1, speed: 1 };
}

/**
 * Returns the start timestamp (ms) of the active canvas-wide scene source
 * using the same precedence as `resolveActiveSceneEffect`.
 * Timed `<scene>` and dialog cues return their `startMs`; global `body` returns 0.
 */
export function resolveActiveSceneStartMs(
  activeCues: SubtitleCue[],
  styles: Record<string, StyleRule>,
  activeSceneCues: SceneCue[] = []
): number {
  for (const sceneCue of activeSceneCues) {
    const st = styles[sceneCue.selector];
    if (st?.sceneEffect && st.sceneEffect !== 'none') {
      return sceneCue.startMs;
    }
  }
  for (const cue of activeCues) {
    const st = styles[cue.selector];
    if (st?.sceneEffect && st.sceneEffect !== 'none') {
      return cue.startMs;
    }
  }
  return 0;
}

/**
 * Computes the insertion start timestamp when adding a preset effect:
 * - If a dialog line, SVG cue, or scene cue is selected, returns its `endMs`.
 * - Otherwise returns the max `endMs` across all cues/SVG/scene cues (or 0 if empty).
 */
export function resolvePresetInsertStartMs(
  cues: SubtitleCue[],
  svgCues: SvgCue[],
  sceneCues: SceneCue[],
  selectedCueId: string | null
): number {
  if (selectedCueId) {
    const sel =
      cues.find((c) => c.id === selectedCueId) ??
      svgCues.find((s) => s.id === selectedCueId) ??
      sceneCues.find((sc) => sc.id === selectedCueId);
    if (sel) return Math.max(0, Math.round(sel.endMs));
  }
  let maxEnd = 0;
  for (const c of cues) if (c.endMs > maxEnd) maxEnd = c.endMs;
  for (const s of svgCues) if (s.endMs > maxEnd) maxEnd = s.endMs;
  for (const sc of sceneCues) if (sc.endMs > maxEnd) maxEnd = sc.endMs;
  return Math.max(0, Math.round(maxEnd));
}

