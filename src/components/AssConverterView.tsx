import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileText,
  Info,
  Loader2,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  convertAssToCsSub,
  DEFAULT_SAMPLE_ASS,
  extractAssFontNames,
  type AssConversionDiagnostic,
  type AssDiffRow,
} from '../converter/assToCsSub';
import {
  normalizeFontKey,
  resolveFontFamilies,
  type AssFontResolution,
} from '../converter/googleFontsLookup';

interface AssConverterViewProps {
  onApplyCsSubSource: (cssubSource: string, sourceFileName?: string) => void;
  onNotify: (message: string) => void;
}

type OutputViewMode = 'diff' | 'cssub';
type LogFilter = 'all' | 'warning' | 'info' | 'error';

export const AssConverterView: React.FC<AssConverterViewProps> = ({
  onApplyCsSubSource,
  onNotify,
}) => {
  const [assSource, setAssSource] = useState<string>(DEFAULT_SAMPLE_ASS);
  const [fileName, setFileName] = useState<string>('sample-demo.ass');
  const [outputMode, setOutputMode] = useState<OutputViewMode>('diff');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [isDragOver, setIsDragOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCheckingFonts, setIsCheckingFonts] = useState(false);
  const [fontResolutions, setFontResolutions] = useState<Map<string, AssFontResolution>>(
    () => new Map()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lookupTokenRef = useRef(0);

  const referencedFonts = useMemo(() => extractAssFontNames(assSource), [assSource]);
  const fontSignature = useMemo(
    () => referencedFonts.map(normalizeFontKey).join('|'),
    [referencedFonts]
  );

  useEffect(() => {
    const token = ++lookupTokenRef.current;
    if (referencedFonts.length === 0) {
      setIsCheckingFonts(false);
      return;
    }

    setIsCheckingFonts(true);
    const timer = window.setTimeout(() => {
      resolveFontFamilies(referencedFonts)
        .then((resolved) => {
          if (lookupTokenRef.current !== token) return;
          setFontResolutions(new Map(resolved));
        })
        .catch(() => {
          // Individual errors are handled inside resolveFontFamilies
        })
        .finally(() => {
          if (lookupTokenRef.current === token) {
            setIsCheckingFonts(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [fontSignature, referencedFonts]);

  const result = useMemo(
    () => convertAssToCsSub(assSource, { fontResolutions }),
    [assSource, fontResolutions]
  );

  const filteredDiagnostics = useMemo(() => {
    if (logFilter === 'all') return result.diagnostics;
    return result.diagnostics.filter((d) => d.severity === logFilter);
  }, [result.diagnostics, logFilter]);

  const handleLoadFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        setAssSource(text);
        setFileName(file.name);
        onNotify(`Loaded ${file.name}`);
      } catch {
        onNotify(`Failed to read ${file.name}`);
      }
    },
    [onNotify]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleLoadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleLoadFile(file);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.cssubSource);
      setCopied(true);
      onNotify('Copied converted .cssub to clipboard');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify('Clipboard copy failed');
    }
  };

  const handleDownload = () => {
    const base = fileName.replace(/\.(ass|ssa|txt)$/i, '') || 'converted';
    const outName = `${base}.cssub`;
    const blob = new Blob([result.cssubSource], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${outName}`);
  };

  const handleApply = () => {
    onApplyCsSubSource(result.cssubSource, fileName);
  };

  const visibleDiffRows = useMemo(
    () =>
      result.diffRows.filter(
        (r) => r.kind !== 'skipped' || r.hasWarning || r.cssubSnippet.length > 0
      ),
    [result.diffRows]
  );

  const renderSeverityIcon = (severity: AssConversionDiagnostic['severity']) => {
    if (severity === 'error') {
      return <XCircle className="h-3.5 w-3.5 shrink-0 text-[#D9381E]" />;
    }
    if (severity === 'warning') {
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />;
    }
    return <Info className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />;
  };

  const getDiffAccentClass = (row: AssDiffRow): string => {
    if (row.hasWarning) return 'border-l-2 border-l-[#D97706] bg-[#FFFBEB]/60';
    if (row.kind === 'drawing') return 'border-l-2 border-l-[#1D4ED8] bg-[#EFF6FF]/40';
    if (row.kind === 'karaoke') return 'border-l-2 border-l-[#D9381E] bg-[#FEF2F2]/35';
    if (row.kind === 'style') return 'border-l-2 border-l-[#141413] bg-[#F4F2ED]/60';
    if (row.kind === 'comment') return 'border-l-2 border-l-[#A8A29E] bg-[#F4F2ED]/40';
    return 'border-l-2 border-l-transparent';
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#18181B] bg-[#FFFFFF] px-5 py-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#141413]">
              ASS to csSub Converter
            </h1>
            {isCheckingFonts && (
              <span className="inline-flex items-center gap-1.5 border border-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Checking Google Fonts…
              </span>
            )}
          </div>
          <p className="text-xs text-[#57534E]">
            Converts <span className="font-mono">.ass</span> styles, layers,{' '}
            <span className="font-mono">\k/\kf/\ko</span> karaoke,{' '}
            <span className="font-mono">\pos/\move/\an/\fs/\c</span> overrides, and{' '}
            <span className="font-mono">\p1</span> vector drawings into editable{' '}
            <span className="font-mono">.cssub</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".ass,.ssa,.txt"
            className="hidden"
            onChange={handleFileInputChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 border border-[#18181B] bg-[#F4F2ED] px-3 py-2 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#EAE6DF] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Load .ass</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAssSource(DEFAULT_SAMPLE_ASS);
              setFileName('sample-demo.ass');
              onNotify('Loaded sample .ass script');
            }}
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F2ED] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" />
            <span>Load Sample ASS</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F2ED] whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#15803D]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? 'Copied' : 'Copy .cssub'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1.5 border border-[#18181B] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#F4F2ED] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .cssub</span>
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="flex items-center gap-1.5 bg-[#D9381E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>Apply to Studio</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 border border-[#18181B] bg-[#EAE6DF] sm:grid-cols-4 lg:grid-cols-7">
        {[
          ['Source Res', `${result.summary.playResX}×${result.summary.playResY}`],
          ['Styles', String(result.summary.styleCount)],
          ['Dialogue Cues', String(result.summary.dialogueCount)],
          ['SVG Drawings', String(result.summary.svgCueCount)],
          ['Syllables', String(result.summary.karaokeSyllableCount)],
          ['Google Fonts', String(result.summary.googleFontCount)],
          ['Warnings', String(result.summary.warningCount)],
        ].map(([label, value], idx) => (
          <div
            key={label}
            className={`px-3.5 py-2.5 ${idx > 0 ? 'border-l border-[#D1CBC0]' : ''}`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
              {label}
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                label === 'Warnings' && result.summary.warningCount > 0
                  ? 'text-[#D97706]'
                  : label === 'Google Fonts' && result.summary.googleFontCount > 0
                  ? 'text-[#1D4ED8]'
                  : 'text-[#141413]'
              }`}
            >
              {value}
            </div>
          </div>
        ))}
      </div>

      {/* Split Workspace: ASS Input vs Output/Diff */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Editable .ass Input */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`flex flex-col border bg-[#FFFFFF] lg:col-span-5 ${
            isDragOver ? 'border-2 border-[#1D4ED8] bg-[#EFF6FF]/30' : 'border-[#18181B]'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#F4F2ED] px-3.5 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
              <span className="truncate font-mono text-xs font-semibold text-[#141413]">
                {fileName}
              </span>
            </div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#57534E] whitespace-nowrap">
              {isDragOver ? 'Drop .ass file' : 'Editable Input'}
            </span>
          </div>
          <textarea
            value={assSource}
            onChange={(e) => setAssSource(e.target.value)}
            spellCheck={false}
            aria-label="ASS subtitle source input"
            placeholder="Paste .ass subtitle content here or drop an .ass file..."
            className="min-h-[420px] flex-1 resize-y bg-[#FFFFFF] p-3.5 font-mono text-[11.5px] leading-relaxed text-[#141413] focus:outline-none"
          />
        </div>

        {/* Right: Side-by-Side Diff or Generated .cssub */}
        <div className="flex flex-col border border-[#18181B] bg-[#FFFFFF] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#F4F2ED] px-3.5 py-1.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="Output mode">
              <button
                type="button"
                role="tab"
                aria-selected={outputMode === 'diff'}
                onClick={() => setOutputMode('diff')}
                className={`border-b-2 px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  outputMode === 'diff'
                    ? 'border-[#1D4ED8] text-[#141413]'
                    : 'border-transparent text-[#57534E] hover:text-[#141413]'
                }`}
              >
                Side-by-Side Diff
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputMode === 'cssub'}
                onClick={() => setOutputMode('cssub')}
                className={`border-b-2 px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  outputMode === 'cssub'
                    ? 'border-[#1D4ED8] text-[#141413]'
                    : 'border-transparent text-[#57534E] hover:text-[#141413]'
                }`}
              >
                Generated .cssub
              </button>
            </div>
            <span className="font-mono text-[11px] text-[#57534E]">
              {outputMode === 'diff'
                ? `${visibleDiffRows.length} mapped rows`
                : `${result.cssubSource.split('\n').length} lines`}
            </span>
          </div>

          {outputMode === 'cssub' ? (
            <textarea
              value={result.cssubSource}
              readOnly
              spellCheck={false}
              aria-label="Generated csSub output"
              className="min-h-[420px] flex-1 resize-y bg-[#141413] p-3.5 font-mono text-[11.5px] leading-relaxed text-[#F4F2ED] focus:outline-none"
            />
          ) : (
            <div className="max-h-[460px] flex-1 overflow-auto divide-y divide-[#EAE6DF]">
              <div className="sticky top-0 z-10 grid grid-cols-12 border-b border-[#D1CBC0] bg-[#EAE6DF] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                <div className="col-span-1">Ln</div>
                <div className="col-span-5">Source (.ass)</div>
                <div className="col-span-6 pl-3">Mapped Output (.cssub)</div>
              </div>
              {visibleDiffRows.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#57534E]">
                  No convertible ASS lines detected yet. Load a sample or paste a script on the left.
                </div>
              ) : (
                visibleDiffRows.map((row) => (
                  <div
                    key={`${row.lineNumber}-${row.kind}`}
                    className={`grid grid-cols-12 gap-2 px-3 py-2 text-[11px] ${getDiffAccentClass(row)}`}
                  >
                    <div className="col-span-1 font-mono text-[#57534E] tabular-nums">
                      {row.lineNumber}
                    </div>
                    <div className="col-span-5 min-w-0 space-y-1">
                      <pre className="whitespace-pre-wrap break-all font-mono text-[10.5px] leading-snug text-[#141413]">
                        {row.assText}
                      </pre>
                      {row.notes.length > 0 && (
                        <div className="space-y-0.5 pt-0.5">
                          {row.notes.map((note, nIdx) => (
                            <div
                              key={nIdx}
                              className={`text-[10px] leading-tight ${
                                row.hasWarning ? 'text-[#B45309] font-medium' : 'text-[#57534E]'
                              }`}
                            >
                              • {note}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="col-span-6 min-w-0 border-l border-[#D1CBC0] pl-3">
                      {row.cssubSnippet ? (
                        <pre className="whitespace-pre-wrap break-all font-mono text-[10.5px] leading-snug text-[#141413]">
                          {row.cssubSnippet}
                        </pre>
                      ) : (
                        <span className="font-mono text-[10px] text-[#78716C]">
                          (no emitted block)
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Panels: Font Resolution & Conversion Log */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Font Resolution Table */}
        <div className="border border-[#18181B] bg-[#FFFFFF] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#F4F2ED] px-3.5 py-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Font Resolution ({result.fonts.length})
            </h2>
            <span className="text-[10px] text-[#57534E]">
              Bundled → Google Fonts → DejaVuSans
            </span>
          </div>
          <div className="max-h-56 overflow-auto">
            {result.fonts.length === 0 ? (
              <div className="p-4 text-xs text-[#57534E]">No font references found.</div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-[#D1CBC0] bg-[#EAE6DF] text-[10px] uppercase tracking-wider text-[#57534E]">
                  <tr>
                    <th className="px-3 py-1.5 font-semibold">ASS Font</th>
                    <th className="px-3 py-1.5 font-semibold">Output</th>
                    <th className="px-3 py-1.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE6DF]">
                  {result.fonts.map((f) => (
                    <tr key={f.originalName} className="align-top">
                      <td className="px-3 py-2 font-mono text-[11px] text-[#141413]">
                        {f.originalName}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-[#141413]">
                        {f.resolvedName}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        {f.status === 'bundled' && (
                          <span className="font-semibold text-[#15803D]">Bundled</span>
                        )}
                        {f.status === 'google-font' && (
                          <span className="font-semibold text-[#1D4ED8]">Google Font</span>
                        )}
                        {f.status === 'pending' && (
                          <span className="text-[#57534E]">Checking…</span>
                        )}
                        {f.status === 'fallback' && (
                          <span className="font-semibold text-[#D97706]">Fallback</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Conversion Log */}
        <div className="border border-[#18181B] bg-[#FFFFFF] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] bg-[#F4F2ED] px-3.5 py-1.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Conversion Log ({result.diagnostics.length})
            </h2>
            <div className="flex items-center gap-1">
              {(['all', 'warning', 'error', 'info'] as LogFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLogFilter(f)}
                  className={`border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                    logFilter === f
                      ? 'border-[#18181B] bg-[#141413] text-[#F4F2ED]'
                      : 'border-[#D1CBC0] bg-[#FFFFFF] text-[#57534E] hover:text-[#141413]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-56 divide-y divide-[#EAE6DF] overflow-auto">
            {filteredDiagnostics.length === 0 ? (
              <div className="p-4 text-xs text-[#57534E]">
                No log entries match the selected filter.
              </div>
            ) : (
              filteredDiagnostics.map((diag, idx) => (
                <div
                  key={`${diag.line}-${diag.category}-${idx}`}
                  className="flex items-start gap-2.5 px-3.5 py-2 text-xs"
                >
                  {renderSeverityIcon(diag.severity)}
                  <span className="w-10 shrink-0 font-mono text-[11px] text-[#57534E] tabular-nums">
                    L{diag.line}
                  </span>
                  <span className="w-16 shrink-0 font-mono text-[10px] uppercase tracking-wider text-[#57534E]">
                    {diag.category}
                  </span>
                  <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-[#141413]">
                    {diag.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
