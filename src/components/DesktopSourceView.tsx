import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Search } from 'lucide-react';
import {
  downloadCppSourceZip,
  generateCppSourceFiles,
} from '../export/cppProjectGenerator';

import type { ShaderUniformParams, VectorOverlayConfig } from '../types/subtitle';

interface DesktopSourceViewProps {
  cssSubSource: string;
  glyphFragSrc: string;
  shaderParams: ShaderUniformParams;
  vectorOverlay: VectorOverlayConfig;
}

export const DesktopSourceView: React.FC<DesktopSourceViewProps> = ({
  cssSubSource,
  glyphFragSrc,
  shaderParams,
  vectorOverlay,
}) => {
  const files = useMemo(
    () =>
      generateCppSourceFiles(
        cssSubSource,
        glyphFragSrc,
        shaderParams,
        vectorOverlay
      ),
    [cssSubSource, glyphFragSrc, shaderParams, vectorOverlay]
  );
  const [selectedPath, setSelectedPath] = useState(files[0].path);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.path.toLowerCase().includes(q) || f.summary.toLowerCase().includes(q)
    );
  }, [files, query]);

  const activeFile =
    files.find((f) => f.path === selectedPath) ?? filteredFiles[0] ?? files[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#18181B] bg-[#FFFFFF] px-5 py-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-[#141413]">
            Windows Desktop C++20 &amp; libcssub Source Bundle
          </h1>
          <p className="text-sm text-[#57534E]">
            SDL3 OpenGL ES 3.0 · FriBidi · HarfBuzz · FreeType · KissFFT · NanoSVG ·
            CMake libcssub C ABI + vcpkg ({files.length} files + fonts in ZIP)
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCppSourceZip(
              cssSubSource,
              glyphFragSrc,
              shaderParams,
              vectorOverlay
            )
          }
          className="flex items-center gap-2 bg-[#D9381E] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>Download csSub-SDL3-Windows.zip</span>
        </button>
      </div>

      {/* Split Explorer */}
      <div className="grid grid-cols-1 border border-[#18181B] bg-[#FFFFFF] lg:grid-cols-12">
        {/* Left File Index */}
        <div className="flex flex-col border-b border-[#D1CBC0] bg-[#F4F2ED] lg:col-span-4 lg:border-b-0 lg:border-r">
          <div className="border-b border-[#D1CBC0] p-3">
            <div className="flex items-center gap-2 border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-[#57534E]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter C++ / CMake / GLSL files"
                className="w-full bg-transparent text-xs text-[#141413] placeholder:text-[#57534E] focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[540px] flex-1 overflow-y-auto divide-y divide-[#E9E5DC]">
            {filteredFiles.map((f) => {
              const active = f.path === activeFile.path;
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedPath(f.path)}
                  className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors ${
                    active
                      ? 'bg-[#141413] text-[#F4F2ED]'
                      : 'bg-[#F4F2ED] text-[#141413] hover:bg-[#EAE6DF]'
                  }`}
                >
                  <FileCode2
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-[#D97706]' : 'text-[#57534E]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs font-medium">
                      {f.path}
                    </div>
                    <div
                      className={`mt-0.5 truncate text-[11px] ${
                        active ? 'text-[#D1CBC0]' : 'text-[#57534E]'
                      }`}
                    >
                      {f.summary}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Code Viewer */}
        <div className="flex flex-col lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-[#141413]">
                {activeFile.path}
              </div>
              <div className="truncate text-xs text-[#57534E]">
                {activeFile.summary}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 border border-[#D1CBC0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy File</span>
                </>
              )}
            </button>
          </div>

          <pre className="h-[540px] overflow-auto bg-[#141413] p-4 font-mono text-xs leading-relaxed text-[#F4F2ED]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
