export type EffectId =
  | 'wipe-glow'
  | 'kinetic-wave'
  | 'elastic-pop'
  | 'chromatic-split'
  | 'bauhaus-slide'
  | 'svg-rotate'
  | 'svg-swing';

export type SvgShapeType = 'none' | 'rect' | 'circle' | 'ellipse' | 'polygon' | 'path';

export type BackdropPattern =
  | 'bauhaus-grid'
  | 'smpte-bars'
  | 'radial-reticle'
  | 'chroma-gradient';

export type ResolutionPreset = '1080p' | '720p';

export type BottomWorkspaceTab = 'prototype' | 'grammar';

export type StudioView = 'studio' | 'shaders' | 'ass-converter' | 'source';

export type AnimationTimingFunction =
  | 'linear'
  | 'ease'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out';

export type AnimationFillMode = 'both' | 'forwards' | 'backwards' | 'none';

export type AnimationPlayState = 'running' | 'paused';

export type VerticalAlign = 'top' | 'middle' | 'bottom';

export type WritingMode = 'horizontal-tb' | 'vertical-rl';

export interface CueAnimationRef {
  name: string;
  durationMs?: number;
  timingFunction?: AnimationTimingFunction;
  fillMode?: AnimationFillMode;
  delayMs?: number;
  playState?: AnimationPlayState;
}

export interface KeyframeStop {
  /** Keyframe stop position in percent (0..100) */
  offsetPct: number;
  /** Normalized horizontal screen placement (may extend beyond 0..1 for off-screen slides) */
  x?: number;
  /** Normalized vertical screen placement (may extend beyond 0..1 for off-screen slides) */
  y?: number;
  /** Optional opacity override (0..1) */
  opacity?: number;
  /** Optional blur radius in pixels (CSS filter: blur(Npx)) */
  blurPx?: number;
}

export type BundledFontFamily =
  | 'DejaVuSans-Bold'
  | 'DejaVuSans'
  | 'DejaVuSerif-Bold'
  | 'JetBrainsMono-Bold';

export interface FontFaceRule {
  family: string;
  srcUrl: string;
  format?: 'truetype' | 'opentype' | 'woff' | 'woff2';
  weight?: string;
  style?: string;
}

export type CustomFontSource = 'upload' | 'url';
export type CustomFontFormat = 'truetype' | 'opentype';
export type CustomFontStatus = 'loading' | 'ready' | 'error';

export interface LoadedCustomFont {
  id: string;
  family: string;
  normalizedKey: string;
  source: CustomFontSource;
  format: CustomFontFormat;
  byteSize: number;
  status: CustomFontStatus;
  fileName?: string;
  srcUrl?: string;
  error?: string;
}

export interface StyleRule {
  selector: string;
  fontFamily: BundledFontFamily | (string & {});
  fontSize: number;
  letterSpacing: number;
  color: string;
  karaokeColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadowOffset: [number, number];
  shadowBlur: number;
  shadowColor: string;
  effect: EffectId;
  effectIntensity: number;
  effectSpeed: number;
  align: 'center' | 'left' | 'right';
  bottomMargin: number;
  /** Render depth mirroring CSS z-index (text cues default 1, <svg> cues default 2) */
  layer?: number;
  /** Normalized horizontal screen placement (0..1) */
  x?: number;
  /** Normalized vertical screen placement (0..1) */
  y?: number;
  /** Vertical anchor alignment for positioned / animated cues (\an1..\an9) */
  verticalAlign?: VerticalAlign;
  /** CSS writing-mode direction for horizontal or vertical-rl cues */
  writingMode?: WritingMode;
  /** CSS @keyframes animation reference (first track for compatibility) */
  animationName?: string;
  /** Animation duration in ms (defaults to cue duration when omitted) */
  animationDurationMs?: number;
  animationTimingFunction?: AnimationTimingFunction;
  animationFillMode?: AnimationFillMode;
  /** Negative animation delay in ms for pause/scrub sync */
  animationDelayMs?: number;
  animationPlayState?: AnimationPlayState;
  /** Full list of comma-separated animations composited together */
  animations?: CueAnimationRef[];
  /** Static opacity fallback (0..1) */
  opacity?: number;
  /** Static blur radius fallback in px */
  filterBlurPx?: number;
  /** CSS-driven SVG construction properties */
  svgShape?: SvgShapeType;
  svgViewBox?: string;
  svgWidth?: number;
  svgHeight?: number;
  svgX?: number;
  svgY?: number;
  svgCx?: number;
  svgCy?: number;
  svgR?: number;
  svgRx?: number;
  svgRy?: number;
  svgPoints?: string;
  svgPath?: string;
  svgFill?: string;
  svgFillOpacity?: number;
  svgStroke?: string;
  svgStrokeWidth?: number;
  svgStrokeOpacity?: number;
  svgOpacity?: number;
  svgScale?: number;
}

export interface KaraokeSyllable {
  id: string;
  text: string;
  relStartMs: number;
  relEndMs: number;
  className?: string;
  /** Optional furigana / ruby annotation aligned with this syllable */
  ruby?: string;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  selector: string;
  rawText: string;
  syllables: KaraokeSyllable[];
  /** Explicit per-cue writing-mode (set by case-insensitive Vertical class token) */
  writingMode?: WritingMode;
}

export interface SvgCue {
  id: string;
  startMs: number;
  endMs: number;
  selector: string;
  layer?: number;
}

export interface ParseDiagnostic {
  line: number;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

export interface CssSubDocument {
  styles: Record<string, StyleRule>;
  cues: SubtitleCue[];
  svgCues: SvgCue[];
  keyframes?: Record<string, KeyframeStop[]>;
  fontFaces?: FontFaceRule[];
  diagnostics: ParseDiagnostic[];
}

export interface ShaderUniformParams {
  glowRadius: number;
  outlineSoftness: number;
  chromaOffset: number;
  waveAmp: number;
}

export type AudioSourceMode = 'off' | 'synth' | 'file' | 'mic' | 'video';

export type BackdropMode = 'video' | 'pattern';

export type VideoPreviewStatus =
  | 'idle'
  | 'loading-ffmpeg'
  | 'remuxing'
  | 'transcoding'
  | 'ready'
  | 'error';

export interface VideoPreviewState {
  status: VideoPreviewStatus;
  sourceUrl: string | null;
  fileName: string | null;
  width: number;
  height: number;
  durationMs: number | null;
  progress: number;
  remuxed: boolean;
  message: string | null;
  error: string | null;
}

export interface AudioBandLevels {
  bass: number;
  mid: number;
  treble: number;
  rms: number;
}

export interface VectorOverlayConfig {
  enabled: boolean;
  svgSource: string;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  audioScaleReact: number;
}

