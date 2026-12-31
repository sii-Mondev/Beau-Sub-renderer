import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  CANVAS_SCENE_PRESETS,
  groupCueEffectPresets,
  isLightSpellEffect,
} from '../engine/effectPresetRegistry';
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
  CssSubDocument,
  EffectId,
  SceneCue,
  SceneEffectId,
  StyleRule,
  SubtitleCue,
  SvgCue,
  SvgShapeType,
} from '../types/subtitleModel';

interface CueListPanelProps {
  doc: CssSubDocument;
  selectedCueId: string | null;
  currentTimeMs: number;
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
  onUpdateSceneCue: (id: string, patch: Partial<SceneCue>) => void;
  onDuplicateSceneCue: (id: string) => void;
  onDeleteSceneCue: (id: string) => void;
  onUpdateStyleRule: (selector: string, patch: Partial<StyleRule>) => void;
}

export const CueListPanel: React.FC<CueListPanelProps> = ({
  doc,
  selectedCueId,
  currentTimeMs,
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
  onUpdateSceneCue,
  onDuplicateSceneCue,
  onDeleteSceneCue,
  onUpdateStyleRule,
}) => {
  const sceneCues = doc.sceneCues ?? [];
  const styleKeys = Object.keys(doc.styles);
  const selectedCue = doc.cues.find((c) => c.id === selectedCueId) ?? null;
  const selectedSvgCue = !selectedCue
    ? doc.svgCues.find((s) => s.id === selectedCueId) ?? null
    : null;
  const selectedSceneCue =
    !selectedCue && !selectedSvgCue
      ? sceneCues.find((sc) => sc.id === selectedCueId) ?? null
      : null;

  const selectedCueStyle = selectedCue
    ? doc.styles[selectedCue.selector] ?? doc.styles.body
    : null;
  const selectedSvgStyle = selectedSvgCue
    ? doc.styles[selectedSvgCue.selector] ?? doc.styles.body
    : null;
  const selectedSceneStyle = selectedSceneCue
    ? doc.styles[selectedSceneCue.selector] ?? doc.styles.body
    : null;

  const textCueEffectGroups = groupCueEffectPresets().filter(
    (g) => g.subgroup !== 'SVG Vector'
  );
  const nonNoneCanvasPresets = CANVAS_SCENE_PRESETS.filter(
    (p) => p.id !== 'none'
  );

  const [sylCountDraft, setSylCountDraft] = useState('');
  const [sylTimeDraft, setSylTimeDraft] = useState('');
  const [editingCounts, setEditingCounts] = useState(false);
  const [editingTimes, setEditingTimes] = useState(false);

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
    onUpdateCue(cue.id, { rawText: plain, syllables });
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

  const totalCount = doc.cues.length + doc.svgCues.length + sceneCues.length;

  return (
    <section className="flex max-h-[420px] w-full flex-col overflow-y-auto border-2 border-[#18181B] bg-[#FFFFFF]">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#EAE6DF] px-3 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-display font-semibold text-[#141413]">
            Dialog &amp; Cue List
          </span>
          <span className="text-[#57534E]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
            {doc.cues.length} lines · {doc.svgCues.length} svg · {sceneCues.length} scene ({totalCount})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAddSvgCue}
            className="flex items-center gap-1 border border-[#141413] bg-[#EAB308] px-2.5 py-1 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#D97706] whitespace-nowrap shrink-0"
            title="Insert timed <svg> element at playhead"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add SVG</span>
          </button>
          <button
            type="button"
            onClick={onAddCue}
            className="flex items-center gap-1 bg-[#1D4ED8] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
            title="Insert new dialog line at playhead (Ctrl+Enter)"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Line</span>
          </button>
        </div>
      </div>

      {/* Selected Cue / SVG / Scene Quick Inspector */}
      {selectedCue ? (
        <div
          data-keep-selection="true"
          className="space-y-2.5 border-b border-[#D1CBC0] bg-[#F4F2ED] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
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
                  className="w-8 bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
                  aria-label="Text layer depth"
                />
              </label>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleAutoSplitKaraoke(selectedCue)}
                className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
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
                disabled={doc.cues.length + doc.svgCues.length <= 1}
                className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#D9381E] hover:border-[#D9381E] disabled:opacity-40"
                title="Delete cue"
                aria-label="Delete cue"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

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

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] font-medium text-[#57534E]">In</span>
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
              >
                [
              </button>
            </div>
            <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] font-medium text-[#57534E]">Out</span>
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
              >
                ]
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#57534E]">
              <span>Dialog Text</span>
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
                onUpdateCue(selectedCue.id, { rawText: nextRaw, syllables });
              }}
              className="w-full resize-none border border-[#D1CBC0] bg-[#FFFFFF] p-2 font-mono text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
              aria-label="Cue dialog text"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] text-[#57534E]">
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
            <label className="space-y-0.5">
              <span className="block text-[10px] text-[#57534E]">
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
        <div
          data-keep-selection="true"
          className="space-y-2.5 border-b border-[#D1CBC0] bg-[#FEF9C3]/40 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="bg-[#EAB308] px-1.5 py-0.5 text-[10px] font-bold text-[#141413]">
                SVG
              </span>
              <span className="font-semibold text-[#141413]">
                {selectedSvgCue.id}
              </span>
              <span className="text-[#57534E]">·</span>
              <span className="text-[#1D4ED8]">{selectedSvgCue.selector}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDuplicateSvgCue(selectedSvgCue.id)}
                className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]"
                aria-label="Duplicate SVG cue"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteSvgCue(selectedSvgCue.id)}
                className="flex h-7 w-7 items-center justify-center border border-[#D1CBC0] bg-[#FFFFFF] text-[#D9381E] hover:border-[#D9381E]"
                aria-label="Delete SVG cue"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] text-[#57534E]">In</span>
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
              />
            </div>
            <div className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] text-[#57534E]">Out</span>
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
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] text-[#57534E]">Shape</span>
              <select
                value={selectedSvgStyle.svgShape ?? 'rect'}
                onChange={(e) =>
                  onUpdateStyleRule(selectedSvgCue.selector, {
                    svgShape: e.target.value as SvgShapeType,
                  })
                }
                className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:outline-none"
              >
                <option value="rect">rect</option>
                <option value="circle">circle</option>
                <option value="ellipse">ellipse</option>
                <option value="polygon">polygon</option>
                <option value="path">path</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] text-[#57534E]">Effect</span>
              <select
                value={selectedSvgStyle.effect}
                onChange={(e) =>
                  onUpdateStyleRule(selectedSvgCue.selector, {
                    effect: e.target.value as EffectId,
                  })
                }
                className="w-full border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:outline-none"
              >
                <option value="svg-rotate">svg-rotate</option>
                <option value="svg-swing">svg-swing</option>
                <option value="wipe-glow">static (none)</option>
              </select>
            </label>
          </div>
        </div>
      ) : selectedSceneCue && selectedSceneStyle ? (
        <div
          data-keep-selection="true"
          className="space-y-2.5 border-b border-[#0F766E]/40 bg-[#CCFBF1]/45 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                SCENE
              </span>
              <span className="font-semibold text-[#141413]">
                {selectedSceneCue.id}
              </span>
              <span className="text-[#57534E]">·</span>
              <span className="text-[#0F766E]">{selectedSceneCue.selector}</span>
              <span className="text-[#57534E]">·</span>
              <span className="text-[10px] text-[#57534E]">
                WebGL2 preview only
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDuplicateSceneCue(selectedSceneCue.id)}
                className="flex h-7 w-7 items-center justify-center border border-[#0F766E]/40 bg-[#FFFFFF] text-[#141413] hover:border-[#0F766E]"
                aria-label="Duplicate scene cue"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteSceneCue(selectedSceneCue.id)}
                className="flex h-7 w-7 items-center justify-center border border-[#0F766E]/40 bg-[#FFFFFF] text-[#D9381E] hover:border-[#D9381E]"
                aria-label="Delete scene cue"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] text-[#57534E]">
                Scene Effect
              </span>
              <select
                value={selectedSceneStyle.sceneEffect ?? 'snow'}
                onChange={(e) =>
                  onUpdateStyleRule(selectedSceneCue.selector, {
                    sceneEffect: e.target.value as SceneEffectId,
                  })
                }
                className="w-full border border-[#0F766E]/40 bg-[#FFFFFF] px-2 py-1 font-mono text-xs text-[#141413] focus:outline-none"
              >
                {nonNoneCanvasPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1 self-end border border-[#0F766E]/40 bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] text-[#57534E]">In</span>
              <input
                type="text"
                value={formatTimestampMs(selectedSceneCue.startMs)}
                onChange={(e) => {
                  const ms = parseTimestampMs(e.target.value);
                  if (ms !== null) {
                    onUpdateSceneCue(selectedSceneCue.id, {
                      startMs: Math.min(ms, selectedSceneCue.endMs - 100),
                    });
                  }
                }}
                className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1 self-end border border-[#0F766E]/40 bg-[#FFFFFF] px-2 py-1">
              <span className="text-[11px] text-[#57534E]">Out</span>
              <input
                type="text"
                value={formatTimestampMs(selectedSceneCue.endMs)}
                onChange={(e) => {
                  const ms = parseTimestampMs(e.target.value);
                  if (ms !== null) {
                    onUpdateSceneCue(selectedSceneCue.id, {
                      endMs: Math.max(selectedSceneCue.startMs + 100, ms),
                    });
                  }
                }}
                className="w-full bg-transparent font-mono text-xs text-[#141413] tabular-nums focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#57534E]">
                <span>Intensity</span>
                <span className="font-mono tabular-nums text-[#141413]">
                  {(selectedSceneStyle.sceneIntensity ?? 1).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={selectedSceneStyle.sceneIntensity ?? 1}
                onChange={(e) =>
                  onUpdateStyleRule(selectedSceneCue.selector, {
                    sceneIntensity: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#0F766E]"
              />
            </label>
            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#57534E]">
                <span>Speed</span>
                <span className="font-mono tabular-nums text-[#141413]">
                  {(selectedSceneStyle.sceneSpeed ?? 1).toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={4}
                step={0.1}
                value={selectedSceneStyle.sceneSpeed ?? 1}
                onChange={(e) =>
                  onUpdateStyleRule(selectedSceneCue.selector, {
                    sceneSpeed: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#0F766E]"
              />
            </label>
          </div>
        </div>
      ) : (
        <div
          onClick={() => onDeselectCue()}
          className="border-b border-[#D1CBC0] bg-[#F4F2ED] px-3 py-2.5 text-xs text-[#57534E]"
        >
          No cue selected — click any item below or click a preset on the right to append after the last cue.
        </div>
      )}

      {/* Chronological Dialog, SVG (Yellow), and Scene (Teal) List */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onDeselectCue();
        }}
        className="divide-y divide-[#E9E5DC]"
      >
        {[
          ...doc.cues.map((c) => ({ kind: 'span' as const, startMs: c.startMs, cue: c })),
          ...doc.svgCues.map((s) => ({ kind: 'svg' as const, startMs: s.startMs, svg: s })),
          ...sceneCues.map((sc) => ({
            kind: 'scene' as const,
            startMs: sc.startMs,
            scene: sc,
          })),
        ]
          .sort((a, b) => a.startMs - b.startMs)
          .map((entry, idx) => {
            if (entry.kind === 'scene') {
              const sc = entry.scene;
              const isSelected = sc.id === selectedSceneCue?.id;
              const isLive = currentTimeMs >= sc.startMs && currentTimeMs <= sc.endMs;
              const st = doc.styles[sc.selector] ?? doc.styles.body;
              return (
                <button
                  key={sc.id}
                  type="button"
                  data-keep-selection="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCue(sc.id);
                    onSeek(sc.startMs + 25);
                  }}
                  className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#CCFBF1]'
                      : 'bg-[#F0FDFA] hover:bg-[#CCFBF1]/60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E] tabular-nums">
                      <span className="font-semibold text-[#141413]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="bg-[#0F766E] px-1 text-[10px] font-bold text-white">
                        SCENE
                      </span>
                      <span>
                        {formatTimestampMs(sc.startMs)} → {formatTimestampMs(sc.endMs)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#0F766E]">{sc.selector}</span>
                    </div>
                    <p className="truncate font-mono text-xs font-medium text-[#0F766E]">
                      scene-effect: {st?.sceneEffect ?? 'none'} · intensity{' '}
                      {(st?.sceneIntensity ?? 1).toFixed(2)} · speed{' '}
                      {(st?.sceneSpeed ?? 1).toFixed(1)}×
                    </p>
                  </div>
                  {isLive && (
                    <span className="mt-1 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D9381E]">
                      Live
                    </span>
                  )}
                </button>
              );
            }

            if (entry.kind === 'svg') {
              const svg = entry.svg;
              const isSelected = svg.id === selectedSvgCue?.id;
              const isLive = currentTimeMs >= svg.startMs && currentTimeMs <= svg.endMs;
              const st = doc.styles[svg.selector] ?? doc.styles.body;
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
                  className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#FEF9C3]'
                      : 'bg-[#FFFFFF] hover:bg-[#FEF9C3]/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E] tabular-nums">
                      <span className="font-semibold text-[#141413]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="bg-[#FEF9C3] px-1 text-[10px] font-bold text-[#141413]">
                        SVG
                      </span>
                      <span>
                        {formatTimestampMs(svg.startMs)} → {formatTimestampMs(svg.endMs)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#1D4ED8]">{svg.selector}</span>
                      <span aria-hidden="true">·</span>
                      <span>L{layerVal}</span>
                    </div>
                    <p className="truncate font-mono text-xs font-medium text-[#141413]">
                      shape: {st?.svgShape ?? 'none'} · fill {st?.svgFill ?? '#D9381E'}
                    </p>
                  </div>
                  {isLive && (
                    <span className="mt-1 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D9381E]">
                      Live
                    </span>
                  )}
                </button>
              );
            }

            const cue = entry.cue;
            const isSelected = cue.id === selectedCue?.id;
            const isLive = currentTimeMs >= cue.startMs && currentTimeMs <= cue.endMs;
            const st = doc.styles[cue.selector] ?? doc.styles.body;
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
                className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? 'bg-[#EAE6DF]'
                    : 'bg-[#FFFFFF] hover:bg-[#F4F2ED]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E] tabular-nums">
                    <span className="font-semibold text-[#141413]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span>
                      {formatTimestampMs(cue.startMs)} → {formatTimestampMs(cue.endMs)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#1D4ED8]">{cue.selector}</span>
                    <span aria-hidden="true">·</span>
                    <span>L{layerVal}</span>
                    <span aria-hidden="true">·</span>
                    <span>{st?.effect}</span>
                  </div>
                  <p className="truncate text-sm font-medium text-[#141413]">
                    {cue.syllables.map((s) => s.text).join('') ||
                      (isLightSpellEffect(st?.effect) ? (
                        <span className="font-mono text-xs text-[#B45309]">
                          ({st?.effect} · empty text)
                        </span>
                      ) : (
                        '(empty)'
                      ))}
                  </p>
                </div>
                {isLive && (
                  <span className="mt-1 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D9381E]">
                    Live
                  </span>
                )}
              </button>
            );
          })}
      </div>
    </section>
  );
};
