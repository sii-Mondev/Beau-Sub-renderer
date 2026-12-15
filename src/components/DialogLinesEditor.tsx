import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  formatTimestampMs,
  parseKaraokeText,
  parseTimestampMs,
  serializeKaraokeSyllables,
} from '../parser/cssSubParser';
import type {
  CssSubDocument,
  ParseDiagnostic,
  SubtitleCue,
} from '../types/subtitle';

interface DialogLinesEditorProps {
  doc: CssSubDocument;
  cssSubSource: string;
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
  onChangeCssSubSource: (src: string) => void;
  onResetDefault: () => void;
}

export const DialogLinesEditor: React.FC<DialogLinesEditorProps> = ({
  doc,
  cssSubSource,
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
  onChangeCssSubSource,
  onResetDefault,
}) => {
  const [tab, setTab] = useState<'lines' | 'code'>('lines');
  const styleKeys = Object.keys(doc.styles);
  const selectedCue = doc.cues.find((c) => c.id === selectedCueId) ?? null;

  const handleAutoSplitKaraoke = (cue: SubtitleCue) => {
    const plain = cue.syllables.map((s) => s.text).join('').trim();
    if (!plain) return;
    const words = plain.split(/(\s+)/).filter((w) => w.length > 0);
    // Group trailing space with word so visual spacing stays natural
    const tokens: string[] = [];
    for (let i = 0; i < words.length; i++) {
      if (words[i].trim() === '' && tokens.length > 0) {
        tokens[tokens.length - 1] += words[i];
      } else {
        tokens.push(words[i]);
      }
    }
    const dur = Math.max(400, cue.endMs - cue.startMs);
    const step = dur / Math.max(1, tokens.length);
    const syllables = tokens.map((text, idx) => ({
      id: `syl-${idx}`,
      text,
      relStartMs: Math.round(idx * step),
      relEndMs: Math.round((idx + 1) * step),
    }));
    onUpdateCue(cue.id, {
      syllables,
      rawText: serializeKaraokeSyllables(syllables),
    });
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
            Dialog Lines ({doc.cues.length})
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
            CSS Syntax (.csssub)
          </button>
        </div>

        {tab === 'lines' ? (
          <button
            type="button"
            onClick={onAddCue}
            className="flex items-center gap-1.5 bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
            title="Insert new cue at playhead (Ctrl+Enter)"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Line</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onResetDefault}
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Sample</span>
          </button>
        )}
      </div>

      {/* Diagnostics Banner */}
      {diagnostics.length > 0 && (
        <div className="border-b border-[#D9381E]/30 bg-[#FEF2F2] px-4 py-2 text-xs text-[#991B1B]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#D9381E]" />
            <span>
              Line {diagnostics[0].line}: {diagnostics[0].message}
            </span>
          </div>
        </div>
      )}

      {tab === 'lines' ? (
        <div className="flex flex-1 flex-col divide-y divide-[#D1CBC0] overflow-hidden">
          {/* Active Cue Quick Inspector */}
          {selectedCue ? (
            <div
              data-keep-selection="true"
              className="space-y-3 bg-[#F4F2ED] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                    Active Cue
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
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAutoSplitKaraoke(selectedCue)}
                    className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
                    title="Auto-split words into even karaoke timing spans"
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

              {/* Nudge & Karaoke Token Text Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#57534E]">
                  <span>Karaoke Span Markup ([start-&gt;end]Text)</span>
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
                    onUpdateCue(selectedCue.id, {
                      rawText: nextRaw,
                      syllables: parseKaraokeText(
                        nextRaw,
                        selectedCue.endMs - selectedCue.startMs
                      ),
                    });
                  }}
                  className="w-full resize-none border border-[#D1CBC0] bg-[#FFFFFF] p-2 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                  aria-label="Karaoke span text"
                />
              </div>
            </div>
          ) : (
            <div
              onClick={() => onDeselectCue()}
              className="bg-[#F4F2ED] px-4 py-5 text-center text-xs text-[#57534E]"
            >
              No cue selected — click a dialog line below or on the timeline to
              zoom its karaoke timings.
            </div>
          )}

          {/* Dense Dialog Lines List (empty area below rows deselects) */}
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                onDeselectCue();
              }
            }}
            className="max-h-[380px] flex-1 overflow-y-auto divide-y divide-[#E9E5DC]"
          >
            {doc.cues.map((cue, idx) => {
              const isSelected = cue.id === selectedCue?.id;
              const isActiveAtPlayhead =
                currentTimeMs >= cue.startMs && currentTimeMs <= cue.endMs;
              const style = doc.styles[cue.selector] ?? doc.styles.base;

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
      ) : (
        <div className="flex flex-1 flex-col">
          <textarea
            value={cssSubSource}
            onChange={(e) => onChangeCssSubSource(e.target.value)}
            spellCheck={false}
            className="h-[520px] w-full flex-1 resize-none bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
            aria-label="CSS-like .csssub subtitle source editor"
          />
        </div>
      )}
    </aside>
  );
};
