import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Loader2,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { formatFontByteSize } from '../engine/dynamicFontLoader';
import type { LoadedCustomFont } from '../types/subtitleModel';

interface FontManagerPopoverProps {
  fonts: LoadedCustomFont[];
  error: string | null;
  onLoadFontFiles: (files: File[]) => void;
  onRemoveFont: (normalizedKey: string) => void;
  onClearFonts: () => void;
  onCopyFontFamily: (family: string) => void;
  onDismissError: () => void;
}

export const FontManagerPopover: React.FC<FontManagerPopoverProps> = ({
  fonts,
  error,
  onLoadFontFiles,
  onRemoveFont,
  onClearFonts,
  onCopyFontFamily,
  onDismissError,
}) => {
  const [open, setOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onLoadFontFiles(Array.from(fileList));
  };

  const readyCount = fonts.filter((f) => f.status === 'ready').length;
  const isLoading = fonts.some((f) => f.status === 'loading');

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ttf,.otf,font/ttf,font/otf"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Load multiple custom TTF or OTF font files into document.fonts and WebGL2"
        className={`flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
          open
            ? 'border-[#141413] bg-[#141413] text-[#F4F2ED]'
            : 'border-[#141413] bg-[#F4F2ED] text-[#141413] hover:bg-[#141413] hover:text-[#F4F2ED]'
        }`}
      >
        {isLoading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Type className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{readyCount > 0 ? `Load Fonts (${readyCount})` : 'Load Fonts'}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Custom TTF and OTF font manager"
          className="absolute right-0 top-full z-40 mt-1.5 w-[332px] max-w-[calc(100vw-2rem)] border border-[#141413] bg-[#FFFFFF]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#EAE6DF] px-3 py-2">
            <div className="flex items-center gap-2">
              <Type className="h-3.5 w-3.5 text-[#141413]" aria-hidden="true" />
              <span className="font-display text-xs font-semibold text-[#141413]">
                Session Fonts (TTF / OTF)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {fonts.length >= 2 && (
                <button
                  type="button"
                  onClick={onClearFonts}
                  className="flex items-center gap-1 border border-[#D1CBC0] bg-[#F4F2ED] px-1.5 py-0.5 text-[10px] font-medium text-[#57534E] hover:border-[#D9381E] hover:text-[#D9381E]"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Clear All</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close font manager"
                className="p-0.5 text-[#57534E] hover:text-[#141413]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 p-3">
            {/* Multi-file Drop Zone */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget === e.target) setDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`flex w-full flex-col items-center justify-center gap-1 border border-dashed px-3 py-4 text-center transition-colors ${
                dragOver
                  ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'border-[#141413]/40 bg-[#F4F2ED] text-[#141413] hover:border-[#141413] hover:bg-[#EAE6DF]'
              }`}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-medium">
                Drop or select multiple .ttf / .otf files
              </span>
              <span className="font-mono text-[10px] text-[#57534E]">
                Registers into document.fonts &amp; WebGL2 atlas
              </span>
            </button>

            {/* Inline error banner */}
            {error && (
              <div className="flex items-start justify-between gap-2 border border-[#D9381E] bg-[#FEF2F2] px-2.5 py-2 text-[11px] text-[#991B1B]">
                <div className="flex items-start gap-1.5 min-w-0">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss font error"
                  className="shrink-0 text-[#991B1B] hover:text-[#7F1D1D]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Loaded Fonts List */}
            {fonts.length === 0 ? (
              <div className="border border-[#D1CBC0] bg-[#FAF9F6] px-3 py-3 text-center text-[11px] text-[#57534E]">
                No custom fonts loaded yet. Uploaded fonts stay in memory for this session only.
              </div>
            ) : (
              <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
                {fonts.map((font) => (
                  <li
                    key={font.normalizedKey}
                    className={`flex items-center justify-between gap-2 border px-2.5 py-2 ${
                      font.status === 'error'
                        ? 'border-[#D9381E]/60 bg-[#FEF2F2]'
                        : 'border-[#D1CBC0] bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="truncate font-mono text-xs font-semibold text-[#141413]"
                          title={font.family}
                        >
                          {font.family}
                        </span>
                        <span className="shrink-0 border border-[#D1CBC0] bg-[#FFFFFF] px-1 font-mono text-[9px] uppercase text-[#57534E]">
                          {font.format === 'opentype' ? 'OTF' : 'TTF'}
                        </span>
                      </div>

                      {font.status === 'ready' && (
                        <div
                          style={{ fontFamily: `"${font.family}", sans-serif` }}
                          className="mt-0.5 truncate text-xs text-[#141413]"
                        >
                          Aa Bb 123 · Sample
                        </div>
                      )}

                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#57534E]">
                        <span>{font.source === 'url' ? '@font-face' : 'Local'}</span>
                        {font.byteSize > 0 && (
                          <span>{formatFontByteSize(font.byteSize)}</span>
                        )}
                        {font.status === 'loading' && (
                          <span className="text-[#1D4ED8]">Loading…</span>
                        )}
                        {font.status === 'error' && (
                          <span className="truncate text-[#D9381E]" title={font.error}>
                            {font.error ?? 'Load error'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {font.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => onCopyFontFamily(font.family)}
                          title={`Copy font-family "${font.family}"`}
                          aria-label={`Copy font-family ${font.family}`}
                          className="border border-[#D1CBC0] bg-[#FFFFFF] p-1 text-[#57534E] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveFont(font.normalizedKey)}
                        title={`Remove ${font.family}`}
                        aria-label={`Remove ${font.family}`}
                        className="border border-[#D1CBC0] bg-[#FFFFFF] p-1 text-[#57534E] hover:border-[#D9381E] hover:text-[#D9381E]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-[10px] leading-snug text-[#57534E]">
              Reference uploaded fonts with{' '}
              <span className="font-mono text-[#141413]">font-family: Name;</span> or{' '}
              <span className="font-mono text-[#141413]">@font-face</span> rules in{' '}
              <span className="font-mono text-[#141413]">&lt;styles&gt;</span>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
