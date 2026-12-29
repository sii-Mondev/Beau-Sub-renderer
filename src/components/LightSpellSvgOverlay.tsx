import React, { useEffect, useRef } from 'react';
import type { SvgSceneEffectId } from '../types/subtitle';

interface LightSpellSvgOverlayProps {
  effect: SvgSceneEffectId;
  currentTimeMs: number;
  isPlaying: boolean;
  intensity?: number;
  speed?: number;
  replayNonce?: number;
}

const AXIS_PATH_D =
  'M100 100 C112 91 119 79 119 66 C119 54 111 45 100 39 C89 45 81 54 81 66 C81 79 88 91 100 100 Z';
const RAY_PATH_D = 'M100 100 L100 20 M94 29 L100 20 L106 29';

const CHATGPT_VARIANT_CLASS: Record<
  Exclude<SvgSceneEffectId, 'light-spell-gemini'>,
  string
> = {
  'light-element-2-axis': 'light-element-spell--2-axis',
  'light-element-3-axis': 'light-element-spell--3-axis',
  'light-element-4-axis': 'light-element-spell--4-axis',
};

const EFFECT_LABEL: Record<SvgSceneEffectId, string> = {
  'light-spell-gemini': 'Light spell overlay by Gemini Flash',
  'light-element-2-axis': 'Light element spell 2-axis radial mirror',
  'light-element-3-axis': 'Light element spell 3-axis radial mirror',
  'light-element-4-axis': 'Light element spell 4-axis radial mirror',
};

/**
 * Renders the animated SVG light-element overlays sourced from
 * `/presets/svg-draw/light-element/`.
 *
 * Syncs CSS keyframe animations to the studio timeline via the Web Animations
 * API when scrubbing or playing, and auto-replays from 0s when switching
 * presets while paused or clicking the Replay control.
 */
export const LightSpellSvgOverlay: React.FC<LightSpellSvgOverlayProps> = ({
  effect,
  currentTimeMs,
  isPlaying,
  intensity = 1,
  speed = 1,
  replayNonce = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const didMountRef = useRef(false);
  const freePlayRef = useRef(false);
  const lastEffectRef = useRef<SvgSceneEffectId>(effect);
  const lastReplayRef = useRef(replayNonce);
  const lastPlayingRef = useRef(isPlaying);
  const lastTimeMsRef = useRef(currentTimeMs);

  const clampedIntensity = Math.max(0, Math.min(3, intensity));
  const clampedSpeed = Math.max(0.1, Math.min(4, speed));
  const overlayOpacity = Math.min(1, clampedIntensity);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof el.getAnimations !== 'function') return;

    const anims = el.getAnimations({ subtree: true });
    if (anims.length === 0) return;

    const isInitialMount = !didMountRef.current;
    didMountRef.current = true;

    const effectChanged = lastEffectRef.current !== effect;
    const replayTriggered = lastReplayRef.current !== replayNonce;
    const playingChanged = lastPlayingRef.current !== isPlaying;
    const timeDelta = Math.abs(currentTimeMs - lastTimeMsRef.current);

    lastEffectRef.current = effect;
    lastReplayRef.current = replayNonce;
    lastPlayingRef.current = isPlaying;
    lastTimeMsRef.current = currentTimeMs;

    const shouldStartFreePlay =
      replayTriggered ||
      (effectChanged && !isPlaying) ||
      (isInitialMount && !isPlaying && currentTimeMs <= 50);

    if (shouldStartFreePlay) {
      freePlayRef.current = true;
      for (const anim of anims) {
        anim.playbackRate = clampedSpeed;
        anim.currentTime = 0;
        anim.play();
      }
      return;
    }

    if (playingChanged || (!isPlaying && timeDelta > 0)) {
      freePlayRef.current = false;
    }

    if (freePlayRef.current && !isPlaying) {
      for (const anim of anims) {
        anim.playbackRate = clampedSpeed;
        if (anim.playState !== 'running') anim.play();
      }
      return;
    }

    const effectiveMs = Math.max(0, currentTimeMs) * clampedSpeed;
    for (const anim of anims) {
      anim.playbackRate = clampedSpeed;
      if (isPlaying) {
        const cur = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
        if (playingChanged || effectChanged || Math.abs(effectiveMs - cur) > 250) {
          anim.currentTime = effectiveMs;
        }
        if (anim.playState !== 'running') anim.play();
      } else {
        anim.pause();
        anim.currentTime = effectiveMs;
      }
    }
  }, [effect, currentTimeMs, isPlaying, clampedSpeed, replayNonce]);

  const wrapperClass =
    effect === 'light-spell-gemini'
      ? 'light-spell-stage-overlay light-spell-stage-overlay--gemini'
      : `light-spell-stage-overlay canvas-wide-effect-group light-element-spell ${CHATGPT_VARIANT_CLASS[effect]}`;

  const glowBoost = clampedIntensity > 1 ? 1 + (clampedIntensity - 1) * 0.25 : 1;

  return (
    <div
      ref={containerRef}
      data-svg-scene-effect={effect}
      className={wrapperClass}
      style={{
        opacity: overlayOpacity,
        filter:
          effect === 'light-spell-gemini'
            ? glowBoost > 1
              ? `brightness(${glowBoost.toFixed(2)})`
              : undefined
            : `drop-shadow(0 0 0.35rem #ffe57a) drop-shadow(0 0 1.1rem #ffbd42aa)${
                glowBoost > 1 ? ` brightness(${glowBoost.toFixed(2)})` : ''
              }`,
      }}
      aria-hidden="true"
    >
      <React.Fragment key={`${effect}-${replayNonce}`}>
      {effect === 'light-spell-gemini' ? (
        <svg
          className="spell-overlay"
          viewBox="-960 -540 1920 1080"
          preserveAspectRatio="xMidYMid meet"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={EFFECT_LABEL[effect]}
        >
          <defs>
            <g id="light-half-axis">
              <path
                className="ink step-2-direction"
                d="M 0 -75 L 0 -290 M 0 -290 L 22 -245 L 0 -225"
              />
              <path
                className="ink step-2-direction"
                d="M 38 -65 Q 95 -140 155 -90"
              />
              <circle className="ink step-2-nodes" cx="0" cy="-185" r="22" />
              <path
                className="ink step-2-nodes"
                d="M 42 -210 L 62 -230 M 65 -195 L 82 -208"
              />
            </g>

            <g id="light-full-axis">
              <use href="#light-half-axis" />
              <use href="#light-half-axis" transform="scale(-1, 1)" />
            </g>
          </defs>

          <g className="spell-ignition">
            <g className="ambient-spin">
              <path
                className="ink step-1-sigil"
                d="M 0 -75 Q 12 -12 75 0 Q 12 12 0 75 Q -12 12 -75 0 Q -12 -12 0 -75 Z"
              />
              <circle className="ink step-1-core" cx="0" cy="0" r="16" />

              <use href="#light-full-axis" transform="rotate(0)" />
              <use href="#light-full-axis" transform="rotate(120)" />
              <use href="#light-full-axis" transform="rotate(240)" />

              <circle
                className="ink step-3-ring-inner"
                cx="0"
                cy="0"
                r="305"
                transform="rotate(-90)"
              />
              <circle
                className="ink step-3-ring-outer"
                cx="0"
                cy="0"
                r="325"
                transform="rotate(-90)"
              />
            </g>
          </g>
        </svg>
      ) : (
        <svg
          className="light-element-spell"
          viewBox="0 0 200 200"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={EFFECT_LABEL[effect]}
        >
          <defs>
            <clipPath id="light-spell-circle">
              <circle cx="100" cy="100" r="92" />
            </clipPath>
            <radialGradient id="light-spell-core">
              <stop offset="0" stopColor="#fffef0" />
              <stop offset=".48" stopColor="#fff4b8" />
              <stop offset="1" stopColor="#ffd45c" />
            </radialGradient>
          </defs>
          <g className="spell-circle" clipPath="url(#light-spell-circle)">
            <circle className="spell-orbit" cx="100" cy="100" r="88" />
            <circle className="spell-orbit spell-orbit-inner" cx="100" cy="100" r="68" />
            <g className="spell-axis spell-axis-1">
              <path className="spell-stroke" d={AXIS_PATH_D} />
              <path
                className="spell-stroke spell-mirror"
                d={AXIS_PATH_D}
                transform="translate(0 200) scale(1 -1)"
              />
              <path className="spell-stroke spell-ray" d={RAY_PATH_D} />
            </g>
            <g className="spell-axis spell-axis-2">
              <path className="spell-stroke" d={AXIS_PATH_D} />
              <path
                className="spell-stroke spell-mirror"
                d={AXIS_PATH_D}
                transform="translate(0 200) scale(1 -1)"
              />
              <path className="spell-stroke spell-ray" d={RAY_PATH_D} />
            </g>
            <g className="spell-axis spell-axis-3">
              <path className="spell-stroke" d={AXIS_PATH_D} />
              <path
                className="spell-stroke spell-mirror"
                d={AXIS_PATH_D}
                transform="translate(0 200) scale(1 -1)"
              />
              <path className="spell-stroke spell-ray" d={RAY_PATH_D} />
            </g>
            <g className="spell-axis spell-axis-4">
              <path className="spell-stroke" d={AXIS_PATH_D} />
              <path
                className="spell-stroke spell-mirror"
                d={AXIS_PATH_D}
                transform="translate(0 200) scale(1 -1)"
              />
              <path className="spell-stroke spell-ray" d={RAY_PATH_D} />
            </g>
            <circle className="spell-core" cx="100" cy="100" r="5" />
          </g>
        </svg>
      )}
      </React.Fragment>
    </div>
  );
};
