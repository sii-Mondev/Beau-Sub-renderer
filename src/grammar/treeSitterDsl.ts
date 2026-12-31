export type RuleNode =
  | { kind: 'SYMBOL'; name: string }
  | { kind: 'SEQ'; members: RuleNode[] }
  | { kind: 'CHOICE'; members: RuleNode[] }
  | { kind: 'REPEAT'; content: RuleNode }
  | { kind: 'REPEAT1'; content: RuleNode }
  | { kind: 'OPTIONAL'; content: RuleNode }
  | { kind: 'FIELD'; name: string; content: RuleNode }
  | { kind: 'ALIAS'; content: RuleNode; value: string; named: boolean }
  | { kind: 'TOKEN'; content: RuleNode; immediate: boolean }
  | {
      kind: 'PREC';
      precedence: number | string;
      content: RuleNode;
      assoc?: 'left' | 'right' | 'dynamic';
    }
  | { kind: 'STRING'; value: string }
  | { kind: 'PATTERN'; source: string; flags: string }
  | { kind: 'BLANK' };

export interface CompiledGrammar {
  name: string;
  startRule: string;
  ruleNames: string[];
  rules: Record<string, RuleNode>;
  extras: RuleNode[];
}

export interface CstNode {
  type: string;
  named: boolean;
  field?: string;
  start: number;
  end: number;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
  children: CstNode[];
  isError?: boolean;
}

export interface GrammarParseResult {
  ok: boolean;
  tree: CstNode | null;
  sexpr: string;
  consumed: number;
  totalLength: number;
  error?: string;
  errorOffset?: number;
  errorLine?: number;
  errorCol?: number;
}

export interface CorpusTestCase {
  name: string;
  input: string;
  expectedSexpr: string;
  expectError: boolean;
  skip: boolean;
}

export interface CorpusTestResult {
  name: string;
  passed: boolean;
  skipped: boolean;
  input: string;
  expectedSexpr: string;
  actualSexpr: string;
  parseError?: string;
  expectError?: boolean;
  durationMs: number;
}

function toRuleNode(arg: unknown): RuleNode {
  if (typeof arg === 'string') {
    return { kind: 'STRING', value: arg };
  }
  if (arg instanceof RegExp) {
    return { kind: 'PATTERN', source: arg.source, flags: arg.flags };
  }
  if (arg && typeof arg === 'object' && 'kind' in arg) {
    return arg as RuleNode;
  }
  throw new Error(`Invalid grammar rule argument: ${String(arg)}`);
}

/**
 * Evaluates a Tree-sitter-style grammar.js string in an isolated DSL scope
 * supporting grammar, seq, choice, repeat, repeat1, optional, field, prec, token, alias, blank.
 */
export function compileGrammarJs(source: string): CompiledGrammar {
  let capturedSpec: Record<string, unknown> | null = null;

  const grammarFn = (spec: Record<string, unknown>) => {
    capturedSpec = spec;
    return spec;
  };

  const seq = (...args: unknown[]): RuleNode => ({
    kind: 'SEQ',
    members: args.map(toRuleNode),
  });

  const choice = (...args: unknown[]): RuleNode => ({
    kind: 'CHOICE',
    members: args.map(toRuleNode),
  });

  const repeat = (arg: unknown): RuleNode => ({
    kind: 'REPEAT',
    content: toRuleNode(arg),
  });

  const repeat1 = (arg: unknown): RuleNode => ({
    kind: 'REPEAT1',
    content: toRuleNode(arg),
  });

  const optional = (arg: unknown): RuleNode => ({
    kind: 'OPTIONAL',
    content: toRuleNode(arg),
  });

  const field = (name: string, arg: unknown): RuleNode => ({
    kind: 'FIELD',
    name,
    content: toRuleNode(arg),
  });

  const alias = (arg: unknown, target: unknown): RuleNode => {
    const t = toRuleNode(target);
    if (t.kind === 'SYMBOL') {
      return { kind: 'ALIAS', content: toRuleNode(arg), value: t.name, named: true };
    }
    if (t.kind === 'STRING') {
      return { kind: 'ALIAS', content: toRuleNode(arg), value: t.value, named: false };
    }
    throw new Error('alias() target must be $.rule_name or a string literal');
  };

  const tokenBase = (arg: unknown): RuleNode => ({
    kind: 'TOKEN',
    content: toRuleNode(arg),
    immediate: false,
  });
  const token = Object.assign(tokenBase, {
    immediate: (arg: unknown): RuleNode => ({
      kind: 'TOKEN',
      content: toRuleNode(arg),
      immediate: true,
    }),
  });

  const precBase = (precedence: number | string, arg: unknown): RuleNode => ({
    kind: 'PREC',
    precedence,
    content: toRuleNode(arg),
  });
  const prec = Object.assign(precBase, {
    left: (precedence: number | string, arg: unknown): RuleNode => ({
      kind: 'PREC',
      precedence,
      content: toRuleNode(arg),
      assoc: 'left',
    }),
    right: (precedence: number | string, arg: unknown): RuleNode => ({
      kind: 'PREC',
      precedence,
      content: toRuleNode(arg),
      assoc: 'right',
    }),
    dynamic: (precedence: number | string, arg: unknown): RuleNode => ({
      kind: 'PREC',
      precedence,
      content: toRuleNode(arg),
      assoc: 'dynamic',
    }),
  });

  const blank = (): RuleNode => ({ kind: 'BLANK' });

  // Strip ESM "export default" so standard JS snippets also evaluate seamlessly
  const normalized = source.replace(/\bexport\s+default\s+/g, 'module.exports = ');
  const mod: { exports: unknown } = { exports: undefined };

  const runner = new Function(
    'module',
    'exports',
    'grammar',
    'seq',
    'choice',
    'repeat',
    'repeat1',
    'optional',
    'prec',
    'token',
    'field',
    'alias',
    'blank',
    `"use strict";\n${normalized}`
  );

  runner(
    mod,
    mod.exports,
    grammarFn,
    seq,
    choice,
    repeat,
    repeat1,
    optional,
    prec,
    token,
    field,
    alias,
    blank
  );

  const spec = (mod.exports ?? capturedSpec) as Record<string, unknown> | null;
  if (!spec || typeof spec !== 'object' || !spec.rules || typeof spec.rules !== 'object') {
    throw new Error('grammar.js must evaluate to module.exports = grammar({ name, rules: { ... } })');
  }

  const ruleProxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'string') {
          return { kind: 'SYMBOL', name: prop } satisfies RuleNode;
        }
        return undefined;
      },
    }
  );

  const rawRules = spec.rules as Record<string, (sym: Record<string, RuleNode>) => unknown>;
  const ruleNames = Object.keys(rawRules);
  if (ruleNames.length === 0) {
    throw new Error('grammar({ rules }) must define at least one rule.');
  }

  const compiledRules: Record<string, RuleNode> = {};
  for (const rName of ruleNames) {
    const builder = rawRules[rName];
    if (typeof builder !== 'function') {
      throw new Error(`Rule "${rName}" must be a function ($ => ...)`);
    }
    compiledRules[rName] = toRuleNode(builder(ruleProxy));
  }

  let extras: RuleNode[] = [{ kind: 'PATTERN', source: '\\s+', flags: '' }];
  if (typeof spec.extras === 'function') {
    const rawExtras = (spec.extras as (sym: Record<string, RuleNode>) => unknown[])(ruleProxy);
    if (Array.isArray(rawExtras)) {
      extras = rawExtras.map(toRuleNode);
    }
  }

  return {
    name: typeof spec.name === 'string' && spec.name ? spec.name : 'custom_grammar',
    startRule: ruleNames[0],
    ruleNames,
    rules: compiledRules,
    extras,
  };
}

function buildStickyRegex(source: string, flags: string): RegExp {
  const cleanFlags = `${flags.includes('i') ? 'i' : ''}y`;
  try {
    return new RegExp(source, `${cleanFlags}u`);
  } catch {
    return new RegExp(source, cleanFlags);
  }
}

function offsetToRowCol(text: string, offset: number): { row: number; col: number } {
  let row = 0;
  let col = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      row++;
      col = 0;
    } else {
      col++;
    }
  }
  return { row, col };
}

interface MatchOutcome {
  ok: boolean;
  end: number;
  nodes: CstNode[];
  furthestFail: number;
  failHint?: string;
}

export function parseWithCompiledGrammar(
  grammar: CompiledGrammar,
  input: string
): GrammarParseResult {
  const regexCache = new Map<string, RegExp>();
  const getRegex = (source: string, flags: string): RegExp => {
    const key = `${flags}::${source}`;
    let re = regexCache.get(key);
    if (!re) {
      re = buildStickyRegex(source, flags);
      regexCache.set(key, re);
    }
    return re;
  };

  let steps = 0;
  const MAX_STEPS = 90_000;
  let globalFurthest = 0;
  let globalHint = '';
  const activeStack = new Set<string>();

  const recordFail = (pos: number, hint: string) => {
    if (pos >= globalFurthest) {
      globalFurthest = pos;
      globalHint = hint;
    }
  };

  const makeNode = (
    type: string,
    start: number,
    end: number,
    children: CstNode[],
    field?: string
  ): CstNode => {
    const s = offsetToRowCol(input, start);
    const e = offsetToRowCol(input, end);
    return {
      type,
      named: true,
      field,
      start,
      end,
      startRow: s.row,
      startCol: s.col,
      endRow: e.row,
      endCol: e.col,
      children,
    };
  };

  const matchRawPattern = (
    node: RuleNode,
    pos: number,
    inToken: boolean,
    extraNodes: CstNode[]
  ): MatchOutcome => {
    if (++steps > MAX_STEPS) {
      throw new Error('Parser step budget exceeded (check for left-recursive rules).');
    }

    let curPos = pos;
    if (!inToken && node.kind !== 'TOKEN') {
      curPos = skipExtras(curPos, extraNodes);
    } else if (node.kind === 'TOKEN' && !node.immediate && !inToken) {
      curPos = skipExtras(curPos, extraNodes);
    }

    switch (node.kind) {
      case 'BLANK':
        return { ok: true, end: curPos, nodes: [], furthestFail: curPos };

      case 'STRING': {
        if (input.startsWith(node.value, curPos)) {
          return {
            ok: true,
            end: curPos + node.value.length,
            nodes: [],
            furthestFail: curPos + node.value.length,
          };
        }
        recordFail(curPos, `Expected "${node.value}"`);
        return { ok: false, end: curPos, nodes: [], furthestFail: curPos };
      }

      case 'PATTERN': {
        const re = getRegex(node.source, node.flags);
        re.lastIndex = curPos;
        const m = re.exec(input);
        if (m) {
          return {
            ok: true,
            end: curPos + m[0].length,
            nodes: [],
            furthestFail: curPos + m[0].length,
          };
        }
        recordFail(curPos, `Expected /${node.source}/`);
        return { ok: false, end: curPos, nodes: [], furthestFail: curPos };
      }

      case 'SYMBOL': {
        const target = grammar.rules[node.name];
        if (!target) {
          throw new Error(`Undefined rule referenced: $.${node.name}`);
        }
        const stackKey = `${node.name}@${curPos}@${inToken ? 1 : 0}`;
        if (activeStack.has(stackKey)) {
          recordFail(curPos, `Left-recursive cycle in $.${node.name}`);
          return { ok: false, end: curPos, nodes: [], furthestFail: curPos };
        }
        activeStack.add(stackKey);
        try {
          const innerExtras: CstNode[] = [];
          const res = matchRawPattern(target, curPos, inToken, innerExtras);
          if (!res.ok) return res;
          if (node.name.startsWith('_')) {
            return {
              ok: true,
              end: res.end,
              nodes: [...innerExtras, ...res.nodes],
              furthestFail: res.furthestFail,
            };
          }
          const combinedChildren = [...innerExtras, ...res.nodes];
          // Normalize node bounds spanning inner children when extras skipped before match
          const actualStart = curPos;
          return {
            ok: true,
            end: res.end,
            nodes: [makeNode(node.name, actualStart, res.end, combinedChildren)],
            furthestFail: res.furthestFail,
          };
        } finally {
          activeStack.delete(stackKey);
        }
      }

      case 'FIELD': {
        const innerExtras: CstNode[] = [];
        const res = matchRawPattern(node.content, curPos, inToken, innerExtras);
        if (!res.ok) return res;
        const labeled = res.nodes.map((n, idx) =>
          idx === 0 ? { ...n, field: node.name } : n
        );
        return {
          ok: true,
          end: res.end,
          nodes: [...innerExtras, ...labeled],
          furthestFail: res.furthestFail,
        };
      }

      case 'ALIAS': {
        const innerExtras: CstNode[] = [];
        const res = matchRawPattern(node.content, curPos, inToken, innerExtras);
        if (!res.ok) return res;
        if (!node.named) {
          return {
            ok: true,
            end: res.end,
            nodes: innerExtras,
            furthestFail: res.furthestFail,
          };
        }
        return {
          ok: true,
          end: res.end,
          nodes: [
            ...innerExtras,
            makeNode(node.value, curPos, res.end, res.nodes),
          ],
          furthestFail: res.furthestFail,
        };
      }

      case 'TOKEN': {
        const res = matchRawPattern(node.content, curPos, true, extraNodes);
        if (!res.ok) return res;
        return {
          ok: true,
          end: res.end,
          nodes: [],
          furthestFail: res.furthestFail,
        };
      }

      case 'PREC':
        return matchRawPattern(node.content, curPos, inToken, extraNodes);

      case 'SEQ': {
        let seqPos = curPos;
        const collected: CstNode[] = [];
        let maxFail = curPos;
        for (let i = 0; i < node.members.length; i++) {
          const itemExtras: CstNode[] = [];
          const stepRes = matchRawPattern(
            node.members[i],
            seqPos,
            inToken,
            itemExtras
          );
          if (!stepRes.ok) {
            return {
              ok: false,
              end: seqPos,
              nodes: [],
              furthestFail: Math.max(maxFail, stepRes.furthestFail),
            };
          }
          collected.push(...itemExtras, ...stepRes.nodes);
          seqPos = stepRes.end;
          maxFail = Math.max(maxFail, stepRes.furthestFail);
        }
        return { ok: true, end: seqPos, nodes: collected, furthestFail: maxFail };
      }

      case 'CHOICE': {
        let maxFail = curPos;
        for (const alt of node.members) {
          const altExtras: CstNode[] = [];
          const altRes = matchRawPattern(alt, curPos, inToken, altExtras);
          maxFail = Math.max(maxFail, altRes.furthestFail);
          if (altRes.ok) {
            return {
              ok: true,
              end: altRes.end,
              nodes: [...altExtras, ...altRes.nodes],
              furthestFail: maxFail,
            };
          }
        }
        return { ok: false, end: curPos, nodes: [], furthestFail: maxFail };
      }

      case 'OPTIONAL': {
        const optExtras: CstNode[] = [];
        const res = matchRawPattern(node.content, curPos, inToken, optExtras);
        if (res.ok) {
          return {
            ok: true,
            end: res.end,
            nodes: [...optExtras, ...res.nodes],
            furthestFail: res.furthestFail,
          };
        }
        return { ok: true, end: curPos, nodes: [], furthestFail: curPos };
      }

      case 'REPEAT': {
        let repPos = curPos;
        const collected: CstNode[] = [];
        while (repPos <= input.length) {
          const iterExtras: CstNode[] = [];
          const iter = matchRawPattern(node.content, repPos, inToken, iterExtras);
          if (!iter.ok || iter.end === repPos) break;
          collected.push(...iterExtras, ...iter.nodes);
          repPos = iter.end;
        }
        return { ok: true, end: repPos, nodes: collected, furthestFail: repPos };
      }

      case 'REPEAT1': {
        const firstExtras: CstNode[] = [];
        const first = matchRawPattern(node.content, curPos, inToken, firstExtras);
        if (!first.ok) return first;
        let repPos = first.end;
        const collected: CstNode[] = [...firstExtras, ...first.nodes];
        if (first.end > curPos) {
          while (repPos <= input.length) {
            const iterExtras: CstNode[] = [];
            const iter = matchRawPattern(node.content, repPos, inToken, iterExtras);
            if (!iter.ok || iter.end === repPos) break;
            collected.push(...iterExtras, ...iter.nodes);
            repPos = iter.end;
          }
        }
        return { ok: true, end: repPos, nodes: collected, furthestFail: repPos };
      }
    }
  };

  function skipExtras(pos: number, outExtraNodes: CstNode[]): number {
    let cur = pos;
    let progressed = true;
    while (progressed && cur < input.length) {
      progressed = false;
      for (const extraRule of grammar.extras) {
        if (extraRule.kind === 'PATTERN') {
          const re = getRegex(extraRule.source, extraRule.flags);
          re.lastIndex = cur;
          const m = re.exec(input);
          if (m && m[0].length > 0) {
            cur += m[0].length;
            progressed = true;
            break;
          }
        } else if (extraRule.kind === 'SYMBOL') {
          const target = grammar.rules[extraRule.name];
          if (!target) continue;
          const stackKey = `EXTRA:${extraRule.name}@${cur}`;
          if (activeStack.has(stackKey)) continue;
          activeStack.add(stackKey);
          const subExtras: CstNode[] = [];
          const res = matchRawPattern(target, cur, true, subExtras);
          activeStack.delete(stackKey);
          if (res.ok && res.end > cur) {
            if (!extraRule.name.startsWith('_')) {
              outExtraNodes.push(
                makeNode(extraRule.name, cur, res.end, res.nodes)
              );
            }
            cur = res.end;
            progressed = true;
            break;
          }
        } else if (extraRule.kind === 'STRING' && extraRule.value.length > 0) {
          if (input.startsWith(extraRule.value, cur)) {
            cur += extraRule.value.length;
            progressed = true;
            break;
          }
        }
      }
    }
    return cur;
  }

  try {
    const topExtras: CstNode[] = [];
    const rootRule = grammar.rules[grammar.startRule];
    const startAfterLeading = skipExtras(0, topExtras);
    const rootMatch = matchRawPattern(rootRule, startAfterLeading, false, topExtras);
    const trailingNodes: CstNode[] = [];
    const endAfterTrailing = rootMatch.ok
      ? skipExtras(rootMatch.end, trailingNodes)
      : rootMatch.end;

    const rootChildren = [...topExtras, ...rootMatch.nodes, ...trailingNodes];
    const rootNode = makeNode(grammar.startRule, 0, endAfterTrailing, rootChildren);

    if (!rootMatch.ok || endAfterTrailing < input.length) {
      const failPos = rootMatch.ok ? endAfterTrailing : globalFurthest;
      const loc = offsetToRowCol(input, failPos);
      const near = input.slice(failPos, failPos + 28).replace(/\n/g, '\\n');
      const errMsg = `Syntax error at line ${loc.row + 1}, col ${loc.col + 1} near "${near}"${
        globalHint ? ` (${globalHint})` : ''
      }`;
      return {
        ok: false,
        tree: rootNode,
        sexpr: formatCstSexpr(rootNode),
        consumed: endAfterTrailing,
        totalLength: input.length,
        error: errMsg,
        errorOffset: failPos,
        errorLine: loc.row + 1,
        errorCol: loc.col + 1,
      };
    }

    return {
      ok: true,
      tree: rootNode,
      sexpr: formatCstSexpr(rootNode),
      consumed: endAfterTrailing,
      totalLength: input.length,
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

export function formatCstSexpr(node: CstNode, indent = 0): string {
  const pad = ' '.repeat(indent);
  const prefix = node.field ? `${node.field}: ` : '';
  if (node.children.length === 0) {
    return `${pad}${prefix}(${node.type})`;
  }
  const childLines = node.children.map((ch) => formatCstSexpr(ch, indent + 2));
  return `${pad}${prefix}(${node.type}\n${childLines.join('\n')})`;
}

export function normalizeSexpr(sexpr: string): string {
  return sexpr
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

interface LocatedCorpusCase extends CorpusTestCase {
  inputStartLine: number;
  inputEndLine: number;
  rawInput: string;
}

function locateCorpusCases(corpusSource: string): {
  lines: string[];
  cases: LocatedCorpusCase[];
} {
  const lines = corpusSource.replace(/\r\n/g, '\n').split('\n');
  const cases: LocatedCorpusCase[] = [];
  let i = 0;

  while (i < lines.length) {
    if (/^={3,}\s*$/.test(lines[i])) {
      i++;
      const nameLines: string[] = [];
      while (i < lines.length && !/^={3,}\s*$/.test(lines[i])) {
        nameLines.push(lines[i].trim());
        i++;
      }
      if (i < lines.length && /^={3,}\s*$/.test(lines[i])) i++;

      let expectError = false;
      let skip = false;
      const filteredName: string[] = [];
      for (const nl of nameLines) {
        if (nl === ':error') expectError = true;
        else if (nl === ':skip') skip = true;
        else if (nl) filteredName.push(nl);
      }

      const inputStartLine = i;
      const inputLines: string[] = [];
      while (i < lines.length && !/^-{3,}\s*$/.test(lines[i])) {
        inputLines.push(lines[i]);
        i++;
      }
      const inputEndLine = i;
      if (i < lines.length && /^-{3,}\s*$/.test(lines[i])) i++;

      const expectedLines: string[] = [];
      while (i < lines.length && !/^={3,}\s*$/.test(lines[i])) {
        expectedLines.push(lines[i]);
        i++;
      }

      const rawInput = inputLines.join('\n');
      cases.push({
        name: filteredName.join(' ') || `Test #${cases.length + 1}`,
        input: rawInput.trim(),
        rawInput,
        expectedSexpr: expectedLines.join('\n').trim(),
        expectError,
        skip,
        inputStartLine,
        inputEndLine,
      });
    } else {
      i++;
    }
  }

  return { lines, cases };
}

export function parseCorpusSuite(corpusSource: string): CorpusTestCase[] {
  return locateCorpusCases(corpusSource).cases.map(
    ({ name, input, expectedSexpr, expectError, skip }) => ({
      name,
      input,
      expectedSexpr,
      expectError,
      skip,
    })
  );
}

export function getCorpusCaseRawInput(
  corpusSource: string,
  caseIndex: number
): string {
  const { cases } = locateCorpusCases(corpusSource);
  return cases[caseIndex]?.rawInput ?? '';
}

export function updateCorpusCaseInput(
  corpusSource: string,
  caseIndex: number,
  nextInput: string
): string {
  const { lines, cases } = locateCorpusCases(corpusSource);
  const target = cases[caseIndex];
  if (!target) return corpusSource;

  const replacementLines = nextInput.replace(/\r\n/g, '\n').split('\n');
  const nextLines = [
    ...lines.slice(0, target.inputStartLine),
    ...replacementLines,
    ...lines.slice(target.inputEndLine),
  ];
  return nextLines.join('\n');
}

export function runCorpusSuite(
  grammar: CompiledGrammar,
  corpusSource: string
): CorpusTestResult[] {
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

    const res = parseWithCompiledGrammar(grammar, tc.input);
    const dur = Math.max(0.01, performance.now() - t0);

    if (tc.expectError) {
      return {
        name: tc.name,
        passed: !res.ok,
        skipped: false,
        input: tc.input,
        expectedSexpr: '(ERROR expected)',
        actualSexpr: res.ok ? res.sexpr : res.error || '(ERROR)',
        parseError: res.error,
        expectError: true,
        durationMs: dur,
      };
    }

    const normExpected = normalizeSexpr(tc.expectedSexpr);
    const normActual = normalizeSexpr(res.sexpr);
    const passed = res.ok && normExpected === normActual;

    return {
      name: tc.name,
      passed,
      skipped: false,
      input: tc.input,
      expectedSexpr: tc.expectedSexpr,
      actualSexpr: res.ok ? res.sexpr : `${res.error ?? 'Parse failed'}\n\nPartial tree:\n${res.sexpr}`,
      parseError: res.error,
      expectError: false,
      durationMs: dur,
    };
  });
}
