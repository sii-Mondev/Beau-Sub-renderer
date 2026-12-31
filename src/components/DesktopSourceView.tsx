import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Search } from 'lucide-react';
import {
  downloadCppSourceZip,
  generateCppSourceFiles,
  type ExportModuleId,
} from '../export/cppProjectGenerator';

import type { ShaderUniformParams, VectorOverlayConfig } from '../types/subtitleModel';

interface DesktopSourceViewProps {
  csSubSource: string;
  glyphFragSrc: string;
  shaderParams: ShaderUniformParams;
  vectorOverlay: VectorOverlayConfig;
}

type ModuleFilterTab = 'all' | 'core' | 'libmpv' | 'vlc';

const MODULE_TABS: Array<{ id: ModuleFilterTab; label: string }> = [
  { id: 'all', label: 'All Modules' },
  { id: 'core', label: '1. Core GLSL' },
  { id: 'libmpv', label: '2. libmpv' },
  { id: 'vlc', label: '3. VLC 3.x' },
];

const MODULE_LABELS: Record<ExportModuleId, string> = {
  root: 'Root Workspace',
  core: 'Core GLSL Renderer',
  libmpv: 'libmpv C Adapter',
  vlc: 'VLC 3.x Plugin',
  shared: 'Shared Assets',
};

export const DesktopSourceView: React.FC<DesktopSourceViewProps> = ({
  csSubSource,
  glyphFragSrc,
  shaderParams,
  vectorOverlay,
}) => {
  const files = useMemo(
    () =>
      generateCppSourceFiles(
        csSubSource,
        glyphFragSrc,
        shaderParams,
        vectorOverlay
      ),
    [csSubSource, glyphFragSrc, shaderParams, vectorOverlay]
  );
  const [activeTab, setActiveTab] = useState<ModuleFilterTab>('all');
  const [selectedPath, setSelectedPath] = useState(files[0].path);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const tabCounts = useMemo(() => {
    const counts: Record<ModuleFilterTab, number> = {
      all: files.length,
      core: 0,
      libmpv: 0,
      vlc: 0,
    };
    for (const f of files) {
      if (f.module === 'core') counts.core += 1;
      else if (f.module === 'libmpv') counts.libmpv += 1;
      else if (f.module === 'vlc') counts.vlc += 1;
    }
    return counts;
  }, [files]);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (activeTab !== 'all' && f.module !== activeTab) {
        return false;
      }
      if (!q) return true;
      return (
        f.path.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.language.toLowerCase().includes(q)
      );
    });
  }, [files, activeTab, query]);

  const activeFile =
    filteredFiles.find((f) => f.path === selectedPath) ??
    filteredFiles[0] ??
    files[0];

  const handleSelectTab = (tab: ModuleFilterTab) => {
    setActiveTab(tab);
    const nextMatch = files.find((f) => tab === 'all' || f.module === tab);
    if (nextMatch) {
      setSelectedPath(nextMatch.path);
    }
  };

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleResetFilters = () => {
    setActiveTab('all');
    setQuery('');
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#18181B] bg-[#FFFFFF] px-5 py-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-[#141413]">
            Media Player C++20 Export SDK
          </h1>
          <p className="text-sm text-[#57534E] tabular-nums">
            Core GLSL Renderer (SDL3-free) · libmpv C Adapter · VLC 3.x Plugin ·{' '}
            {files.length} files + fonts in ZIP
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCppSourceZip(
              csSubSource,
              glyphFragSrc,
              shaderParams,
              vectorOverlay
            )
          }
          className="flex items-center gap-2 bg-[#D9381E] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#B82D16] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>Download csSub-MediaPlayer-Export.zip</span>
        </button>
      </div>

      {/* Module Segmented Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#18181B] bg-[#EAE6DF] px-3 py-2">
        <div
          role="tablist"
          aria-label="Filter export modules"
          className="flex flex-wrap items-center gap-1"
        >
          {MODULE_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isActive
                    ? 'bg-[#141413] text-[#F4F2ED]'
                    : 'bg-transparent text-[#57534E] hover:bg-[#DCD7CD] hover:text-[#141413]'
                }`}
              >
                {tab.label} ({tabCounts[tab.id]})
              </button>
            );
          })}
        </div>

        <div className="text-xs text-[#57534E] tabular-nums whitespace-nowrap shrink-0">
          Showing {filteredFiles.length} of {files.length} files
        </div>
      </div>

      {/* Split Explorer */}
      <div className="grid grid-cols-1 border border-[#18181B] bg-[#FFFFFF] lg:grid-cols-12">
        {/* Left File Index */}
        <div className="flex flex-col border-b border-[#D1CBC0] bg-[#F4F2ED] lg:col-span-4 lg:border-b-0 lg:border-r">
          <div className="border-b border-[#D1CBC0] p-3">
            <div className="flex items-center gap-2 border border-[#D1CBC0] bg-[#FFFFFF] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter C++ / CMake / GLSL files"
                aria-label="Filter export files"
                className="w-full bg-transparent text-xs text-[#141413] placeholder:text-[#57534E] focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[540px] flex-1 overflow-y-auto divide-y divide-[#E9E5DC]">
            {filteredFiles.length === 0 ? (
              <div className="flex flex-col items-start gap-3 px-4 py-6 text-xs text-[#57534E]">
                <p>No export files match your current module filter and search query.</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="border border-[#18181B] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EAE6DF] whitespace-nowrap shrink-0"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              filteredFiles.map((f) => {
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
                        {MODULE_LABELS[f.module]} · {f.summary}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Code Viewer */}
        <div className="flex flex-col lg:col-span-8">
          <div className="flex items-center justify-between gap-3 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-semibold text-[#141413]">
                {activeFile.path}
              </div>
              <div className="truncate text-xs text-[#57534E]">
                {MODULE_LABELS[activeFile.module]} · {activeFile.language} ·{' '}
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
