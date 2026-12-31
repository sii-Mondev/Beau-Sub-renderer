import type { CorpusTestResult } from './treeSitterDsl';

export type CorpusTestGroupId =
  | 'metadata'
  | 'text-karaoke'
  | 'svg-layers'
  | 'styles-keyframes'
  | 'errors';

export interface CorpusTestGroupMeta {
  id: CorpusTestGroupId;
  order: number;
  title: string;
  shortTitle: string;
  focus: string;
}

export interface GroupedCorpusItem {
  index: number;
  result: CorpusTestResult;
}

export const CORPUS_TEST_GROUPS: readonly CorpusTestGroupMeta[] = [
  {
    id: 'metadata',
    order: 1,
    title: 'Document Metadata & Comments',
    shortTitle: 'Metadata',
    focus: 'Doctype headers, self-closing meta tags, and leading block comments.',
  },
  {
    id: 'text-karaoke',
    order: 2,
    title: 'Timed Text, Karaoke & Format',
    shortTitle: 'Text / Karaoke',
    focus: 'Span attributes, timestamps, syllables, ruby, per-word formats, multiline cues, and fuzzy typo handling.',
  },
  {
    id: 'svg-layers',
    order: 3,
    title: 'SVG Cues & Layer Depth',
    shortTitle: 'SVG / Layers',
    focus: 'Timed <svg> cues, arrow timestamp ranges, layer depth, and negative z-index aliases.',
  },
  {
    id: 'styles-keyframes',
    order: 4,
    title: 'CSS Styles, Fonts & Keyframes',
    shortTitle: 'Styles / KF',
    focus: 'SVG path rules, 3D transforms, @font-face declarations, comma selectors, and multi-track @keyframes.',
  },
  {
    id: 'errors',
    order: 5,
    title: 'Malformed Syntax (:error)',
    shortTitle: 'Errors',
    focus: 'Negative regression tests ensuring invalid tags, zero format indices, bad times, and unclosed blocks fail.',
  },
];

export function classifyCorpusTestCase(
  result: CorpusTestResult,
  rawInput: string
): CorpusTestGroupId {
  if (result.expectError) return 'errors';
  const hay = `${result.name}\n${rawInput}`.toLowerCase();

  if (/\b(doctype|meta|comment)\b/.test(hay) && !/<(span|svg|styles)\b/.test(hay)) {
    return 'metadata';
  }
  if (/<svg\b/.test(hay) && !/<styles\b/.test(hay)) {
    return 'svg-layers';
  }
  if (/<styles\b|@font-face|@keyframes/.test(hay) && !/<span\b/.test(hay)) {
    return 'styles-keyframes';
  }
  if (/<span\b|\b(karaoke|ruby|syllable|format|caption|multiline|cue)\b/.test(hay)) {
    return 'text-karaoke';
  }
  if (/svg|layer|z-index/.test(hay)) {
    return 'svg-layers';
  }
  if (/css|style|font-face|keyframe/.test(hay)) {
    return 'styles-keyframes';
  }
  return 'text-karaoke';
}

export function groupCorpusTestResults(
  results: readonly CorpusTestResult[],
  rawInputs: readonly string[],
  overrides: Record<string, CorpusTestGroupId> = {}
): Map<CorpusTestGroupId, GroupedCorpusItem[]> {
  const map = new Map<CorpusTestGroupId, GroupedCorpusItem[]>();
  for (const g of CORPUS_TEST_GROUPS) {
    map.set(g.id, []);
  }
  results.forEach((result, index) => {
    const raw = rawInputs[index] ?? result.input ?? '';
    const override = overrides[result.name];
    const target =
      override && map.has(override)
        ? override
        : classifyCorpusTestCase(result, raw);
    map.get(target)?.push({ index, result });
  });
  return map;
}
