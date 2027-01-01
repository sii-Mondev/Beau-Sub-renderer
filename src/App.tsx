import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Braces, Download, Layers } from 'lucide-react';
import { AssConverterView } from './components/AssConverterView';
import { CueListPanel } from './components/CueListPanel';
import { DesktopSourceView } from './components/DesktopSourceView';
import { GrammarLabView } from './components/GrammarLabView';
import { ShaderLabView } from './components/ShaderLabView';
import { StudioRightPanel } from './components/StudioRightPanel';
import { TimestampSeekbar } from './components/TimestampSeekbar';
import { WebGLViewport } from './components/WebGLViewport';
import { AudioReactiveEngine } from './engine/audioReactiveEngine';
import {
  getPresetDefaultDurationMs,
  resolvePresetInsertStartMs,
} from './engine/effectPresetRegistry';
import { DEFAULT_BAUHAUS_SVG } from './engine/vectorOverlayRasterizer';
import {
  INITIAL_VIDEO_STATE,
  resolveTimelineDurationMs,
  VideoPreviewController,
} from './engine/videoPreviewController';
import { DynamicFontLoader } from './engine/dynamicFontLoader';
import { WasmTextPipeline } from './engine/wasmTextPipeline';
import { downloadCppSourceZip } from './export/cppProjectGenerator';
import { GRAMMAR_PRESETS } from './grammar/csSubGrammarPresets';
import { compileGrammarJs, runCorpusSuite } from './grammar/treeSitterDsl';
import { runTsParserCorpusSuite } from './grammar/tsParserAdapter';
import {
  buildAutoWordSyllables,
  buildSyllablesFromCounts,
  clampTimestampMs,
  countNonWhitespaceChars,
  DEFAULT_CSSUB_SOURCE,
  parseCsSubSource,
  serializeCsSubDocument,
} from './parser/csSubParser';
import { GLYPH_FRAG_SRC } from './shaders/glslShaders';
import type {
  AudioBandLevels,
  AudioSourceMode,
  BackdropMode,
  BackdropPattern,
  BottomWorkspaceTab,
  CssSubDocument,
  EffectId,
  ExportView,
  GrammarLabTab,
  GrammarParserEngine,
  KaraokeSyllable,
  LoadedCustomFont,
  PresetPreviewState,
  ResolutionPreset,
  SceneCue,
  SceneEffectId,
  ShaderUniformParams,
  StudioView,
  StyleRule,
  SubtitleCue,
  SvgCue,
  VectorOverlayConfig,
  VideoPreviewState,
} from './types/subtitleModel';

function findActiveTimelineRange(
  doc: CssSubDocument,
  selectedCueId: string | null,
  timeMs: number
): { startMs: number; endMs: number } | null {
  const entries = [
    ...doc.cues.map((c) => ({ id: c.id, startMs: c.startMs, endMs: c.endMs })),
    ...doc.svgCues.map((s) => ({ id: s.id, startMs: s.startMs, endMs: s.endMs })),
    ...(doc.sceneCues ?? []).map((sc) => ({
      id: sc.id,
      startMs: sc.startMs,
      endMs: sc.endMs,
    })),
  ];
  if (selectedCueId) {
    const sel = entries.find((e) => e.id === selectedCueId);
    if (sel && timeMs >= sel.startMs - 50 && timeMs <= sel.endMs + 50) {
      return { startMs: sel.startMs, endMs: sel.endMs };
    }
  }
  const active = entries.find((e) => timeMs >= e.startMs && timeMs <= e.endMs);
  if (active) {
    return { startMs: active.startMs, endMs: active.endMs };
  }
  if (selectedCueId) {
    const sel = entries.find((e) => e.id === selectedCueId);
    if (sel) {
      return { startMs: sel.startMs, endMs: sel.endMs };
    }
  }
  return null;
}

const STORAGE_CSSUB_KEY = 'csSub.source.v2';
const STORAGE_SHADER_KEY = 'csSub.glyphFrag.v1';
const STORAGE_GRAMMAR_KEY = 'csSub.grammarJs.v1';
const STORAGE_CORPUS_KEY = 'csSub.corpusTxt.v1';
const STORAGE_VECTOR_OVERLAY_KEY = 'csSub.vectorOverlay.v1';

const DEFAULT_VECTOR_OVERLAY: VectorOverlayConfig = {
  enabled: true,
  svgSource: DEFAULT_BAUHAUS_SVG,
  x: 0.5,
  y: 0.87,
  scale: 1.0,
  opacity: 0.85,
  audioScaleReact: 0.3,
};

const PATTERNS_ORDER: BackdropPattern[] = [
  'bauhaus-grid',
  'smpte-bars',
  'radial-reticle',
  'chroma-gradient',
];

function readSavedCsSubSource(): string {
  try {
    return (
      localStorage.getItem(STORAGE_CSSUB_KEY) ||
      localStorage.getItem('cssub.source.v2') ||
      DEFAULT_CSSUB_SOURCE
    );
  } catch {
    return DEFAULT_CSSUB_SOURCE;
  }
}

export default function App() {
  const [bottomTab, setBottomTab] = useState<BottomWorkspaceTab>('prototype');
  const [activeView, setActiveView] = useState<StudioView>('studio');
  const [exportView, setExportView] = useState<ExportView>('ass-converter');
  const [grammarTab, setGrammarTab] = useState<GrammarLabTab>('results');
  const [grammarParserEngine, setGrammarParserEngine] =
    useState<GrammarParserEngine>('hardened');
  const [grammarRunNonce, setGrammarRunNonce] = useState<number>(0);
  const [grammarJs, setGrammarJs] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_GRAMMAR_KEY) ||
        localStorage.getItem('cssub.grammarJs.v1') ||
        GRAMMAR_PRESETS[0].grammarJs
      );
    } catch {
      return GRAMMAR_PRESETS[0].grammarJs;
    }
  });
  const [corpusTxt, setCorpusTxt] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_CORPUS_KEY) ||
        localStorage.getItem('cssub.corpusTxt.v1') ||
        GRAMMAR_PRESETS[0].corpusTxt
      );
    } catch {
      return GRAMMAR_PRESETS[0].corpusTxt;
    }
  });
  const [csSubSource, setCsSubSource] = useState<string>(() => readSavedCsSubSource());
  const grammarHeaderStats = useMemo(() => {
    void grammarRunNonce;
    if (bottomTab !== 'grammar') return { passed: 0, total: 0 };
    try {
      const results =
        grammarParserEngine === 'hardened' || grammarParserEngine === 'main'
          ? runTsParserCorpusSuite(grammarParserEngine, corpusTxt)
          : runCorpusSuite(compileGrammarJs(grammarJs), corpusTxt);
      return {
        passed: results.filter((r) => r.passed).length,
        total: results.length,
      };
    } catch {
      return { passed: 0, total: 0 };
    }
  }, [bottomTab, grammarParserEngine, grammarJs, corpusTxt, grammarRunNonce]);
  const [glyphFragSrc, setGlyphFragSrc] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_SHADER_KEY) ||
        localStorage.getItem('cssub.glyphFrag.v1') ||
        localStorage.getItem('klangsub.glyphFrag.v1') ||
        GLYPH_FRAG_SRC
      );
    } catch {
      return GLYPH_FRAG_SRC;
    }
  });

  const [doc, setDoc] = useState<CssSubDocument>(() =>
    parseCsSubSource(readSavedCsSubSource())
  );

  const [selectedCueId, setSelectedCueId] = useState<string | null>(
    () => doc.cues[0]?.id ?? null
  );
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(650);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const playRangeRef = useRef<{ startMs: number; endMs: number } | null>(null);
  const [presetPreview, setPresetPreview] = useState<PresetPreviewState | null>(null);
  const [pattern, setPattern] = useState<BackdropPattern>('bauhaus-grid');
  const [resolution, setResolution] = useState<ResolutionPreset>('1080p');
  const [shaderError, setShaderError] = useState<string | null>(null);
  const [shaderParams, setShaderParams] = useState<ShaderUniformParams>({
    glowRadius: 1.0,
    outlineSoftness: 1.0,
    chromaOffset: 1.0,
    waveAmp: 1.0,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const audioEngineRef = useRef<AudioReactiveEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new AudioReactiveEngine();
  }
  const [audioMode, setAudioMode] = useState<AudioSourceMode>('off');
  const [audioGain, setAudioGain] = useState<number>(1.0);
  const [audioMonitor, setAudioMonitor] = useState<boolean>(true);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioBands, setAudioBands] = useState<AudioBandLevels>({
    bass: 0,
    mid: 0,
    treble: 0,
    rms: 0,
  });

  const [vectorOverlay, setVectorOverlay] = useState<VectorOverlayConfig>(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_VECTOR_OVERLAY_KEY) ||
        localStorage.getItem('cssub.vectorOverlay.v1');
      if (saved) {
        return { ...DEFAULT_VECTOR_OVERLAY, ...JSON.parse(saved) };
      }
    } catch {
      // ignore storage read error
    }
    return DEFAULT_VECTOR_OVERLAY;
  });
  const [svgError, setSvgError] = useState<string | null>(null);

  const pipelineRef = useRef<WasmTextPipeline>(new WasmTextPipeline());
  const fontLoaderRef = useRef<DynamicFontLoader>(new DynamicFontLoader());
  const [customFonts, setCustomFonts] = useState<LoadedCustomFont[]>([]);
  const [fontRev, setFontRev] = useState(0);
  const [fontUploadError, setFontUploadError] = useState<string | null>(null);
  const [wasmReady, setWasmReady] = useState(false);
  const [wasmError, setWasmError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoControllerRef = useRef<VideoPreviewController | null>(null);
  if (!videoControllerRef.current) {
    videoControllerRef.current = new VideoPreviewController();
  }
  const rawVideoFileRef = useRef<File | null>(null);
  const transcodeAttemptedRef = useRef<boolean>(false);
  const [videoState, setVideoState] = useState<VideoPreviewState>(INITIAL_VIDEO_STATE);
  const [backdropMode, setBackdropMode] = useState<BackdropMode>('pattern');
  const hasVideoReady =
    videoState.status === 'ready' && Boolean(videoState.sourceUrl);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  // Initialize HarfBuzz WASM + custom sub_kernel.wasm (with resilient CPU/Canvas2D fallback)
  useEffect(() => {
    let active = true;
    pipelineRef.current
      .init()
      .then(() => {
        if (!active) return;
        setWasmReady(true);
        if (pipelineRef.current.initWarnings.length > 0) {
          setWasmError(pipelineRef.current.initWarnings[0]);
        } else {
          setWasmError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setWasmReady(true);
          setWasmError(
            err instanceof Error
              ? err.message
              : 'WebAssembly shaping fallback active'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to dynamic font loader updates & cleanup session resources on unmount
  useEffect(() => {
    const loader = fontLoaderRef.current;
    const unsubscribe = loader.subscribe(() => {
      setCustomFonts(loader.getFonts());
    });
    return () => {
      unsubscribe();
      loader.clearAll(pipelineRef.current);
      audioEngineRef.current?.dispose();
      videoControllerRef.current?.dispose();
    };
  }, []);

  // Dynamically load @font-face declarations into document.fonts & HarfBuzz before rendering cues
  useEffect(() => {
    if (!wasmReady) return;
    const fontFaces = doc.fontFaces;
    if (!fontFaces || fontFaces.length === 0) return;

    let active = true;
    void fontLoaderRef.current
      .syncDocumentFontFaces(fontFaces, pipelineRef.current)
      .then((res) => {
        if (!active) return;
        if (res.changed) {
          setCustomFonts(fontLoaderRef.current.getFonts());
          setFontRev((r) => r + 1);
        }
        if (res.errors.length > 0) {
          setFontUploadError(res.errors[0]);
        }
      });
    return () => {
      active = false;
    };
  }, [wasmReady, doc.fontFaces]);

  useEffect(() => {
    const url = videoState.sourceUrl;
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [videoState.sourceUrl]);

  // Continuous audio FFT sampling loop while audio input is active or decaying
  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;

    let rafId = 0;
    let cancelled = false;

    const pump = (now: number) => {
      if (cancelled) return;
      const next = engine.sampleBands(now);
      setAudioBands((prev) => {
        if (
          prev.bass === next.bass &&
          prev.mid === next.mid &&
          prev.treble === next.treble &&
          prev.rms === next.rms
        ) {
          return prev;
        }
        return { ...next };
      });
      if (
        audioMode !== 'off' ||
        next.bass > 0 ||
        next.mid > 0 ||
        next.treble > 0 ||
        next.rms > 0
      ) {
        rafId = requestAnimationFrame(pump);
      }
    };

    if (audioMode !== 'off') {
      rafId = requestAnimationFrame(pump);
    } else {
      // One decay sweep if residual levels exist after switching off
      rafId = requestAnimationFrame(pump);
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [audioMode]);

  const handleAudioModeChange = useCallback(
    async (nextMode: AudioSourceMode) => {
      const engine = audioEngineRef.current;
      if (!engine) return;
      setAudioError(null);
      try {
        if (nextMode === 'video' && videoRef.current) {
          engine.attachVideoElement(videoRef.current);
        }
        await engine.setMode(nextMode);
        setAudioMode(nextMode);
      } catch (err) {
        setAudioMode('off');
        setAudioError(
          err instanceof Error
            ? err.message
            : 'Unable to activate audio source.'
        );
      }
    },
    []
  );

  const handleAudioFileSelect = useCallback(async (file: File) => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    setAudioError(null);
    try {
      const name = await engine.loadAudioFile(file);
      setAudioFileName(name);
      setAudioMode('file');
    } catch (err) {
      setAudioMode('off');
      setAudioError(
        err instanceof Error ? err.message : 'Unable to decode selected audio file.'
      );
    }
  }, []);

  const handleAudioGainChange = useCallback((gain: number) => {
    setAudioGain(gain);
    audioEngineRef.current?.setGain(gain);
  }, []);

  const handleToggleAudioMonitor = useCallback(() => {
    setAudioMonitor((prev) => {
      const next = !prev;
      audioEngineRef.current?.setMonitorOutput(next);
      return next;
    });
  }, []);

  const cueDurationMs = useMemo(() => {
    const maxTextEnd = doc.cues.reduce((acc, c) => Math.max(acc, c.endMs), 0);
    const maxSvgEnd = (doc.svgCues ?? []).reduce((acc, s) => Math.max(acc, s.endMs), 0);
    const maxSceneEnd = (doc.sceneCues ?? []).reduce((acc, sc) => Math.max(acc, sc.endMs), 0);
    return Math.max(21000, Math.max(maxTextEnd, maxSvgEnd, maxSceneEnd) + 1200);
  }, [doc.cues, doc.svgCues, doc.sceneCues]);

  const durationMs = useMemo(
    () =>
      resolveTimelineDurationMs(
        cueDurationMs,
        hasVideoReady ? videoState.durationMs : null
      ),
    [cueDurationMs, hasVideoReady, videoState.durationMs]
  );

  // Sync playbackRate & loop flags to the HTML5 <video> element
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !hasVideoReady) return;
    el.playbackRate = playbackRate;
    el.loop = loopEnabled;
  }, [playbackRate, loopEnabled, hasVideoReady]);

  // Sync play/pause transitions to the HTML5 <video> element
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !hasVideoReady) return;
    if (isPlaying) {
      if (Math.abs(el.currentTime * 1000 - currentTimeMs) > 120) {
        el.currentTime = Math.max(0, currentTimeMs / 1000);
      }
      void el.play().catch(() => {
        // Autoplay restriction: wait for direct user gesture
      });
    } else {
      el.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, hasVideoReady]);

  const handleLoadVideoFile = useCallback(
    async (file: File) => {
      const controller = videoControllerRef.current;
      if (!controller) return;
      controller.cancel();
      rawVideoFileRef.current = file;
      transcodeAttemptedRef.current = false;
      setIsPlaying(false);
      setVideoState({
        ...INITIAL_VIDEO_STATE,
        fileName: file.name,
      });

      try {
        const result = await controller.prepareVideoFile(file, (patch) => {
          setVideoState((prev) => ({ ...prev, ...patch }));
        });
        if (!result) return; // cancelled
        setVideoState({
          status: 'ready',
          sourceUrl: result.url,
          fileName: file.name,
          width: 0,
          height: 0,
          durationMs: null,
          progress: 1,
          remuxed: result.remuxed,
          message: null,
          error: null,
        });
        setBackdropMode('video');
        setCurrentTimeMs(0);
        showToast(
          result.remuxed
            ? `Remuxed ${file.name} via FFmpeg WASM`
            : `Loaded ${file.name}`
        );
      } catch (err) {
        setVideoState({
          ...INITIAL_VIDEO_STATE,
          status: 'error',
          fileName: file.name,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to load or remux video file.',
        });
      }
    },
    [showToast]
  );

  const handleVideoDecodeError = useCallback(async () => {
    const file = rawVideoFileRef.current;
    const controller = videoControllerRef.current;
    if (!file || !controller || transcodeAttemptedRef.current) {
      setVideoState((prev) => ({
        ...prev,
        status: 'error',
        error: 'Browser could not decode this video stream.',
      }));
      return;
    }

    transcodeAttemptedRef.current = true;
    setIsPlaying(false);
    showToast('Codec unsupported — transcoding via FFmpeg WASM');
    try {
      const result = await controller.transcodeFallback(file, (patch) => {
        setVideoState((prev) => ({ ...prev, ...patch }));
      });
      if (!result) return;
      setVideoState({
        status: 'ready',
        sourceUrl: result.url,
        fileName: file.name,
        width: 0,
        height: 0,
        durationMs: null,
        progress: 1,
        remuxed: true,
        message: null,
        error: null,
      });
      setBackdropMode('video');
      setCurrentTimeMs(0);
    } catch (err) {
      setVideoState((prev) => ({
        ...prev,
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'FFmpeg WASM transcode fallback failed.',
      }));
    }
  }, [showToast]);

  const handleCancelVideoJob = useCallback(() => {
    videoControllerRef.current?.cancel();
    rawVideoFileRef.current = null;
    setVideoState(INITIAL_VIDEO_STATE);
    showToast('Cancelled video conversion');
  }, [showToast]);

  const handleClearVideo = useCallback(() => {
    videoControllerRef.current?.cancel();
    const el = videoRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    rawVideoFileRef.current = null;
    transcodeAttemptedRef.current = false;
    setVideoState(INITIAL_VIDEO_STATE);
    setBackdropMode('pattern');
    if (audioMode === 'video') {
      void handleAudioModeChange('off');
    }
    setCurrentTimeMs((prev) => Math.min(prev, cueDurationMs));
  }, [audioMode, cueDurationMs, handleAudioModeChange]);

  const handleVideoMetadata = useCallback(
    (meta: { width: number; height: number; durationMs: number }) => {
      setVideoState((prev) => ({
        ...prev,
        width: meta.width,
        height: meta.height,
        durationMs: meta.durationMs,
      }));
      const el = videoRef.current;
      if (el) {
        el.playbackRate = playbackRate;
        el.loop = loopEnabled;
      }
      if (audioMode === 'video' && videoRef.current) {
        audioEngineRef.current?.attachVideoElement(videoRef.current);
      }
    },
    [playbackRate, loopEnabled, audioMode]
  );

  const handleVideoEnded = useCallback(() => {
    if (loopEnabled) {
      const el = videoRef.current;
      if (el) {
        el.currentTime = 0;
        void el.play().catch(() => {
          // ignore autoplay error
        });
      }
      setCurrentTimeMs(0);
    } else {
      setIsPlaying(false);
    }
  }, [loopEnabled]);

  // Playback animation loop — stops automatically at the end of the current line
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      const el = videoRef.current;
      const stopEnd = playRangeRef.current?.endMs ?? durationMs;
      const loopStart = playRangeRef.current?.startMs ?? 0;

      if (hasVideoReady && el && !el.paused && Number.isFinite(el.currentTime)) {
        const videoMs = el.currentTime * 1000;
        if (videoMs >= stopEnd) {
          if (loopEnabled) {
            el.currentTime = loopStart / 1000;
            setCurrentTimeMs(loopStart);
          } else {
            el.pause();
            playRangeRef.current = null;
            setIsPlaying(false);
            setCurrentTimeMs(stopEnd);
            return;
          }
        } else {
          setCurrentTimeMs(Math.max(0, Math.min(durationMs, videoMs)));
        }
      } else {
        setCurrentTimeMs((prev) => {
          const next = prev + dt * playbackRate;
          if (next >= stopEnd) {
            if (loopEnabled) {
              if (hasVideoReady && el) el.currentTime = loopStart / 1000;
              return loopStart;
            }
            if (hasVideoReady && el) el.pause();
            playRangeRef.current = null;
            setIsPlaying(false);
            return stopEnd;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, durationMs, loopEnabled, hasVideoReady]);

  // Dedicated local animation loop when previewing a preset (non-destructive)
  useEffect(() => {
    if (!presetPreview?.isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setPresetPreview((prev) => {
        if (!prev || !prev.isPlaying) return prev;
        const previewDurationMs = getPresetDefaultDurationMs(prev.scope, prev.id);
        const next = prev.timeMs + dt * playbackRate;
        if (next >= previewDurationMs) {
          if (loopEnabled) {
            return { ...prev, timeMs: 0 };
          }
          return { ...prev, timeMs: previewDurationMs, isPlaying: false };
        }
        return { ...prev, timeMs: next };
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [presetPreview?.isPlaying, playbackRate, loopEnabled]);

  const handleTogglePlay = useCallback(() => {
    if (presetPreview) {
      setPresetPreview((prev) => {
        if (!prev) return null;
        const previewDurationMs = getPresetDefaultDurationMs(prev.scope, prev.id);
        if (!prev.isPlaying && prev.timeMs >= previewDurationMs - 10) {
          return { ...prev, timeMs: 0, isPlaying: true };
        }
        return { ...prev, isPlaying: !prev.isPlaying };
      });
      return;
    }

    setIsPlaying((prev) => {
      if (!prev) {
        const range = findActiveTimelineRange(doc, selectedCueId, currentTimeMs);
        playRangeRef.current = range;
        if (range) {
          if (currentTimeMs < range.startMs || currentTimeMs >= range.endMs - 10) {
            setCurrentTimeMs(range.startMs);
            if (hasVideoReady && videoRef.current) {
              videoRef.current.currentTime = range.startMs / 1000;
            }
          }
        } else if (currentTimeMs >= durationMs - 10) {
          setCurrentTimeMs(0);
          if (hasVideoReady && videoRef.current) {
            videoRef.current.currentTime = 0;
          }
        }
      } else {
        playRangeRef.current = null;
      }
      return !prev;
    });
  }, [presetPreview, doc, selectedCueId, currentTimeMs, durationMs, hasVideoReady]);

  const handleSeek = useCallback(
    (ms: number) => {
      const safe = clampTimestampMs(ms);
      const clamped = Math.max(0, Math.min(durationMs, safe));
      setPresetPreview(null);
      setCurrentTimeMs(clamped);
      if (isPlaying) {
        playRangeRef.current = findActiveTimelineRange(doc, null, clamped);
      }
      if (hasVideoReady && videoRef.current) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [doc, durationMs, hasVideoReady, isPlaying]
  );

  const handlePreviewPreset = useCallback(
    (scope: 'cue' | 'scene', id: EffectId | SceneEffectId) => {
      setIsPlaying(false);
      playRangeRef.current = null;
      if (scope === 'scene' && id === 'none') {
        setPresetPreview(null);
        return;
      }
      setPresetPreview({
        scope,
        id,
        timeMs: 0,
        isPlaying: true,
      });
    },
    []
  );

  const handleReplayPreview = useCallback(() => {
    setIsPlaying(false);
    setPresetPreview((prev) =>
      prev ? { ...prev, timeMs: 0, isPlaying: true } : null
    );
  }, []);

  const handleClearPreview = useCallback(() => {
    setPresetPreview(null);
  }, []);

  const handleChangeCsSubSource = useCallback((nextSrc: string) => {
    setPresetPreview(null);
    setCsSubSource(nextSrc);
    const parsed = parseCsSubSource(nextSrc, {
      knownFonts: fontLoaderRef.current.getKnownFamilies(),
    });
    setDoc(parsed);
    setSelectedCueId((prev) =>
      parsed.cues.some((c) => c.id === prev) ||
      parsed.svgCues.some((s) => s.id === prev) ||
      (parsed.sceneCues ?? []).some((sc) => sc.id === prev)
        ? prev
        : parsed.cues[0]?.id ?? parsed.svgCues[0]?.id ?? parsed.sceneCues?.[0]?.id ?? null
    );
  }, []);

  const reparseWithCurrentFonts = useCallback((source: string) => {
    const parsed = parseCsSubSource(source, {
      knownFonts: fontLoaderRef.current.getKnownFamilies(),
    });
    setDoc(parsed);
  }, []);

  const handleLoadFontFiles = useCallback(
    async (files: File[]) => {
      setFontUploadError(null);
      const res = await fontLoaderRef.current.loadFontFiles(files, pipelineRef.current);
      setCustomFonts(fontLoaderRef.current.getFonts());
      if (res.loaded.length > 0) {
        reparseWithCurrentFonts(csSubSource);
        setFontRev((r) => r + 1);
        showToast(
          res.loaded.length === 1
            ? `Loaded font "${res.loaded[0].family}"`
            : `Loaded ${res.loaded.length} custom fonts`
        );
      }
      if (res.rejected.length > 0) {
        const first = res.rejected[0];
        setFontUploadError(
          res.rejected.length === 1
            ? `${first.fileName}: ${first.reason}`
            : `${res.rejected.length} files failed (${first.fileName}: ${first.reason})`
        );
      }
    },
    [csSubSource, reparseWithCurrentFonts, showToast]
  );

  const handleRemoveFont = useCallback(
    (normalizedKey: string) => {
      const removed = fontLoaderRef.current.removeFont(normalizedKey, pipelineRef.current);
      if (removed) {
        setCustomFonts(fontLoaderRef.current.getFonts());
        reparseWithCurrentFonts(csSubSource);
        setFontRev((r) => r + 1);
        showToast('Removed session font');
      }
    },
    [csSubSource, reparseWithCurrentFonts, showToast]
  );

  const handleClearFonts = useCallback(() => {
    fontLoaderRef.current.clearAll(pipelineRef.current);
    setCustomFonts([]);
    setFontUploadError(null);
    reparseWithCurrentFonts(csSubSource);
    setFontRev((r) => r + 1);
    showToast('Cleared all session fonts');
  }, [csSubSource, reparseWithCurrentFonts, showToast]);

  const handleCopyFontFamily = useCallback(
    (family: string) => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(family).catch(() => undefined);
      }
      showToast(`Copied "${family}"`);
    },
    [showToast]
  );

  const commitDocUpdate = useCallback((nextDoc: CssSubDocument) => {
    setDoc(nextDoc);
    const serialized = serializeCsSubDocument(nextDoc);
    setCsSubSource(serialized);
  }, []);

  const handleUpdateCue = useCallback(
    (id: string, patch: Partial<SubtitleCue>) => {
      const nextCues = doc.cues.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, ...patch };
        if (
          (patch.startMs !== undefined || patch.endMs !== undefined) &&
          patch.syllables === undefined
        ) {
          const counts =
            updated.syllables.length > 0
              ? updated.syllables.map((s) => Math.max(1, countNonWhitespaceChars(s.text)))
              : null;
          const times =
            updated.syllables.length > 1
              ? updated.syllables.map((s) =>
                  Math.max(0.02, (s.relEndMs - s.relStartMs) / 1000)
                )
              : null;
          updated.syllables = buildSyllablesFromCounts(
            updated.rawText,
            counts,
            times,
            updated.endMs - updated.startMs
          );
        }
        return updated;
      });
      commitDocUpdate({ ...doc, cues: nextCues });
    },
    [doc, commitDocUpdate]
  );

  const handleUpdateCueSyllables = useCallback(
    (id: string, syllables: KaraokeSyllable[]) => {
      const nextRaw = syllables.map((s) => s.text).join('');
      const nextCues = doc.cues.map((c) =>
        c.id === id ? { ...c, syllables, rawText: nextRaw } : c
      );
      commitDocUpdate({ ...doc, cues: nextCues });
    },
    [doc, commitDocUpdate]
  );

  const claimUniqueCueId = useCallback(
    (prefix: 'cue' | 'svg' | 'scene', baseCount: number): string => {
      const sceneCues = doc.sceneCues ?? [];
      let seq = baseCount + 1;
      let candidate = `${prefix}#${String(seq).padStart(3, '0')}`;
      while (
        doc.cues.some((c) => c.id === candidate) ||
        doc.svgCues.some((s) => s.id === candidate) ||
        sceneCues.some((sc) => sc.id === candidate)
      ) {
        seq++;
        candidate = `${prefix}#${String(seq).padStart(3, '0')}`;
      }
      return candidate;
    },
    [doc.cues, doc.svgCues, doc.sceneCues]
  );

  const handleAddCue = useCallback(() => {
    const startMs = Math.round(currentTimeMs);
    const endMs = startMs + 2800;
    const newId = claimUniqueCueId('cue', doc.cues.length);
    const rawText = 'New subtitle line';
    const newCue: SubtitleCue = {
      id: newId,
      startMs,
      endMs,
      selector: 'body',
      rawText,
      syllables: buildAutoWordSyllables(rawText, endMs - startMs),
    };
    const nextCues = [...doc.cues, newCue].sort((a, b) => a.startMs - b.startMs);
    commitDocUpdate({ ...doc, cues: nextCues });
    setSelectedCueId(newId);
  }, [currentTimeMs, doc, claimUniqueCueId, commitDocUpdate]);

  const handleDuplicateCue = useCallback(
    (id: string) => {
      const src = doc.cues.find((c) => c.id === id);
      if (!src) return;
      const dur = src.endMs - src.startMs;
      const newId = claimUniqueCueId('cue', doc.cues.length);
      const copy: SubtitleCue = {
        ...src,
        id: newId,
        startMs: src.endMs + 150,
        endMs: src.endMs + 150 + dur,
      };
      const nextCues = [...doc.cues, copy].sort((a, b) => a.startMs - b.startMs);
      commitDocUpdate({ ...doc, cues: nextCues });
      setSelectedCueId(newId);
    },
    [doc, claimUniqueCueId, commitDocUpdate]
  );

  const handleDeleteCue = useCallback(
    (id: string) => {
      const sceneCues = doc.sceneCues ?? [];
      if (doc.cues.length + doc.svgCues.length + sceneCues.length <= 1) return;
      const nextCues = doc.cues.filter((c) => c.id !== id);
      commitDocUpdate({ ...doc, cues: nextCues });
      if (selectedCueId === id) {
        setSelectedCueId(
          nextCues[0]?.id ?? doc.svgCues[0]?.id ?? sceneCues[0]?.id ?? null
        );
      }
    },
    [doc, commitDocUpdate, selectedCueId]
  );

  const handleAddSvgCue = useCallback(() => {
    const startMs = Math.round(currentTimeMs);
    const endMs = startMs + 3000;
    const newId = claimUniqueCueId('svg', doc.svgCues.length);

    const nextStyles = { ...doc.styles };
    let defaultSel =
      Object.keys(nextStyles).find(
        (k) => nextStyles[k].svgShape && nextStyles[k].svgShape !== 'none'
      ) ?? '.emblem';

    if (!nextStyles[defaultSel] || !nextStyles[defaultSel].svgShape) {
      defaultSel = '.emblem';
      nextStyles[defaultSel] = {
        ...(nextStyles.body ?? doc.styles.body),
        selector: defaultSel,
        svgShape: 'polygon',
        svgWidth: 140,
        svgHeight: 140,
        svgPoints: '70,14 126,114 14,114',
        svgFill: '#EAB308',
        svgStroke: '#141413',
        svgStrokeWidth: 5,
        x: 0.2,
        y: 0.84,
        layer: 2,
        effect: 'svg-rotate',
        effectIntensity: 1.0,
        effectSpeed: 1.0,
      };
    }

    const newSvg: SvgCue = {
      id: newId,
      startMs,
      endMs,
      selector: defaultSel,
    };
    const nextSvgCues = [...doc.svgCues, newSvg].sort((a, b) => a.startMs - b.startMs);
    commitDocUpdate({ ...doc, styles: nextStyles, svgCues: nextSvgCues });
    setSelectedCueId(newId);
  }, [currentTimeMs, doc, claimUniqueCueId, commitDocUpdate]);

  const handleUpdateSvgCue = useCallback(
    (id: string, patch: Partial<SvgCue>) => {
      const nextSvgCues = doc.svgCues.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      );
      commitDocUpdate({ ...doc, svgCues: nextSvgCues });
    },
    [doc, commitDocUpdate]
  );

  const handleDuplicateSvgCue = useCallback(
    (id: string) => {
      const src = doc.svgCues.find((s) => s.id === id);
      if (!src) return;
      const dur = src.endMs - src.startMs;
      const newId = claimUniqueCueId('svg', doc.svgCues.length);
      const copy: SvgCue = {
        ...src,
        id: newId,
        startMs: src.endMs + 150,
        endMs: src.endMs + 150 + dur,
      };
      const nextSvgCues = [...doc.svgCues, copy].sort((a, b) => a.startMs - b.startMs);
      commitDocUpdate({ ...doc, svgCues: nextSvgCues });
      setSelectedCueId(newId);
    },
    [doc, claimUniqueCueId, commitDocUpdate]
  );

  const handleDeleteSvgCue = useCallback(
    (id: string) => {
      const nextSvgCues = doc.svgCues.filter((s) => s.id !== id);
      commitDocUpdate({ ...doc, svgCues: nextSvgCues });
      if (selectedCueId === id) {
        setSelectedCueId(
          doc.cues[0]?.id ?? nextSvgCues[0]?.id ?? doc.sceneCues?.[0]?.id ?? null
        );
      }
    },
    [doc, commitDocUpdate, selectedCueId]
  );

  const handleUpdateSceneCue = useCallback(
    (id: string, patch: Partial<SceneCue>) => {
      const nextSceneCues = (doc.sceneCues ?? []).map((sc) =>
        sc.id === id ? { ...sc, ...patch } : sc
      );
      commitDocUpdate({ ...doc, sceneCues: nextSceneCues });
    },
    [doc, commitDocUpdate]
  );

  const handleDuplicateSceneCue = useCallback(
    (id: string) => {
      const sceneCues = doc.sceneCues ?? [];
      const src = sceneCues.find((sc) => sc.id === id);
      if (!src) return;
      const dur = src.endMs - src.startMs;
      const newId = claimUniqueCueId('scene', sceneCues.length);
      const copy: SceneCue = {
        ...src,
        id: newId,
        startMs: src.endMs + 150,
        endMs: src.endMs + 150 + dur,
      };
      const nextSceneCues = [...sceneCues, copy].sort((a, b) => a.startMs - b.startMs);
      commitDocUpdate({ ...doc, sceneCues: nextSceneCues });
      setSelectedCueId(newId);
    },
    [doc, claimUniqueCueId, commitDocUpdate]
  );

  const handleDeleteSceneCue = useCallback(
    (id: string) => {
      const nextSceneCues = (doc.sceneCues ?? []).filter((sc) => sc.id !== id);
      commitDocUpdate({ ...doc, sceneCues: nextSceneCues });
      if (selectedCueId === id) {
        setSelectedCueId(
          doc.cues[0]?.id ?? doc.svgCues[0]?.id ?? nextSceneCues[0]?.id ?? null
        );
      }
    },
    [doc, commitDocUpdate, selectedCueId]
  );

  const handleInsertCuePreset = useCallback(
    (effectId: EffectId) => {
      const sceneCues = doc.sceneCues ?? [];
      const startMs = resolvePresetInsertStartMs(
        doc.cues,
        doc.svgCues,
        sceneCues,
        selectedCueId
      );
      const durMs = getPresetDefaultDurationMs('cue', effectId);
      const endMs = startMs + durMs;
      const nextStyles = { ...doc.styles };
      let targetSelector = Object.keys(nextStyles).find((key) => {
        if (key === 'body') return false;
        const st = nextStyles[key];
        const isSvg = Boolean(st.svgShape && st.svgShape !== 'none');
        const isScene = Boolean(st.sceneEffect && st.sceneEffect !== 'none');
        return !isSvg && !isScene && st.effect === effectId;
      });

      if (!targetSelector) {
        targetSelector = `.fx-${effectId}`;
        if (nextStyles[targetSelector]) {
          let n = 2;
          while (nextStyles[`.fx-${effectId}-${n}`]) n++;
          targetSelector = `.fx-${effectId}-${n}`;
        }
        nextStyles[targetSelector] = {
          ...(nextStyles.body ?? doc.styles.body),
          selector: targetSelector,
          effect: effectId,
          effectIntensity: 1.0,
          effectSpeed: 1.0,
          svgShape: undefined,
          sceneEffect: undefined,
        };
      }

      const newId = claimUniqueCueId('cue', doc.cues.length);
      const newCue: SubtitleCue = {
        id: newId,
        startMs,
        endMs,
        selector: targetSelector,
        rawText: effectId,
        syllables: buildAutoWordSyllables(effectId, endMs - startMs),
      };
      const nextCues = [...doc.cues, newCue].sort((a, b) => a.startMs - b.startMs);
      commitDocUpdate({ ...doc, styles: nextStyles, cues: nextCues });
      setPresetPreview(null);
      setIsPlaying(false);
      playRangeRef.current = null;
      setSelectedCueId(newId);
      setCurrentTimeMs(startMs + 25);
      showToast(`Added "${effectId}" (${(durMs / 1000).toFixed(1)}s)`);
    },
    [doc, selectedCueId, claimUniqueCueId, commitDocUpdate, showToast]
  );

  const handleInsertScenePreset = useCallback(
    (sceneEffectId: SceneEffectId) => {
      if (sceneEffectId === 'none') {
        const bodyStyle = doc.styles.body;
        if (bodyStyle) {
          commitDocUpdate({
            ...doc,
            styles: {
              ...doc.styles,
              body: { ...bodyStyle, sceneEffect: 'none' },
            },
          });
        }
        showToast('Cleared default canvas scene effect');
        return;
      }

      const sceneCues = doc.sceneCues ?? [];
      const startMs = resolvePresetInsertStartMs(
        doc.cues,
        doc.svgCues,
        sceneCues,
        selectedCueId
      );
      const durMs = getPresetDefaultDurationMs('scene', sceneEffectId);
      const endMs = startMs + durMs;
      const nextStyles = { ...doc.styles };
      let targetSelector = Object.keys(nextStyles).find((key) => {
        if (key === 'body') return false;
        const st = nextStyles[key];
        const isSvg = Boolean(st.svgShape && st.svgShape !== 'none');
        return !isSvg && st.sceneEffect === sceneEffectId;
      });

      if (!targetSelector) {
        targetSelector = `.scene-${sceneEffectId}`;
        if (nextStyles[targetSelector]) {
          let n = 2;
          while (nextStyles[`.scene-${sceneEffectId}-${n}`]) n++;
          targetSelector = `.scene-${sceneEffectId}-${n}`;
        }
        nextStyles[targetSelector] = {
          ...(nextStyles.body ?? doc.styles.body),
          selector: targetSelector,
          sceneEffect: sceneEffectId,
          sceneIntensity: 1.0,
          sceneSpeed: 1.0,
          svgShape: undefined,
        };
      }

      const newId = claimUniqueCueId('scene', sceneCues.length);
      const newScene: SceneCue = {
        id: newId,
        startMs,
        endMs,
        selector: targetSelector,
      };
      const nextSceneCues = [...sceneCues, newScene].sort(
        (a, b) => a.startMs - b.startMs
      );
      commitDocUpdate({ ...doc, styles: nextStyles, sceneCues: nextSceneCues });
      setPresetPreview(null);
      setIsPlaying(false);
      playRangeRef.current = null;
      setSelectedCueId(newId);
      setCurrentTimeMs(startMs + 25);
      showToast(`Added canvas scene "${sceneEffectId}" (${(durMs / 1000).toFixed(1)}s)`);
    },
    [doc, selectedCueId, claimUniqueCueId, commitDocUpdate, showToast]
  );

  const handleUpdateStyleRule = useCallback(
    (selector: string, patch: Partial<StyleRule>) => {
      const base = doc.styles[selector] ?? doc.styles.body;
      if (!base) return;
      const nextRule: StyleRule = { ...base, ...patch, selector };
      commitDocUpdate({
        ...doc,
        styles: { ...doc.styles, [selector]: nextRule },
      });
    },
    [doc, commitDocUpdate]
  );

  const handleResetDefault = useCallback(() => {
    handleChangeCsSubSource(DEFAULT_CSSUB_SOURCE);
    setGlyphFragSrc(GLYPH_FRAG_SRC);
    localStorage.removeItem(STORAGE_CSSUB_KEY);
    localStorage.removeItem('cssub.source.v2');
    localStorage.removeItem('cssub.ksubSource.v1');
    localStorage.removeItem(STORAGE_SHADER_KEY);
    localStorage.removeItem('cssub.glyphFrag.v1');
    showToast('Restored default .cssub project and shaders');
  }, [handleChangeCsSubSource, showToast]);

  const handleSaveLocal = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_CSSUB_KEY, csSubSource);
      localStorage.setItem(STORAGE_SHADER_KEY, glyphFragSrc);
      localStorage.setItem(STORAGE_GRAMMAR_KEY, grammarJs);
      localStorage.setItem(STORAGE_CORPUS_KEY, corpusTxt);
      localStorage.setItem(
        STORAGE_VECTOR_OVERLAY_KEY,
        JSON.stringify(vectorOverlay)
      );
      showToast('Project, shaders, SVG overlay, and grammar saved locally');
    } catch {
      showToast('Unable to access browser local storage');
    }
  }, [csSubSource, glyphFragSrc, grammarJs, corpusTxt, vectorOverlay, showToast]);

  // Global Hotkey Dispatcher (mirrors SDL3 SeekbarEditor)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveLocal();
        return;
      }

      if (ctrl && e.key === 'Enter') {
        e.preventDefault();
        handleAddCue();
        return;
      }

      if (ctrl && e.key.toLowerCase() === 'd' && selectedCueId) {
        e.preventDefault();
        if (doc.svgCues.some((s) => s.id === selectedCueId)) {
          handleDuplicateSvgCue(selectedCueId);
        } else if ((doc.sceneCues ?? []).some((sc) => sc.id === selectedCueId)) {
          handleDuplicateSceneCue(selectedCueId);
        } else {
          handleDuplicateCue(selectedCueId);
        }
        return;
      }

      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (!selectedCueId) return;
        e.preventDefault();
        const delta = e.key === 'ArrowLeft' ? -50 : 50;
        const cue = doc.cues.find((c) => c.id === selectedCueId);
        if (cue) {
          handleUpdateCue(cue.id, {
            startMs: Math.max(0, cue.startMs + delta),
            endMs: Math.max(100, cue.endMs + delta),
          });
          return;
        }
        const svg = doc.svgCues.find((s) => s.id === selectedCueId);
        if (svg) {
          handleUpdateSvgCue(svg.id, {
            startMs: Math.max(0, svg.startMs + delta),
            endMs: Math.max(100, svg.endMs + delta),
          });
          return;
        }
        const scene = (doc.sceneCues ?? []).find((sc) => sc.id === selectedCueId);
        if (scene) {
          handleUpdateSceneCue(scene.id, {
            startMs: Math.max(0, scene.startMs + delta),
            endMs: Math.max(100, scene.endMs + delta),
          });
        }
        return;
      }

      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const timelineItems = [
          ...doc.cues.map((c) => ({ id: c.id, startMs: c.startMs })),
          ...doc.svgCues.map((s) => ({ id: s.id, startMs: s.startMs })),
          ...(doc.sceneCues ?? []).map((sc) => ({ id: sc.id, startMs: sc.startMs })),
        ].sort((a, b) => a.startMs - b.startMs);
        if (timelineItems.length === 0) return;
        e.preventDefault();
        const curIdx = timelineItems.findIndex((item) => item.id === selectedCueId);
        const nextIdx =
          e.key === 'ArrowUp'
            ? Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)
            : Math.min(timelineItems.length - 1, curIdx + 1);
        const nextItem = timelineItems[nextIdx];
        if (nextItem) {
          setSelectedCueId(nextItem.id);
          setCurrentTimeMs(nextItem.startMs + 25);
        }
        return;
      }

      if (isEditingText) return;

      if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentTimeMs((t) => Math.max(0, t - (e.shiftKey ? 1000 : 100)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentTimeMs((t) =>
          Math.min(durationMs, t + (e.shiftKey ? 1000 : 100))
        );
      } else if (e.key === '[' && selectedCueId) {
        e.preventDefault();
        const cue = doc.cues.find((c) => c.id === selectedCueId);
        if (cue) {
          handleUpdateCue(cue.id, {
            startMs: Math.min(Math.round(currentTimeMs), cue.endMs - 100),
          });
          return;
        }
        const svg = doc.svgCues.find((s) => s.id === selectedCueId);
        if (svg) {
          handleUpdateSvgCue(svg.id, {
            startMs: Math.min(Math.round(currentTimeMs), svg.endMs - 100),
          });
          return;
        }
        const scene = (doc.sceneCues ?? []).find((sc) => sc.id === selectedCueId);
        if (scene) {
          handleUpdateSceneCue(scene.id, {
            startMs: Math.min(Math.round(currentTimeMs), scene.endMs - 100),
          });
        }
      } else if (e.key === ']' && selectedCueId) {
        e.preventDefault();
        const cue = doc.cues.find((c) => c.id === selectedCueId);
        if (cue) {
          handleUpdateCue(cue.id, {
            endMs: Math.max(cue.startMs + 100, Math.round(currentTimeMs)),
          });
          return;
        }
        const svg = doc.svgCues.find((s) => s.id === selectedCueId);
        if (svg) {
          handleUpdateSvgCue(svg.id, {
            endMs: Math.max(svg.startMs + 100, Math.round(currentTimeMs)),
          });
          return;
        }
        const scene = (doc.sceneCues ?? []).find((sc) => sc.id === selectedCueId);
        if (scene) {
          handleUpdateSceneCue(scene.id, {
            endMs: Math.max(scene.startMs + 100, Math.round(currentTimeMs)),
          });
        }
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setPattern((cur) => {
          const idx = PATTERNS_ORDER.indexOf(cur);
          return PATTERNS_ORDER[(idx + 1) % PATTERNS_ORDER.length];
        });
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void handleAudioModeChange(audioMode === 'synth' ? 'off' : 'synth');
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setVectorOverlay((prev) => ({ ...prev, enabled: !prev.enabled }));
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setLoopEnabled((l) => !l);
      } else if (e.key === '1') {
        e.preventDefault();
        setPlaybackRate(0.5);
      } else if (e.key === '2') {
        e.preventDefault();
        setPlaybackRate(1);
      } else if (e.key === '3') {
        e.preventDefault();
        setPlaybackRate(1.5);
      } else if (e.key === 'Escape') {
        setSelectedCueId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    audioMode,
    currentTimeMs,
    doc.cues,
    doc.svgCues,
    doc.sceneCues,
    durationMs,
    handleAddCue,
    handleAudioModeChange,
    handleDuplicateCue,
    handleDuplicateSceneCue,
    handleDuplicateSvgCue,
    handleSaveLocal,
    handleTogglePlay,
    handleUpdateCue,
    handleUpdateSceneCue,
    handleUpdateSvgCue,
    selectedCueId,
  ]);

  const handleDeselectCue = useCallback(() => {
    setSelectedCueId(null);
  }, []);

  const handleSelectCue = useCallback(
    (id: string) => {
      setPresetPreview(null);
      setSelectedCueId(id);
    },
    []
  );

  const viewportDoc = useMemo<CssSubDocument>(() => {
    if (!presetPreview) return doc;
    const baseBody: StyleRule = doc.styles.body ?? {
      selector: 'body',
      fontFamily: 'DejaVuSans-Bold',
      fontSize: 64,
      letterSpacing: 0,
      color: '#FFFFFF',
      karaokeColor: '#EAB308',
      outlineColor: '#141413',
      outlineWidth: 3,
      shadowOffset: [0, 3],
      shadowBlur: 6,
      shadowColor: '#000000',
      effect: 'wipe-glow',
      effectIntensity: 1,
      effectSpeed: 1,
      align: 'center',
      bottomMargin: 80,
    };

    const previewDurMs = getPresetDefaultDurationMs(
      presetPreview.scope,
      presetPreview.id
    );

    if (presetPreview.scope === 'scene') {
      const sceneId = presetPreview.id as SceneEffectId;
      return {
        ...doc,
        styles: {
          ...doc.styles,
          body: {
            ...baseBody,
            sceneEffect: sceneId,
            sceneIntensity: 1.0,
            sceneSpeed: 1.0,
          },
        },
        cues: [],
        svgCues: [],
        sceneCues: [],
      };
    }

    const effId = presetPreview.id as EffectId;
    if (effId === 'svg-rotate' || effId === 'svg-swing') {
      return {
        ...doc,
        styles: {
          ...doc.styles,
          body: { ...baseBody, sceneEffect: 'none' },
          '.preview-svg': {
            ...baseBody,
            selector: '.preview-svg',
            svgShape: 'polygon',
            svgWidth: 160,
            svgHeight: 160,
            svgPoints: '80,12 148,136 12,136',
            svgFill: '#EAB308',
            svgStroke: '#141413',
            svgStrokeWidth: 5,
            x: 0.5,
            y: 0.5,
            layer: 2,
            effect: effId,
            effectIntensity: 1.0,
            effectSpeed: 1.0,
            sceneEffect: 'none',
          },
        },
        cues: [],
        svgCues: [
          {
            id: 'preview#svg',
            startMs: 0,
            endMs: previewDurMs,
            selector: '.preview-svg',
          },
        ],
        sceneCues: [],
      };
    }

    return {
      ...doc,
      styles: {
        ...doc.styles,
        body: { ...baseBody, sceneEffect: 'none' },
        '.preview-fx': {
          ...baseBody,
          selector: '.preview-fx',
          effect: effId,
          effectIntensity: 1.0,
          effectSpeed: 1.0,
          sceneEffect: 'none',
          svgShape: undefined,
        },
      },
      cues: [
        {
          id: 'preview#cue',
          startMs: 0,
          endMs: previewDurMs,
          selector: '.preview-fx',
          rawText: effId,
          syllables: buildAutoWordSyllables(effId, previewDurMs),
        },
      ],
      svgCues: [],
      sceneCues: [],
    };
  }, [doc, presetPreview]);

  const viewportTimeMs = presetPreview ? presetPreview.timeMs : currentTimeMs;
  const viewportDurationMs = presetPreview
    ? getPresetDefaultDurationMs(presetPreview.scope, presetPreview.id)
    : durationMs;
  const viewportIsPlaying = presetPreview ? presetPreview.isPlaying : isPlaying;

  const viewportElement = (
    <WebGLViewport
      pipeline={pipelineRef.current}
      wasmReady={wasmReady}
      wasmError={wasmError}
      doc={viewportDoc}
      currentTimeMs={viewportTimeMs}
      durationMs={viewportDurationMs}
      isPlaying={viewportIsPlaying}
      selectedCueId={presetPreview ? null : selectedCueId}
      onSeek={handleSeek}
      onTogglePlay={handleTogglePlay}
      onSelectCue={handleSelectCue}
      onDeselectCue={handleDeselectCue}
      pattern={pattern}
      onPatternChange={setPattern}
      resolution={resolution}
      onResolutionChange={setResolution}
      glyphFragSrc={glyphFragSrc}
      shaderParams={shaderParams}
      onShaderError={setShaderError}
      audioBands={audioBands}
      vectorOverlay={vectorOverlay}
      onSvgError={setSvgError}
      videoState={videoState}
      videoRef={videoRef}
      backdropMode={backdropMode}
      onBackdropModeChange={setBackdropMode}
      onLoadVideoFile={handleLoadVideoFile}
      onClearVideo={handleClearVideo}
      onCancelVideoJob={handleCancelVideoJob}
      onVideoMetadata={handleVideoMetadata}
      onVideoDecodeError={handleVideoDecodeError}
      onVideoEnded={handleVideoEnded}
      customFonts={customFonts}
      fontRev={fontRev}
      fontUploadError={fontUploadError}
      onLoadFontFiles={(files) => {
        void handleLoadFontFiles(files);
      }}
      onRemoveFont={handleRemoveFont}
      onClearFonts={handleClearFonts}
      onCopyFontFamily={handleCopyFontFamily}
      onDismissFontError={() => setFontUploadError(null)}
      previewLabel={presetPreview ? presetPreview.id : null}
      onExitPreview={handleClearPreview}
    />
  );

  return (
    <div
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            '[data-keep-selection="true"], button, input, textarea, select, a, [role="separator"]'
          )
        ) {
          return;
        }
        setSelectedCueId(null);
      }}
      className="min-h-screen bg-[#F4F2ED] text-[#141413]"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#18181B] bg-[#FFFFFF]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Title (single line, no descriptor attached) */}
          <button
            type="button"
            onClick={() => {
              setBottomTab('prototype');
              setActiveView('studio');
            }}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="0" y="0" width="9" height="9" fill="#D9381E" />
              <circle cx="15" cy="5" r="4.5" fill="#1D4ED8" />
              <polygon points="0,20 10,10 20,20" fill="#D97706" />
            </svg>
            <span>csSub</span>
          </button>

          {/* Zone 2: Context-specific Navigation Tabs */}
          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label={
              bottomTab === 'grammar'
                ? 'Grammar Lab sections'
                : bottomTab === 'export'
                  ? 'ASS & Export sections'
                  : 'Prototype sections'
            }
          >
            {bottomTab === 'grammar'
              ? (
                  [
                    ['results', `Results (${grammarHeaderStats.passed}/${grammarHeaderStats.total})`],
                    ['corpus', 'Corpus (=== / ---)'],
                    ['probe', 'Active .cssub Probe'],
                    ['corpus-prep', 'Corpus Prep'],
                  ] as [GrammarLabTab, string][]
                ).map(([tabKey, label]) => {
                  const active = grammarTab === tabKey;
                  return (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setGrammarTab(tabKey)}
                      className={`border-b-2 py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'border-[#D9381E] text-[#141413]'
                          : 'border-transparent text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })
              : bottomTab === 'export'
                ? (
                    [
                      ['ass-converter', 'ASS Converter'],
                      ['source', 'Desktop Source'],
                    ] as [ExportView, string][]
                  ).map(([view, label]) => {
                    const active = exportView === view;
                    return (
                      <button
                        key={view}
                        type="button"
                        onClick={() => {
                          setBottomTab('export');
                          setExportView(view);
                        }}
                        className={`border-b-2 py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'border-[#D9381E] text-[#141413]'
                            : 'border-transparent text-[#57534E] hover:text-[#141413]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })
                : (
                    [
                      ['studio', 'Studio'],
                      ['shaders', 'Shader Lab'],
                    ] as [StudioView, string][]
                  ).map(([view, label]) => {
                    const active = activeView === view;
                    return (
                      <button
                        key={view}
                        type="button"
                        onClick={() => {
                          setBottomTab('prototype');
                          setActiveView(view);
                        }}
                        className={`border-b-2 py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'border-[#D9381E] text-[#141413]'
                            : 'border-transparent text-[#57534E] hover:text-[#141413]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={async () => {
                await downloadCppSourceZip(
                  csSubSource,
                  glyphFragSrc,
                  shaderParams,
                  vectorOverlay
                );
                showToast('Downloaded csSub-SDL3-Windows.zip');
              }}
              className="flex items-center gap-2 bg-[#D9381E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download C++ Source</span>
            </button>
          </div>
        </div>

        {/* Mobile view switcher */}
        <div className="flex items-center gap-4 overflow-x-auto border-t border-[#D1CBC0] px-4 py-2 md:hidden">
          {bottomTab === 'grammar'
            ? (
                [
                  ['results', `Results (${grammarHeaderStats.passed}/${grammarHeaderStats.total})`],
                  ['corpus', 'Corpus (=== / ---)'],
                  ['probe', 'Active .cssub Probe'],
                  ['corpus-prep', 'Corpus Prep'],
                ] as [GrammarLabTab, string][]
              ).map(([tabKey, label]) => {
                const active = grammarTab === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setGrammarTab(tabKey)}
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      active ? 'text-[#D9381E]' : 'text-[#57534E]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })
            : bottomTab === 'export'
              ? (
                  [
                    ['ass-converter', 'ASS Converter'],
                    ['source', 'Desktop Source'],
                  ] as [ExportView, string][]
                ).map(([view, label]) => {
                  const active = exportView === view;
                  return (
                    <button
                      key={view}
                      type="button"
                      onClick={() => {
                        setBottomTab('export');
                        setExportView(view);
                      }}
                      className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                        active ? 'text-[#D9381E]' : 'text-[#57534E]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })
              : (
                  [
                    ['studio', 'Studio'],
                    ['shaders', 'Shader Lab'],
                  ] as [StudioView, string][]
                ).map(([view, label]) => {
                  const active = activeView === view;
                  return (
                    <button
                      key={view}
                      type="button"
                      onClick={() => {
                        setBottomTab('prototype');
                        setActiveView(view);
                      }}
                      className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                        active ? 'text-[#D9381E]' : 'text-[#57534E]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
        </div>
      </header>

      {/* Main Workspace (5px outer padding with bottom dock clearance) */}
      <main
        className={
          bottomTab === 'prototype' && activeView === 'studio'
            ? 'w-full px-[5px] pb-14 pt-[5px]'
            : 'mx-auto max-w-[1440px] px-[5px] pb-14 pt-[5px]'
        }
      >
        {bottomTab === 'prototype' && (
          <>
            {activeView === 'studio' && (
              <div className="flex flex-col gap-[5px]">
                <div className="grid grid-cols-1 gap-[5px] lg:grid-cols-[minmax(0,50vw)_minmax(0,1fr)] lg:items-stretch">
                  <div className="flex min-w-0 flex-col gap-[5px]">
                    {viewportElement}
                    <TimestampSeekbar
                      currentTimeMs={currentTimeMs}
                      durationMs={durationMs}
                      isPlaying={isPlaying}
                      loopEnabled={loopEnabled}
                      playbackRate={playbackRate}
                      cues={doc.cues}
                      svgCues={doc.svgCues}
                      sceneCues={doc.sceneCues ?? []}
                      selectedCueId={selectedCueId}
                      onSeek={handleSeek}
                      onTogglePlay={handleTogglePlay}
                      onToggleLoop={() => setLoopEnabled((l) => !l)}
                      onPlaybackRateChange={setPlaybackRate}
                      onSelectCue={handleSelectCue}
                      onDeselectCue={handleDeselectCue}
                      onUpdateCueSyllables={handleUpdateCueSyllables}
                    />
                  </div>

                  <div className="relative min-w-0 min-h-[420px] lg:min-h-0">
                    <div className="h-full lg:absolute lg:inset-0">
                      <StudioRightPanel
                        doc={doc}
                        csSubSource={csSubSource}
                        selectedCueId={selectedCueId}
                        diagnostics={doc.diagnostics}
                        presetPreview={presetPreview}
                        onPreviewPreset={handlePreviewPreset}
                        onReplayPreview={handleReplayPreview}
                        onClearPreview={handleClearPreview}
                        onChangeCsSubSource={handleChangeCsSubSource}
                        onResetDefault={handleResetDefault}
                        onInsertCuePreset={handleInsertCuePreset}
                        onInsertScenePreset={handleInsertScenePreset}
                        audioMode={audioMode}
                        audioBands={audioBands}
                        audioGain={audioGain}
                        audioMonitor={audioMonitor}
                        audioFileName={audioFileName}
                        audioError={audioError}
                        hasVideo={hasVideoReady}
                        onAudioModeChange={handleAudioModeChange}
                        onAudioFileSelect={handleAudioFileSelect}
                        onAudioGainChange={handleAudioGainChange}
                        onToggleAudioMonitor={handleToggleAudioMonitor}
                        vectorOverlay={vectorOverlay}
                        svgError={svgError}
                        onVectorOverlayChange={setVectorOverlay}
                      />
                    </div>
                  </div>
                </div>

                <CueListPanel
                  doc={doc}
                  selectedCueId={selectedCueId}
                  currentTimeMs={currentTimeMs}
                  onSelectCue={handleSelectCue}
                  onDeselectCue={handleDeselectCue}
                  onSeek={handleSeek}
                  onUpdateCue={handleUpdateCue}
                  onAddCue={handleAddCue}
                  onDuplicateCue={handleDuplicateCue}
                  onDeleteCue={handleDeleteCue}
                  onAddSvgCue={handleAddSvgCue}
                  onUpdateSvgCue={handleUpdateSvgCue}
                  onDuplicateSvgCue={handleDuplicateSvgCue}
                  onDeleteSvgCue={handleDeleteSvgCue}
                  onUpdateSceneCue={handleUpdateSceneCue}
                  onDuplicateSceneCue={handleDuplicateSceneCue}
                  onDeleteSceneCue={handleDeleteSceneCue}
                  onUpdateStyleRule={handleUpdateStyleRule}
                />
              </div>
            )}

            {activeView === 'shaders' && (
              <ShaderLabView
                activeFragSrc={glyphFragSrc}
                shaderError={shaderError}
                uniformParams={shaderParams}
                onApplyShader={(src) => {
                  setGlyphFragSrc(src);
                  showToast('Applied GLSL ES 3.00 fragment shader');
                }}
                onChangeUniforms={setShaderParams}
                previewSlot={viewportElement}
                isPlaying={isPlaying}
                onTogglePlay={handleTogglePlay}
                currentTimeMs={currentTimeMs}
                durationMs={durationMs}
                onSeek={handleSeek}
                audioMode={audioMode}
                audioBands={audioBands}
                hasVideo={hasVideoReady}
                onAudioModeChange={handleAudioModeChange}
                onAudioFileSelect={handleAudioFileSelect}
              />
            )}
          </>
        )}

        {bottomTab === 'grammar' && (
          <GrammarLabView
            activeTab={grammarTab}
            onTabChange={setGrammarTab}
            parserEngine={grammarParserEngine}
            onParserEngineChange={setGrammarParserEngine}
            grammarJs={grammarJs}
            corpusTxt={corpusTxt}
            activeCsSubSource={csSubSource}
            runNonce={grammarRunNonce}
            onRunSuite={() => setGrammarRunNonce((n) => n + 1)}
            onChangeGrammarJs={setGrammarJs}
            onChangeCorpusTxt={setCorpusTxt}
            onLoadCsSubSource={handleChangeCsSubSource}
            onResetPreset={(presetId) => {
              const found =
                GRAMMAR_PRESETS.find((p) => p.id === presetId) ??
                GRAMMAR_PRESETS[0];
              setGrammarJs(found.grammarJs);
              setCorpusTxt(found.corpusTxt);
              showToast(`Loaded preset: ${found.name}`);
            }}
            onNotify={showToast}
          />
        )}

        {bottomTab === 'export' && (
          <>
            {exportView === 'ass-converter' && (
              <AssConverterView
                onApplyCsSubSource={(convertedSource, srcName) => {
                  handleChangeCsSubSource(convertedSource);
                  setBottomTab('prototype');
                  setActiveView('studio');
                  setCurrentTimeMs(0);
                  showToast(
                    srcName
                      ? `Applied converted .cssub from ${srcName}`
                      : 'Applied converted .cssub to Studio'
                  );
                }}
                onNotify={showToast}
              />
            )}

            {exportView === 'source' && (
              <DesktopSourceView
                csSubSource={csSubSource}
                glyphFragSrc={glyphFragSrc}
                shaderParams={shaderParams}
                vectorOverlay={vectorOverlay}
              />
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Navigation Tab Dock */}
      <nav
        aria-label="Workspace navigation"
        className="fixed inset-x-0 bottom-0 z-40 h-11 border-t border-[#18181B] bg-[#FFFFFF]"
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-6">
          <div className="flex h-full items-stretch gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'prototype'}
              onClick={() => setBottomTab('prototype')}
              className={`flex items-center gap-2 border-t-2 px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                bottomTab === 'prototype'
                  ? 'border-[#D9381E] bg-[#141413] text-[#F4F2ED]'
                  : 'border-transparent text-[#57534E] hover:bg-[#F4F2ED] hover:text-[#141413]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Prototype</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'grammar'}
              onClick={() => setBottomTab('grammar')}
              className={`flex items-center gap-2 border-t-2 px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                bottomTab === 'grammar'
                  ? 'border-[#D9381E] bg-[#141413] text-[#F4F2ED]'
                  : 'border-transparent text-[#57534E] hover:bg-[#F4F2ED] hover:text-[#141413]'
              }`}
            >
              <Braces className="h-3.5 w-3.5" />
              <span>Grammar Lab</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'export'}
              onClick={() => setBottomTab('export')}
              className={`flex items-center gap-2 border-t-2 px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                bottomTab === 'export'
                  ? 'border-[#D9381E] bg-[#141413] text-[#F4F2ED]'
                  : 'border-transparent text-[#57534E] hover:bg-[#F4F2ED] hover:text-[#141413]'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>ASS &amp; Export</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Subtle Toast Confirmation */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-14 right-5 z-50 border border-[#18181B] bg-[#141413] px-4 py-2.5 text-xs font-medium text-[#F4F2ED]"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
