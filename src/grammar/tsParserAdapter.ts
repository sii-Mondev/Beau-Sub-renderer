import { parseCsSubSource as parseHardened } from '../parser/csSubParser-hardened';
import { parseCsSubSource as parseMain } from '../parser/csSubParser';
import type {
  CssSubDocument,
  GrammarParserEngine,
} from '../types/subtitleModel';
import {
  parseCorpusSuite,
  type CorpusTestResult,
  type GrammarParseResult,
} from './treeSitterDsl';

export interface GrammarParserOption {
  id: GrammarParserEngine;
  label: string;
  fileHint: string;
}

export const GRAMMAR_PARSER_OPTIONS: readonly GrammarParserOption[] = [
  {
    id: 'hardened',
    label: 'csSubParser-hardened.ts (Hardened)',
    fileHint: 'src/parser/csSubParser-hardened.ts',
  },
  {
    id: 'main',
    label: 'csSubParser.ts (Main)',
    fileHint: 'src/parser/csSubParser.ts',
  },
  {
    id: 'dsl',
    label: 'grammar.js (Tree-sitter DSL)',
    fileHint: 'grammar.js',
  },
];

function getTsParserFn(engine: 'hardened' | 'main') {
  return engine === 'hardened' ? parseHardened : parseMain;
}

function escapeAttr(value: string): string {
  return value.replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/**
 * Formats a parsed `CssSubDocument` as a concise indented S-expression so
 * Grammar Lab Results and Probe panes share a consistent inspection view.
 */
export function formatDocumentAsSexpr(doc: CssSubDocument): string {
  const lines: string[] = ['(cssub_document'];

  if (doc.cues.length > 0) {
    lines.push(`  (cues count=${doc.cues.length}`);
    for (const cue of doc.cues) {
      const attrs = [
        `id="${escapeAttr(cue.id)}"`,
        `start=${cue.startMs}`,
        `end=${cue.endMs}`,
        `selector="${escapeAttr(cue.selector)}"`,
      ];
      if (cue.writingMode) attrs.push(`writing_mode=${cue.writingMode}`);
      if (cue.syllables.length > 0) attrs.push(`syllables=${cue.syllables.length}`);
      const rubyCount = cue.syllables.filter((s) => Boolean(s.ruby)).length;
      if (rubyCount > 0) attrs.push(`ruby=${rubyCount}`);
      if (cue.wordFormats && cue.wordFormats.length > 0) {
        attrs.push(`formats=${cue.wordFormats.length}`);
      }
      lines.push(`    (span ${attrs.join(' ')})`);
    }
    lines.push('  )');
  }

  if (doc.svgCues.length > 0) {
    lines.push(`  (svg_cues count=${doc.svgCues.length}`);
    for (const svg of doc.svgCues) {
      const attrs = [
        `id="${escapeAttr(svg.id)}"`,
        `start=${svg.startMs}`,
        `end=${svg.endMs}`,
        `selector="${escapeAttr(svg.selector)}"`,
      ];
      if (svg.layer !== undefined) attrs.push(`layer=${svg.layer}`);
      lines.push(`    (svg ${attrs.join(' ')})`);
    }
    lines.push('  )');
  }

  const sceneCues = doc.sceneCues ?? [];
  if (sceneCues.length > 0) {
    lines.push(`  (scene_cues count=${sceneCues.length}`);
    for (const sc of sceneCues) {
      lines.push(
        `    (scene id="${escapeAttr(sc.id)}" start=${sc.startMs} end=${sc.endMs} selector="${escapeAttr(sc.selector)}")`
      );
    }
    lines.push('  )');
  }

  const styleKeys = Object.keys(doc.styles);
  lines.push(`  (styles count=${styleKeys.length}`);
  for (const key of styleKeys) {
    const r = doc.styles[key];
    const parts = [`selector="${escapeAttr(key)}"`];
    if (r.effect && r.effect !== 'wipe-glow') parts.push(`effect="${escapeAttr(r.effect)}"`);
    if (r.sceneEffect && r.sceneEffect !== 'none') {
      parts.push(`scene_effect="${escapeAttr(r.sceneEffect)}"`);
    }
    if (r.svgShape && r.svgShape !== 'none') {
      parts.push(`svg_shape="${escapeAttr(r.svgShape)}"`);
    }
    if (r.writingMode) parts.push(`writing_mode=${r.writingMode}`);
    lines.push(`    (rule ${parts.join(' ')})`);
  }
  lines.push('  )');

  const kfKeys = Object.keys(doc.keyframes ?? {});
  if (kfKeys.length > 0) {
    lines.push(`  (keyframes names="${kfKeys.map(escapeAttr).join(', ')}")`);
  }

  const fontFaces = doc.fontFaces ?? [];
  if (fontFaces.length > 0) {
    lines.push(`  (font_faces count=${fontFaces.length}`);
    for (const ff of fontFaces) {
      lines.push(
        `    (font_face family="${escapeAttr(ff.family)}" src="${escapeAttr(ff.srcUrl)}")`
      );
    }
    lines.push('  )');
  }

  if (doc.diagnostics.length === 0) {
    lines.push('  (diagnostics count=0)');
  } else {
    lines.push(`  (diagnostics count=${doc.diagnostics.length}`);
    for (const d of doc.diagnostics) {
      lines.push(
        `    (${d.severity} line=${d.line} "${escapeAttr(d.message)}")`
      );
    }
    lines.push('  )');
  }

  lines.push(')');
  return lines.join('\n');
}

export function parseWithTsParser(
  engine: 'hardened' | 'main',
  input: string
): GrammarParseResult {
  try {
    const doc = getTsParserFn(engine)(input);
    const errors = doc.diagnostics.filter((d) => d.severity === 'error');
    const warnings = doc.diagnostics.filter((d) => d.severity === 'warning');
    const firstIssue = errors[0] ?? warnings[0];
    const ok = errors.length === 0;
    return {
      ok,
      tree: null,
      sexpr: formatDocumentAsSexpr(doc),
      consumed: input.length,
      totalLength: input.length,
      error: ok
        ? warnings.length > 0
          ? `${warnings.length} warning(s) · Line ${firstIssue.line}: ${firstIssue.message}`
          : undefined
        : `${errors.length} error(s) · Line ${firstIssue.line}: ${firstIssue.message}`,
      errorLine: firstIssue?.line,
    };
  } catch (err) {
    return {
      ok: false,
      tree: null,
      sexpr: '',
      consumed: 0,
      totalLength: input.length,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runTsParserCorpusSuite(
  engine: 'hardened' | 'main',
  corpusSource: string
): CorpusTestResult[] {
  const parser = getTsParserFn(engine);
  const cases = parseCorpusSuite(corpusSource);

  return cases.map((tc) => {
    const t0 = performance.now();
    if (tc.skip) {
      return {
        name: tc.name,
        passed: true,
        skipped: true,
        input: tc.input,
        expectedSexpr: tc.expectedSexpr,
        actualSexpr: '(skipped)',
        expectError: tc.expectError,
        durationMs: 0,
      };
    }

    try {
      const doc = parser(tc.input);
      const dur = Math.max(0.01, performance.now() - t0);
      const errors = doc.diagnostics.filter((d) => d.severity === 'error');
      const warnings = doc.diagnostics.filter((d) => d.severity === 'warning');
      const hasIssue = errors.length > 0 || warnings.length > 0;
      const firstIssue = errors[0] ?? warnings[0];
      const actualSexpr = formatDocumentAsSexpr(doc);

      if (tc.expectError) {
        return {
          name: tc.name,
          passed: hasIssue,
          skipped: false,
          input: tc.input,
          expectedSexpr: '(error or warning diagnostic expected)',
          actualSexpr,
          parseError: hasIssue ? `${firstIssue.severity}: ${firstIssue.message}` : undefined,
          expectError: true,
          durationMs: dur,
        };
      }

      const passed = errors.length === 0;
      return {
        name: tc.name,
        passed,
        skipped: false,
        input: tc.input,
        expectedSexpr: tc.expectedSexpr,
        actualSexpr,
        parseError:
          errors.length > 0
            ? `Line ${errors[0].line}: ${errors[0].message}`
            : undefined,
        expectError: false,
        durationMs: dur,
      };
    } catch (err) {
      const dur = Math.max(0.01, performance.now() - t0);
      const msg = err instanceof Error ? err.message : String(err);
      return {
        name: tc.name,
        passed: tc.expectError,
        skipped: false,
        input: tc.input,
        expectedSexpr: tc.expectError
          ? '(error or warning diagnostic expected)'
          : tc.expectedSexpr,
        actualSexpr: `(EXCEPTION "${escapeAttr(msg)}")`,
        parseError: msg,
        expectError: tc.expectError,
        durationMs: dur,
      };
    }
  });
}
