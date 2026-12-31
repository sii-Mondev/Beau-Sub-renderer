import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Mic,
  Play,
  Radio,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { DEFAULT_PREVIEW_3D } from '../engine/transform3d';
import { SHADER_PRESETS } from '../shaders/glslShaders';
import { HotkeyLegendPanel } from './HotkeysReferenceView';
import type {
  AudioBandLevels,
  AudioSourceMode,
  Preview3DParams,
  ShaderUniformParams,
} from '../types/subtitleModel';

interface ShaderLabViewProps {
  activeFragSrc: string;
  shaderError: string | null;
  uniformParams: ShaderUniformParams;
  onApplyShader: (fragSrc: string) => void;
  onChangeUniforms: (next: ShaderUniformParams) => void;
  previewSlot: React.ReactNode;
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentTimeMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
  audioMode: AudioSourceMode;
  audioBands: AudioBandLevels;
  hasVideo?: boolean;
  onAudioModeChange: (mode: AudioSourceMode) => void;
  onAudioFileSelect: (file: File) => void;
}

export const ShaderLabView: React.FC<ShaderLabViewProps> = ({
  activeFragSrc,
  shaderError,
  uniformParams,
  onApplyShader,
  onChangeUniforms,
  previewSlot,
  isPlaying,
  onTogglePlay,
  currentTimeMs,
  durationMs,
  onSeek,
  audioMode,
  audioBands,
  hasVideo = false,
  onAudioModeChange,
  onAudioFileSelect,
}) => {
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const [draftSrc, setDraftSrc] = useState(activeFragSrc);
  const [selectedPresetId, setSelectedPresetId] = useState(
    () => SHADER_PRESETS.find((p) => p.fragSrc === activeFragSrc)?.id ?? ''
  );

  const handleSelectPreset = (id: string) => {
    const preset = SHADER_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setSelectedPresetId(id);
    setDraftSrc(preset.fragSrc);
    onApplyShader(preset.fragSrc);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left: Live WebGL2 Preview + Uniform Controls */}
      <div className="space-y-4 lg:col-span-6">
        {previewSlot}

        <div className="flex items-center gap-3 border border-[#18181B] bg-[#FFFFFF] px-4 py-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="bg-[#D9381E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B82D16] whitespace-nowrap shrink-0"
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            min={0}
            max={durationMs}
            step={20}
            value={currentTimeMs}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Shader preview timecode scrubber"
            className="w-full accent-[#D9381E]"
          />
          <span className="font-mono text-xs text-[#141413] tabular-nums whitespace-nowrap shrink-0">
            {(currentTimeMs / 1000).toFixed(2)}s
          </span>
        </div>

        {/* Compact u_audioBands Source & Live Signal Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#18181B] bg-[#FFFFFF] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Radio className="h-3.5 w-3.5 text-[#D9381E]" />
            <span className="font-mono text-xs font-semibold text-[#141413]">
              u_audioBands
            </span>
            <div className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5">
              {(
                [
                  ['off', 'Off'],
                  ['synth', 'Beat'],
                  ['file', 'File'],
                  ['mic', 'Mic'],
                  ...(hasVideo ? ([['video', 'Video']] as [AudioSourceMode, string][]) : []),
                ] as [AudioSourceMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    if (mode === 'file') {
                      audioFileInputRef.current?.click();
                    } else {
                      onAudioModeChange(mode);
                    }
                  }}
                  className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    audioMode === mode
                      ? 'bg-[#141413] text-[#F4F2ED]'
                      : 'text-[#57534E] hover:text-[#141413]'
                  }`}
                >
                  {mode === 'file' && <Upload className="h-2.5 w-2.5" />}
                  {mode === 'mic' && <Mic className="h-2.5 w-2.5" />}
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <input
              ref={audioFileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onAudioFileSelect(file);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
            <span className="text-[#D9381E]">
              B {audioBands.bass.toFixed(2)}
            </span>
            <span className="text-[#1D4ED8]">
              M {audioBands.mid.toFixed(2)}
            </span>
            <span className="text-[#D97706]">
              T {audioBands.treble.toFixed(2)}
            </span>
            <span className="text-[#141413]">
              RMS {audioBands.rms.toFixed(2)}
            </span>
          </div>
        </div>

        <section className="border border-[#18181B] bg-[#FFFFFF] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#D1CBC0] pb-2">
            <h2 className="font-display text-sm font-semibold text-[#141413]">
              GLSL ES 3.00 Uniform Parameters
            </h2>
            <button
              type="button"
              onClick={() =>
                onChangeUniforms({
                  glowRadius: 1.0,
                  outlineSoftness: 1.0,
                  chromaOffset: 1.0,
                  waveAmp: 1.0,
                })
              }
              className="flex items-center gap-1 text-xs font-medium text-[#57534E] hover:text-[#141413]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#141413]">Glow Radius</span>
                <span className="font-mono text-[#57534E] tabular-nums">
                  {uniformParams.glowRadius.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2.2}
                step={0.05}
                value={uniformParams.glowRadius}
                onChange={(e) =>
                  onChangeUniforms({
                    ...uniformParams,
                    glowRadius: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#D9381E]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#141413]">Edge Softness</span>
                <span className="font-mono text-[#57534E] tabular-nums">
                  {uniformParams.outlineSoftness.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.05}
                value={uniformParams.outlineSoftness}
                onChange={(e) =>
                  onChangeUniforms({
                    ...uniformParams,
                    outlineSoftness: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#1D4ED8]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#141413]">Chroma Split</span>
                <span className="font-mono text-[#57534E] tabular-nums">
                  {uniformParams.chromaOffset.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3.0}
                step={0.05}
                value={uniformParams.chromaOffset}
                onChange={(e) =>
                  onChangeUniforms({
                    ...uniformParams,
                    chromaOffset: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#D97706]"
              />
            </label>
          </div>
        </section>

        <section className="border border-[#18181B] bg-[#FFFFFF] p-4">
          {(() => {
            const p3d: Preview3DParams = uniformParams.preview3d ?? DEFAULT_PREVIEW_3D;
            const updatePreview3d = (patch: Partial<Preview3DParams>) => {
              onChangeUniforms({
                ...uniformParams,
                preview3d: { ...p3d, ...patch },
              });
            };
            return (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] pb-2">
                  <h2 className="font-display text-sm font-semibold text-[#141413]">
                    3D Perspective Preview
                  </h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updatePreview3d({ ...DEFAULT_PREVIEW_3D })}
                      className={`px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        p3d.perspectivePx === 0 &&
                        p3d.rotateXDeg === 0 &&
                        p3d.rotateYDeg === 0 &&
                        p3d.rotateZDeg === 0
                          ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                          : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      Flat
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePreview3d({
                          perspectivePx: 650,
                          rotateXDeg: 28,
                          rotateYDeg: 0,
                          rotateZDeg: 0,
                        })
                      }
                      className="border border-[#D1CBC0] bg-[#F4F2ED] px-2 py-0.5 text-[11px] font-medium text-[#57534E] hover:text-[#141413] whitespace-nowrap shrink-0"
                    >
                      Crawl Tilt
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePreview3d({
                          perspectivePx: 750,
                          rotateXDeg: 10,
                          rotateYDeg: -26,
                          rotateZDeg: 0,
                        })
                      }
                      className="border border-[#D1CBC0] bg-[#F4F2ED] px-2 py-0.5 text-[11px] font-medium text-[#57534E] hover:text-[#141413] whitespace-nowrap shrink-0"
                    >
                      Hero Yaw
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePreview3d({ ...DEFAULT_PREVIEW_3D })}
                      className="ml-1 flex items-center gap-1 text-xs font-medium text-[#57534E] hover:text-[#141413] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#141413]">Perspective</span>
                      <span className="font-mono text-[#57534E] tabular-nums">
                        {p3d.perspectivePx === 0 ? 'Off' : `${Math.round(p3d.perspectivePx)}px`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1600}
                      step={25}
                      value={p3d.perspectivePx}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updatePreview3d({
                          perspectivePx: val > 0 && val < 300 ? 300 : val,
                        });
                      }}
                      className="w-full accent-[#141413]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#141413]">Pitch X</span>
                      <span className="font-mono text-[#57534E] tabular-nums">
                        {p3d.rotateXDeg.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-75}
                      max={75}
                      step={1}
                      value={p3d.rotateXDeg}
                      onChange={(e) =>
                        updatePreview3d({
                          rotateXDeg: parseFloat(e.target.value),
                          perspectivePx: p3d.perspectivePx > 0 ? p3d.perspectivePx : 800,
                        })
                      }
                      className="w-full accent-[#D9381E]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#141413]">Yaw Y</span>
                      <span className="font-mono text-[#57534E] tabular-nums">
                        {p3d.rotateYDeg.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-75}
                      max={75}
                      step={1}
                      value={p3d.rotateYDeg}
                      onChange={(e) =>
                        updatePreview3d({
                          rotateYDeg: parseFloat(e.target.value),
                          perspectivePx: p3d.perspectivePx > 0 ? p3d.perspectivePx : 800,
                        })
                      }
                      className="w-full accent-[#1D4ED8]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#141413]">Roll Z</span>
                      <span className="font-mono text-[#57534E] tabular-nums">
                        {p3d.rotateZDeg.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={p3d.rotateZDeg}
                      onChange={(e) =>
                        updatePreview3d({ rotateZDeg: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#D97706]"
                    />
                  </label>
                </div>
              </>
            );
          })()}
        </section>

        <HotkeyLegendPanel />
      </div>

      {/* Right: Shader Preset Switcher + Live GLSL Fragment Editor */}
      <div className="flex flex-col border border-[#18181B] bg-[#FFFFFF] lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {SHADER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  selectedPresetId === preset.id
                    ? 'bg-[#141413] text-[#F4F2ED]'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onApplyShader(draftSrc)}
            className="flex items-center gap-1.5 bg-[#D9381E] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Compile Shader</span>
          </button>
        </div>

        {shaderError ? (
          <div className="flex items-start gap-2.5 border-b border-[#D9381E]/40 bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9381E]" />
            <pre className="whitespace-pre-wrap font-mono">{shaderError}</pre>
          </div>
        ) : (
          <div className="flex items-center gap-2 border-b border-[#D1CBC0] bg-[#F4F2ED] px-4 py-2 text-xs text-[#141413]">
            <Check className="h-3.5 w-3.5 text-[#16A34A]" />
            <span>
              Compiled cleanly · Shared with{' '}
              <span className="font-mono">shaders/glyph.frag</span> in Windows
              SDL3 export
            </span>
          </div>
        )}

        <textarea
          value={draftSrc}
          onChange={(e) => setDraftSrc(e.target.value)}
          spellCheck={false}
          className="h-[500px] w-full resize-none bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
          aria-label="GLSL ES 3.00 fragment shader code"
        />
      </div>
    </div>
  );
};
