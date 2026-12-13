import React, { useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';

interface ShortcutEntry {
  keys: string[];
  action: string;
  scope: string;
}

const SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Space'], action: 'Play or pause timeline playback', scope: 'Web & SDL3' },
  { keys: ['←', '→'], action: 'Step playhead -100ms / +100ms', scope: 'Web & SDL3' },
  { keys: ['Shift', '← / →'], action: 'Jump playhead -1.0s / +1.0s', scope: 'Web & SDL3' },
  { keys: ['['], action: 'Snap active cue Start time to playhead', scope: 'Web & SDL3' },
  { keys: [']'], action: 'Snap active cue End time to playhead', scope: 'Web & SDL3' },
  { keys: ['Alt', '← / →'], action: 'Shift active cue timestamps -50ms / +50ms', scope: 'Web & SDL3' },
  { keys: ['Alt', '↑ / ↓'], action: 'Select previous or next dialog cue', scope: 'Web & SDL3' },
  { keys: ['Ctrl', 'Enter'], action: 'Insert new subtitle cue at playhead', scope: 'Web & SDL3' },
  { keys: ['Ctrl', 'D'], action: 'Duplicate selected dialog line', scope: 'Web & SDL3' },
  { keys: ['Ctrl', 'S'], action: 'Persist script to local storage / disk', scope: 'Web & SDL3' },
  { keys: ['B'], action: 'Cycle procedural GLSL test pattern backdrop', scope: 'Web & SDL3' },
  { keys: ['L'], action: 'Toggle timeline loop mode', scope: 'Web & SDL3' },
  { keys: ['1', '2', '3'], action: 'Set playback speed (0.5x / 1.0x / 1.5x)', scope: 'Web & SDL3' },
  { keys: ['Esc'], action: 'Deselect active cue and restore overview', scope: 'Web & SDL3' },
];

export const HotkeysReferenceView: React.FC = () => {
  const [lastCombo, setLastCombo] = useState<string>('Press any shortcut key combination');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      const keyName = e.key === ' ' ? 'Space' : e.key;
      if (!['Control', 'Alt', 'Shift', 'Meta'].includes(keyName)) {
        parts.push(keyName);
      }
      if (parts.length > 0) setLastCombo(parts.join(' + '));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#18181B] bg-[#FFFFFF] px-5 py-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-[#141413]">
            Unified Studio & SDL3 Hotkeys
          </h1>
          <p className="text-sm text-[#57534E]">
            Identical keyboard bindings operate inside both the browser preview
            and the native Windows SDL3 SeekbarEditor loop.
          </p>
        </div>

        <div className="flex items-center gap-2 border border-[#D1CBC0] bg-[#F4F2ED] px-3 py-2">
          <Keyboard className="h-4 w-4 text-[#D9381E]" />
          <span className="font-mono text-xs font-medium text-[#141413]">
            {lastCombo}
          </span>
        </div>
      </div>

      <div className="border border-[#18181B] bg-[#FFFFFF]">
        <div className="grid grid-cols-12 border-b border-[#D1CBC0] bg-[#EAE6DF] px-4 py-2.5 text-xs font-semibold text-[#141413]">
          <div className="col-span-4 sm:col-span-3">Shortcut</div>
          <div className="col-span-5 sm:col-span-7">Action</div>
          <div className="col-span-3 sm:col-span-2 text-right">Target</div>
        </div>
        <div className="divide-y divide-[#E9E5DC]">
          {SHORTCUTS.map((item) => (
            <div
              key={item.action}
              className="grid grid-cols-12 items-center px-4 py-3 text-sm"
            >
              <div className="col-span-4 flex flex-wrap items-center gap-1.5 sm:col-span-3">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="border border-[#18181B] bg-[#F4F2ED] px-2 py-0.5 font-mono text-xs font-semibold text-[#141413]"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
              <div className="col-span-5 text-[#141413] sm:col-span-7">
                {item.action}
              </div>
              <div className="col-span-3 text-right font-mono text-xs text-[#57534E] sm:col-span-2">
                {item.scope}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
