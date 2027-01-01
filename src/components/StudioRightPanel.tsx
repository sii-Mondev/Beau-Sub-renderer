import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Film,
  Info,
  Mic,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CANVAS_SCENE_PRESETS,
  CUE_EFFECT_PRESETS,
  getPresetDefaultDurationMs,
  groupCueEffectPresets,
  resolvePresetInsertStartMs,
} from '../engine/effectPresetRegistry';
import { DEFAULT_BAUHAUS_SVG } from '../engine/vectorOverlayRasterizer';
import { formatTimestampMs } from '../parser/csSubParser';
import type {
  AudioBandLevels,
  AudioSourceMode,
  CssSubDocument,
  EffectId,
  ParseDiagnostic,
  PresetPreviewState,
  SceneEffectId,
  VectorOverlayConfig,
} from '../types/subtitleModel';

interface StudioRightPanelProps {
  doc: CssSubDocument;
  csSubSource: string;
  selectedCueId: string | null;
  diagnostics: ParseDiagnostic[];
  presetPreview: PresetPreviewState | null;
  onPreviewPreset: (scope: 'cue' | 'scene', id: EffectId | SceneEffectId) => void;
  onReplayPreview: () => void;
  onClearPreview: () => void;
  onChangeCsSubSource: (src: string) => void;
  onResetDefault: () => void;
  onInsertCuePreset: (effectId: EffectId) => void;
  onInsertScenePreset: (sceneEffectId: SceneEffectId) => void;
  audioMode: AudioSourceMode;
  audioBands: AudioBandLevels;
  audioGain: number;
  audioMonitor: boolean;
  audioFileName: string | null;
  audioError: string | null;
  hasVideo?: boolean;
  onAudioModeChange: (mode: AudioSourceMode) => void;
  onAudioFileSelect: (file: File) => void;
  onAudioGainChange: (gain: number) => void;
  onToggleAudioMonitor: () => void;
  vectorOverlay: VectorOverlayConfig;
  svgError: string | null;
  onVectorOverlayChange: (next: VectorOverlayConfig) => void;
}

export const StudioRightPanel: React.FC<StudioRightPanelProps> = ({
  doc,
  csSubSource,
  selectedCueId,
  diagnostics,
  presetPreview,
  onPreviewPreset,
  onReplayPreview,
  onClearPreview,
  onChangeCsSubSource,
  onResetDefault,
  onInsertCuePreset,
  onInsertScenePreset,
  audioMode,
  audioBands,
  audioGain,
  audioMonitor,
  audioFileName,
  audioError,
  hasVideo = false,
  onAudioModeChange,
  onAudioFileSelect,
  onAudioGainChange,
  onToggleAudioMonitor,
  vectorOverlay,
  svgError,
  onVectorOverlayChange,
}) => {
  const [tab, setTab] = useState<'live' | 'presets' | 'media'>('live');
  const [presetScopeFilter, setPresetScopeFilter] = useState<'all' | 'cue' | 'canvas'>('all');
  const [presetSearch, setPresetSearch] = useState('');
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const svgFileInputRef = useRef<HTMLInputElement | null>(null);

  const sceneCues = doc.sceneCues ?? [];
  const nextInsertMs = resolvePresetInsertStartMs(
    doc.cues,
    doc.svgCues,
    sceneCues,
    selectedCueId
  );
  const nonNoneCanvasPresets = CANVAS_SCENE_PRESETS.filter(
    (p) => p.id !== 'none'
  );
  const allCueEffectGroups = groupCueEffectPresets();
  const normalizedQuery = presetSearch.trim().toLowerCase();

  const matchesQuery = (item: {
    id: string;
    subgroup: string;
    summary: string;
  }) => {
    if (!normalizedQuery) return true;
    return (
      item.id.toLowerCase().includes(normalizedQuery) ||
      item.subgroup.toLowerCase().includes(normalizedQuery) ||
      item.summary.toLowerCase().includes(normalizedQuery)
    );
  };

  const cueEffectCount = CUE_EFFECT_PRESETS.length;
  const canvasWideCount = nonNoneCanvasPresets.length;

  const filteredStandardCueGroups =
    presetScopeFilter === 'canvas'
      ? []
      : allCueEffectGroups
          .map((g) => ({
            subgroup: g.subgroup,
            items: g.items.filter(matchesQuery),
          }))
          .filter((g) => g.items.length > 0);

  const filteredCanvasPresets =
    presetScopeFilter === 'cue'
      ? []
      : CANVAS_SCENE_PRESETS.filter(matchesQuery);

  const totalFiltered =
    filteredStandardCueGroups.reduce((sum, g) => sum + g.items.length, 0) +
    filteredCanvasPresets.length;

  const primaryDiag =
    diagnostics.find((d) => d.severity === 'error') ??
    diagnostics.find((d) => d.severity === 'warning') ??
    diagnostics[0];

  return (
    <aside
      data-keep-selection="true"
      className="flex h-full min-h-[420px] lg:min-h-0 flex-col overflow-hidden border-2 border-[#18181B] bg-[#FFFFFF]"
    >
      {/* Tab Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#EAE6DF] px-3 py-2">
        <div className="flex items-center gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'live'}
            onClick={() => setTab('live')}
            className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'live'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Live .cssub
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'presets'}
            onClick={() => setTab('presets')}
            className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'presets'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Presets ({CUE_EFFECT_PRESETS.length + nonNoneCanvasPresets.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'media'}
            onClick={() => setTab('media')}
            className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'media'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Audio &amp; SVG
          </button>
        </div>

        {tab === 'media' ? (
          <button
            type="button"
            onClick={() =>
              onVectorOverlayChange({
                enabled: true,
                svgSource: DEFAULT_BAUHAUS_SVG,
                x: 0.5,
                y: 0.87,
                scale: 1.0,
                opacity: 0.85,
                audioScaleReact: 0.3,
              })
            }
            className="flex items-center gap-1 border border-[#D1CBC0] bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset SVG</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onResetDefault}
            className="flex items-center gap-1 border border-[#D1CBC0] bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset Sample</span>
          </button>
        )}
      </div>

      {/* Diagnostics Banner */}
      {primaryDiag && (
        <div
          className={
            primaryDiag.severity === 'info'
              ? 'border-b border-[#D1CBC0] bg-[#F4F2ED] px-3 py-1.5 text-xs text-[#57534E]'
              : 'border-b border-[#D9381E]/30 bg-[#FEF2F2] px-3 py-1.5 text-xs text-[#991B1B]'
          }
        >
          <div className="flex items-center gap-2 font-medium">
            {primaryDiag.severity === 'info' ? (
              <Info className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D9381E]" />
            )}
            <span className="truncate">
              Line {primaryDiag.line}: {primaryDiag.message}
            </span>
          </div>
        </div>
      )}

      {tab === 'live' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#F4F2ED] px-3 py-1.5 text-[11px] text-[#57534E]">
            <span className="font-semibold text-[#141413]">
              Live Raw .cssub
            </span>
            <span className="font-mono tabular-nums">
              {csSubSource.split('\n').length} lines
            </span>
          </div>
          <textarea
            value={csSubSource}
            onChange={(e) => onChangeCsSubSource(e.target.value)}
            spellCheck={false}
            className="min-h-[300px] w-full flex-1 resize-none bg-[#141413] p-3 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
            aria-label="Live raw .cssub subtitle file editor"
          />
        </div>
      ) : tab === 'presets' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#F4F2ED]">
          <div className="space-y-1.5 border-b border-[#D1CBC0] bg-[#EAE6DF] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPresetScopeFilter('all')}
                  className={`px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    presetScopeFilter === 'all'
                      ? 'bg-[#141413] text-[#F4F2ED]'
                      : 'text-[#57534E] hover:text-[#141413]'
                  }`}
                >
                  All ({cueEffectCount + canvasWideCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPresetScopeFilter('cue')}
                  className={`px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    presetScopeFilter === 'cue'
                      ? 'bg-[#141413] text-[#F4F2ED]'
                      : 'text-[#57534E] hover:text-[#141413]'
                  }`}
                >
                  Cue ({cueEffectCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPresetScopeFilter('canvas')}
                  className={`px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    presetScopeFilter === 'canvas'
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#57534E] hover:text-[#0F766E]'
                  }`}
                >
                  Canvas-wide effect ({canvasWideCount})
                </button>
              </div>

              <div className="flex min-w-[140px] flex-1 items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 sm:max-w-[200px]">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
                <input
                  type="text"
                  value={presetSearch}
                  onChange={(e) => setPresetSearch(e.target.value)}
                  placeholder="Filter presets…"
                  aria-label="Filter effect presets"
                  className="w-full bg-transparent text-xs text-[#141413] placeholder:text-[#57534E] focus:outline-none"
                />
                {presetSearch && (
                  <button
                    type="button"
                    onClick={() => setPresetSearch('')}
                    aria-label="Clear preset search"
                    className="text-[#57534E] hover:text-[#141413]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {presetPreview ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#D97706] bg-[#FFFBEB] px-3 py-2 text-xs">
                <span className="font-mono font-semibold text-[#92400E]">
                  Previewing: {presetPreview.id} ·{' '}
                  {(
                    getPresetDefaultDurationMs(
                      presetPreview.scope,
                      presetPreview.id
                    ) / 1000
                  ).toFixed(1)}
                  s
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onReplayPreview}
                    className="flex h-[24px] items-center gap-1 border border-[#D97706]/50 bg-[#FFFFFF] px-2 text-[11px] font-medium text-[#92400E] hover:bg-[#FEF3C7] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (presetPreview.scope === 'cue') {
                        onInsertCuePreset(presetPreview.id as EffectId);
                      } else {
                        onInsertScenePreset(presetPreview.id as SceneEffectId);
                      }
                    }}
                    className="flex h-[24px] items-center gap-1 bg-[#1D4ED8] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New line
                  </button>
                  <button
                    type="button"
                    onClick={onClearPreview}
                    aria-label="Exit preview"
                    className="flex h-[24px] w-[24px] items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#57534E] hover:text-[#141413] shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#57534E]">
                <span className="font-mono tabular-nums">
                  Click any preset to preview · Insert target:{' '}
                  {formatTimestampMs(nextInsertMs)}{' '}
                  {selectedCueId ? `(after ${selectedCueId})` : '(at end)'}
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#D1CBC0]">
            {totalFiltered === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-6 text-center">
                <p className="text-xs text-[#57534E]">
                  No presets match &ldquo;{presetSearch}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setPresetSearch('')}
                  className="border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413]"
                >
                  Clear Search
                </button>
              </div>
            ) : (
              <>
                {filteredStandardCueGroups.map((group) => (
                  <div key={group.subgroup} className="bg-[#FFFFFF]">
                    <div className="flex items-center justify-between border-b border-[#E9E5DC] bg-[#F4F2ED] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                      <span>Cue Effects · {group.subgroup}</span>
                      <span className="font-mono tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[#E9E5DC]">
                      {group.items.map((preset) => {
                        const isPreviewing =
                          presetPreview?.scope === 'cue' &&
                          presetPreview.id === preset.id;
                        return (
                          <div
                            key={preset.id}
                            role="button"
                            tabIndex={0}
                            onClick={() =>
                              onPreviewPreset('cue', preset.id as EffectId)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onPreviewPreset('cue', preset.id as EffectId);
                              }
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors ${
                              isPreviewing
                                ? 'bg-[#FEF3C7] ring-1 ring-inset ring-[#D97706]'
                                : 'hover:bg-[#EAE6DF]'
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#141413]">
                                {preset.id}
                              </span>
                              <span className="truncate text-[11px] text-[#57534E]">
                                {preset.summary}
                              </span>
                            </div>
                            {isPreviewing && (
                              <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                                Preview
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {filteredCanvasPresets.length > 0 && (
                  <div className="bg-[#FFFFFF]">
                    <div className="flex items-center justify-between border-b border-[#0F766E]/30 bg-[#CCFBF1]/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#0F766E]">
                      <span>Canvas-wide Effects · Atmospheric &amp; Overlay</span>
                      <span className="font-mono tabular-nums">
                        {filteredCanvasPresets.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[#E9E5DC]">
                      {filteredCanvasPresets.map((preset) => {
                        const isPreviewing =
                          presetPreview?.scope === 'scene' &&
                          presetPreview.id === preset.id;
                        return (
                          <div
                            key={preset.id}
                            role="button"
                            tabIndex={0}
                            onClick={() =>
                              onPreviewPreset('scene', preset.id as SceneEffectId)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onPreviewPreset('scene', preset.id as SceneEffectId);
                              }
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors ${
                              isPreviewing
                                ? 'bg-[#CCFBF1] ring-1 ring-inset ring-[#0F766E]'
                                : 'bg-[#F0FDFA] hover:bg-[#CCFBF1]/80'
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#0F766E]">
                                {preset.id}
                              </span>
                              <span className="truncate text-[11px] text-[#57534E]">
                                {preset.summary}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#0F766E]">
                              {preset.id === 'none'
                                ? 'Clear'
                                : isPreviewing
                                  ? 'PREVIEW'
                                  : `${(getPresetDefaultDurationMs('scene', preset.id) / 1000).toFixed(1)}s`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col divide-y divide-[#D1CBC0] overflow-y-auto">
          {/* Audio Reactive Input */}
          <div className="space-y-3 bg-[#F4F2ED] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#D9381E]" />
                <span className="font-display text-xs font-semibold text-[#141413]">
                  Audio Input (u_audioBands · KissFFT C++ Parity)
                </span>
              </div>

              <button
                type="button"
                onClick={onToggleAudioMonitor}
                className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
              >
                {audioMonitor ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#1D4ED8]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-[#57534E]" />
                )}
                <span>{audioMonitor ? 'Monitor On' : 'Muted'}</span>
              </button>
            </div>

            <div
              className={`grid border border-[#D1CBC0] bg-[#FFFFFF] p-0.5 ${
                hasVideo ? 'grid-cols-5' : 'grid-cols-4'
              }`}
            >
              {(
                [
                  ['off', 'Off'],
                  ['synth', 'Test Beat'],
                  ['file', 'Audio File'],
                  ['mic', 'Mic'],
                  ...(hasVideo
                    ? ([['video', 'Video']] as [AudioSourceMode, string][])
                    : []),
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
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    audioMode === mode
                      ? 'bg-[#141413] text-[#F4F2ED]'
                      : 'text-[#57534E] hover:text-[#141413]'
                  }`}
                >
                  {mode === 'mic' && <Mic className="h-3 w-3" />}
                  {mode === 'file' && <Upload className="h-3 w-3" />}
                  {mode === 'video' && <Film className="h-3 w-3" />}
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

            {audioFileName && audioMode === 'file' && (
              <div className="truncate font-mono text-[11px] text-[#57534E]">
                Playing: {audioFileName}
              </div>
            )}

            {audioError && (
              <div className="border border-[#D9381E]/40 bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
                {audioError}
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['Bass', audioBands.bass, '#D9381E'],
                  ['Mid', audioBands.mid, '#1D4ED8'],
                  ['Treble', audioBands.treble, '#D97706'],
                  ['RMS', audioBands.rms, '#141413'],
                ] as [string, number, string][]
              ).map(([label, val, barColor]) => (
                <div
                  key={label}
                  className="border border-[#D1CBC0] bg-[#FFFFFF] p-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#57534E]">{label}</span>
                    <span className="font-mono font-semibold text-[#141413] tabular-nums">
                      {val.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full bg-[#EAE6DF]">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${Math.min(100, Math.round(val * 100))}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#141413]">
                  Reactivity Gain
                </span>
                <span className="font-mono text-[#57534E] tabular-nums">
                  {audioGain.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.5}
                step={0.05}
                value={audioGain}
                onChange={(e) => onAudioGainChange(parseFloat(e.target.value))}
                className="w-full accent-[#D9381E]"
              />
            </label>
          </div>

          {/* ThorVG Vector Overlay Authoring */}
          <div className="flex flex-1 flex-col space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-xs font-semibold text-[#141413]">
                SVG Vector Overlay (ThorVG Pass 1.5)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => svgFileInputRef.current?.click()}
                  className="flex items-center gap-1 border border-[#D1CBC0] bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3 w-3" />
                  <span>Load .svg</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      enabled: !vectorOverlay.enabled,
                    })
                  }
                  className={`border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    vectorOverlay.enabled
                      ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                      : 'border-[#D1CBC0] bg-[#FFFFFF] text-[#57534E]'
                  }`}
                >
                  {vectorOverlay.enabled ? 'Visible' : 'Hidden'}
                </button>
              </div>
            </div>

            <input
              ref={svgFileInputRef}
              type="file"
              accept=".svg,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void file.text().then((text) => {
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      enabled: true,
                      svgSource: text,
                    });
                  });
                }
                e.target.value = '';
              }}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#57534E]">Pos X</span>
                  <span className="font-mono text-[#141413] tabular-nums">
                    {vectorOverlay.x.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  value={vectorOverlay.x}
                  onChange={(e) =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      x: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#1D4ED8]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#57534E]">Pos Y</span>
                  <span className="font-mono text-[#141413] tabular-nums">
                    {vectorOverlay.y.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  value={vectorOverlay.y}
                  onChange={(e) =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      y: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#1D4ED8]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#57534E]">Scale</span>
                  <span className="font-mono text-[#141413] tabular-nums">
                    {vectorOverlay.scale.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.2}
                  step={0.05}
                  value={vectorOverlay.scale}
                  onChange={(e) =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      scale: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#141413]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#57534E]">Opacity</span>
                  <span className="font-mono text-[#141413] tabular-nums">
                    {vectorOverlay.opacity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={vectorOverlay.opacity}
                  onChange={(e) =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      opacity: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#141413]"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#57534E]">Bass Scale Pulse</span>
                  <span className="font-mono text-[#141413] tabular-nums">
                    {vectorOverlay.audioScaleReact.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={vectorOverlay.audioScaleReact}
                  onChange={(e) =>
                    onVectorOverlayChange({
                      ...vectorOverlay,
                      audioScaleReact: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#D97706]"
                />
              </label>
            </div>

            {svgError && (
              <div className="border border-[#D9381E]/40 bg-[#FEF2F2] px-2.5 py-1.5 text-xs text-[#991B1B]">
                {svgError}
              </div>
            )}

            <textarea
              value={vectorOverlay.svgSource}
              onChange={(e) =>
                onVectorOverlayChange({
                  ...vectorOverlay,
                  svgSource: e.target.value,
                })
              }
              spellCheck={false}
              className="min-h-[180px] w-full flex-1 resize-none border border-[#D1CBC0] bg-[#141413] p-3 font-mono text-[11px] leading-relaxed text-[#F4F2ED] focus:outline-none"
              aria-label="Vector overlay SVG XML source"
            />
          </div>
        </div>
      )}
    </aside>
  );
};
