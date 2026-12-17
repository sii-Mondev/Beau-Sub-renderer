import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Monitor, Pause, Play } from 'lucide-react';
import { rasterizeSvgToRgba } from '../engine/vectorOverlayRasterizer';
import { WebGLSubtitleRenderer } from '../engine/webglSubtitleRenderer';
import type { WasmTextPipeline } from '../engine/wasmTextPipeline';
import {
  compileCssRuleToSvgMarkup,
  formatTimestampMs,
} from '../parser/cssSubParser';
import type {
  AudioBandLevels,
  BackdropPattern,
  CssSubDocument,
  ResolutionPreset,
  ShaderUniformParams,
  VectorOverlayConfig,
} from '../types/subtitle';

interface WebGLViewportProps {
  pipeline: WasmTextPipeline;
  wasmReady: boolean;
  wasmError: string | null;
  doc: CssSubDocument;
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  selectedCueId: string | null;
  onSeek: (ms: number) => void;
  onTogglePlay: () => void;
  onSelectCue: (id: string) => void;
  onDeselectCue: () => void;
  pattern: BackdropPattern;
  onPatternChange: (pattern: BackdropPattern) => void;
  resolution: ResolutionPreset;
  onResolutionChange: (res: ResolutionPreset) => void;
  glyphFragSrc: string;
  shaderParams: ShaderUniformParams;
  onShaderError: (err: string | null) => void;
  audioBands: AudioBandLevels;
  vectorOverlay: VectorOverlayConfig;
  onSvgError?: (err: string | null) => void;
}

const PATTERNS: { id: BackdropPattern; label: string }[] = [
  { id: 'bauhaus-grid', label: 'Bauhaus Grid' },
  { id: 'smpte-bars', label: 'SMPTE Bars' },
  { id: 'radial-reticle', label: 'Radial Reticle' },
  { id: 'chroma-gradient', label: 'Chroma Studio' },
];

export const WebGLViewport: React.FC<WebGLViewportProps> = ({
  pipeline,
  wasmReady,
  wasmError,
  doc,
  currentTimeMs,
  durationMs,
  isPlaying,
  selectedCueId,
  onSeek,
  onTogglePlay,
  onSelectCue,
  onDeselectCue,
  pattern,
  onPatternChange,
  resolution,
  onResolutionChange,
  glyphFragSrc,
  shaderParams,
  onShaderError,
  audioBands,
  vectorOverlay,
  onSvgError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLSubtitleRenderer | null>(null);
  const hudTrackRef = useRef<HTMLDivElement | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [svgUploadRev, setSvgUploadRev] = useState(0);
  const [glyphCount, setGlyphCount] = useState(0);
  const [debugBackdrop, setDebugBackdrop] = useState(true);
  const [stageHovered, setStageHovered] = useState(false);
  const [hudScrubbing, setHudScrubbing] = useState(false);

  const hudClientXToMs = useCallback(
    (clientX: number) => {
      const el = hudTrackRef.current;
      if (!el) return currentTimeMs;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(ratio * durationMs);
    },
    [currentTimeMs, durationMs]
  );

  // Initialize WebGL2 renderer once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const renderer = new WebGLSubtitleRenderer(canvas);
      const initRes = renderer.init(glyphFragSrc);
      if (!initRes.ok) {
        setGlError(initRes.error || 'Shader initialization failed');
        onShaderError(initRes.error || 'Shader initialization failed');
      } else {
        setGlError(null);
        onShaderError(null);
      }
      rendererRef.current = renderer;
      return () => {
        renderer.dispose();
        rendererRef.current = null;
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebGL2 initialization error';
      setGlError(msg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompile glyph fragment shader when edited in Shader Lab
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const res = renderer.updateGlyphShader(glyphFragSrc);
    if (!res.ok) {
      const msg = res.error || 'GLSL fragment compilation error';
      setGlError(msg);
      onShaderError(msg);
    } else {
      setGlError(null);
      onShaderError(null);
    }
  }, [glyphFragSrc, onShaderError]);

  // Rasterize SVG overlay markup into RGBA8 GPU texture whenever source changes
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const src = vectorOverlay.svgSource.trim();
    if (!src) {
      renderer.clearOverlayBitmap();
      onSvgError?.(null);
      setSvgUploadRev((r) => r + 1);
      return;
    }

    let cancelled = false;
    rasterizeSvgToRgba(src)
      .then((bmp) => {
        if (cancelled) return;
        renderer.uploadOverlayBitmap(bmp.width, bmp.height, bmp.data);
        onSvgError?.(null);
        setSvgUploadRev((r) => r + 1);
      })
      .catch((err) => {
        if (cancelled) return;
        renderer.clearOverlayBitmap();
        onSvgError?.(
          err instanceof Error ? err.message : 'Failed to rasterize SVG overlay'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [vectorOverlay.svgSource, onSvgError]);

  // Rasterize CSS-driven <svg> rules whenever document styles or svgCues change
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;

    const neededSelectors = new Set<string>();
    for (const svgCue of doc.svgCues) {
      neededSelectors.add(svgCue.selector);
    }
    for (const [sel, rule] of Object.entries(doc.styles)) {
      if (rule.svgShape && rule.svgShape !== 'none') {
        neededSelectors.add(sel);
      }
    }

    renderer.pruneSvgCueTextures(neededSelectors);

    let cancelled = false;
    const tasks: Promise<void>[] = [];

    for (const sel of neededSelectors) {
      const style = doc.styles[sel] ?? doc.styles.body;
      if (!style) continue;
      const xml = compileCssRuleToSvgMarkup(style);
      if (!xml) continue;
      if (renderer.hasSvgCueTexture(sel, xml)) continue;

      tasks.push(
        rasterizeSvgToRgba(xml)
          .then((bmp) => {
            if (cancelled) return;
            renderer.uploadSvgCueBitmap(sel, xml, bmp.width, bmp.height, bmp.data);
          })
          .catch(() => {
            // Keep prior texture if CSS SVG declaration is temporarily invalid while typing
          })
      );
    }

    if (tasks.length > 0) {
      void Promise.all(tasks).then(() => {
        if (!cancelled) setSvgUploadRev((r) => r + 1);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [doc]);

  // Render active frame whenever time, document, pattern, resolution, audio, or vector overlay update
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;

    const width = resolution === '1080p' ? 1920 : 1280;
    const height = resolution === '1080p' ? 1080 : 720;
    const activeCues = doc.cues.filter(
      (c) => currentTimeMs >= c.startMs && currentTimeMs <= c.endMs
    );
    const activeSvgCues = doc.svgCues.filter(
      (s) => currentTimeMs >= s.startMs && currentTimeMs <= s.endMs
    );

    const stats = renderer.renderFrame(
      width,
      height,
      currentTimeMs,
      pattern,
      activeCues,
      doc.styles,
      pipeline,
      shaderParams,
      debugBackdrop,
      audioBands,
      vectorOverlay,
      activeSvgCues
    );
    setGlyphCount(stats.renderedGlyphs);
  }, [
    wasmReady,
    doc,
    currentTimeMs,
    pattern,
    resolution,
    pipeline,
    shaderParams,
    glyphFragSrc,
    debugBackdrop,
    audioBands,
    vectorOverlay,
    svgUploadRev,
  ]);

  return (
    <section className="flex flex-col border border-[#18181B] bg-[#FFFFFF]">
      {/* Viewport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs font-medium text-[#141413]">
          <Monitor className="h-4 w-4 text-[#141413]" aria-hidden="true" />
          <span className="font-display text-sm font-semibold tracking-tight">
            WebGL2 Stage
          </span>
          <span className="text-[#57534E]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs text-[#57534E] tabular-nums">
            {resolution === '1080p' ? '1920×1080' : '1280×720'} · ES 3.00 ·{' '}
            {wasmReady ? `${glyphCount} glyphs` : 'Loading WASM'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDebugBackdrop((b) => !b)}
            title="Toggle Pass 1 RenderTestBackdrop() debug scene (off = transparent subtitle-only pass)"
            className={`border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
              debugBackdrop
                ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#57534E] hover:text-[#141413]'
            }`}
          >
            Test Scene
          </button>

          {/* Backdrop pattern segmented control */}
          <div
            className={`flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5 transition-opacity ${
              debugBackdrop ? 'opacity-100' : 'opacity-45 pointer-events-none'
            }`}
            role="group"
            aria-label="Backdrop test pattern"
          >
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPatternChange(p.id)}
                className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  pattern === p.id
                    ? 'bg-[#141413] text-[#F4F2ED]'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Resolution toggle */}
          <div
            className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5"
            role="group"
            aria-label="Render resolution"
          >
            {(['1080p', '720p'] as ResolutionPreset[]).map((res) => (
              <button
                key={res}
                type="button"
                onClick={() => onResolutionChange(res)}
                className={`px-2.5 py-1 font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  resolution === res
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                {res}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cinema 16:9 Canvas Stage */}
      <div
        className="relative aspect-video w-full overflow-hidden bg-[#111110]"
        onMouseEnter={() => setStageHovered(true)}
        onMouseLeave={() => setStageHovered(false)}
      >
        <canvas
          ref={canvasRef}
          onClick={(e) => {
            e.stopPropagation();
            onDeselectCue();
          }}
          className="block h-full w-full object-contain"
          aria-label="WebGL2 and WebAssembly subtitle preview canvas"
        />

        {/* Hover-Activated Full-Duration GUI Timeline Seekbar at 20% Backdrop Height */}
        <div
          data-keep-selection="true"
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-[4%] bottom-[20%] z-20 border border-[#D1CBC0]/45 bg-[#141413]/90 px-3 py-2 backdrop-blur-sm transition-opacity duration-200 ${
            stageHovered || hudScrubbing
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePlay();
                }}
                className="flex h-6 w-6 items-center justify-center bg-[#D9381E] text-white transition-colors hover:bg-[#B82D16]"
                aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
              >
                {isPlaying ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
              </button>
              <span className="font-sans text-[11px] font-medium text-[#EAE6DF]">
                All Cues Timeline ({doc.cues.length})
              </span>
            </div>

            <div className="font-mono text-[11px] text-[#F4F2ED] tabular-nums">
              <span>{formatTimestampMs(currentTimeMs)}</span>
              <span className="mx-1 text-[#A8A29E]">/</span>
              <span className="text-[#A8A29E]">{formatTimestampMs(durationMs)}</span>
            </div>
          </div>

          <div
            ref={hudTrackRef}
            onPointerDown={(e) => {
              e.stopPropagation();
              setHudScrubbing(true);
              e.currentTarget.setPointerCapture(e.pointerId);
              onSeek(hudClientXToMs(e.clientX));
            }}
            onPointerMove={(e) => {
              if (!hudScrubbing) return;
              onSeek(hudClientXToMs(e.clientX));
            }}
            onPointerUp={(e) => {
              if (hudScrubbing) {
                setHudScrubbing(false);
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            role="slider"
            aria-label="Backdrop full timeline GUI seekbar"
            aria-valuemin={0}
            aria-valuemax={durationMs}
            aria-valuenow={Math.round(currentTimeMs)}
            tabIndex={0}
            className="relative h-5 w-full cursor-ew-resize select-none border border-[#D1CBC0]/35 bg-[#1F1F1D]"
          >
            {/* All Cue Line Spans across Total Duration */}
            {doc.cues.map((cue) => {
              const leftPct = (cue.startMs / Math.max(1, durationMs)) * 100;
              const widthPct = Math.max(
                0.8,
                ((cue.endMs - cue.startMs) / Math.max(1, durationMs)) * 100
              );
              const isSel = cue.id === selectedCueId;
              return (
                <button
                  key={cue.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCue(cue.id);
                    onSeek(cue.startMs + 20);
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  title={`${formatTimestampMs(cue.startMs)} → ${formatTimestampMs(cue.endMs)}`}
                  className={`absolute bottom-0.5 top-0.5 transition-colors ${
                    isSel
                      ? 'bg-[#1D4ED8] ring-1 ring-white/70'
                      : 'bg-[#D97706]/70 hover:bg-[#D97706]'
                  }`}
                />
              );
            })}

            {/* Global Playhead Needle */}
            <div
              style={{
                left: `${Math.max(0, Math.min(100, (currentTimeMs / Math.max(1, durationMs)) * 100))}%`,
              }}
              className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#D9381E]"
            >
              <div className="h-2 w-2 -translate-x-[3px] -translate-y-0.5 bg-[#D9381E]" />
            </div>
          </div>
        </div>

        {(wasmError || glError) && (
          <div className="absolute inset-x-4 bottom-4 flex items-start gap-2.5 border border-[#D9381E] bg-[#141413]/95 px-4 py-3 text-xs text-[#F4F2ED]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9381E]" />
            <div className="font-mono leading-relaxed">
              {wasmError || glError}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
