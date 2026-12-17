import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Monitor, Pause, Play, RefreshCw } from 'lucide-react';
import { Canvas2DFallbackRenderer } from '../engine/canvas2dFallbackRenderer';
import {
  createFallbackRectBitmap,
  rasterizeSvgToRgba,
} from '../engine/vectorOverlayRasterizer';
import { WebGLSubtitleRenderer } from '../engine/webglSubtitleRenderer';
import type { WasmTextPipeline } from '../engine/wasmTextPipeline';
import {
  compileCssRuleToSvgMarkup,
  formatTimestampMs,
} from '../parser/csSubParser';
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
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLSubtitleRenderer | null>(null);
  const canvas2dRef = useRef<Canvas2DFallbackRenderer>(new Canvas2DFallbackRenderer());
  const hudTrackRef = useRef<HTMLDivElement | null>(null);

  const [glError, setGlError] = useState<string | null>(null);
  const [glContextLost, setGlContextLost] = useState(false);
  const [glReinitNonce, setGlReinitNonce] = useState(0);
  const [svgUploadRev, setSvgUploadRev] = useState(0);
  const [glyphCount, setGlyphCount] = useState(0);
  const [debugBackdrop, setDebugBackdrop] = useState(true);
  const [stageHovered, setStageHovered] = useState(false);
  const [hudScrubbing, setHudScrubbing] = useState(false);

  const usingCanvas2d =
    glContextLost ||
    Boolean(glError) ||
    (wasmReady && !pipeline.hasLoadedFonts());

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

  // Initialize WebGL2 renderer & attach webglcontextlost / webglcontextrestored handlers
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initRenderer = () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      try {
        const renderer = new WebGLSubtitleRenderer(canvas);
        const initRes = renderer.init(glyphFragSrc);
        if (!initRes.ok) {
          setGlError(initRes.error || 'Shader initialization failed');
          onShaderError(initRes.error || 'Shader initialization failed');
        } else {
          setGlError(null);
          setGlContextLost(false);
          onShaderError(null);
        }
        rendererRef.current = renderer;
        setSvgUploadRev((r) => r + 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'WebGL2 initialization error';
        setGlError(msg);
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setGlContextLost(true);
      setGlError('WebGL2 context lost — Canvas2D fallback active');
    };

    const handleContextRestored = () => {
      setGlContextLost(false);
      initRenderer();
    };

    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    initRenderer();

    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glReinitNonce]);

  // Recompile glyph fragment shader when edited in Shader Lab
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || glContextLost) return;
    const res = renderer.updateGlyphShader(glyphFragSrc);
    if (!res.ok) {
      const msg = res.error || 'GLSL fragment compilation error';
      setGlError(msg);
      onShaderError(msg);
    } else {
      setGlError(null);
      onShaderError(null);
    }
  }, [glyphFragSrc, glContextLost, onShaderError]);

  // Rasterize Studio SVG overlay markup into RGBA8 GPU texture whenever source changes
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || glContextLost) return;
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
  }, [vectorOverlay.svgSource, glContextLost, glReinitNonce, onSvgError]);

  // Rasterize CSS-driven <svg> rules whenever document styles, svgCues, or context change
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || glContextLost) return;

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
          .catch(() =>
            createFallbackRectBitmap(
              style.svgWidth ?? 140,
              style.svgHeight ?? 140
            )
          )
          .then((bmp) => {
            if (cancelled) return;
            renderer.uploadSvgCueBitmap(sel, xml, bmp.width, bmp.height, bmp.data);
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
  }, [doc, glContextLost, glReinitNonce]);

  // Render active frame via WebGL2 or automatic Canvas2D fallback compositor
  useEffect(() => {
    const width = resolution === '1080p' ? 1920 : 1280;
    const height = resolution === '1080p' ? 1080 : 720;
    const activeCues = doc.cues.filter(
      (c) => currentTimeMs >= c.startMs && currentTimeMs <= c.endMs
    );
    const activeSvgCues = doc.svgCues.filter(
      (s) => currentTimeMs >= s.startMs && currentTimeMs <= s.endMs
    );

    const renderer = rendererRef.current;
    if (!usingCanvas2d && renderer && !renderer.isContextLost()) {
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
      return;
    }

    // Canvas2D parity fallback path
    const fbCanvas = fallbackCanvasRef.current;
    if (!fbCanvas) return;
    if (fbCanvas.width !== width || fbCanvas.height !== height) {
      fbCanvas.width = width;
      fbCanvas.height = height;
    }
    const ctx = fbCanvas.getContext('2d');
    const fbStats = canvas2dRef.current.renderFrame(
      ctx,
      width,
      height,
      currentTimeMs,
      pattern,
      activeCues,
      doc.styles,
      pipeline,
      debugBackdrop,
      audioBands,
      vectorOverlay,
      activeSvgCues
    );
    setGlyphCount(fbStats.renderedGlyphs);
  }, [
    wasmReady,
    usingCanvas2d,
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

  const recoveryBannerText = glContextLost
    ? 'WebGL2 context lost · Canvas2D fallback active'
    : glError
      ? `${glError} · Canvas2D fallback active`
      : wasmError
        ? wasmError
        : null;

  return (
    <section className="flex flex-col border border-[#18181B] bg-[#FFFFFF]">
      {/* Viewport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs font-medium text-[#141413]">
          <Monitor className="h-4 w-4 text-[#141413]" aria-hidden="true" />
          <span className="font-display text-sm font-semibold tracking-tight">
            {usingCanvas2d ? 'Canvas2D Fallback Stage' : 'WebGL2 Stage'}
          </span>
          <span className="text-[#57534E]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs text-[#57534E] tabular-nums">
            {resolution === '1080p' ? '1920×1080' : '1280×720'} ·{' '}
            {usingCanvas2d ? 'Canvas2D' : 'ES 3.00'} ·{' '}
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
          className={`block h-full w-full object-contain ${usingCanvas2d ? 'hidden' : ''}`}
          aria-label="WebGL2 and WebAssembly subtitle preview canvas"
        />

        <canvas
          ref={fallbackCanvasRef}
          onClick={(e) => {
            e.stopPropagation();
            onDeselectCue();
          }}
          className={`block h-full w-full object-contain ${usingCanvas2d ? '' : 'hidden'}`}
          aria-label="Canvas2D fallback subtitle preview canvas"
        />

        {/* Top-Edge Recovery Banner on Context Loss / WebGL2 Unavailable / WASM Degradation */}
        {recoveryBannerText && (
          <div
            role="status"
            data-keep-selection="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-3 top-3 z-30 flex flex-wrap items-center justify-between gap-3 border border-[#D97706] bg-[#141413]/95 px-3.5 py-2 text-xs text-[#F4F2ED]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
              <span className="truncate font-mono text-[11px] leading-snug">
                {recoveryBannerText}
              </span>
            </div>

            {usingCanvas2d && (
              <button
                type="button"
                onClick={() => setGlReinitNonce((n) => n + 1)}
                className="flex items-center gap-1.5 border border-[#D97706] bg-[#D97706] px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#F59E0B] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry WebGL2</span>
              </button>
            )}
          </div>
        )}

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
      </div>
    </section>
  );
};
