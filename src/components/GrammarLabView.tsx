import React, { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  ListChecks,
  Play,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  CORPUS_TEST_GROUPS,
  groupCorpusTestResults,
  type CorpusTestGroupId,
} from '../grammar/corpusTestGroups';
import {
  DSL_HELPER_SNIPPETS,
  GRAMMAR_PRESETS,
} from '../grammar/csSubGrammarPresets';
import {
  compileGrammarJs,
  getCorpusCaseRawInput,
  parseWithCompiledGrammar,
  runCorpusSuite,
  updateCorpusCaseInput,
  type CompiledGrammar,
  type CorpusTestResult,
} from '../grammar/treeSitterDsl';
import {
  GRAMMAR_PARSER_OPTIONS,
  parseWithTsParser,
  runTsParserCorpusSuite,
} from '../grammar/tsParserAdapter';
import type { GrammarLabTab, GrammarParserEngine } from '../types/subtitleModel';

const STORAGE_CORPUS_GROUP_OVERRIDES_KEY = 'csSub.corpusGroupOverrides.v1';

interface GrammarLabViewProps {
  activeTab: GrammarLabTab;
  onTabChange: (tab: GrammarLabTab) => void;
  parserEngine: GrammarParserEngine;
  onParserEngineChange: (engine: GrammarParserEngine) => void;
  grammarJs: string;
  corpusTxt: string;
  activeCsSubSource: string;
  runNonce: number;
  onRunSuite: () => void;
  onChangeGrammarJs: (next: string) => void;
  onChangeCorpusTxt: (next: string) => void;
  onLoadCsSubSource?: (next: string) => void;
  onResetPreset: (presetId: string) => void;
  onNotify: (msg: string) => void;
}

export const GrammarLabView: React.FC<GrammarLabViewProps> = ({
  activeTab,
  onTabChange,
  parserEngine,
  onParserEngineChange,
  grammarJs,
  corpusTxt,
  activeCsSubSource,
  runNonce,
  onRunSuite,
  onChangeGrammarJs,
  onChangeCorpusTxt,
  onLoadCsSubSource,
  onResetPreset,
  onNotify,
}) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    GRAMMAR_PRESETS[0].id
  );
  const [expandedCaseIdx, setExpandedCaseIdx] = useState<number>(0);
  const [pendingFixtureIdx, setPendingFixtureIdx] = useState<number | null>(null);
  const [prepGroupFilter, setPrepGroupFilter] = useState<'all' | CorpusTestGroupId>('all');
  const [groupOverrides, setGroupOverrides] = useState<Record<string, CorpusTestGroupId>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CORPUS_GROUP_OVERRIDES_KEY);
      if (saved) {
        return JSON.parse(saved) as Record<string, CorpusTestGroupId>;
      }
    } catch {
      // Ignore invalid localStorage payloads
    }
    return {};
  });

  const grammarTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cssubFileInputRef = useRef<HTMLInputElement | null>(null);
  const fixtureFileInputRef = useRef<HTMLInputElement | null>(null);

  const compilation = useMemo((): {
    grammar: CompiledGrammar | null;
    error: string | null;
  } => {
    try {
      return { grammar: compileGrammarJs(grammarJs), error: null };
    } catch (err) {
      return {
        grammar: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [grammarJs]);

  const activeParserMeta =
    GRAMMAR_PARSER_OPTIONS.find((o) => o.id === parserEngine) ??
    GRAMMAR_PARSER_OPTIONS[0];
  const isTsParser = parserEngine !== 'dsl';

  const corpusResults = useMemo((): CorpusTestResult[] => {
    void runNonce;
    if (parserEngine === 'hardened' || parserEngine === 'main') {
      return runTsParserCorpusSuite(parserEngine, corpusTxt);
    }
    if (!compilation.grammar) return [];
    return runCorpusSuite(compilation.grammar, corpusTxt);
  }, [parserEngine, compilation.grammar, corpusTxt, runNonce]);

  const rawInputs = useMemo(
    () => corpusResults.map((_, idx) => getCorpusCaseRawInput(corpusTxt, idx)),
    [corpusResults, corpusTxt]
  );

  const groupedCorpus = useMemo(
    () => groupCorpusTestResults(corpusResults, rawInputs, groupOverrides),
    [corpusResults, rawInputs, groupOverrides]
  );

  const studioProbeResult = useMemo(() => {
    void runNonce;
    if (parserEngine === 'hardened' || parserEngine === 'main') {
      return parseWithTsParser(parserEngine, activeCsSubSource);
    }
    if (!compilation.grammar) return null;
    return parseWithCompiledGrammar(compilation.grammar, activeCsSubSource);
  }, [parserEngine, compilation.grammar, activeCsSubSource, runNonce]);

  const passedCount = corpusResults.filter((r) => r.passed).length;
  const totalCount = corpusResults.length;

  const handleAssignGroup = (caseName: string, nextGroup: CorpusTestGroupId) => {
    setGroupOverrides((prev) => {
      const updated = { ...prev, [caseName]: nextGroup };
      try {
        localStorage.setItem(STORAGE_CORPUS_GROUP_OVERRIDES_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota errors
      }
      return updated;
    });
  };

  const handleResetGroupOverrides = () => {
    setGroupOverrides({});
    try {
      localStorage.removeItem(STORAGE_CORPUS_GROUP_OVERRIDES_KEY);
    } catch {
      // Ignore storage errors
    }
    onNotify('Reset corpus item groups to automatic mapping');
  };

  const handleInsertSnippet = (snippet: string) => {
    const el = grammarTextareaRef.current;
    if (!el) {
      onChangeGrammarJs(`${grammarJs}\n${snippet}`);
      return;
    }
    const start = el.selectionStart ?? grammarJs.length;
    const end = el.selectionEnd ?? grammarJs.length;
    const next =
      grammarJs.slice(0, start) + snippet + grammarJs.slice(end);
    onChangeGrammarJs(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleJumpToRule = (ruleName: string) => {
    const el = grammarTextareaRef.current;
    if (!el) return;
    const idx = grammarJs.indexOf(`${ruleName}:`);
    if (idx === -1) return;
    el.focus();
    el.setSelectionRange(idx, idx + ruleName.length);
  };

  const handleExportGrammarBundle = async () => {
    const zip = new JSZip();
    zip.file('grammar.js', grammarJs);
    zip.file('test/corpus/cssub.txt', corpusTxt);
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'csSub-grammar-dsl.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported csSub-grammar-dsl.zip');
  };

  const handleLoadCsSubFile = async (
    file: File,
    target: 'probe' | 'fixture',
    fixtureIdx: number | null
  ) => {
    try {
      const text = await file.text();
      if (target === 'fixture' && fixtureIdx !== null) {
        onChangeCorpusTxt(updateCorpusCaseInput(corpusTxt, fixtureIdx, text));
        onRunSuite();
        onNotify(`Loaded ${file.name} into Input Fixture`);
      } else {
        onLoadCsSubSource?.(text);
        onTabChange('probe');
        onRunSuite();
        onNotify(`Loaded ${file.name} into Grammar Lab probe`);
      }
    } catch {
      onNotify(`Failed to read ${file.name}`);
    }
  };

  const rightPaneLabel =
    activeTab === 'results'
      ? `Results (${passedCount}/${totalCount})`
      : activeTab === 'corpus'
        ? 'Corpus (=== / ---)'
        : 'Active .cssub Probe';

  const visibleGroups =
    prepGroupFilter === 'all'
      ? CORPUS_TEST_GROUPS
      : CORPUS_TEST_GROUPS.filter((g) => g.id === prepGroupFilter);

  const hasOverrides = Object.keys(groupOverrides).length > 0;

  return (
    <div className="space-y-4">
      <input
        ref={cssubFileInputRef}
        type="file"
        accept=".cssub,.txt,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleLoadCsSubFile(file, 'probe', null);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={fixtureFileInputRef}
        type="file"
        accept=".cssub,.txt,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleLoadCsSubFile(file, 'fixture', pendingFixtureIdx);
          }
          setPendingFixtureIdx(null);
          e.target.value = '';
        }}
      />

      {/* Workbench Header Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 border border-[#18181B] bg-[#FFFFFF] px-5 py-3.5">
        <div className="space-y-1">
          <h1 className="font-display text-lg font-bold tracking-tight text-[#141413]">
            Grammar.js JavaScript DSL Workbench
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] tabular-nums">
            <span>
              {isTsParser
                ? activeParserMeta.fileHint
                : 'Tree-sitter DSL (seq, choice, repeat, field, token)'}
            </span>
            <span aria-hidden="true">·</span>
            {isTsParser ? (
              <span className="font-mono text-[#141413]">
                {parserEngine === 'hardened' ? 'Hardened TS' : 'Main TS'}
              </span>
            ) : compilation.grammar ? (
              <span className="font-mono text-[#141413]">
                {compilation.grammar.ruleNames.length} rules
              </span>
            ) : (
              <span className="font-medium text-[#D9381E]">Grammar Error</span>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono font-semibold ${
                totalCount > 0 && passedCount === totalCount
                  ? 'text-[#16A34A]'
                  : 'text-[#D9381E]'
              }`}
            >
              {passedCount} / {totalCount} corpus passing
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={parserEngine}
            onChange={(e) => {
              const nextEngine = e.target.value as GrammarParserEngine;
              onParserEngineChange(nextEngine);
              const meta = GRAMMAR_PARSER_OPTIONS.find((o) => o.id === nextEngine);
              onNotify(`Switched parser to ${meta?.label ?? nextEngine}`);
            }}
            aria-label="Select parser engine"
            className="border border-[#18181B] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
          >
            {GRAMMAR_PARSER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={selectedPresetId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedPresetId(id);
              onResetPreset(id);
            }}
            aria-label="Select grammar preset"
            className="border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-2 text-xs font-medium text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
          >
            {GRAMMAR_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onResetPreset(selectedPresetId)}
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-2 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Preset</span>
          </button>

          <button
            type="button"
            onClick={() => cssubFileInputRef.current?.click()}
            className="flex items-center gap-1.5 border border-[#18181B] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] hover:bg-[#EAE6DF] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Load .cssub</span>
          </button>

          <button
            type="button"
            onClick={handleExportGrammarBundle}
            className="flex items-center gap-1.5 border border-[#18181B] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] hover:bg-[#EAE6DF] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export DSL</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRunSuite();
              onTabChange('results');
              onNotify(`Executed corpus suite against ${activeParserMeta.label}`);
            }}
            className="flex items-center gap-1.5 bg-[#D9381E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Run Corpus Suite</span>
          </button>
        </div>
      </section>

      {activeTab === 'corpus-prep' ? (
        /* Full-width Rigorous Corpus Test Preparation Matrix (existing items grouped 1..5) */
        <section className="flex flex-col border border-[#18181B] bg-[#FFFFFF]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D1CBC0] bg-[#EAE6DF] px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
              <ListChecks className="h-4 w-4 text-[#D9381E]" />
              <span>Corpus Test Preparation Matrix</span>
              <span className="font-mono font-normal text-[#57534E] tabular-nums">
                ({totalCount} existing items mapped across 5 groups)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPrepGroupFilter('all')}
                className={`border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  prepGroupFilter === 'all'
                    ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                    : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#57534E] hover:text-[#141413]'
                }`}
              >
                All ({totalCount})
              </button>
              {CORPUS_TEST_GROUPS.map((group) => {
                const count = groupedCorpus.get(group.id)?.length ?? 0;
                const active = prepGroupFilter === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setPrepGroupFilter(group.id)}
                    className={`border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                      active
                        ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
                        : 'border-[#D1CBC0] bg-[#F4F2ED] text-[#57534E] hover:text-[#141413]'
                    }`}
                  >
                    {group.order}. {group.shortTitle} ({count})
                  </button>
                );
              })}

              {hasOverrides && (
                <button
                  type="button"
                  onClick={handleResetGroupOverrides}
                  className="ml-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:border-[#141413] hover:text-[#141413] whitespace-nowrap shrink-0"
                >
                  Reset Grouping
                </button>
              )}
            </div>
          </div>

          {!isTsParser && compilation.error ? (
            <div className="flex items-start gap-2 bg-[#FEF2F2] px-5 py-4 text-xs text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9381E]" />
              <span>
                Fix the syntax or rule error in <span className="font-mono">grammar.js</span> to inspect existing corpus test items.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-[#18181B]">
              {visibleGroups.map((group) => {
                const items = groupedCorpus.get(group.id) ?? [];
                const groupPassed = items.filter((it) => it.result.passed).length;
                return (
                  <div key={group.id} className="bg-[#FFFFFF]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D1CBC0] bg-[#F4F2ED] px-5 py-3">
                      <div className="space-y-0.5">
                        <h2 className="font-display text-sm font-bold text-[#141413]">
                          {group.order}. {group.title}
                        </h2>
                        <p className="text-xs text-[#57534E]">{group.focus}</p>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                        <span
                          className={`font-semibold ${
                            items.length === 0
                              ? 'text-[#57534E]'
                              : groupPassed === items.length
                                ? 'text-[#16A34A]'
                                : 'text-[#D9381E]'
                          }`}
                        >
                          {items.length === 0
                            ? '0 items'
                            : `${groupPassed} / ${items.length} passing`}
                        </span>
                      </div>
                    </div>

                    {items.length === 0 ? (
                      <div className="px-5 py-4 text-xs text-[#57534E]">
                        No existing corpus items in this group yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E9E5DC]">
                        {items.map(({ index, result }) => {
                          const raw = rawInputs[index] ?? '';
                          const previewLine =
                            raw
                              .split('\n')
                              .map((l) => l.trim())
                              .find((l) => l.length > 0) ?? '';
                          return (
                            <div
                              key={`${result.name}-${index}`}
                              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-[#FAF9F6]"
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                {result.passed ? (
                                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                                ) : (
                                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9381E]" />
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-semibold text-[#141413]">
                                      {result.name}
                                    </span>
                                    {result.expectError && (
                                      <span className="border border-[#D9381E]/40 bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#991B1B]">
                                        :error
                                      </span>
                                    )}
                                  </div>
                                  {previewLine && (
                                    <p className="truncate font-mono text-[11px] text-[#57534E]">
                                      {previewLine}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <span
                                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                                    result.passed ? 'text-[#16A34A]' : 'text-[#D9381E]'
                                  }`}
                                >
                                  {result.skipped
                                    ? 'SKIP'
                                    : result.passed
                                      ? 'PASS'
                                      : 'FAIL'}
                                </span>
                                <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
                                  {result.durationMs.toFixed(2)}ms
                                </span>

                                <select
                                  value={group.id}
                                  onChange={(e) =>
                                    handleAssignGroup(
                                      result.name,
                                      e.target.value as CorpusTestGroupId
                                    )
                                  }
                                  aria-label={`Assign group for ${result.name}`}
                                  className="border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                                >
                                  {CORPUS_TEST_GROUPS.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.order}. {opt.shortTitle}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedCaseIdx(index);
                                    onTabChange('results');
                                  }}
                                  className="flex items-center gap-1 border border-[#D1CBC0] bg-[#F4F2ED] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
                                >
                                  <span>Inspect</span>
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* Dual Split Panes (Results / Corpus / Active .cssub Probe) */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          {/* Left: grammar.js Editor + DSL Combinator Helpers */}
          <section className="flex flex-col border border-[#18181B] bg-[#FFFFFF] lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
                <FileCode2 className="h-3.5 w-3.5 text-[#D9381E]" />
                <span>grammar.js</span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {DSL_HELPER_SNIPPETS.map((helper) => (
                  <button
                    key={helper.label}
                    type="button"
                    onClick={() => handleInsertSnippet(helper.snippet)}
                    title={`${helper.hint} — click to insert at cursor`}
                    className="border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-medium text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
                  >
                    +{helper.label}
                  </button>
                ))}
              </div>
            </div>

            {isTsParser ? (
              <div className="flex items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#FEF9C3]/60 px-4 py-1.5 text-[11px] text-[#57534E]">
                <span>
                  Active parser: <span className="font-mono font-semibold text-[#141413]">{activeParserMeta.fileHint}</span>
                </span>
                <span className="shrink-0">
                  Switch parser to <span className="font-mono">grammar.js</span> to execute rules below
                </span>
              </div>
            ) : compilation.error ? (
              <div className="flex items-start gap-2 border-b border-[#D9381E]/40 bg-[#FEF2F2] px-4 py-2 text-xs text-[#991B1B]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9381E]" />
                <span className="font-mono">{compilation.error}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto border-b border-[#D1CBC0] bg-[#F4F2ED] px-4 py-1.5 text-[11px] text-[#57534E]">
                <span className="font-medium text-[#141413] shrink-0">Rules:</span>
                {compilation.grammar?.ruleNames.map((rName, idx) => (
                  <React.Fragment key={rName}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => handleJumpToRule(rName)}
                      className="font-mono text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                    >
                      {rName}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}

            <textarea
              ref={grammarTextareaRef}
              value={grammarJs}
              onChange={(e) => onChangeGrammarJs(e.target.value)}
              spellCheck={false}
              className="h-[520px] w-full flex-1 resize-none bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
              aria-label="Tree-sitter grammar.js JavaScript DSL source"
            />
          </section>

          {/* Right: Active Grammar Lab View */}
          <section className="flex flex-col border border-[#18181B] bg-[#FFFFFF] lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2">
              <span className="text-xs font-semibold text-[#141413]">
                {rightPaneLabel}
              </span>
              {activeTab === 'results' && (
                <button
                  type="button"
                  onClick={() => onTabChange('corpus-prep')}
                  className="text-[11px] font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  Open Corpus Prep
                </button>
              )}
            </div>

            {activeTab === 'results' && (
              <div className="h-[560px] overflow-y-auto divide-y divide-[#D1CBC0]">
                {!isTsParser && compilation.error ? (
                  <div className="p-6 text-xs text-[#991B1B]">
                    Fix the syntax or rule error in <span className="font-mono">grammar.js</span> to execute corpus tests.
                  </div>
                ) : corpusResults.length === 0 ? (
                  <div className="p-6 text-xs text-[#57534E]">
                    No corpus tests found. Switch to <span className="font-semibold text-[#141413]">Corpus (=== / ---)</span> to add test fixtures.
                  </div>
                ) : (
                  corpusResults.map((res, idx) => {
                    const isOpen = expandedCaseIdx === idx;
                    return (
                      <div key={`${res.name}-${idx}`} className="bg-[#FFFFFF]">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCaseIdx(isOpen ? -1 : idx)
                          }
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F4F2ED]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {res.passed ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-[#D9381E]" />
                            )}
                            <span className="truncate text-xs font-semibold text-[#141413]">
                              {res.name}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                            <span
                              className={
                                res.passed
                                  ? 'font-semibold text-[#16A34A]'
                                  : 'font-semibold text-[#D9381E]'
                              }
                            >
                              {res.skipped ? 'SKIP' : res.passed ? 'PASS' : 'FAIL'}
                            </span>
                            <span className="text-[#57534E]">·</span>
                            <span className="text-[#57534E]">
                              {res.durationMs.toFixed(2)}ms
                            </span>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="space-y-3 border-t border-[#E9E5DC] bg-[#F4F2ED] p-4">
                            <div>
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <label
                                  htmlFor={`grammar-fixture-${idx}`}
                                  className="text-[11px] font-semibold text-[#57534E]"
                                >
                                  Input Fixture
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingFixtureIdx(idx);
                                    fixtureFileInputRef.current?.click();
                                  }}
                                  className="flex items-center gap-1 border border-[#D1CBC0] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
                                >
                                  <Upload className="h-3 w-3" />
                                  <span>Load .cssub</span>
                                </button>
                              </div>
                              <textarea
                                id={`grammar-fixture-${idx}`}
                                value={rawInputs[idx] ?? ''}
                                onChange={(e) =>
                                  onChangeCorpusTxt(
                                    updateCorpusCaseInput(
                                      corpusTxt,
                                      idx,
                                      e.target.value
                                    )
                                  )
                                }
                                spellCheck={false}
                                aria-label={`Input fixture for ${res.name}`}
                                className="h-28 min-h-[88px] w-full resize-y border border-[#D1CBC0] bg-[#FFFFFF] p-2.5 font-mono text-[11px] leading-relaxed text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                              />
                            </div>

                            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                              <div>
                                <div className="mb-1 text-[11px] font-semibold text-[#57534E]">
                                  Expected S-Expression
                                </div>
                                <pre className="max-h-56 overflow-auto border border-[#D1CBC0] bg-[#141413] p-2.5 font-mono text-[11px] leading-relaxed text-[#D1CBC0]">
                                  {res.expectedSexpr}
                                </pre>
                              </div>
                              <div>
                                <div className="mb-1 text-[11px] font-semibold text-[#57534E]">
                                  {isTsParser
                                    ? 'Actual TS Parser Output & Diagnostics'
                                    : 'Actual S-Expression Output'}
                                </div>
                                <pre
                                  className={`max-h-56 overflow-auto border p-2.5 font-mono text-[11px] leading-relaxed ${
                                    res.passed
                                      ? 'border-[#16A34A]/50 bg-[#141413] text-[#F4F2ED]'
                                      : 'border-[#D9381E] bg-[#141413] text-[#FCA5A5]'
                                  }`}
                                >
                                  {res.actualSexpr}
                                </pre>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'corpus' && (
              <textarea
                value={corpusTxt}
                onChange={(e) => onChangeCorpusTxt(e.target.value)}
                spellCheck={false}
                className="h-[560px] w-full flex-1 resize-none bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED] focus:outline-none"
                aria-label="Tree-sitter corpus test suite"
              />
            )}

            {activeTab === 'probe' && (
              <div className="flex h-[560px] flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#F4F2ED] px-4 py-2 text-xs">
                  <span className="font-medium text-[#141413]">
                    Live parse ({activeParserMeta.label}) of active{' '}
                    <span className="font-mono">.cssub</span> script
                  </span>
                  {studioProbeResult && (
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        studioProbeResult.ok
                          ? 'text-[#16A34A]'
                          : 'text-[#D9381E]'
                      }`}
                    >
                      {studioProbeResult.ok
                        ? studioProbeResult.error
                          ? `OK · ${studioProbeResult.error}`
                          : `OK · ${studioProbeResult.consumed}/${studioProbeResult.totalLength} chars`
                        : studioProbeResult.error}
                    </span>
                  )}
                </div>
                <pre className="flex-1 overflow-auto bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED]">
                  {studioProbeResult?.sexpr ||
                    compilation.error ||
                    'No parse tree output.'}
                </pre>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
