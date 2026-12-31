import type {
  AnimationPlayState,
  CueAnimationRef,
  KeyframeStop,
} from '../types/subtitleModel';

export interface AssCueInput {
  id: string;        // Unique ID per cue (e.g., "cue-12") to scope @keyframes
  startTime: string; // "H:MM:SS.cs" e.g. "0:00:10.00"
  endTime: string;   // "H:MM:SS.cs" e.g. "0:00:14.00"
  rawText: string;   // e.g. "{\\move(100,200,500,200,500,2500)\\fad(300,300)\\blur1\\t(1000,2000,\\blur5)}Hello"
  playResX?: number; // Coordinate base width (default 1920)
  playResY?: number; // Coordinate base height (default 1080)
  playbackTimeMs?: number; // Optional video/timeline clock for animation-delay sync
  isPlaying?: boolean;     // Optional play state for animation-play-state sync
}

export interface AnimationSyncState {
  animationDelayMs: number;
  animationDelayCss: string;
  animationPlayState: AnimationPlayState;
}

export interface CompiledCueCss {
  cueId: string;
  durationMs: number;
  cleanText: string;
  animationCss: string; // e.g. "assMove_cue12 4000ms linear forwards, ..."
  keyframesCss: string; // All generated @keyframes blocks combined
  staticCss: Record<string, string>; // Fallback styles when no animation exists
  animationDelayMs?: number;
  animationDelayCss?: string;
  animationPlayState?: AnimationPlayState;
  animations: CueAnimationRef[];
  keyframes: Record<string, KeyframeStop[]>;
  staticPos?: { x: number; y: number };
  staticBlurPx?: number;
  hasMove: boolean;
  hasFade: boolean;
  hasBlur: boolean;
  hasBlurTransition: boolean;
  notes: string[];
  warnings: string[];
}

interface NormalizedSegment {
  p1: number;
  p2: number;
  startVal: number;
  endVal: number;
}

const roundPct = (v: number) => Number(v.toFixed(4));
const roundNum = (v: number) => Number(v.toFixed(3));
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export function assTimeToMs(time: string): number {
  const match = time.trim().match(/^(\d+):(\d{2}):(\d{2})\.(\d{2,3})$/);
  if (!match) throw new Error(`Invalid ASS timestamp: ${time}`);
  const [, h, m, s, frac] = match;
  const subMs = frac.length === 2 ? Number(frac) * 10 : Number(frac.slice(0, 3));
  return (
    Number(h) * 3_600_000 +
    Number(m) * 60_000 +
    Number(s) * 1_000 +
    subMs
  );
}

/**
 * Computes negative animation-delay and animation-play-state so CSS keyframe
 * animations stay locked to the exact video player timestamp when paused or scrubbed.
 */
export function computeAnimationSyncState(
  cueStartMs: number,
  cueDurationMs: number,
  currentTimeMs: number,
  isPlaying: boolean
): AnimationSyncState {
  const safeDur = Math.max(1, Number.isFinite(cueDurationMs) ? cueDurationMs : 1);
  const elapsed = Number.isFinite(currentTimeMs) && Number.isFinite(cueStartMs)
    ? clamp(currentTimeMs - cueStartMs, 0, safeDur)
    : 0;
  const roundedElapsed = Math.round(elapsed);
  const delayMs = roundedElapsed === 0 ? 0 : -roundedElapsed;
  return {
    animationDelayMs: delayMs,
    animationDelayCss: `${delayMs}ms`,
    animationPlayState: isPlaying ? 'running' : 'paused',
  };
}

function normalizeInterval(
  t1: number,
  t2: number,
  v1: number,
  v2: number,
  durationMs: number
): NormalizedSegment {
  const safeDur = Math.max(1, durationMs);
  const span = t2 - t1;

  if (span <= 0) {
    const p = roundPct((clamp(t1, 0, safeDur) / safeDur) * 100);
    const val = t1 <= 0 ? v2 : v1;
    return { p1: p, p2: p, startVal: val, endVal: val };
  }

  const cT1 = clamp(t1, 0, safeDur);
  const cT2 = clamp(t2, cT1, safeDur);

  return {
    p1: roundPct((cT1 / safeDur) * 100),
    p2: roundPct((cT2 / safeDur) * 100),
    startVal: v1 + (v2 - v1) * ((cT1 - t1) / span),
    endVal: v1 + (v2 - v1) * ((cT2 - t1) / span),
  };
}

function formatStopPctLabel(p: number): string {
  return `${roundPct(p)}%`;
}

export function compileAssCueToCss(cue: AssCueInput): CompiledCueCss {
  const startMs = assTimeToMs(cue.startTime);
  const endMs = assTimeToMs(cue.endTime);
  const durationMs = Math.max(1, endMs - startMs);
  const safeId = cue.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const playResX = Math.max(1, cue.playResX ?? 1920);
  const playResY = Math.max(1, cue.playResY ?? 1080);

  const keyframesBlocks: string[] = [];
  const animationStrings: string[] = [];
  const animations: CueAnimationRef[] = [];
  const keyframes: Record<string, KeyframeStop[]> = {};
  const staticCss: Record<string, string> = {};
  const notes: string[] = [];
  const warnings: string[] = [];

  // Extract all {...} override blocks and strip them for clean text
  const tagBlocks = [...cue.rawText.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]).join('');
  const cleanText = cue.rawText.replace(/\{[^}]*\}/g, '');

  let hasMove = false;
  let hasFade = false;
  let hasBlur = false;
  let hasBlurTransition = false;
  let staticPos: { x: number; y: number } | undefined;
  let staticBlurPx: number | undefined;

  // 1. \move(x1, y1, x2, y2 [, t1, t2]) or \pos(x, y) -> normalized left/top %
  const moveMatch = tagBlocks.match(
    /\\move\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?))?\s*\)/
  );
  const posMatch = tagBlocks.match(
    /\\pos\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/
  );

  if (moveMatch) {
    hasMove = true;
    const x1 = Number(moveMatch[1]);
    const y1 = Number(moveMatch[2]);
    const x2 = Number(moveMatch[3]);
    const y2 = Number(moveMatch[4]);
    let t1 = moveMatch[5] !== undefined ? Number(moveMatch[5]) : 0;
    let t2 = moveMatch[6] !== undefined ? Number(moveMatch[6]) : durationMs;

    if (moveMatch[5] !== undefined && moveMatch[6] !== undefined) {
      if (t2 < t1) {
        warnings.push(
          `Inverted \\move timing (${t1}ms > ${t2}ms) swapped to preserve motion order.`
        );
        [t1, t2] = [t2, t1];
      }
      if (t1 < 0 || t2 > durationMs) {
        warnings.push(
          `Out-of-range \\move timing (${t1}ms–${t2}ms vs ${durationMs}ms cue) clamped to [0%, 100%].`
        );
      }
    }

    const segX = normalizeInterval(t1, t2, x1, x2, durationMs);
    const segY = normalizeInterval(t1, t2, y1, y2, durationMs);

    const startXNorm = clamp(segX.startVal / playResX, -1.0, 2.0);
    const startYNorm = clamp(segY.startVal / playResY, -1.0, 2.0);
    const endXNorm = clamp(segX.endVal / playResX, -1.0, 2.0);
    const endYNorm = clamp(segY.endVal / playResY, -1.0, 2.0);

    const startXPct = roundPct(startXNorm * 100);
    const startYPct = roundPct(startYNorm * 100);
    const endXPct = roundPct(endXNorm * 100);
    const endYPct = roundPct(endYNorm * 100);

    staticPos = { x: startXNorm, y: startYNorm };

    const name = `assMove_${safeId}`;
    const hasExplicitTimes = moveMatch[5] !== undefined && moveMatch[6] !== undefined;
    const stop1Sel = hasExplicitTimes
      ? `${formatStopPctLabel(segX.p1)}`
      : `0%`;
    const stop2Sel = hasExplicitTimes
      ? `${formatStopPctLabel(segX.p2)}`
      : `100%`;

    keyframesBlocks.push(
      [
        `@keyframes ${name} {`,
        `  ${hasExplicitTimes && segX.p1 > 0 ? `0%, ${stop1Sel}` : stop1Sel} { left: ${startXPct}%; top: ${startYPct}%; }`,
        `  ${hasExplicitTimes && segX.p2 < 100 ? `${stop2Sel}, 100%` : stop2Sel} { left: ${endXPct}%; top: ${endYPct}%; }`,
        `}`,
      ].join('\n')
    );

    const stops: KeyframeStop[] = [
      { offsetPct: segX.p1, x: startXNorm, y: startYNorm },
      { offsetPct: segX.p2, x: endXNorm, y: endYNorm },
    ];
    if (hasExplicitTimes && segX.p1 > 0) {
      stops.unshift({ offsetPct: 0, x: startXNorm, y: startYNorm });
    }
    if (hasExplicitTimes && segX.p2 < 100) {
      stops.push({ offsetPct: 100, x: endXNorm, y: endYNorm });
    }
    keyframes[name] = stops;

    animations.push({
      name,
      durationMs,
      timingFunction: 'linear',
      fillMode: 'both',
    });
    animationStrings.push(`${name} ${durationMs}ms linear both`);
    notes.push(`Mapped \\move to @keyframes ${name} (${segX.p1}% -> ${segX.p2}%)`);
  } else if (posMatch) {
    const xNorm = clamp(Number(posMatch[1]) / playResX, -1.0, 2.0);
    const yNorm = clamp(Number(posMatch[2]) / playResY, -1.0, 2.0);
    staticPos = { x: xNorm, y: yNorm };
    staticCss.left = `${roundPct(xNorm * 100)}%`;
    staticCss.top = `${roundPct(yNorm * 100)}%`;
  }

  // 2. \fad(fadeInMs, fadeOutMs)
  const fadMatch = tagBlocks.match(
    /\\fad\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)/
  );
  if (fadMatch) {
    hasFade = true;
    const fadeIn = Number(fadMatch[1]);
    const fadeOut = Number(fadMatch[2]);
    const name = `assFade_${safeId}`;

    // Handle overlap if fadeIn + fadeOut > durationMs
    if (fadeIn + fadeOut > durationMs && fadeIn + fadeOut > 0) {
      const peakTime = (fadeIn / (fadeIn + fadeOut)) * durationMs;
      const peakPct = roundPct((peakTime / durationMs) * 100);
      const peakOpacity = fadeIn > 0 ? roundNum(peakTime / fadeIn) : 1;

      keyframesBlocks.push(
        [
          `@keyframes ${name} {`,
          `  0% { opacity: 0; }`,
          `  ${peakPct}% { opacity: ${peakOpacity}; }`,
          `  100% { opacity: 0; }`,
          `}`,
        ].join('\n')
      );
      keyframes[name] = [
        { offsetPct: 0, opacity: 0 },
        { offsetPct: peakPct, opacity: peakOpacity },
        { offsetPct: 100, opacity: 0 },
      ];
      notes.push(`Mapped overlapping \\fad(${fadeIn},${fadeOut}) -> peak ${peakOpacity} at ${peakPct}%`);
    } else {
      const pIn = roundPct((clamp(fadeIn, 0, durationMs) / durationMs) * 100);
      const pOut = roundPct((clamp(durationMs - fadeOut, 0, durationMs) / durationMs) * 100);

      keyframesBlocks.push(
        [
          `@keyframes ${name} {`,
          `  0% { opacity: 0; }`,
          `  ${pIn}%, ${pOut}% { opacity: 1; }`,
          `  100% { opacity: 0; }`,
          `}`,
        ].join('\n')
      );
      const stopsMap = new Map<number, KeyframeStop>();
      stopsMap.set(0, { offsetPct: 0, opacity: fadeIn === 0 ? 1 : 0 });
      stopsMap.set(pIn, { offsetPct: pIn, opacity: 1 });
      stopsMap.set(pOut, { offsetPct: pOut, opacity: 1 });
      stopsMap.set(100, { offsetPct: 100, opacity: fadeOut === 0 ? 1 : 0 });
      keyframes[name] = Array.from(stopsMap.values()).sort(
        (a, b) => a.offsetPct - b.offsetPct
      );
      notes.push(`Mapped \\fad(${fadeIn},${fadeOut}) to @keyframes ${name} (${pIn}%–${pOut}%)`);
    }

    animations.push({
      name,
      durationMs,
      timingFunction: 'linear',
      fillMode: 'both',
    });
    animationStrings.push(`${name} ${durationMs}ms linear both`);
  }

  // 3. \blur<N> and \t([t1, t2,] \blur<N>)
  // Match base \blur outside \t(...) first
  const withoutTBlocks = tagBlocks.replace(/\\t\([^)]*\)/g, '');
  const baseBlurMatch = withoutTBlocks.match(/\\blur(\d+(?:\.\d+)?)/);
  const baseBlur = baseBlurMatch ? Number(baseBlurMatch[1]) : 0;
  if (baseBlurMatch) {
    hasBlur = true;
  }

  const tBlurMatch = tagBlocks.match(
    /\\t\(\s*(?:(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*)?[^)]*\\blur(\d+(?:\.\d+)?)[^)]*\)/
  );

  if (tBlurMatch) {
    hasBlur = true;
    hasBlurTransition = true;
    const t1 = tBlurMatch[1] !== undefined ? Number(tBlurMatch[1]) : 0;
    const t2 = tBlurMatch[2] !== undefined ? Number(tBlurMatch[2]) : durationMs;
    const targetBlur = Number(tBlurMatch[3]);

    const seg = normalizeInterval(t1, t2, baseBlur, targetBlur, durationMs);
    const startBlur = roundNum(seg.startVal);
    const endBlur = roundNum(seg.endVal);
    const name = `assBlur_${safeId}`;

    keyframesBlocks.push(
      [
        `@keyframes ${name} {`,
        `  0%, ${seg.p1}% { filter: blur(${startBlur}px); }`,
        `  ${seg.p2}%, 100% { filter: blur(${endBlur}px); }`,
        `}`,
      ].join('\n')
    );

    const stopsMap = new Map<number, KeyframeStop>();
    stopsMap.set(0, { offsetPct: 0, blurPx: startBlur });
    stopsMap.set(seg.p1, { offsetPct: seg.p1, blurPx: startBlur });
    stopsMap.set(seg.p2, { offsetPct: seg.p2, blurPx: endBlur });
    stopsMap.set(100, { offsetPct: 100, blurPx: endBlur });
    keyframes[name] = Array.from(stopsMap.values()).sort(
      (a, b) => a.offsetPct - b.offsetPct
    );

    animations.push({
      name,
      durationMs,
      timingFunction: 'linear',
      fillMode: 'both',
    });
    animationStrings.push(`${name} ${durationMs}ms linear both`);
    notes.push(`Mapped \\t(\\blur${targetBlur}) to @keyframes ${name} (${seg.p1}% -> ${seg.p2}%)`);
  } else if (baseBlur > 0) {
    staticBlurPx = roundNum(baseBlur);
    staticCss.filter = `blur(${staticBlurPx}px)`;
    notes.push(`Static blur: ${staticBlurPx}px`);
  }

  let sync: AnimationSyncState | undefined;
  if (cue.playbackTimeMs !== undefined || cue.isPlaying !== undefined) {
    sync = computeAnimationSyncState(
      startMs,
      durationMs,
      cue.playbackTimeMs ?? startMs,
      cue.isPlaying ?? true
    );
    for (const anim of animations) {
      anim.delayMs = sync.animationDelayMs;
      anim.playState = sync.animationPlayState;
    }
  }

  return {
    cueId: cue.id,
    durationMs,
    cleanText,
    animationCss: animationStrings.join(', '),
    keyframesCss: keyframesBlocks.join('\n\n'),
    staticCss,
    animationDelayMs: sync?.animationDelayMs,
    animationDelayCss: sync?.animationDelayCss,
    animationPlayState: sync?.animationPlayState,
    animations,
    keyframes,
    staticPos,
    staticBlurPx,
    hasMove,
    hasFade,
    hasBlur,
    hasBlurTransition,
    notes,
    warnings,
  };
}
