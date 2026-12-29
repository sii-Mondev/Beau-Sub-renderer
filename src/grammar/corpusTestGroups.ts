import type { CorpusTestResult } from './treeSitterDsl';

export type CorpusTestGroupId =
  | 'tag-property'
  | 'combination-nesting'
  | 'malformed-input'
  | 'text-edge-cases'
  | 'timing-effects';

export interface CorpusTestGroupMeta {
  id: CorpusTestGroupId;
  order: number;
  title: string;
  shortTitle: string;
  focus: string;
}

export const CORPUS_TEST_GROUPS: readonly CorpusTestGroupMeta[] = [
  {
    id: 'tag-property',
    order: 1,
    title: 'Each Tag & Property',
    shortTitle: 'Tags & Props',
    focus: 'Individual tags, attributes, style properties, @font-face, @keyframes, and shapes',
  },
  {
    id: 'combination-nesting',
    order: 2,
    title: 'Combination & Nesting',
    shortTitle: 'Combo & Nesting',
    focus: 'Combined rules and nesting: color, outline, shadow, and animation together',
  },
  {
    id: 'malformed-input',
    order: 3,
    title: 'Malformed Input',
    shortTitle: 'Malformed',
    focus: 'Unclosed tags, typos, forgiving doctypes, broken syntax, and error recovery',
  },
  {
    id: 'text-edge-cases',
    order: 4,
    title: 'Text Edge Cases',
    shortTitle: 'Text Edges',
    focus: 'Line breaks, emoji, RTL, CJK, vertical writing / ruby, very long lines, < and &',
  },
  {
    id: 'timing-effects',
    order: 5,
    title: 'Timing & Effects',
    shortTitle: 'Timing & FX',
    focus: 'Overlapping cues, zero duration, arrow timestamps, seeking and pause mid-animation',
  },
];

export interface GroupedCorpusItem {
  index: number;
  result: CorpusTestResult;
  groupId: CorpusTestGroupId;
  isOverridden: boolean;
}

/**
 * Deterministically assigns an existing corpus test item to one of the 5
 * preparation groups without creating any new test fixtures.
 */
export function classifyCorpusTestItem(
  name: string,
  input: string,
  expectError: boolean
): CorpusTestGroupId {
  const title = name.toLowerCase();
  const sample = input.toLowerCase();

  // 3. Malformed Input
  if (
    expectError ||
    /unclosed|malformed|invalid|broken|error|typo|fuzzy|forgiving|corrupt|missing/.test(title)
  ) {
    return 'malformed-input';
  }

  // 2. Combination & Nesting (color, outline, animation, full showcase)
  if (
    /showcase|all ts parser rules|unified|multi-tag|combination|combining|nested|nesting|comma-separated/.test(
      title
    )
  ) {
    return 'combination-nesting';
  }

  // 4. Text Edge Cases (line breaks, emoji, RTL, CJK, vertical/ruby, long lines, < and &)
  if (
    /vertical|furigana|ruby|cjk|rtl|bidi|emoji|line break|long line|escape|entity|angle bracket|ampersand|&lt;|&amp;/.test(
      title
    ) ||
    /[\u3040-\u30ff\u4e00-\u9faf\u0590-\u08ff]/.test(sample)
  ) {
    return 'text-edge-cases';
  }

  // 5. Timing & Effects (overlapping cues, zero duration, arrow ranges, seeking/pause mid-animation)
  if (
    /timestamp|timing|overlap|zero duration|seeking|seek|pause|mid-animation|arrow/.test(
      title
    )
  ) {
    return 'timing-effects';
  }

  // 1. Each Tag & Property (default bucket for individual tag/property fixtures)
  return 'tag-property';
}

export function groupCorpusTestResults(
  results: CorpusTestResult[],
  rawInputs: string[],
  overrides: Record<string, CorpusTestGroupId> = {}
): Map<CorpusTestGroupId, GroupedCorpusItem[]> {
  const map = new Map<CorpusTestGroupId, GroupedCorpusItem[]>();
  for (const g of CORPUS_TEST_GROUPS) {
    map.set(g.id, []);
  }

  results.forEach((result, index) => {
    const override = overrides[result.name];
    const groupId =
      override ??
      classifyCorpusTestItem(
        result.name,
        rawInputs[index] ?? '',
        Boolean(result.expectError)
      );
    const bucket = map.get(groupId) ?? [];
    bucket.push({
      index,
      result,
      groupId,
      isOverridden: Boolean(override),
    });
    map.set(groupId, bucket);
  });

  return map;
}
