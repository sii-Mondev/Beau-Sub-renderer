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

export type StudioView = 'studio' | 'shaders' | 'source';

export interface StyleRule {
  selector: string;
  fontFamily: 'DejaVuSans-Bold' | 'DejaVuSans' | 'DejaVuSerif-Bold' | 'JetBrainsMono-Bold';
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
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  selector: string;
  rawText: string;
  syllables: KaraokeSyllable[];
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
  diagnostics: ParseDiagnostic[];
}

export interface ShaderUniformParams {
  glowRadius: number;
  outlineSoftness: number;
  chromaOffset: number;
  waveAmp: number;
}

export type AudioSourceMode = 'off' | 'synth' | 'file' | 'mic';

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

