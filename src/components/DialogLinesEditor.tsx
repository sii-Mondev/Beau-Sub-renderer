import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Film,
  Info,
  Mic,
  Plus,
  Radio,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CANVAS_SCENE_PRESETS,
  CUE_EFFECT_PRESETS,
  groupCueEffectPresets,
} from '../engine/effectPresetRegistry';
import { DEFAULT_BAUHAUS_SVG } from '../engine/vectorOverlayRasterizer';
import {
  buildAutoWordSyllables,
  buildSyllablesFromCounts,
  countNonWhitespaceChars,
  formatSyllableCounts,
  formatSyllableTimes,
  formatTimestampMs,
  parseTimestampMs,
  resolveCueLayer,
  resolveSvgLayer,
} from '../parser/csSubParser';
import type {
  AudioBandLevels,
  AudioSourceMode,
  CssSubDocument,
  EffectId,
  ParseDiagnostic,
  SceneEffectId,
  StyleRule,
  SubtitleCue,
  SvgCue,
  SvgShapeType,
  VectorOverlayConfig,
} from '../types/subtitleModel';

interface DialogLinesEditorProps {
  doc: CssSubDocument;
  csSubSource: string;
  selectedCueId: string | null;
  currentTimeMs: number;
  diagnostics: ParseDiagnostic[];
  onSelectCue: (id: string) => void;
  onDeselectCue: () => void;
  onSeek: (ms: number) => void;
  onUpdateCue: (id: string, patch: Partial<SubtitleCue>) => void;
  onAddCue: () => void;
  onDuplicateCue: (id: string) => void;
  onDeleteCue: (id: string) => void;
  onAddSvgCue: () => void;
  onUpdateSvgCue: (id: string, patch: Partial<SvgCue>) => void;
  onDuplicateSvgCue: (id: string) => void;
  onDeleteSvgCue: (id: string) => void;
  onUpdateStyleRule: (selector: string, patch: Partial<StyleRule>) => void;
  onChangeCsSubSource: (src: string) => void;
  onResetDefault: () => void;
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

export const DialogLinesEditor: React.FC<DialogLinesEditorProps> = ({
  doc,
  csSubSource,
  selectedCueId,
  currentTimeMs,
  diagnostics,
  onSelectCue,
  onDeselectCue,
  onSeek,
  onUpdateCue,
  onAddCue,
  onDuplicateCue,
  onDeleteCue,
  onAddSvgCue,
  onUpdateSvgCue,
  onDuplicateSvgCue,
  onDeleteSvgCue,
  onUpdateStyleRule,
  onChangeCsSubSource,
  onResetDefault,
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
  const [tab, setTab] = useState<'lines' | 'code' | 'media'>('lines');
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const svgFileInputRef = useRef<HTMLInputElement | null>(null);
  const styleKeys = Object.keys(doc.styles);
  const selectedCue = doc.cues.find((c) => c.id === selectedCueId) ?? null;
  const selectedSvgCue = !selectedCue
    ? doc.svgCues.find((s) => s.id === selectedCueId) ?? null
    : null;
  const selectedSvgStyle = selectedSvgCue
    ? doc.styles[selectedSvgCue.selector] ?? doc.styles.body
    : null;
  const totalTimelineCount = doc.cues.length + doc.svgCues.length;

  const [sylCountDraft, setSylCountDraft] = useState('');
  const [sylTimeDraft, setSylTimeDraft] = useState('');
  const [editingCounts, setEditingCounts] = useState(false);
  const [editingTimes, setEditingTimes] = useState(false);
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);
  const [presetScopeFilter, setPresetScopeFilter] = useState<'all' | 'cue' | 'canvas'>('all');
  const [presetSearch, setPresetSearch] = useState('');
  const [sceneTargetMode, setSceneTargetMode] = useState<'body' | 'cue'>('body');

  const textCueEffectGroups = groupCueEffectPresets().filter(
    (g) => g.subgroup !== 'SVG Vector'
  );
  const allCueEffectGroups = groupCueEffectPresets();
  const sceneTargetSelector =
    sceneTargetMode === 'cue' && selectedCue ? selectedCue.selector : 'body';
  const sceneTargetStyle = doc.styles[sceneTargetSelector] ?? doc.styles.body;
  const activeSceneEffect: SceneEffectId = sceneTargetStyle?.sceneEffect ?? 'none';
  const activeSceneIntensity = sceneTargetStyle?.sceneIntensity ?? 1;
  const activeSceneSpeed = sceneTargetStyle?.sceneSpeed ?? 1;
  const selectedCueStyle = selectedCue
    ? doc.styles[selectedCue.selector] ?? doc.styles.body
    : null;
  const nonNoneCanvasPresets = CANVAS_SCENE_PRESETS.filter((p) => p.id !== 'none');
  const normalizedPresetQuery = presetSearch.trim().toLowerCase();
  const matchesPresetQuery = (item: {
    id: string;
    subgroup: string;
    summary: string;
  }) => {
    if (!normalizedPresetQuery) return true;
    return (
      item.id.toLowerCase().includes(normalizedPresetQuery) ||
      item.subgroup.toLowerCase().includes(normalizedPresetQuery) ||
      item.summary.toLowerCase().includes(normalizedPresetQuery)
    );
  };
  const filteredCueGroups =
    presetScopeFilter === 'canvas'
      ? []
      : allCueEffectGroups
          .map((g) => ({
            subgroup: g.subgroup,
            items: g.items.filter(matchesPresetQuery),
          }))
          .filter((g) => g.items.length > 0);
  const filteredCanvasPresets =
    presetScopeFilter === 'cue'
      ? []
      : CANVAS_SCENE_PRESETS.filter(matchesPresetQuery);
  const totalFilteredPresets =
    filteredCueGroups.reduce((acc, g) => acc + g.items.length, 0) +
    filteredCanvasPresets.length;

  const canonicalCounts = selectedCue
    ? formatSyllableCounts(selectedCue.syllables)
    : '';
  const canonicalTimes = selectedCue
    ? formatSyllableTimes(selectedCue.syllables)
    : '';

  useEffect(() => {
    if (!editingCounts) setSylCountDraft(canonicalCounts);
  }, [canonicalCounts, editingCounts, selectedCueId]);

  useEffect(() => {
    if (!editingTimes) setSylTimeDraft(canonicalTimes);
  }, [canonicalTimes, editingTimes, selectedCueId]);

  const handleAutoSplitKaraoke = (cue: SubtitleCue) => {
    const plain = cue.rawText.trim();
    if (!plain) return;
    const syllables = buildAutoWordSyllables(plain, cue.endMs - cue.startMs);
    onUpdateCue(cue.id, {
      rawText: plain,
      syllables,
    });
  };

  const applySyllableEdits = (
    cue: SubtitleCue,
    nextCountsRaw: string,
    nextTimesRaw: string
  ) => {
    const counts = nextCountsRaw
      .trim()
      .split(/\s+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    const times = nextTimesRaw
      .trim()
      .split(/\s+/)
      .map((s) => parseFloat(s))
      .filter((n) => Number.isFinite(n) && n > 0);

    const syllables = buildSyllablesFromCounts(
      cue.rawText,
      counts.length > 0 ? counts : null,
      times.length > 0 ? times : null,
      cue.endMs - cue.startMs
    );
    onUpdateCue(cue.id, { syllables });
  };

  return (
    <aside className="flex h-full flex-col border border-[#18181B] bg-[#FFFFFF]">
      {/* Tab Header */}
      <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2">
        <div className="flex items-center gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lines'}
            onClick={() => setTab('lines')}
            className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'lines'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Dialog Lines ({totalTimelineCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'code'}
            onClick={() => setTab('code')}
            className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'code'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Source (.cssub)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'media'}
            onClick={() => setTab('media')}
            className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === 'media'
                ? 'bg-[#141413] text-[#F4F2ED]'
                : 'text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Audio &amp; SVG
          </button>
        </div>

        {tab === 'lines' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onAddSvgCue}
              className="flex items-center gap-1 border border-[#141413] bg-[#EAB308] px-2.5 py-1.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#D97706] whitespace-nowrap shrink-0"
              title="Insert timed <svg> element at playhead"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add SVG</span>
            </button>
            <button
              type="button"
              onClick={onAddCue}
              className="flex items-center gap-1.5 bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
              title="Insert new cue at playhead (Ctrl+Enter)"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Line</span>
            </button>
          </div>
        ) : tab === 'code' ? (
          <button
            type="button"
            onClick={onResetDefault}
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Sample</span>
          </button>
        ) : (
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
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset SVG</span>
          </button>
        )}
      </div>

      {/* Diagnostics Banner */}
      {diagnostics.length > 0 && (() => {
        const primaryDiag =
          diagnostics.find((d) => d.severity === 'error') ??
          diagnostics.find((d) => d.severity === 'warning') ??
          diagnostics[0];
        const isInfo = primaryDiag.severity === 'info';
        return (
          <div
            className={
              isInfo
                ? 'border-b border-[#D1CBC0] bg-[#F4F2ED] px-4 py-2 text-xs text-[#57534E]'
                : 'border-b border-[#D9381E]/30 bg-[#FEF2F2] px-4 py-2 text-xs text-[#991B1B]'
            }
          >
            <div className="flex items-center gap-2 font-medium">
              {isInfo ? (
                <Info className="h-4 w-4 shrink-0 text-[#57534E]" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#D9381E]" />
              )}
              <span>
                Line {primaryDiag.line}: {primaryDiag.message}
              </span>
            </div>
          </div>
        );
      })()}

      {tab === 'lines' ? (
        <div className="flex flex-1 flex-col divide-y divide-[#D1CBC0] overflow-hidden">
          {/* Canvas-Wide Scene Effect Strip */}
          <div
            data-keep-selection="true"
            className="space-y-2 bg-[#FFFFFF] px-4 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E] whitespace-nowrap">
                  Scene Effect
                </span>
                <select
                  value={activeSceneEffect}
                  onChange={(e) =>
                    onUpdateStyleRule(sceneTargetSelector, {
                      sceneEffect: e.target.value as SceneEffectId,
                    })
                  }
                  aria-label="Canvas-wide scene effect"
                  className="border border-[#D1CBC0] bg-[#F4F2ED] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <optgroup label="Canvas-Wide Effects · Atmospheric & Overlay">
                    {CANVAS_SCENE_PRESETS.filter(
                      (p) => p.subgroup !== 'SVG Vector'
                    ).map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.id}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Canvas-Wide Effects · SVG Light Spells">
                    {CANVAS_SCENE_PRESETS.filter(
                      (p) => p.subgroup === 'SVG Vector'
                    ).map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                {selectedCue && (
                  <div className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED]">
                    <button
                      type="button"
                      onClick={() => setSceneTargetMode('body')}
                      className={`px-2 py-1 text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        sceneTargetMode === 'body'
                          ? 'bg-[#141413] text-[#F4F2ED]'
                          : 'text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      Canvas (body)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSceneTargetMode('cue')}
                      className={`px-2 py-1 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        sceneTargetMode === 'cue'
                          ? 'bg-[#141413] text-[#F4F2ED]'
                          : 'text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      {selectedCue.selector}
                    </button>
                  </div>
                )}
                <span className="text-[11px] text-[#57534E] whitespace-nowrap">
                  Live preview overlay
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPresetPickerOpen((v) => !v)}
                aria-expanded={presetPickerOpen}
                className={`flex items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  presetPickerOpen
                    ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                    : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#141413] hover:border-[#141413]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Browse Presets</span>
                <span className="font-mono text-[10px] tabular-nums opacity-75">
                  ({CUE_EFFECT_PRESETS.length + nonNoneCanvasPresets.length})
                </span>
              </button>
            </div>

            {activeSceneEffect !== 'none' && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                    <span>Intensity</span>
                    <span className="font-mono tabular-nums text-[#141413]">
                      {activeSceneIntensity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.05}
                    value={activeSceneIntensity}
                    onChange={(e) =>
                      onUpdateStyleRule(sceneTargetSelector, {
                        sceneIntensity: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#141413]"
                  />
                </label>
                <label className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                    <span>Speed</span>
                    <span className="font-mono tabular-nums text-[#141413]">
                      {activeSceneSpeed.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={4}
                    step={0.1}
                    value={activeSceneSpeed}
                    onChange={(e) =>
                      onUpdateStyleRule(sceneTargetSelector, {
                        sceneSpeed: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#141413]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Collapsible Searchable Grouped Preset Picker */}
          {presetPickerOpen && (
            <div
              data-keep-selection="true"
              className="flex max-h-[290px] flex-col bg-[#F4F2ED]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPresetScopeFilter('all')}
                    className={`px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      presetScopeFilter === 'all'
                        ? 'bg-[#141413] text-[#F4F2ED]'
                        : 'text-[#57534E] hover:text-[#141413]'
                    }`}
                  >
                    All ({CUE_EFFECT_PRESETS.length + nonNoneCanvasPresets.length})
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
                    Cue Effects ({CUE_EFFECT_PRESETS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresetScopeFilter('canvas')}
                    className={`px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      presetScopeFilter === 'canvas'
                        ? 'bg-[#141413] text-[#F4F2ED]'
                        : 'text-[#57534E] hover:text-[#141413]'
                    }`}
                  >
                    Canvas-Wide ({nonNoneCanvasPresets.length})
                  </button>
                </div>

                <div className="flex min-w-[160px] flex-1 items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 sm:max-w-[210px]">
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

              <div className="flex-1 overflow-y-auto divide-y divide-[#D1CBC0]">
                {totalFilteredPresets === 0 ? (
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
                    {filteredCueGroups.map((group) => (
                      <div key={group.subgroup} className="bg-[#FFFFFF]">
                        <div className="flex items-center justify-between border-b border-[#E9E5DC] bg-[#F4F2ED] px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                          <span>Cue Effects · {group.subgroup}</span>
                          <span className="font-mono tabular-nums">
                            {group.items.length}
                          </span>
                        </div>
                        <div className="divide-y divide-[#E9E5DC]">
                          {group.items.map((preset) => {
                            const targetSel =
                              group.subgroup === 'SVG Vector' && selectedSvgCue
                                ? selectedSvgCue.selector
                                : selectedCue?.selector ??
                                  selectedSvgCue?.selector ??
                                  'body';
                            const isActive =
                              doc.styles[targetSel]?.effect === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  onUpdateStyleRule(targetSel, {
                                    effect: preset.id as EffectId,
                                  })
                                }
                                className={`flex w-full items-center justify-between gap-3 px-4 py-1.5 text-left transition-colors ${
                                  isActive
                                    ? 'bg-[#141413] text-[#F4F2ED]'
                                    : 'bg-[#FFFFFF] text-[#141413] hover:bg-[#F4F2ED]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-semibold">
                                      {preset.id}
                                    </span>
                                    <span
                                      className={`truncate text-[11px] ${
                                        isActive
                                          ? 'text-[#D1CBC0]'
                                          : 'text-[#57534E]'
                                      }`}
                                    >
                                      {preset.summary}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 font-mono text-[10px] ${
                                    isActive
                                      ? 'text-[#EAB308]'
                                      : 'text-[#57534E]'
                                  }`}
                                >
                                  {isActive ? 'Active' : targetSel}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    {filteredCanvasPresets.length > 0 && (
                      <div className="bg-[#FFFFFF]">
                        <div className="flex items-center justify-between border-b border-[#E9E5DC] bg-[#F4F2ED] px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                          <span>Canvas-Wide Effects · Atmospheric &amp; Overlay</span>
                          <span className="font-mono tabular-nums">
                            {filteredCanvasPresets.length}
                          </span>
                        </div>
                        <div className="divide-y divide-[#E9E5DC]">
                          {filteredCanvasPresets.map((preset) => {
                            const isActive = activeSceneEffect === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  onUpdateStyleRule(sceneTargetSelector, {
                                    sceneEffect: preset.id as SceneEffectId,
                                  })
                                }
                                className={`flex w-full items-center justify-between gap-3 px-4 py-1.5 text-left transition-colors ${
                                  isActive
                                    ? 'bg-[#141413] text-[#F4F2ED]'
                                    : 'bg-[#FFFFFF] text-[#141413] hover:bg-[#F4F2ED]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-semibold">
                                      {preset.id}
                                    </span>
                                    <span
                                      className={`truncate text-[11px] ${
                                        isActive
                                          ? 'text-[#D1CBC0]'
                                          : 'text-[#57534E]'
                                      }`}
                                    >
                                      {preset.summary}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 font-mono text-[10px] ${
                                    isActive
                                      ? 'text-[#EAB308]'
                                      : 'text-[#57534E]'
                                  }`}
                                >
                                  {isActive ? 'Active' : sceneTargetSelector}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Active Cue Quick Inspector */}
          {selectedCue ? (
            <div
              data-keep-selection="true"
              className="space-y-3 bg-[#F4F2ED] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                    {selectedCue.id}
                  </span>
                  <span className="text-xs text-[#57534E]" aria-hidden="true">
                    ·
                  </span>
                  <select
                    value={selectedCue.selector}
                    onChange={(e) =>
                      onUpdateCue(selectedCue.id, { selector: e.target.value })
                    }
                    aria-label="Subtitle CSS style class"
                    className="border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {styleKeys.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-1.5 py-0.5 text-[11px] text-[#57534E]">
                    <span>L</span>
                    <input
                      type="number"
                      step={1}
                      min={-10}
                      max={20}
                      value={resolveCueLayer(selectedCue, doc.styles)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val)) {
                          onUpdateStyleRule(selectedCue.selector, { layer: val });
                        }
                      }}
                      className="w-9 bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                      title="Text z-index layer (default: 1)"
                      aria-label="Text layer depth"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAutoSplitKaraoke(selectedCue)}
                    className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
                    title="Auto-split words with trailing spaces into karaoke syllable counts"
                  >
                    <Scissors className="h-3 w-3" />
                    <span>Auto Karaoke</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateCue(selectedCue.id)}
                    className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]"
                    title="Duplicate cue (Ctrl+D)"
                    aria-label="Duplicate cue"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCue(selectedCue.id)}
                    disabled={doc.cues.length <= 1}
                    className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#D9381E] hover:border-[#D9381E] disabled:opacity-40"
                    title="Delete cue"
                    aria-label="Delete cue"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Grouped Cue Effect Selector */}
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[11px] font-medium text-[#57534E]">
                  Cue Effect
                </span>
                <select
                  value={selectedCueStyle?.effect ?? 'wipe-glow'}
                  onChange={(e) =>
                    onUpdateStyleRule(selectedCue.selector, {
                      effect: e.target.value as EffectId,
                    })
                  }
                  aria-label="Cue effect preset"
                  className="min-w-0 flex-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                >
                  {textCueEffectGroups.map((group) => (
                    <optgroup key={group.subgroup} label={group.subgroup}>
                      {group.items.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.id}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <span className="shrink-0 font-mono text-[10px] text-[#57534E]">
                  {selectedCue.selector}
                </span>
              </div>

              {/* Timestamp & Hotkey Adjustment Row */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
                  <span className="text-[11px] font-medium text-[#57534E]">
                    In
                  </span>
                  <input
                    type="text"
                    value={formatTimestampMs(selectedCue.startMs)}
                    onChange={(e) => {
                      const ms = parseTimestampMs(e.target.value);
                      if (ms !== null) {
                        onUpdateCue(selectedCue.id, {
                          startMs: Math.min(ms, selectedCue.endMs - 100),
                        });
                      }
                    }}
                    className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                    aria-label="Cue start timestamp"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCue(selectedCue.id, {
                        startMs: Math.min(
                          Math.round(currentTimeMs),
                          selectedCue.endMs - 100
                        ),
                      })
                    }
                    className="bg-[#EAE6DF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#D9381E] hover:text-white"
                    title="Set Start to playhead ([)"
                  >
                    [
                  </button>
                </div>

                <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
                  <span className="text-[11px] font-medium text-[#57534E]">
                    Out
                  </span>
                  <input
                    type="text"
                    value={formatTimestampMs(selectedCue.endMs)}
                    onChange={(e) => {
                      const ms = parseTimestampMs(e.target.value);
                      if (ms !== null) {
                        onUpdateCue(selectedCue.id, {
                          endMs: Math.max(selectedCue.startMs + 100, ms),
                        });
                      }
                    }}
                    className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                    aria-label="Cue end timestamp"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCue(selectedCue.id, {
                        endMs: Math.max(
                          selectedCue.startMs + 100,
                          Math.round(currentTimeMs)
                        ),
                      })
                    }
                    className="bg-[#EAE6DF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#D9381E] hover:text-white"
                    title="Set End to playhead (])"
                  >
                    ]
                  </button>
                </div>
              </div>

              {/* Dialog Text & Nudge Row */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                  <span>Cue Dialog Text</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCue(selectedCue.id, {
                          startMs: Math.max(0, selectedCue.startMs - 50),
                          endMs: Math.max(100, selectedCue.endMs - 50),
                        })
                      }
                      className="flex items-center gap-0.5 border border-[#D1CBC0] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] text-[#141413] hover:border-[#141413]"
                      title="Nudge cue -50ms (Alt+Left)"
                    >
                      <ArrowLeft className="h-2.5 w-2.5" />
                      50ms
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCue(selectedCue.id, {
                          startMs: selectedCue.startMs + 50,
                          endMs: selectedCue.endMs + 50,
                        })
                      }
                      className="flex items-center gap-0.5 border border-[#D1CBC0] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] text-[#141413] hover:border-[#141413]"
                      title="Nudge cue +50ms (Alt+Right)"
                    >
                      +50ms
                      <ArrowRight className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={selectedCue.rawText}
                  onChange={(e) => {
                    const nextRaw = e.target.value;
                    const existingCounts = selectedCue.syllables.map((s) =>
                      Math.max(1, countNonWhitespaceChars(s.text))
                    );
                    const existingTimes = selectedCue.syllables.map((s) =>
                      Math.max(0.02, (s.relEndMs - s.relStartMs) / 1000)
                    );
                    const syllables = buildSyllablesFromCounts(
                      nextRaw,
                      existingCounts,
                      existingTimes,
                      selectedCue.endMs - selectedCue.startMs
                    );
                    onUpdateCue(selectedCue.id, {
                      rawText: nextRaw,
                      syllables,
                    });
                  }}
                  className="w-full resize-none border border-[#D1CBC0] bg-[#FFFFFF] p-2 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  aria-label="Cue dialog text"
                />
              </div>

              {/* Syllable Counts & Durations Row */}
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">
                    syllable (char counts)
                  </span>
                  <input
                    type="text"
                    value={sylCountDraft}
                    onFocus={() => setEditingCounts(true)}
                    onBlur={() => setEditingCounts(false)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSylCountDraft(val);
                      applySyllableEdits(selectedCue, val, sylTimeDraft);
                    }}
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">
                    syllabletime (sec)
                  </span>
                  <input
                    type="text"
                    value={sylTimeDraft}
                    onFocus={() => setEditingTimes(true)}
                    onBlur={() => setEditingTimes(false)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSylTimeDraft(val);
                      applySyllableEdits(selectedCue, sylCountDraft, val);
                    }}
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          ) : selectedSvgCue && selectedSvgStyle ? (
            /* Active <svg> Vector Cue Inspector */
            <div
              data-keep-selection="true"
              className="space-y-3 bg-[#F4F2ED] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="bg-[#EAB308] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#141413]">
                    SVG
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                    {selectedSvgCue.id}
                  </span>
                  <select
                    value={selectedSvgCue.selector}
                    onChange={(e) =>
                      onUpdateSvgCue(selectedSvgCue.id, { selector: e.target.value })
                    }
                    aria-label="SVG CSS style class"
                    className="border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {styleKeys.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDuplicateSvgCue(selectedSvgCue.id)}
                    className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]"
                    title="Duplicate SVG cue (Ctrl+D)"
                    aria-label="Duplicate SVG cue"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSvgCue(selectedSvgCue.id)}
                    className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#D9381E] hover:border-[#D9381E]"
                    title="Delete SVG cue"
                    aria-label="Delete SVG cue"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Timestamp Row */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
                  <span className="text-[11px] font-medium text-[#57534E]">In</span>
                  <input
                    type="text"
                    value={formatTimestampMs(selectedSvgCue.startMs)}
                    onChange={(e) => {
                      const ms = parseTimestampMs(e.target.value);
                      if (ms !== null) {
                        onUpdateSvgCue(selectedSvgCue.id, {
                          startMs: Math.min(ms, selectedSvgCue.endMs - 100),
                        });
                      }
                    }}
                    className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                    aria-label="SVG start timestamp"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSvgCue(selectedSvgCue.id, {
                        startMs: Math.min(
                          Math.round(currentTimeMs),
                          selectedSvgCue.endMs - 100
                        ),
                      })
                    }
                    className="bg-[#EAE6DF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#D9381E] hover:text-white"
                    title="Set Start to playhead ([)"
                  >
                    [
                  </button>
                </div>

                <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
                  <span className="text-[11px] font-medium text-[#57534E]">Out</span>
                  <input
                    type="text"
                    value={formatTimestampMs(selectedSvgCue.endMs)}
                    onChange={(e) => {
                      const ms = parseTimestampMs(e.target.value);
                      if (ms !== null) {
                        onUpdateSvgCue(selectedSvgCue.id, {
                          endMs: Math.max(selectedSvgCue.startMs + 100, ms),
                        });
                      }
                    }}
                    className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                    aria-label="SVG end timestamp"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSvgCue(selectedSvgCue.id, {
                        endMs: Math.max(
                          selectedSvgCue.startMs + 100,
                          Math.round(currentTimeMs)
                        ),
                      })
                    }
                    className="bg-[#EAE6DF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#D9381E] hover:text-white"
                    title="Set End to playhead (])"
                  >
                    ]
                  </button>
                </div>
              </div>

              {/* Layer Depth + CSS SVG Shape + Effect Controls */}
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">
                    layer (text=1)
                  </span>
                  <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
                    <input
                      type="number"
                      step={1}
                      min={-10}
                      max={20}
                      value={resolveSvgLayer(selectedSvgCue, doc.styles)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val)) {
                          if (selectedSvgCue.layer !== undefined) {
                            onUpdateSvgCue(selectedSvgCue.id, { layer: val });
                          } else {
                            onUpdateStyleRule(selectedSvgCue.selector, { layer: val });
                          }
                        }
                      }}
                      className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cur = resolveSvgLayer(selectedSvgCue, doc.styles);
                        const next = cur >= 2 ? 0 : 2;
                        if (selectedSvgCue.layer !== undefined) {
                          onUpdateSvgCue(selectedSvgCue.id, { layer: next });
                        } else {
                          onUpdateStyleRule(selectedSvgCue.selector, { layer: next });
                        }
                      }}
                      className="bg-[#EAE6DF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#141413] hover:text-white"
                      title="Toggle behind text (0) / front of text (2)"
                    >
                      {resolveSvgLayer(selectedSvgCue, doc.styles) < 1 ? 'Back' : 'Front'}
                    </button>
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">CSS shape</span>
                  <select
                    value={selectedSvgStyle.svgShape ?? 'rect'}
                    onChange={(e) =>
                      onUpdateStyleRule(selectedSvgCue.selector, {
                        svgShape: e.target.value as SvgShapeType,
                      })
                    }
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="rect">rect</option>
                    <option value="circle">circle</option>
                    <option value="ellipse">ellipse</option>
                    <option value="polygon">polygon</option>
                    <option value="path">path</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">Effect</span>
                  <select
                    value={selectedSvgStyle.effect}
                    onChange={(e) =>
                      onUpdateStyleRule(selectedSvgCue.selector, {
                        effect: e.target.value as EffectId,
                      })
                    }
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="svg-rotate">svg-rotate</option>
                    <option value="svg-swing">svg-swing</option>
                    <option value="wipe-glow">static (none)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">fill</span>
                  <input
                    type="text"
                    value={selectedSvgStyle.svgFill ?? '#EAB308'}
                    onChange={(e) =>
                      onUpdateStyleRule(selectedSvgCue.selector, {
                        svgFill: e.target.value,
                      })
                    }
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">stroke</span>
                  <input
                    type="text"
                    value={selectedSvgStyle.svgStroke ?? '#141413'}
                    onChange={(e) =>
                      onUpdateStyleRule(selectedSvgCue.selector, {
                        svgStroke: e.target.value,
                      })
                    }
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">left (%)</span>
                  <input
                    type="number"
                    min={2}
                    max={98}
                    value={Math.round((selectedSvgStyle.x ?? 0.5) * 100)}
                    onChange={(e) => {
                      const pct = parseFloat(e.target.value);
                      if (Number.isFinite(pct)) {
                        onUpdateStyleRule(selectedSvgCue.selector, {
                          x: Math.max(0.02, Math.min(0.98, pct / 100)),
                        });
                      }
                    }}
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#57534E]">top (%)</span>
                  <input
                    type="number"
                    min={2}
                    max={98}
                    value={Math.round((selectedSvgStyle.y ?? 0.5) * 100)}
                    onChange={(e) => {
                      const pct = parseFloat(e.target.value);
                      if (Number.isFinite(pct)) {
                        onUpdateStyleRule(selectedSvgCue.selector, {
                          y: Math.max(0.02, Math.min(0.98, pct / 100)),
                        });
                      }
                    }}
                    className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div
              onClick={() => onDeselectCue()}
              className="bg-[#F4F2ED] px-4 py-5 text-center text-xs text-[#57534E]"
            >
              No cue selected — click a dialog line or &lt;svg&gt; cue below or on the timeline to
              inspect.
            </div>
          )}

          {/* Dense Chronological Dialog & SVG Cues List */}
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                onDeselectCue();
              }
            }}
            className="max-h-[340px] flex-1 overflow-y-auto divide-y divide-[#E9E5DC]"
          >
            {[
              ...doc.cues.map((c) => ({ kind: 'span' as const, startMs: c.startMs, cue: c })),
              ...doc.svgCues.map((s) => ({ kind: 'svg' as const, startMs: s.startMs, svg: s })),
            ]
              .sort((a, b) => a.startMs - b.startMs)
              .map((entry, idx) => {
                if (entry.kind === 'svg') {
                  const svg = entry.svg;
                  const isSelected = svg.id === selectedSvgCue?.id;
                  const isActiveAtPlayhead =
                    currentTimeMs >= svg.startMs && currentTimeMs <= svg.endMs;
                  const style = doc.styles[svg.selector] ?? doc.styles.body;
                  const layerVal = resolveSvgLayer(svg, doc.styles);

                  return (
                    <button
                      key={svg.id}
                      type="button"
                      data-keep-selection="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCue(svg.id);
                        onSeek(svg.startMs + 25);
                      }}
                      className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#EAE6DF]'
                          : 'bg-[#FFFFFF] hover:bg-[#F4F2ED]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E] tabular-nums">
                          <span className="font-semibold text-[#141413]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="bg-[#FEF9C3] px-1 text-[10px] font-bold text-[#141413]">
                            SVG
                          </span>
                          <span>
                            {formatTimestampMs(svg.startMs)} →{' '}
                            {formatTimestampMs(svg.endMs)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1D4ED8]">{svg.selector}</span>
                          <span aria-hidden="true">·</span>
                          <span>L{layerVal}</span>
                          <span aria-hidden="true">·</span>
                          <span>{style?.effect}</span>
                        </div>
                        <p className="truncate font-mono text-xs font-medium text-[#141413]">
                          shape: {style?.svgShape ?? 'none'} · fill {style?.svgFill ?? '#D9381E'}
                        </p>
                      </div>

                      {isActiveAtPlayhead && (
                        <span className="mt-1 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D9381E]">
                          Live
                        </span>
                      )}
                    </button>
                  );
                }

                const cue = entry.cue;
                const isSelected = cue.id === selectedCue?.id;
                const isActiveAtPlayhead =
                  currentTimeMs >= cue.startMs && currentTimeMs <= cue.endMs;
                const style = doc.styles[cue.selector] ?? doc.styles.body;
                const layerVal = resolveCueLayer(cue, doc.styles);

                return (
                  <button
                    key={cue.id}
                    type="button"
                    data-keep-selection="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCue(cue.id);
                      onSeek(cue.startMs + 25);
                    }}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#EAE6DF]'
                        : 'bg-[#FFFFFF] hover:bg-[#F4F2ED]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E] tabular-nums">
                        <span className="font-semibold text-[#141413]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span>
                          {formatTimestampMs(cue.startMs)} →{' '}
                          {formatTimestampMs(cue.endMs)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#1D4ED8]">{cue.selector}</span>
                        <span aria-hidden="true">·</span>
                        <span>L{layerVal}</span>
                        <span aria-hidden="true">·</span>
                        <span>{style?.effect}</span>
                      </div>
                      <p className="truncate text-sm font-medium text-[#141413]">
                        {cue.syllables.map((s) => s.text).join('') || '(empty)'}
                      </p>
                    </div>

                    {isActiveAtPlayhead && (
                      <span className="mt-1 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D9381E]">
                        Live
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      ) : tab === 'code' ? (
        <div className="flex flex-1 flex-col">
          <textarea
            value={csSubSource}
            onChange={(e) => onChangeCsSubSource(e.target.value)}
            spellCheck={false}
            className="h-[520px] w-full flex-1 resize-none bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
            aria-label="HTML/CSS .cssub subtitle source editor"
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col divide-y divide-[#D1CBC0] overflow-y-auto">
          {/* Audio Reactive Input & KissFFT Parity Metering */}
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
                title="Mute/unmute speaker monitor output while keeping FFT analysis active"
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

              <label className="col-span-2 space-y-1 sm:col-span-2">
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
              <div className="border border-[#D9381E]/40 bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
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
              rows={8}
              className="w-full flex-1 resize-none bg-[#141413] p-3 font-mono text-[11px] leading-relaxed text-[#F4F2ED] focus:outline-none"
              aria-label="Inline SVG vector overlay markup"
            />
          </div>
        </div>
      )}
    </aside>
  );
};
