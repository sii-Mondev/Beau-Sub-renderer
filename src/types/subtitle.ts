export type EffectId =
  | 'wipe-glow'
  | 'kinetic-wave'
  | 'elastic-pop'
  | 'chromatic-split'
  | 'bauhaus-slide';

export type BackdropPattern =
  | 'bauhaus-grid'
  | 'smpte-bars'
  | 'radial-reticle'
  | 'chroma-gradient';

export type ResolutionPreset = '1080p' | '720p';

export type StudioView = 'studio' | 'shaders' | 'source' | 'hotkeys';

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

export interface ParseDiagnostic {
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface CssSubDocument {
  styles: Record<string, StyleRule>;
  cues: SubtitleCue[];
  diagnostics: ParseDiagnostic[];
}

export interface ShaderUniformParams {
  glowRadius: number;
  outlineSoftness: number;
  chromaOffset: number;
  waveAmp: number;
}
