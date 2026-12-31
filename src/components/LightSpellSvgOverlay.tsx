import React, { useMemo } from 'react';
import type { LightSpellEffectId } from '../types/subtitleModel';

interface LightSpellSvgOverlayProps {
  effect: LightSpellEffectId;
  currentTimeMs: number;
  isPlaying: boolean;
  intensity?: number;
  speed?: number;
  replayNonce?: number;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function sampleCubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number
): number {
  const tTarget = clamp01(x);
  if (tTarget <= 0 || tTarget >= 1) return tTarget;
  // Newton-Raphson solver for cubic-bezier(x1, y1, x2, y2)
  let t = tTarget;
  for (let i = 0; i < 6; i++) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const xVal = ((ax * t + bx) * t + cx) * t - tTarget;
    const dx = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(dx) < 1e-6) break;
    t = clamp01(t - xVal / dx);
  }
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  return ((ay * t + by) * t + cy) * t;
}

function easeOut(p: number): number {
  return sampleCubicBezier(0, 0, 0.58, 1, p);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  c0: [number, number, number],
  c1: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(c0[0], c1[0], t));
  const g = Math.round(lerp(c0[1], c1[1], t));
  const b = Math.round(lerp(c0[2], c1[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Computes stroke-dashoffset matching CSS `drawStroke` animation:
 * linear/bezier progress from `delaySec` over `durSec` from `dashLen` to `0`.
 */
function drawOffset(
  tSec: number,
  delaySec: number,
  durSec: number,
  dashLen: number,
  curve: [number, number, number, number]
): number {
  const raw = clamp01((tSec - delaySec) / durSec);
  const eased = sampleCubicBezier(curve[0], curve[1], curve[2], curve[3], raw);
  return dashLen * (1 - eased);
}

/**
 * Exact time-scrubbable port of `light_spell_by_gemini_flash_ddde4beb.html`.
 * Timeline:
 *   0.10s–1.00s: Central 4-point star keystone sigil
 *   0.70s–1.20s: Core circle
 *   1.00s–2.10s: 3-axis directional spears & prism arcs
 *   1.70s–2.50s: Outer lens circles & rune ticks
 *   2.40s–3.60s: Inner containment circle (r=305)
 *   2.60s–3.90s: Outer containment circle (r=325)
 *   3.85s–4.40s: inkToLight (#111115 -> #ffffff -> #fff9e6)
 *   3.85s–4.55s: igniteGlow burst & settled bloom
 *   3.95s+     : slowSpin (36s per 360deg)
 */
const GeminiFlashLightSpell: React.FC<{
  tSec: number;
  isPlaying: boolean;
  intensity: number;
}> = ({ tSec, isPlaying, intensity }) => {
  const clampedIntensity = Math.max(0.2, Math.min(2.5, intensity));

  // Stroke draw offsets
  const sigilOffset = drawOffset(tSec, 0.1, 0.9, 420, [0.35, 0, 0.25, 1]);
  const coreOffset = drawOffset(tSec, 0.7, 0.5, 120, [0, 0, 0.58, 1]);
  const dirOffset = drawOffset(tSec, 1.0, 1.1, 500, [0.4, 0, 0.2, 1]);
  const nodesOffset = drawOffset(tSec, 1.7, 0.8, 260, [0, 0, 0.58, 1]);
  const ringInnerOffset = drawOffset(tSec, 2.4, 1.2, 1950, [0.25, 0.1, 0.25, 1]);
  const ringOuterOffset = drawOffset(tSec, 2.6, 1.3, 2100, [0.25, 0.1, 0.25, 1]);

  // inkToLight: 3.85s -> 4.40s (0.55s ease-out)
  const inkP = easeOut(clamp01((tSec - 3.85) / 0.55));
  let strokeColor = '#111115';
  if (inkP > 0 && inkP <= 0.45) {
    strokeColor = lerpRgb([17, 17, 21], [255, 255, 255], inkP / 0.45);
  } else if (inkP > 0.45) {
    strokeColor = lerpRgb([255, 255, 255], [255, 249, 230], (inkP - 0.45) / 0.55);
  }

  // igniteGlow: 3.85s -> 4.55s (0.7s ease-out)
  const glowP = easeOut(clamp01((tSec - 3.85) / 0.7));
  let igniteScale = 1;
  let glowFilter = 'none';
  if (glowP > 0) {
    if (glowP <= 0.45) {
      const k = glowP / 0.45;
      igniteScale = lerp(1, 1.035, k);
      const r1 = (14 * k * clampedIntensity).toFixed(1);
      const a1 = (1.0 * k).toFixed(3);
      const r2 = (32 * k * clampedIntensity).toFixed(1);
      const a2 = (0.95 * k).toFixed(3);
      glowFilter = `drop-shadow(0 0 ${r1}px rgba(255, 250, 220, ${a1})) drop-shadow(0 0 ${r2}px rgba(255, 200, 60, ${a2}))`;
    } else {
      const k = (glowP - 0.45) / 0.55;
      igniteScale = lerp(1.035, 1, k);
      const r1 = (lerp(14, 8, k) * clampedIntensity).toFixed(1);
      const g1 = Math.round(lerp(250, 230, k));
      const b1 = Math.round(lerp(220, 130, k));
      const a1 = lerp(1.0, 0.9, k).toFixed(3);
      const r2 = (lerp(32, 22, k) * clampedIntensity).toFixed(1);
      const g2 = Math.round(lerp(200, 185, k));
      const b2 = Math.round(lerp(60, 40, k));
      const a2 = lerp(0.95, 0.65, k).toFixed(3);
      glowFilter = `drop-shadow(0 0 ${r1}px rgba(255, ${g1}, ${b1}, ${a1})) drop-shadow(0 0 ${r2}px rgba(255, ${g2}, ${b2}, ${a2}))`;
    }
  }

  // slowSpin: starts at 3.95s, 36s per full rotation
  const spinDeg = tSec > 3.95 ? (((tSec - 3.95) / 36) * 360) % 360 : 0;

  const baseStroke = {
    fill: 'none' as const,
    stroke: strokeColor,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  const renderHalfAxis = (key: string, mirrored: boolean) => (
    <g key={key} transform={mirrored ? 'scale(-1, 1)' : undefined}>
      {/* Main directional vector spear pointing outward */}
      <path
        {...baseStroke}
        strokeWidth={3.5}
        strokeDasharray={500}
        strokeDashoffset={dirOffset.toFixed(2)}
        d="M 0 -75 L 0 -290 M 0 -290 L 22 -245 L 0 -225"
      />
      {/* Curved prism arc & secondary refraction beam */}
      <path
        {...baseStroke}
        strokeWidth={3.5}
        strokeDasharray={500}
        strokeDashoffset={dirOffset.toFixed(2)}
        d="M 38 -65 Q 95 -140 155 -90"
      />
      {/* Outer lens circle & rune ticks on the 120° axis */}
      <circle
        {...baseStroke}
        strokeWidth={3}
        strokeDasharray={260}
        strokeDashoffset={nodesOffset.toFixed(2)}
        cx={0}
        cy={-185}
        r={22}
      />
      <path
        {...baseStroke}
        strokeWidth={3}
        strokeDasharray={260}
        strokeDashoffset={nodesOffset.toFixed(2)}
        d="M 42 -210 L 62 -230 M 65 -195 L 82 -208"
      />
    </g>
  );

  return (
    <div
      aria-hidden="true"
      data-svg-spell="light-spell-gemini"
      data-playing={isPlaying ? 'true' : 'false'}
      className="pointer-events-none absolute inset-0 z-[15] flex items-center justify-center overflow-hidden bg-transparent"
    >
      <svg
        className="block h-full w-full max-h-[1080px] max-w-[1920px]"
        viewBox="-960 -540 1920 1080"
        preserveAspectRatio="xMidYMid meet"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Master Spell Group centered at (0, 0) */}
        <g
          style={{
            transformOrigin: '0px 0px',
            transform: `scale(${igniteScale.toFixed(4)})`,
            filter: glowFilter,
          }}
        >
          <g
            style={{
              transformOrigin: '0px 0px',
              transform: `rotate(${spinDeg.toFixed(2)}deg)`,
            }}
          >
            {/* STEP 1: Central Light Element Sigil (4-Point Star Keystone) */}
            <path
              {...baseStroke}
              strokeWidth={4}
              strokeDasharray={420}
              strokeDashoffset={sigilOffset.toFixed(2)}
              d="M 0 -75 Q 12 -12 75 0 Q 12 12 0 75 Q -12 12 -75 0 Q -12 -12 0 -75 Z"
            />
            <circle
              {...baseStroke}
              strokeWidth={3}
              strokeDasharray={120}
              strokeDashoffset={coreOffset.toFixed(2)}
              cx={0}
              cy={0}
              r={16}
            />

            {/* STEP 2: 3 Radial Axis Mirrors (0°, 120°, 240°) */}
            {[0, 120, 240].map((angle) => (
              <g key={`axis-${angle}`} transform={`rotate(${angle})`}>
                {renderHalfAxis(`axis-${angle}-pos`, false)}
                {renderHalfAxis(`axis-${angle}-neg`, true)}
              </g>
            ))}

            {/* STEP 3: Outer Containment Circles (Rotated -90deg so drawing starts at top) */}
            <circle
              {...baseStroke}
              strokeWidth={3}
              strokeDasharray={1950}
              strokeDashoffset={ringInnerOffset.toFixed(2)}
              cx={0}
              cy={0}
              r={305}
              transform="rotate(-90)"
            />
            <circle
              {...baseStroke}
              strokeWidth={4.5}
              strokeDasharray={2100}
              strokeDashoffset={ringOuterOffset.toFixed(2)}
              cx={0}
              cy={0}
              r={325}
              transform="rotate(-90)"
            />
          </g>
        </g>
      </svg>
    </div>
  );
};

function buildPolygonPoints(sides: number, radius: number, rotationDeg = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((rotationDeg + (360 / sides) * i) * Math.PI) / 180;
    pts.push(`${(Math.cos(rad) * radius).toFixed(2)},${(Math.sin(rad) * radius).toFixed(2)}`);
  }
  return pts.join(' ');
}

export const LightSpellSvgOverlay: React.FC<LightSpellSvgOverlayProps> = ({
  effect,
  currentTimeMs,
  isPlaying,
  intensity = 1,
  speed = 1,
  replayNonce = 0,
}) => {
  const clampedIntensity = Math.max(0.2, Math.min(2.5, intensity));
  const clampedSpeed = Math.max(0.2, Math.min(4, speed));
  const tSec = Math.max(0, currentTimeMs / 1000) * clampedSpeed;

  const axisCount =
    effect === 'light-element-2-axis'
      ? 2
      : effect === 'light-element-3-axis'
        ? 3
        : 4;

  const axes = useMemo(
    () => Array.from({ length: axisCount }, (_, i) => (360 / axisCount) * i),
    [axisCount]
  );

  const innerPolygon = useMemo(() => {
    if (effect === 'light-element-2-axis') return buildPolygonPoints(4, 118, 0);
    if (effect === 'light-element-3-axis') return buildPolygonPoints(3, 128, -90);
    return buildPolygonPoints(8, 124, -90);
  }, [effect]);

  const counterPolygon = useMemo(() => {
    if (effect === 'light-element-2-axis') return buildPolygonPoints(4, 84, 45);
    if (effect === 'light-element-3-axis') return buildPolygonPoints(3, 128, 90);
    return buildPolygonPoints(4, 108, 45);
  }, [effect]);

  if (effect === 'light-spell-gemini') {
    return (
      <GeminiFlashLightSpell
        key={`${effect}-${replayNonce}`}
        tSec={tSec}
        isPlaying={isPlaying}
        intensity={clampedIntensity}
      />
    );
  }

  const reveal = Math.min(1, Math.max(0.15, ((tSec + replayNonce * 0.001) % 6) / 0.85));
  const pulse = 0.82 + 0.18 * Math.sin(tSec * Math.PI * 1.6);
  const outerRot = (tSec * 24) % 360;
  const innerRot = (-tSec * 36) % 360;
  const opacity = Math.min(0.95, (0.42 + 0.36 * pulse) * clampedIntensity);
  const filterId = `light-spell-glow-${effect}`;

  return (
    <div
      key={`${effect}-${replayNonce}`}
      aria-hidden="true"
      data-svg-spell={effect}
      data-playing={isPlaying ? 'true' : 'false'}
      className="pointer-events-none absolute inset-0 z-[15] flex items-center justify-center overflow-hidden"
    >
      <svg
        viewBox="-260 -260 520 520"
        className="h-[78%] w-[78%] max-h-full max-w-full"
        style={{ opacity }}
      >
        <defs>
          <filter id={filterId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={4.5 * Math.min(1.6, clampedIntensity)} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id={`${filterId}-core`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFBEB" stopOpacity="0.88" />
            <stop offset="45%" stopColor="#FDE68A" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g filter={`url(#${filterId})`}>
          {/* Radiant Core */}
          <circle
            cx="0"
            cy="0"
            r={82 * (0.9 + 0.1 * pulse)}
            fill={`url(#${filterId}-core)`}
          />

          {/* Outer Seal Rings */}
          <g transform={`rotate(${outerRot.toFixed(2)})`}>
            <circle
              cx="0"
              cy="0"
              r="186"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2.5"
              strokeDasharray="1168"
              strokeDashoffset={(1168 * (1 - reveal)).toFixed(1)}
            />
            <circle
              cx="0"
              cy="0"
              r="168"
              fill="none"
              stroke="#FFFBEB"
              strokeWidth="1.2"
              strokeDasharray="10 8"
              opacity="0.85"
            />
            {axes.map((angle) => (
              <g key={`outer-${angle}`} transform={`rotate(${angle})`}>
                <line
                  x1="0"
                  y1="-206"
                  x2="0"
                  y2="-142"
                  stroke="#FFFBEB"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="0" cy="-186" r="5" fill="#FEF08A" />
                <polygon points="0,-218 5,-204 -5,-204" fill="#FFFBEB" />
              </g>
            ))}
          </g>

          {/* Inner Counter-Rotating Geometric Sigil */}
          <g transform={`rotate(${innerRot.toFixed(2)})`}>
            <polygon
              points={innerPolygon}
              fill="none"
              stroke="#FDE047"
              strokeWidth="2.4"
              strokeLinejoin="miter"
            />
            <polygon
              points={counterPolygon}
              fill="none"
              stroke="#FFFBEB"
              strokeWidth="1.8"
              strokeLinejoin="miter"
              opacity="0.9"
            />
            <circle
              cx="0"
              cy="0"
              r="54"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="1.8"
            />
          </g>

          {/* Axis Beams */}
          {axes.map((angle) => (
            <line
              key={`beam-${angle}`}
              transform={`rotate(${angle + outerRot * 0.5})`}
              x1="0"
              y1="-22"
              x2="0"
              y2={-160 * reveal}
              stroke="#FFFBEB"
              strokeWidth="2.2"
              opacity={0.72 * pulse}
            />
          ))}

          {/* Center Star Spark */}
          <path
            d="M 0 -28 L 6 -6 L 28 0 L 6 6 L 0 28 L -6 6 L -28 0 L -6 -6 Z"
            fill="#FFFBEB"
            transform={`scale(${(0.88 + 0.22 * pulse).toFixed(2)}) rotate(${(-innerRot * 0.7).toFixed(1)})`}
          />
        </g>
      </svg>
    </div>
  );
};
