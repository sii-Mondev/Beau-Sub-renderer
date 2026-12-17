import React, { useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';

interface ShortcutEntry {
  keys: string[];
  action: string;
}

const SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Space'], action: 'Play / pause playback' },
  { keys: ['←', '→'], action: 'Seek -100ms / +100ms' },
  { keys: ['Shift', '←/→'], action: 'Jump -1.0s / +1.0s' },
  { keys: ['[', ']'], action: 'Snap cue Start / End to playhead' },
  { keys: ['Alt', '←/→'], action: 'Nudge cue -50ms / +50ms' },
  { keys: ['Alt', '↑/↓'], action: 'Select previous / next cue' },
  { keys: ['Ctrl', 'Enter'], action: 'Insert new cue at playhead' },
  { keys: ['Ctrl', 'D'], action: 'Duplicate selected cue' },
  { keys: ['Ctrl', 'S'], action: 'Save script locally / disk' },
  { keys: ['B'], action: 'Cycle GLSL test backdrop' },
  { keys: ['T'], action: 'Toggle RenderTestBackdrop()' },
  { keys: ['M'], action: 'Toggle Test Beat audio input' },
  { keys: ['V'], action: 'Toggle SVG vector overlay' },
  { keys: ['L'], action: 'Toggle timeline loop' },
  { keys: ['1', '2', '3'], action: 'Playback speed 0.5x / 1x / 1.5x' },
  { keys: ['Esc'], action: 'Deselect cue and restore overview' },
];

export const HotkeyLegendPanel: React.FC = () => {
  const [lastCombo, setLastCombo] = useState<string>('Press any key');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      ) {
        return;
      }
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
    <section className="border border-[#18181B] bg-[#FFFFFF] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#D1CBC0] pb-2">
        <div className="flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-[#D9381E]" />
          <h2 className="font-display text-sm font-semibold text-[#141413]">
            Hotkey Legend (Web &amp; SDL3)
          </h2>
        </div>
        <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
          {lastCombo}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {SHORTCUTS.map((item) => (
          <div
            key={item.action}
            className="flex items-center justify-between gap-2 border-b border-[#E9E5DC] pb-1.5 text-xs"
          >
            <span className="truncate text-[#141413]">{item.action}</span>
            <div className="flex shrink-0 items-center gap-1">
              {item.keys.map((k) => (
                <kbd
                  key={k}
                  className="border border-[#18181B] bg-[#F4F2ED] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#141413] whitespace-nowrap"
                >
                  {k}
                </kbd>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
