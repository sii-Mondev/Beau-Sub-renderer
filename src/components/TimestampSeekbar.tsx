import React, { useCallback, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { formatTimestampMs } from '../parser/csSubParser';
import type {
  KaraokeSyllable,
  SceneCue,
  SubtitleCue,
  SvgCue,
} from '../types/subtitleModel';

interface TimestampSeekbarProps {
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  playbackRate: number;
  cues: SubtitleCue[];
  svgCues?: SvgCue[];
  sceneCues?: SceneCue[];
  selectedCueId: string | null;
  onSeek: (ms: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onSelectCue: (cueId: string) => void;
  onDeselectCue: () => void;
  onUpdateCueSyllables: (cueId: string, syllables: KaraokeSyllable[]) => void;
}

const SELECTOR_SWATCH: Record<string, string> = {
  body: '#57534E',
  '.bauhaus': '#D9381E',
  '.chorus': '#1D4ED8',
  '.elastic': '#D97706',
  '.chromatic': '#141413',
  '.protagonist': '#1D4ED8',
};

export const TimestampSeekbar: React.FC<TimestampSeekbarProps> = ({
  currentTimeMs,
  durationMs,
  isPlaying,
  loopEnabled,
  playbackRate,
  cues,
  svgCues = [],
  sceneCues = [],
  selectedCueId,
  onSeek,
  onTogglePlay,
  onToggleLoop,
  onPlaybackRateChange,
  onSelectCue,
  onDeselectCue,
  onUpdateCueSyllables,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingScrubRef = useRef(false);
  const [draggingDividerIdx, setDraggingDividerIdx] = useState<number | null>(null);

  const selectedCue = cues.find((c) => c.id === selectedCueId) ?? null;
  const selectedSvgCue = selectedCue
    ? null
    : svgCues.find((s) => s.id === selectedCueId) ?? null;
  const selectedSceneCue =
    selectedCue || selectedSvgCue
      ? null
      : sceneCues.find((sc) => sc.id === selectedCueId) ?? null;
  const activeSelection = selectedCue ?? selectedSvgCue ?? selectedSceneCue;
  const viewStartMs = activeSelection ? activeSelection.startMs : 0;
  const viewDurationMs = activeSelection
    ? Math.max(100, activeSelection.endMs - activeSelection.startMs)
    : Math.max(100, durationMs);

  const clientXToViewMs = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return currentTimeMs;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(viewStartMs + ratio * viewDurationMs);
    },
    [currentTimeMs, viewDurationMs, viewStartMs]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingScrubRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(clientXToViewMs(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingScrubRef.current) return;
    onSeek(clientXToViewMs(e.clientX));
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingScrubRef.current) {
      draggingScrubRef.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDividerPointerDown = (
    dividerIdx: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    setDraggingDividerIdx(dividerIdx);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDividerPointerMove = (
    dividerIdx: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (draggingDividerIdx !== dividerIdx || !selectedCue) return;
    e.stopPropagation();
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetRelMs = Math.round(ratio * viewDurationMs);

    const syls = selectedCue.syllables;
    const leftSyl = syls[dividerIdx];
    const rightSyl = syls[dividerIdx + 1];
    if (!leftSyl || !rightSyl) return;

    const minBound = leftSyl.relStartMs + 40;
    const maxBound = rightSyl.relEndMs - 40;
    const clampedMs = Math.max(minBound, Math.min(maxBound, targetRelMs));

    const nextSyls = syls.map((s, idx) => {
      if (idx === dividerIdx) return { ...s, relEndMs: clampedMs };
      if (idx === dividerIdx + 1) return { ...s, relStartMs: clampedMs };
      return s;
    });
    onUpdateCueSyllables(selectedCue.id, nextSyls);
  };

  const handleDividerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingDividerIdx !== null) {
      e.stopPropagation();
      setDraggingDividerIdx(null);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const rawPlayheadPct = ((currentTimeMs - viewStartMs) / viewDurationMs) * 100;
  const playheadInRange = rawPlayheadPct >= 0 && rawPlayheadPct <= 100;
  const playheadPct = Math.max(0, Math.min(100, rawPlayheadPct));

  // Ruler ticks adapted to zoom scope
  const ticks: number[] = [];
  if (activeSelection) {
    const stepMs = viewDurationMs <= 2000 ? 250 : viewDurationMs <= 6000 ? 500 : 1000;
    for (let t = 0; t <= viewDurationMs; t += stepMs) {
      ticks.push(t);
    }
  } else {
    const stepMs = durationMs <= 15000 ? 1000 : 2000;
    for (let t = 0; t <= durationMs; t += stepMs) {
      ticks.push(t);
    }
  }

  return (
    <section className="overflow-hidden border-2 border-[#18181B] bg-[#FFFFFF]">
      {/* Transport Bar */}
      <div
        data-keep-selection="true"
        onClick={(e) => e.stopPropagation()}
        className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D1CBC0] px-4 py-2.5"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeek(activeSelection ? activeSelection.startMs : 0)}
            className="flex h-9 w-9 items-center justify-center border border-[#D1CBC0] bg-[#F4F2ED] text-[#141413] transition-colors hover:border-[#141413] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
            title={activeSelection ? 'Jump to cue start' : 'Jump to timeline start'}
            aria-label={activeSelection ? 'Jump to cue start' : 'Jump to timeline start'}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTimeMs - 100))}
            className="flex h-9 w-9 items-center justify-center border border-[#D1CBC0] bg-[#F4F2ED] text-[#141413] transition-colors hover:border-[#141413] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
            title="Step back 100ms (Left Arrow)"
            aria-label="Step back 100 milliseconds"
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex h-9 items-center gap-2 bg-[#D9381E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] focus-visible:outline-2 focus-visible:outline-[#141413] whitespace-nowrap shrink-0"
            title="Play / Pause (Space)"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Play</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(durationMs, currentTimeMs + 100))}
            className="flex h-9 w-9 items-center justify-center border border-[#D1CBC0] bg-[#F4F2ED] text-[#141413] transition-colors hover:border-[#141413] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
            title="Step forward 100ms (Right Arrow)"
            aria-label="Step forward 100 milliseconds"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        {/* Tabular Timecode Readout */}
        <div className="flex items-baseline gap-2 font-mono text-sm tabular-nums">
          <span className="font-semibold text-[#141413]">
            {formatTimestampMs(currentTimeMs)}
          </span>
          <span className="text-[#57534E]">/</span>
          <span className="text-xs text-[#57534E]">
            {formatTimestampMs(durationMs)}
          </span>
        </div>

        {/* Loop & Speed Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLoop}
            className={`flex h-9 items-center gap-1.5 border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              loopEnabled
                ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#57534E] hover:text-[#141413]'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>Loop</span>
          </button>

          <div className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5">
            {[0.5, 1, 1.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onPlaybackRateChange(rate)}
                className={`px-2 py-1 font-mono text-xs tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                  playbackRate === rate
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scope Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9E5DC] bg-[#F4F2ED] px-4 py-1.5 text-xs">
        {activeSelection ? (
          <>
            <div className="flex items-center gap-2 font-mono text-[#141413] tabular-nums">
              <span
                className={`font-sans font-semibold ${
                  selectedSceneCue ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                }`}
              >
                {selectedSceneCue
                  ? 'Selected Scene Effect'
                  : selectedSvgCue
                    ? 'Selected SVG Cue'
                    : 'Selected Cue Grid'}
              </span>
              <span className="text-[#57534E]" aria-hidden="true">
                ·
              </span>
              <span>
                {formatTimestampMs(activeSelection.startMs)} →{' '}
                {formatTimestampMs(activeSelection.endMs)}
              </span>
              <span className="text-[#57534E]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#57534E]">
                {(viewDurationMs / 1000).toFixed(2)}s
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden text-[#57534E] sm:inline">
                {selectedSceneCue
                  ? 'Scrub active canvas-wide scene effect window'
                  : selectedSvgCue
                    ? 'Scrub active SVG animation progress'
                    : 'Drag syllable dividers to adjust timing'}
              </span>
              <button
                type="button"
                data-keep-selection="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeselectCue();
                }}
                className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#141413] hover:border-[#141413]"
              >
                <X className="h-3 w-3" />
                <span>Overview</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-[#57534E]">
              <span className="font-semibold text-[#141413]">
                Full Timeline Overview
              </span>
              <span aria-hidden="true">·</span>
              <span>Click a text, SVG, or scene block to inspect</span>
            </div>
            <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
              {cues.length} lines · {svgCues.length} svg · {sceneCues.length} scene
            </span>
          </>
        )}
      </div>

      {/* Interactive Seekbar Grid (Empty padding area around track deselects on click) */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onDeselectCue();
          }
        }}
        className="bg-[#F4F2ED] px-4 py-3"
      >
        <div
          ref={trackRef}
          onClick={(e) => {
            if (e.target === e.currentTarget && activeSelection) {
              onDeselectCue();
            }
          }}
          role="slider"
          aria-label={
            activeSelection
              ? 'Selected cue seekbar'
              : 'Full timeline overview seekbar'
          }
          aria-valuemin={viewStartMs}
          aria-valuemax={viewStartMs + viewDurationMs}
          aria-valuenow={Math.round(currentTimeMs)}
          tabIndex={0}
          className="relative h-24 w-full select-none border border-[#D1CBC0] bg-[#FFFFFF]"
        >
          {/* Top Ruler Zone (clicking empty ruler deselects active cue) */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              onDeselectCue();
            }}
            className="absolute inset-x-0 top-0 h-6 cursor-pointer border-b border-[#E9E5DC]"
            title={activeSelection ? 'Click empty ruler to deselect cue' : undefined}
          />

          {/* Time Ruler Grid Ticks */}
          {ticks.map((t) => {
            const leftPct = (t / viewDurationMs) * 100;
            return (
              <div
                key={t}
                style={{ left: `${leftPct}%` }}
                className="pointer-events-none absolute inset-y-0 border-l border-[#E9E5DC]"
              >
                <span className="ml-1 mt-0.5 block font-mono text-[10px] text-[#57534E] tabular-nums">
                  {activeSelection ? `+${(t / 1000).toFixed(2)}s` : `${(t / 1000).toFixed(0)}s`}
                </span>
              </div>
            );
          })}

          {selectedCue ? (
            /* ZOOMED MODE: Only Selected Cue's Duration & Draggable Karaoke Syllables */
            <div
              data-keep-selection="true"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-2.5 top-6 cursor-ew-resize border-y border-[#141413] bg-[#F4F2ED]"
            >
              <div
                style={{
                  backgroundColor: SELECTOR_SWATCH[selectedCue.selector] ?? '#1D4ED8',
                }}
                className="h-1.5 w-full"
              />

              <div className="relative h-[calc(100%-6px)] w-full">
                {selectedCue.syllables.map((syl, sIdx) => {
                  const sLeft = Math.max(0, (syl.relStartMs / viewDurationMs) * 100);
                  const sWidth = Math.max(
                    1.5,
                    ((syl.relEndMs - syl.relStartMs) / viewDurationMs) * 100
                  );
                  const absStart = selectedCue.startMs + syl.relStartMs;
                  const absEnd = selectedCue.startMs + syl.relEndMs;
                  const isActiveSyl =
                    currentTimeMs >= absStart && currentTimeMs <= absEnd;

                  return (
                    <React.Fragment key={syl.id}>
                      <div
                        style={{ left: `${sLeft}%`, width: `${sWidth}%` }}
                        className={`absolute inset-y-0 flex flex-col justify-between overflow-hidden border-r border-[#D1CBC0] px-2 py-1 transition-colors ${
                          isActiveSyl
                            ? 'bg-[#D97706]/25'
                            : sIdx % 2 === 0
                              ? 'bg-[#FFFFFF]'
                              : 'bg-[#EAE6DF]/70'
                        }`}
                      >
                        <span className="truncate font-sans text-xs font-semibold text-[#141413]">
                          {syl.text || '·'}
                        </span>
                        <span className="truncate font-mono text-[10px] text-[#57534E] tabular-nums">
                          {(syl.relStartMs / 1000).toFixed(2)}–
                          {(syl.relEndMs / 1000).toFixed(2)}s
                        </span>
                      </div>

                      {/* Draggable Syllable Divider Handle */}
                      {sIdx < selectedCue.syllables.length - 1 && (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={`Adjust timing between syllable ${sIdx + 1} and ${sIdx + 2}`}
                          onPointerDown={(e) => handleDividerPointerDown(sIdx, e)}
                          onPointerMove={(e) => handleDividerPointerMove(sIdx, e)}
                          onPointerUp={handleDividerPointerUp}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            left: `${Math.max(0, (syl.relEndMs / viewDurationMs) * 100)}%`,
                          }}
                          className="group absolute inset-y-0 z-30 -ml-1.5 flex w-3 cursor-col-resize items-center justify-center"
                        >
                          <div
                            className={`h-full w-0.5 transition-colors ${
                              draggingDividerIdx === sIdx
                                ? 'bg-[#1D4ED8]'
                                : 'bg-[#D97706] group-hover:bg-[#1D4ED8]'
                            }`}
                          />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ) : selectedSvgCue ? (
            /* ZOOMED SVG CUE MODE */
            <div
              data-keep-selection="true"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-2.5 top-6 cursor-ew-resize border-y border-[#141413] bg-[#F4F2ED]"
            >
              <div className="h-1.5 w-full bg-[#EAB308]" />
              <div className="flex h-[calc(100%-6px)] items-center justify-between px-3">
                <span className="font-mono text-xs font-semibold text-[#141413]">
                  &lt;svg&gt; {selectedSvgCue.id} · {selectedSvgCue.selector}
                </span>
                <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
                  {((Math.max(0, Math.min(viewDurationMs, currentTimeMs - selectedSvgCue.startMs)) / viewDurationMs) * 100).toFixed(0)}% progress
                </span>
              </div>
            </div>
          ) : selectedSceneCue ? (
            /* ZOOMED CANVAS-WIDE SCENE EFFECT MODE */
            <div
              data-keep-selection="true"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-2.5 top-6 cursor-ew-resize border-y border-[#0F766E] bg-[#CCFBF1]/45"
            >
              <div className="h-1.5 w-full bg-[#0F766E]" />
              <div className="flex h-[calc(100%-6px)] items-center justify-between px-3">
                <span className="font-mono text-xs font-semibold text-[#0F766E]">
                  SCENE · {selectedSceneCue.id} · {selectedSceneCue.selector}
                </span>
                <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
                  {((Math.max(0, Math.min(viewDurationMs, currentTimeMs - selectedSceneCue.startMs)) / viewDurationMs) * 100).toFixed(0)}% progress
                </span>
              </div>
            </div>
          ) : (
            /* OVERVIEW MODE: All Text, SVG, and Scene Cues Across Total Duration */
            <div
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  handleTrackPointerDown(e);
                }
              }}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              className="absolute inset-x-0 bottom-0 top-6 cursor-ew-resize"
            >
              {/* Text Cues Lane */}
              {cues.map((cue) => {
                const leftPct = (cue.startMs / viewDurationMs) * 100;
                const widthPct = Math.max(
                  0.8,
                  ((cue.endMs - cue.startMs) / viewDurationMs) * 100
                );
                const swatch = SELECTOR_SWATCH[cue.selector] ?? '#57534E';
                const cueDur = Math.max(1, cue.endMs - cue.startMs);
                const hasSubLanes =
                  svgCues.length > 0 && sceneCues.length > 0
                    ? 'bottom-[46px]'
                    : svgCues.length > 0 || sceneCues.length > 0
                      ? 'bottom-7'
                      : 'bottom-2.5';

                return (
                  <button
                    key={cue.id}
                    type="button"
                    data-keep-selection="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCue(cue.id);
                      onSeek(cue.startMs + 20);
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-1 overflow-hidden border border-[#D1CBC0] bg-[#EAE6DF]/80 text-left transition-colors hover:border-[#141413] ${hasSubLanes}`}
                    title={`${cue.selector}: ${cue.syllables.map((s) => s.text).join('')}`}
                  >
                    <div
                      style={{ backgroundColor: swatch }}
                      className="h-1.5 w-full"
                    />
                    <div className="relative h-full px-1.5 py-0.5">
                      {cue.syllables.map((syl, sIdx) => {
                        const sLeft = (syl.relStartMs / cueDur) * 100;
                        return (
                          sIdx > 0 && (
                            <span
                              key={syl.id}
                              style={{ left: `${sLeft}%` }}
                              className="pointer-events-none absolute inset-y-0 border-l border-[#D97706]/50"
                            />
                          )
                        );
                      })}
                      <span className="relative z-10 block truncate font-sans text-[11px] font-medium text-[#141413]">
                        {cue.syllables.map((s) => s.text).join('')}
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* SVG Vector Cues Sub-Lane (Yellow) */}
              {svgCues.map((svg) => {
                const leftPct = (svg.startMs / viewDurationMs) * 100;
                const widthPct = Math.max(
                  0.8,
                  ((svg.endMs - svg.startMs) / viewDurationMs) * 100
                );
                const topClass =
                  sceneCues.length > 0
                    ? 'bottom-[24px] h-[18px]'
                    : 'bottom-1 top-[calc(100%-24px)]';
                return (
                  <button
                    key={svg.id}
                    type="button"
                    data-keep-selection="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCue(svg.id);
                      onSeek(svg.startMs + 20);
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute ${topClass} flex items-center gap-1 overflow-hidden border border-[#141413]/40 bg-[#FEF9C3] px-1.5 text-left transition-colors hover:border-[#141413]`}
                    title={`<svg> ${svg.id} (${svg.selector})`}
                  >
                    <span className="h-2 w-2 shrink-0 bg-[#EAB308]" />
                    <span className="truncate font-mono text-[10px] font-semibold text-[#141413]">
                      SVG {svg.selector}
                    </span>
                  </button>
                );
              })}

              {/* Canvas-Wide Scene Effect Sub-Lane (Teal — distinct from SVG Yellow) */}
              {sceneCues.map((sc) => {
                const leftPct = (sc.startMs / viewDurationMs) * 100;
                const widthPct = Math.max(
                  0.8,
                  ((sc.endMs - sc.startMs) / viewDurationMs) * 100
                );
                return (
                  <button
                    key={sc.id}
                    type="button"
                    data-keep-selection="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCue(sc.id);
                      onSeek(sc.startMs + 20);
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className="absolute bottom-1 h-[18px] flex items-center gap-1 overflow-hidden border border-[#0F766E]/60 bg-[#CCFBF1] px-1.5 text-left transition-colors hover:border-[#0F766E]"
                    title={`<scene> ${sc.id} (${sc.selector})`}
                  >
                    <span className="h-2 w-2 shrink-0 bg-[#0F766E]" />
                    <span className="truncate font-mono text-[10px] font-semibold text-[#0F766E]">
                      SCENE {sc.selector}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Vermilion Playhead */}
          {playheadInRange && (
            <div
              style={{ left: `${playheadPct}%` }}
              className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#D9381E]"
            >
              <div className="h-2.5 w-2.5 -translate-x-[4px] bg-[#D9381E]" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
