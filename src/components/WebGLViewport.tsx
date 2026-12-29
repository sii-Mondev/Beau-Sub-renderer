import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Film,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Canvas2DFallbackRenderer } from '../engine/canvas2dFallbackRenderer';
import {
  SVG_SCENE_EFFECT_PRESETS,
  isSvgSceneEffect,
  resolveActiveSceneEffect,
} from '../engine/effectPresets';
import {
  createFallbackRectBitmap,
  rasterizeSvgToRgba,
} from '../engine/vectorOverlayRasterizer';
import {
  isLikelyVideoFile,
  shouldRenderTestBackdrop,
} from '../engine/videoPreviewController';
import { WebGLSubtitleRenderer } from '../engine/webglSubtitleRenderer';
import type { WasmTextPipeline } from '../engine/wasmTextPipeline';
import { computeAnimationSyncState } from '../converter/assCueCssCompiler';
import {
  compileCssRuleToSvgMarkup,
  formatTimestampMs,
} from '../parser/csSubParser';
import { FontManagerPopover } from './FontManagerPopover';
import { LightSpellSvgOverlay } from './LightSpellSvgOverlay';
import type {
  AudioBandLevels,
  BackdropMode,
  BackdropPattern,
  CssSubDocument,
  LoadedCustomFont,
  ResolutionPreset,
  SceneEffectId,
  ShaderUniformParams,
  VectorOverlayConfig,
  VideoPreviewState,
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
  videoState: VideoPreviewState;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  backdropMode: BackdropMode;
  onBackdropModeChange: (mode: BackdropMode) => void;
  onLoadVideoFile: (file: File) => void;
  onClearVideo: () => void;
  onCancelVideoJob: () => void;
  onVideoMetadata: (meta: { width: number; height: number; durationMs: number }) => void;
  onVideoDecodeError: () => void;
  onVideoEnded: () => void;
  customFonts: LoadedCustomFont[];
  fontRev: number;
  fontUploadError: string | null;
  onLoadFontFiles: (files: File[]) => void;
  onRemoveFont: (normalizedKey: string) => void;
  onClearFonts: () => void;
  onCopyFontFamily: (family: string) => void;
  onDismissFontError: () => void;
  onSceneEffectChange?: (effect: SceneEffectId) => void;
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
  videoState,
  videoRef,
  backdropMode,
  onBackdropModeChange,
  onLoadVideoFile,
  onClearVideo,
  onCancelVideoJob,
  onVideoMetadata,
  onVideoDecodeError,
  onVideoEnded,
  customFonts,
  fontRev,
  fontUploadError,
  onLoadFontFiles,
  onRemoveFont,
  onClearFonts,
  onCopyFontFamily,
  onDismissFontError,
  onSceneEffectChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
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
  const [isDragOver, setIsDragOver] = useState(false);
  const [svgSpellReplayNonce, setSvgSpellReplayNonce] = useState(0);

  const hasVideo = videoState.status === 'ready' && Boolean(videoState.sourceUrl);
  const isVideoBusy =
    videoState.status === 'loading-ffmpeg' ||
    videoState.status === 'remuxing' ||
    videoState.status === 'transcoding';
  const showVideoLayer = hasVideo && backdropMode === 'video';
  const effectiveDebugBackdrop = shouldRenderTestBackdrop(
    debugBackdrop,
    backdropMode,
    hasVideo
  );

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
        effectiveDebugBackdrop,
        audioBands,
        vectorOverlay,
        activeSvgCues,
        doc.keyframes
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
      effectiveDebugBackdrop,
      audioBands,
      vectorOverlay,
      activeSvgCues,
      doc.keyframes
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
    effectiveDebugBackdrop,
    audioBands,
    vectorOverlay,
    svgUploadRev,
    fontRev,
  ]);

  const recoveryBannerText = glContextLost
    ? 'WebGL2 context lost · Canvas2D fallback active'
    : glError
      ? `${glError} · Canvas2D fallback active`
      : wasmError
        ? wasmError
        : null;

  const activeAnimatedText = doc.cues.find((c) => {
    if (currentTimeMs < c.startMs || currentTimeMs > c.endMs) return false;
    const st = doc.styles[c.selector];
    return Boolean(st && ((st.animations && st.animations.length > 0) || st.animationName));
  });
  const activeAnimatedSvg = !activeAnimatedText
    ? doc.svgCues.find((s) => {
        if (currentTimeMs < s.startMs || currentTimeMs > s.endMs) return false;
        const st = doc.styles[s.selector];
        return Boolean(st && ((st.animations && st.animations.length > 0) || st.animationName));
      })
    : undefined;
  const syncTarget = activeAnimatedText ?? activeAnimatedSvg;
  const animSync = syncTarget
    ? computeAnimationSyncState(
        syncTarget.startMs,
        Math.max(1, syncTarget.endMs - syncTarget.startMs),
        currentTimeMs,
        isPlaying
      )
    : null;

  const activeStageCues = doc.cues.filter(
    (c) => currentTimeMs >= c.startMs && currentTimeMs <= c.endMs
  );
  const activeScene = resolveActiveSceneEffect(activeStageCues, doc.styles);
  const activeSvgSceneEffect = isSvgSceneEffect(activeScene.effect)
    ? activeScene.effect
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
          <input
            ref={videoFileInputRef}
            type="file"
            accept="video/*,.mkv,.avi,.mov,.flv,.wmv,.ts,.m2ts,.m4v"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onLoadVideoFile(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isVideoBusy}
            onClick={() => videoFileInputRef.current?.click()}
            title="Load a local video file (MP4, WebM, MOV, or MKV/AVI via FFmpeg WASM remux)"
            className="flex items-center gap-1.5 border border-[#141413] bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-[#F4F2ED] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors duration-150"
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasVideo ? 'Replace Video' : 'Load Video'}</span>
          </button>

          <FontManagerPopover
            fonts={customFonts}
            error={fontUploadError}
            onLoadFontFiles={onLoadFontFiles}
            onRemoveFont={onRemoveFont}
            onClearFonts={onClearFonts}
            onCopyFontFamily={onCopyFontFamily}
            onDismissError={onDismissFontError}
          />

          {onSceneEffectChange && (
            <div className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED]">
              <span
                className="flex items-center gap-1 pl-2 pr-1 text-[11px] font-medium text-[#57534E] whitespace-nowrap"
                title="Preview animated light-element SVG spell overlays (Gemini Flash + ChatGPT)"
              >
                <Sparkles className="h-3 w-3 text-[#D97706]" aria-hidden="true" />
              </span>
              <select
                value={activeSvgSceneEffect ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onSceneEffectChange(val ? (val as SceneEffectId) : 'none');
                  if (val) {
                    setSvgSpellReplayNonce((n) => n + 1);
                  }
                }}
                aria-label="Light-element SVG spell overlay"
                className="bg-transparent py-1 pr-2 font-mono text-xs text-[#141413] focus:outline-none"
              >
                <option value="">SVG Spell: Off</option>
                {SVG_SCENE_EFFECT_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
              {activeSvgSceneEffect && (
                <button
                  type="button"
                  onClick={() => setSvgSpellReplayNonce((n) => n + 1)}
                  title="Replay light-element SVG animation from start"
                  aria-label="Replay SVG spell animation"
                  className="border-l border-[#D1CBC0] px-1.5 py-1 text-[#57534E] hover:bg-[#141413] hover:text-[#F4F2ED] transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {hasVideo && (
            <div className="flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5">
              <button
                type="button"
                onClick={() => onBackdropModeChange('video')}
                className={`px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  backdropMode === 'video'
                    ? 'bg-[#141413] text-[#F4F2ED]'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                Video
              </button>
              <button
                type="button"
                onClick={() => {
                  onBackdropModeChange('pattern');
                  setDebugBackdrop(true);
                }}
                className={`px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  backdropMode === 'pattern'
                    ? 'bg-[#141413] text-[#F4F2ED]'
                    : 'text-[#57534E] hover:text-[#141413]'
                }`}
              >
                Pattern
              </button>
            </div>
          )}

          {hasVideo && videoState.fileName && (
            <div className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-mono text-[#141413] max-w-[200px]">
              <span className="truncate" title={videoState.fileName}>
                {videoState.fileName}
              </span>
              {videoState.width > 0 && videoState.height > 0 && (
                <span className="shrink-0 text-[#57534E] tabular-nums">
                  {videoState.width}×{videoState.height}
                </span>
              )}
              <button
                type="button"
                onClick={onClearVideo}
                title="Unload video and revert to cue timeline"
                aria-label="Unload video"
                className="shrink-0 text-[#57534E] hover:text-[#D9381E]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!hasVideo && (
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
          )}

          {/* Backdrop pattern segmented control */}
          <div
            className={`flex items-center border border-[#D1CBC0] bg-[#F4F2ED] p-0.5 transition-opacity ${
              effectiveDebugBackdrop ? 'opacity-100' : 'opacity-45 pointer-events-none'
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
        data-animation-delay={animSync?.animationDelayCss}
        data-animation-play-state={animSync?.animationPlayState ?? (isPlaying ? 'running' : 'paused')}
        className={`relative aspect-video w-full overflow-hidden bg-[#111110] ${
          isDragOver ? 'ring-2 ring-inset ring-[#1D4ED8]' : ''
        }`}
        onMouseEnter={() => setStageHovered(true)}
        onMouseLeave={() => setStageHovered(false)}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file && isLikelyVideoFile(file)) {
            onLoadVideoFile(file);
          }
        }}
      >
        {/* Persistent HTML5 Video Layer behind transparent WebGL2 / Canvas2D */}
        <video
          ref={videoRef}
          src={videoState.sourceUrl ?? undefined}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              onVideoMetadata({
                width: el.videoWidth || 0,
                height: el.videoHeight || 0,
                durationMs: Math.round(el.duration * 1000),
              });
            }
          }}
          onError={() => {
            if (videoState.sourceUrl) {
              onVideoDecodeError();
            }
          }}
          onEnded={onVideoEnded}
          className={`absolute inset-0 z-0 h-full w-full object-contain bg-[#111110] transition-opacity duration-150 ${
            showVideoLayer ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        <canvas
          ref={canvasRef}
          onClick={(e) => {
            e.stopPropagation();
            onDeselectCue();
          }}
          className={`relative z-10 block h-full w-full object-contain ${usingCanvas2d ? 'hidden' : ''}`}
          aria-label="WebGL2 and WebAssembly subtitle preview canvas"
        />

        <canvas
          ref={fallbackCanvasRef}
          onClick={(e) => {
            e.stopPropagation();
            onDeselectCue();
          }}
          className={`relative z-10 block h-full w-full object-contain ${usingCanvas2d ? '' : 'hidden'}`}
          aria-label="Canvas2D fallback subtitle preview canvas"
        />

        {/* Animated SVG Light-Element Spell Overlay Layer */}
        {activeSvgSceneEffect && (
          <LightSpellSvgOverlay
            effect={activeSvgSceneEffect}
            currentTimeMs={currentTimeMs}
            isPlaying={isPlaying}
            intensity={activeScene.intensity}
            speed={activeScene.speed}
            replayNonce={svgSpellReplayNonce}
          />
        )}

        {/* Drag-and-Drop Overlay */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#141413]/75 text-sm font-medium text-[#F4F2ED]">
            <div className="flex items-center gap-2.5 border border-[#1D4ED8] bg-[#141413] px-5 py-3">
              <Upload className="h-4 w-4 text-[#3B82F6]" />
              <span>Drop video file (MP4, WebM, MOV, MKV, AVI)</span>
            </div>
          </div>
        )}

        {/* Inline FFmpeg WASM Remux / Transcode Progress Overlay */}
        {isVideoBusy && (
          <div
            data-keep-selection="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 flex items-center justify-center bg-[#141413]/85 px-6"
          >
            <div className="w-full max-w-md space-y-3 border border-[#D1CBC0] bg-[#141413] p-5 text-[#F4F2ED]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Film className="h-4 w-4 text-[#D97706]" />
                  <span>
                    {videoState.status === 'loading-ffmpeg'
                      ? 'Loading FFmpeg WASM'
                      : videoState.status === 'remuxing'
                        ? 'Remuxing Container to MP4'
                        : 'Transcoding to H.264 / AAC'}
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#D97706]">
                  {Math.round(videoState.progress * 100)}%
                </span>
              </div>

              <div className="h-2 w-full bg-[#27272A]">
                <div
                  className="h-full bg-[#D97706] transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, videoState.progress * 100))}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-mono text-[11px] text-[#A8A29E]">
                  {videoState.message ?? videoState.fileName ?? 'Processing video…'}
                </span>
                <button
                  type="button"
                  onClick={onCancelVideoJob}
                  className="border border-[#D1CBC0]/60 px-2.5 py-1 text-[11px] font-medium text-[#F4F2ED] hover:border-[#D9381E] hover:text-[#FCA5A5] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Video Error Banner */}
        {videoState.status === 'error' && videoState.error && (
          <div
            role="alert"
            data-keep-selection="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-3 top-3 z-30 flex flex-wrap items-center justify-between gap-3 border border-[#D9381E] bg-[#141413]/95 px-3.5 py-2 text-xs text-[#F4F2ED]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D9381E]" />
              <span className="truncate font-mono text-[11px] leading-snug">
                Video error: {videoState.error}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearVideo}
              className="border border-[#D1CBC0]/50 px-2 py-0.5 text-[11px] text-[#F4F2ED] hover:border-white whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top-Edge Recovery Banner on Context Loss / WebGL2 Unavailable / WASM Degradation */}
        {recoveryBannerText && (
          <div
            role="status"
            data-keep-selection="true"
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-3 z-30 flex flex-wrap items-center justify-between gap-3 border border-[#D97706] bg-[#141413]/95 px-3.5 py-2 text-xs text-[#F4F2ED] ${
              videoState.status === 'error' ? 'top-14' : 'top-3'
            }`}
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
