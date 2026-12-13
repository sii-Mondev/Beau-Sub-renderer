import React, { useState } from 'react';
import { AlertTriangle, Check, Play, RotateCcw } from 'lucide-react';
import { SHADER_PRESETS } from '../shaders/glslShaders';
import type { ShaderUniformParams } from '../types/subtitle';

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
}) => {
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
