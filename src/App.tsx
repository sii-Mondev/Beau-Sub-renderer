import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { DesktopSourceView } from './components/DesktopSourceView';
import { DialogLinesEditor } from './components/DialogLinesEditor';
import { HotkeysReferenceView } from './components/HotkeysReferenceView';
import { ShaderLabView } from './components/ShaderLabView';
import { TimestampSeekbar } from './components/TimestampSeekbar';
import { WebGLViewport } from './components/WebGLViewport';
import { WasmTextPipeline } from './engine/wasmTextPipeline';
import { downloadCppSourceZip } from './export/cppProjectGenerator';
import {
  DEFAULT_CSSSUB_SOURCE,
  parseKaraokeText,
  parseCssSubSource,
  serializeKaraokeSyllables,
  serializeCssSubDocument,
} from './parser/cssSubParser';
import { GLYPH_FRAG_SRC } from './shaders/glslShaders';
import type {
  BackdropPattern,
  CssSubDocument,
  KaraokeSyllable,
  ResolutionPreset,
  ShaderUniformParams,
  StudioView,
  SubtitleCue,
} from './types/subtitle';

const STORAGE_CSSSUB_KEY = 'cssub.source.v1';
const STORAGE_SHADER_KEY = 'cssub.glyphFrag.v1';

const PATTERNS_ORDER: BackdropPattern[] = [
  'bauhaus-grid',
  'smpte-bars',
  'radial-reticle',
  'chroma-gradient',
];

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('studio');
  const [cssSubSource, setCssSubSource] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_CSSSUB_KEY) ||
        localStorage.getItem('cssub.ksubSource.v1') ||
        localStorage.getItem('klangsub.ksubSource.v1') ||
        DEFAULT_CSSSUB_SOURCE
      );
    } catch {
      return DEFAULT_CSSSUB_SOURCE;
    }
  });
  const [glyphFragSrc, setGlyphFragSrc] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_SHADER_KEY) ||
        localStorage.getItem('klangsub.glyphFrag.v1') ||
        GLYPH_FRAG_SRC
      );
    } catch {
      return GLYPH_FRAG_SRC;
    }
  });

  const [doc, setDoc] = useState<CssSubDocument>(() =>
    parseCssSubSource(
      (() => {
        try {
          return (
            localStorage.getItem(STORAGE_CSSSUB_KEY) ||
            localStorage.getItem('cssub.ksubSource.v1') ||
            localStorage.getItem('klangsub.ksubSource.v1') ||
            DEFAULT_CSSSUB_SOURCE
          );
        } catch {
          return DEFAULT_CSSSUB_SOURCE;
        }
      })()
    )
  );

  const [selectedCueId, setSelectedCueId] = useState<string | null>(
    () => doc.cues[0]?.id ?? null
  );
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(650);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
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

  const pipelineRef = useRef<WasmTextPipeline>(new WasmTextPipeline());
  const [wasmReady, setWasmReady] = useState(false);
  const [wasmError, setWasmError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  // Initialize HarfBuzz WASM + custom sub_kernel.wasm
  useEffect(() => {
    let active = true;
    pipelineRef.current
      .init()
      .then(() => {
        if (active) setWasmReady(true);
      })
      .catch((err) => {
        if (active) {
          setWasmError(
            err instanceof Error
              ? err.message
              : 'Failed to initialize WebAssembly shaping pipeline'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const durationMs = useMemo(() => {
    const maxEnd = doc.cues.reduce((acc, c) => Math.max(acc, c.endMs), 0);
    return Math.max(21000, maxEnd + 1200);
  }, [doc.cues]);

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setCurrentTimeMs((prev) => {
        const next = prev + dt * playbackRate;
        if (next >= durationMs) {
          if (loopEnabled) return 0;
          setIsPlaying(false);
          return durationMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, durationMs, loopEnabled]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && currentTimeMs >= durationMs - 10) {
        setCurrentTimeMs(0);
      }
      return !prev;
    });
  }, [currentTimeMs, durationMs]);

  const handleChangeCssSubSource = useCallback((nextSrc: string) => {
    setCssSubSource(nextSrc);
    const parsed = parseCssSubSource(nextSrc);
    setDoc(parsed);
    setSelectedCueId((prev) =>
      parsed.cues.some((c) => c.id === prev)
        ? prev
        : parsed.cues[0]?.id ?? null
    );
  }, []);

  const commitDocUpdate = useCallback((nextDoc: CssSubDocument) => {
    setDoc(nextDoc);
    const serialized = serializeCssSubDocument(nextDoc);
    setCssSubSource(serialized);
  }, []);

  const handleUpdateCue = useCallback(
    (id: string, patch: Partial<SubtitleCue>) => {
      const nextCues = doc.cues.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, ...patch };
        if (patch.startMs !== undefined || patch.endMs !== undefined) {
          updated.syllables = parseKaraokeText(
            updated.rawText,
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
      const nextRaw = serializeKaraokeSyllables(syllables);
      const nextCues = doc.cues.map((c) =>
        c.id === id ? { ...c, syllables, rawText: nextRaw } : c
      );
      commitDocUpdate({ ...doc, cues: nextCues });
    },
    [doc, commitDocUpdate]
  );

  const handleAddCue = useCallback(() => {
    const startMs = Math.round(currentTimeMs);
    const endMs = startMs + 2800;
    const newId = `cue-${Date.now()}`;
    const rawText = '[0.00->0.85]New [0.85->1.75]sub[1.75->2.65]title';
    const newCue: SubtitleCue = {
      id: newId,
      startMs,
      endMs,
      selector: 'base',
      rawText,
      syllables: parseKaraokeText(rawText, endMs - startMs),
    };
    const nextCues = [...doc.cues, newCue].sort((a, b) => a.startMs - b.startMs);
    commitDocUpdate({ ...doc, cues: nextCues });
    setSelectedCueId(newId);
  }, [currentTimeMs, doc, commitDocUpdate]);

  const handleDuplicateCue = useCallback(
    (id: string) => {
      const src = doc.cues.find((c) => c.id === id);
      if (!src) return;
      const dur = src.endMs - src.startMs;
      const newId = `cue-${Date.now()}`;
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
    [doc, commitDocUpdate]
  );

  const handleDeleteCue = useCallback(
    (id: string) => {
      if (doc.cues.length <= 1) return;
      const nextCues = doc.cues.filter((c) => c.id !== id);
      commitDocUpdate({ ...doc, cues: nextCues });
      if (selectedCueId === id) {
        setSelectedCueId(nextCues[0]?.id ?? null);
      }
    },
    [doc, commitDocUpdate, selectedCueId]
  );

  const handleResetDefault = useCallback(() => {
    handleChangeCssSubSource(DEFAULT_CSSSUB_SOURCE);
    setGlyphFragSrc(GLYPH_FRAG_SRC);
    localStorage.removeItem(STORAGE_CSSSUB_KEY);
    localStorage.removeItem('cssub.ksubSource.v1');
    localStorage.removeItem(STORAGE_SHADER_KEY);
    showToast('Restored default .csssub project and shaders');
  }, [handleChangeCssSubSource, showToast]);

  const handleSaveLocal = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_CSSSUB_KEY, cssSubSource);
      localStorage.setItem(STORAGE_SHADER_KEY, glyphFragSrc);
      showToast('Project and GLSL shaders saved locally');
    } catch {
      showToast('Unable to access browser local storage');
    }
  }, [cssSubSource, glyphFragSrc, showToast]);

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
        handleDuplicateCue(selectedCueId);
        return;
      }

      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (!selectedCueId) return;
        e.preventDefault();
        const cue = doc.cues.find((c) => c.id === selectedCueId);
        if (!cue) return;
        const delta = e.key === 'ArrowLeft' ? -50 : 50;
        handleUpdateCue(cue.id, {
          startMs: Math.max(0, cue.startMs + delta),
          endMs: Math.max(100, cue.endMs + delta),
        });
        return;
      }

      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (doc.cues.length === 0) return;
        e.preventDefault();
        const curIdx = doc.cues.findIndex((c) => c.id === selectedCueId);
        const nextIdx =
          e.key === 'ArrowUp'
            ? Math.max(0, curIdx - 1)
            : Math.min(doc.cues.length - 1, curIdx + 1);
        const nextCue = doc.cues[nextIdx];
        if (nextCue) {
          setSelectedCueId(nextCue.id);
          setCurrentTimeMs(nextCue.startMs + 25);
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
        }
      } else if (e.key === ']' && selectedCueId) {
        e.preventDefault();
        const cue = doc.cues.find((c) => c.id === selectedCueId);
        if (cue) {
          handleUpdateCue(cue.id, {
            endMs: Math.max(cue.startMs + 100, Math.round(currentTimeMs)),
          });
        }
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setPattern((cur) => {
          const idx = PATTERNS_ORDER.indexOf(cur);
          return PATTERNS_ORDER[(idx + 1) % PATTERNS_ORDER.length];
        });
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
    currentTimeMs,
    doc.cues,
    durationMs,
    handleAddCue,
    handleDuplicateCue,
    handleSaveLocal,
    handleTogglePlay,
    handleUpdateCue,
    selectedCueId,
  ]);

  const handleDeselectCue = useCallback(() => {
    setSelectedCueId(null);
  }, []);

  const viewportElement = (
    <WebGLViewport
      pipeline={pipelineRef.current}
      wasmReady={wasmReady}
      wasmError={wasmError}
      doc={doc}
      currentTimeMs={currentTimeMs}
      durationMs={durationMs}
      isPlaying={isPlaying}
      selectedCueId={selectedCueId}
      onSeek={setCurrentTimeMs}
      onTogglePlay={handleTogglePlay}
      onSelectCue={setSelectedCueId}
      onDeselectCue={handleDeselectCue}
      pattern={pattern}
      onPatternChange={setPattern}
      resolution={resolution}
      onResolutionChange={setResolution}
      glyphFragSrc={glyphFragSrc}
      shaderParams={shaderParams}
      onShaderError={setShaderError}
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
            onClick={() => setActiveView('studio')}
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

          {/* Zone 2: 4 single-line view navigation links */}
          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label="Primary studio sections"
          >
            {(
              [
                ['studio', 'Studio'],
                ['shaders', 'Shader Lab'],
                ['source', 'Desktop Source'],
                ['hotkeys', 'Hotkeys'],
              ] as [StudioView, string][]
            ).map(([view, label]) => {
              const active = activeView === view;
              return (
                <button
                  key={view}
                  type="button"
                  onClick={() => setActiveView(view)}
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
                await downloadCppSourceZip(cssSubSource, glyphFragSrc, shaderParams);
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
          {(
            [
              ['studio', 'Studio'],
              ['shaders', 'Shader Lab'],
              ['source', 'Desktop Source'],
              ['hotkeys', 'Hotkeys'],
            ] as [StudioView, string][]
          ).map(([view, label]) => (
            <button
              key={view}
              type="button"
              onClick={() => setActiveView(view)}
              className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                activeView === view ? 'text-[#D9381E]' : 'text-[#57534E]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Main 1440px Studio Workspace */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {activeView === 'studio' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col gap-4 lg:col-span-7">
              {viewportElement}
              <TimestampSeekbar
                currentTimeMs={currentTimeMs}
                durationMs={durationMs}
                isPlaying={isPlaying}
                loopEnabled={loopEnabled}
                playbackRate={playbackRate}
                cues={doc.cues}
                selectedCueId={selectedCueId}
                onSeek={setCurrentTimeMs}
                onTogglePlay={handleTogglePlay}
                onToggleLoop={() => setLoopEnabled((l) => !l)}
                onPlaybackRateChange={setPlaybackRate}
                onSelectCue={setSelectedCueId}
                onDeselectCue={handleDeselectCue}
                onUpdateCueSyllables={handleUpdateCueSyllables}
              />
            </div>

            <div className="lg:col-span-5">
              <DialogLinesEditor
                doc={doc}
                cssSubSource={cssSubSource}
                selectedCueId={selectedCueId}
                currentTimeMs={currentTimeMs}
                diagnostics={doc.diagnostics}
                onSelectCue={setSelectedCueId}
                onDeselectCue={handleDeselectCue}
                onSeek={setCurrentTimeMs}
                onUpdateCue={handleUpdateCue}
                onAddCue={handleAddCue}
                onDuplicateCue={handleDuplicateCue}
                onDeleteCue={handleDeleteCue}
                onChangeCssSubSource={handleChangeCssSubSource}
                onResetDefault={handleResetDefault}
              />
            </div>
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
            onSeek={setCurrentTimeMs}
          />
        )}

        {activeView === 'source' && (
          <DesktopSourceView
            cssSubSource={cssSubSource}
            glyphFragSrc={glyphFragSrc}
            shaderParams={shaderParams}
          />
        )}

        {activeView === 'hotkeys' && <HotkeysReferenceView />}
      </main>

      {/* Subtle Toast Confirmation */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 border border-[#18181B] bg-[#141413] px-4 py-2.5 text-xs font-medium text-[#F4F2ED]"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
