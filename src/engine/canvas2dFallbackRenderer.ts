import {
  evaluateKeyframePosition,
  evaluateSvgEffect,
  isValidSvgPoints,
  sanitizeCssColor,
} from '../parser/csSubParser';
import type {
  AudioBandLevels,
  BackdropPattern,
  KeyframeStop,
  StyleRule,
  SubtitleCue,
  SvgCue,
  VectorOverlayConfig,
} from '../types/subtitleModel';
import {
  buildCueCharFormatLookup,
  computeHorizontalRubyPlacements,
  computeVerticalCueLayout,
  resolveEffectiveWritingMode,
  shouldRotateCharInVertical,
  type RubyAnnotationPlacement,
  type SyllableSpan1D,
} from './cueLayout';
import {
  buildCueTransformMatrix,
  composeTransform3DWithPreview,
  evaluateCue3DEffect,
  hasActive3DTransform,
  mergeTransform3D,
  projectPointWithMatrix,
  type Transform3DState,
} from './transform3d';
import {
  evaluateGlyphAnimationFallback,
  type WasmTextPipeline,
} from './wasmTextPipeline';
import {
  buildLayerDrawQueue,
  hexToRgba,
  resolveTextCuePlacement,
  type LayerQueueItem,
} from './webglSubtitleRenderer';

function rgbaCss(hex: string, alphaMult = 1): string {
  const [r, g, b, a] = hexToRgba(hex, alphaMult);
  const clampedA = Math.max(0, Math.min(1, a * alphaMult));
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${clampedA.toFixed(3)})`;
}

function drawBackdrop2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeMs: number,
  pattern: BackdropPattern,
  audioBands: AudioBandLevels
): void {
  const t = timeMs / 1000;
  ctx.save();
  if (pattern === 'smpte-bars') {
    const colors = ['#E4E2DD', '#EAB308', '#06B6D4', '#16A34A', '#A855F7', '#D9381E', '#1D4ED8'];
    const barW = width / colors.length;
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * barW, 0, barW + 1, height);
    });
    ctx.fillStyle = 'rgba(20, 20, 19, 0.42)';
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
  } else if (pattern === 'radial-reticle') {
    ctx.fillStyle = '#141413';
    ctx.fillRect(0, 0, width, height);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const pulse = 1 + audioBands.bass * 0.14;
    ctx.strokeStyle = 'rgba(244, 242, 237, 0.25)';
    ctx.lineWidth = 2;
    for (let r = 80; r <= Math.max(width, height) * 0.45; r += 90) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(217, 56, 30, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.stroke();
  } else if (pattern === 'chroma-gradient') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#141413');
    grad.addColorStop(0.5 + 0.1 * Math.sin(t), '#1E3A8A');
    grad.addColorStop(1, '#7C2D12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    // bauhaus-grid
    ctx.fillStyle = '#191918';
    ctx.fillRect(0, 0, width, height);
    const step = Math.max(40, Math.round(height / 14));
    ctx.strokeStyle = 'rgba(244, 242, 237, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(217, 56, 30, 0.85)';
    ctx.fillRect(0, 0, width * 0.015, height);
    ctx.fillStyle = 'rgba(29, 78, 216, 0.85)';
    ctx.fillRect(width * 0.985, 0, width * 0.015, height);
  }
  ctx.restore();
}

function drawCssSvgShape2D(
  ctx: CanvasRenderingContext2D,
  style: StyleRule,
  drawW: number,
  drawH: number
): void {
  const shape = style.svgShape || 'rect';
  const fill = sanitizeCssColor(style.svgFill ?? '#D9381E', '#D9381E', true).color;
  const stroke = sanitizeCssColor(style.svgStroke ?? 'none', 'none', true).color;
  const strokeW = Math.max(0, style.svgStrokeWidth ?? 4);
  const w = Math.max(16, style.svgWidth ?? 140);
  const h = Math.max(16, style.svgHeight ?? 140);
  const sx = drawW / w;
  const sy = drawH / h;

  ctx.save();
  ctx.translate(-drawW * 0.5, -drawH * 0.5);
  ctx.scale(sx, sy);

  const applyPaint = () => {
    if (fill !== 'none') {
      ctx.fillStyle = rgbaCss(fill, style.svgFillOpacity ?? 1);
      ctx.fill();
    }
    if (stroke !== 'none' && strokeW > 0) {
      ctx.strokeStyle = rgbaCss(stroke, style.svgStrokeOpacity ?? 1);
      ctx.lineWidth = strokeW;
      ctx.stroke();
    }
  };

  ctx.beginPath();
  if (shape === 'circle') {
    const cx = style.svgCx ?? w * 0.5;
    const cy = style.svgCy ?? h * 0.5;
    const r = Math.max(1, style.svgR ?? Math.min(w, h) * 0.38);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  } else if (shape === 'ellipse') {
    const cx = style.svgCx ?? w * 0.5;
    const cy = style.svgCy ?? h * 0.5;
    const rx = Math.max(1, style.svgRx ?? w * 0.4);
    const ry = Math.max(1, style.svgRy ?? h * 0.28);
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  } else if (shape === 'polygon' && (!style.svgPoints || isValidSvgPoints(style.svgPoints))) {
    const ptsRaw =
      style.svgPoints?.trim() ||
      `${Math.round(w * 0.5)},${Math.round(h * 0.1)} ${Math.round(w * 0.9)},${Math.round(h * 0.86)} ${Math.round(w * 0.1)},${Math.round(h * 0.86)}`;
    const nums = ptsRaw.split(/[\s,]+/).filter(Boolean).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) {
      if (i === 0) ctx.moveTo(nums[i], nums[i + 1]);
      else ctx.lineTo(nums[i], nums[i + 1]);
    }
    ctx.closePath();
  } else {
    // rect (and deterministic basic <rect> fallback for invalid polygon/path)
    const rx = style.svgX ?? Math.round(w * 0.12);
    const ry = style.svgY ?? Math.round(h * 0.12);
    const rw = Math.max(4, w - rx * 2);
    const rh = Math.max(4, h - ry * 2);
    ctx.rect(rx, ry, rw, rh);
  }
  applyPaint();
  ctx.restore();
}

export interface Canvas2DRenderResult {
  renderedGlyphs: number;
  drawOrder: Array<{ kind: LayerQueueItem['kind']; id: string; layer: number }>;
}

export class Canvas2DFallbackRenderer {
  public renderFrame(
    ctx: CanvasRenderingContext2D | null,
    width: number,
    height: number,
    timeMs: number,
    pattern: BackdropPattern,
    activeCues: SubtitleCue[],
    styles: Record<string, StyleRule>,
    pipeline: WasmTextPipeline,
    debugTestBackdrop: boolean,
    audioBands: AudioBandLevels,
    vectorOverlay?: Pick<
      VectorOverlayConfig,
      'enabled' | 'svgSource' | 'x' | 'y' | 'scale' | 'opacity' | 'audioScaleReact'
    >,
    activeSvgCues: SvgCue[] = [],
    keyframes: Record<string, KeyframeStop[]> = {}
  ): Canvas2DRenderResult {
    const hasStudioOverlay = Boolean(vectorOverlay?.enabled);
    const drawQueue = buildLayerDrawQueue(
      hasStudioOverlay,
      activeCues,
      activeSvgCues,
      styles
    );
    const drawOrder = drawQueue.map((item) => ({
      kind: item.kind,
      id: item.id,
      layer: item.layer,
    }));

    if (!ctx || width <= 0 || height <= 0) {
      return { renderedGlyphs: 0, drawOrder };
    }

    ctx.clearRect(0, 0, width, height);
    if (debugTestBackdrop) {
      drawBackdrop2D(ctx, width, height, timeMs, pattern, audioBands);
    }

    const resScale = height / 1080;
    const timeSec = timeMs / 1000;
    let totalRendered = 0;

    for (const item of drawQueue) {
      if (item.kind === 'studio-overlay') {
        if (vectorOverlay) {
          const reactiveBoost = 1 + audioBands.bass * vectorOverlay.audioScaleReact * 0.28;
          const drawW = Math.min(width * 0.9, 960 * vectorOverlay.scale * resScale * reactiveBoost);
          const drawH = Math.min(height * 0.35, 180 * vectorOverlay.scale * resScale * reactiveBoost);
          const drawX = Math.max(0, Math.min(width - drawW, vectorOverlay.x * width - drawW * 0.5));
          const drawY = Math.max(0, Math.min(height - drawH, vectorOverlay.y * height - drawH * 0.5));
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, vectorOverlay.opacity));
          ctx.fillStyle = 'rgba(20, 20, 19, 0.52)';
          ctx.fillRect(drawX, drawY, drawW, drawH);
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = Math.max(1, 2 * resScale);
          ctx.strokeRect(drawX, drawY, drawW, drawH);
          ctx.restore();
        }
        continue;
      }

      if (item.kind === 'svg-cue') {
        const style = styles[item.svgCue.selector] ?? styles.body;
        if (!style || !style.svgShape || style.svgShape === 'none') continue;
        const scale = style.svgScale ?? 1.0;
        const baseOpacity = style.svgOpacity ?? 1.0;
        const kfPos = evaluateKeyframePosition(
          timeMs,
          item.svgCue.startMs,
          item.svgCue.endMs,
          style,
          keyframes
        );
        const cxNorm = kfPos?.x ?? style.x ?? 0.5;
        const cyNorm = kfPos?.y ?? style.y ?? 0.5;
        const kfOpacity = kfPos?.opacity ?? style.opacity ?? 1.0;
        const kfBlurPx = kfPos?.blurPx ?? style.filterBlurPx ?? 0;
        const evalRes = evaluateSvgEffect(
          timeMs,
          item.svgCue.startMs,
          item.svgCue.endMs,
          style.effect ?? 'svg-rotate',
          style.effectIntensity ?? 1.0,
          style.effectSpeed ?? 1.0
        );
        const drawW = Math.min(width * 0.9, (style.svgWidth ?? 140) * scale * resScale);
        const drawH = Math.min(height * 0.9, (style.svgHeight ?? 140) * scale * resScale);

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, baseOpacity * kfOpacity * evalRes.alpha));
        if (kfBlurPx > 0) {
          ctx.filter = `blur(${(kfBlurPx * resScale).toFixed(2)}px)`;
        }
        ctx.translate(cxNorm * width, cyNorm * height);
        ctx.rotate(evalRes.rotationRad);
        drawCssSvgShape2D(ctx, style, drawW, drawH);
        ctx.filter = 'none';
        ctx.restore();
        continue;
      }

      // Text cue rendering (HarfBuzz glyph runs OR system-font Canvas2D fallback)
      const cue = item.cue;
      const style = styles[cue.selector] ?? styles.body;
      if (!style) continue;

      const scaledFontPx = style.fontSize * resScale;
      const fallbackStack = style.fontFamily.includes('Mono')
        ? '"JetBrains Mono", monospace'
        : style.fontFamily.includes('Serif')
          ? 'Georgia, serif'
          : '"Plus Jakarta Sans", system-ui, sans-serif';
      const safeFamily = style.fontFamily.replace(/["\\]/g, '').trim();
      const cssFontFamily = safeFamily
        ? `"${safeFamily}", ${fallbackStack}`
        : fallbackStack;

      ctx.save();
      ctx.font = `700 ${scaledFontPx}px ${cssFontFamily}`;
      ctx.textBaseline = 'alphabetic';

      const shaped = pipeline.hasLoadedFonts() ? pipeline.shapeCue(cue, style) : [];
      const writingMode = resolveEffectiveWritingMode(cue, style);
      const fmtLookup = buildCueCharFormatLookup(cue);
      const kfEval3d = evaluateKeyframePosition(timeMs, cue.startMs, cue.endMs, style, keyframes);
      const preset3d = evaluateCue3DEffect(
        timeMs,
        cue.startMs,
        cue.endMs,
        style.effect,
        style.effectIntensity,
        style.effectSpeed,
        1080
      );
      let baseCue3d: Transform3DState | undefined = kfEval3d?.transform3d ?? style.transform3d;
      if (preset3d) {
        baseCue3d = baseCue3d ? mergeTransform3D(baseCue3d, preset3d) : preset3d;
      }
      const combined3d = composeTransform3DWithPreview(baseCue3d, undefined);
      const applyCue3DAffine = (pivotX: number, pivotY: number) => {
        if (!hasActive3DTransform(combined3d)) return;
        const mat = buildCueTransformMatrix(width, height, pivotX, pivotY, combined3d, resScale);
        const proj = projectPointWithMatrix(mat, width, height, pivotX, pivotY, 0);
        const rx = ((combined3d.rotateXDeg ?? 0) * Math.PI) / 180;
        const ry = ((combined3d.rotateYDeg ?? 0) * Math.PI) / 180;
        const rz = ((combined3d.rotateZDeg ?? 0) * Math.PI) / 180;
        const pScale = Math.max(0.25, Math.min(2.6, proj.scale));
        const sx = (combined3d.scaleX ?? 1) * Math.cos(ry) * pScale;
        const sy = (combined3d.scaleY ?? 1) * Math.cos(rx) * pScale;
        ctx.translate(proj.x, proj.y);
        if (Math.abs(rz) > 1e-4) ctx.rotate(rz);
        ctx.scale(Math.abs(sx) < 0.04 ? (sx < 0 ? -0.04 : 0.04) : sx, Math.abs(sy) < 0.04 ? (sy < 0 ? -0.04 : 0.04) : sy);
        ctx.translate(-pivotX, -pivotY);
      };
      const resolveFontDecl = (
        sizePx: number,
        bold?: boolean,
        italic?: boolean
      ): string => {
        const fontStyle = italic ? 'italic ' : '';
        const weight = bold ? '700' : fmtLookup.hasAnyBold ? '400' : '700';
        return `${fontStyle}${weight} ${sizePx}px ${cssFontFamily}`;
      };
      const drawHorizontalDeco = (
        x0: number,
        x1: number,
        y: number,
        fontPx: number,
        underline: boolean,
        strikethrough: boolean,
        fillCol: string,
        strokeCol: string,
        alpha: number,
        fitScale: number
      ) => {
        const spanW = x1 - x0;
        if (spanW <= 0 || (!underline && !strikethrough)) return;
        const lineH = Math.max(1.5, fontPx * 0.068);
        const olPad = style.outlineWidth > 0 ? Math.max(1, style.outlineWidth * 0.6 * resScale * fitScale) : 0;
        const paintBar = (barY: number) => {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          if (olPad > 0) {
            ctx.fillStyle = strokeCol;
            ctx.fillRect(x0 - olPad * 0.5, barY - lineH * 0.5 - olPad * 0.5, spanW + olPad, lineH + olPad);
          }
          ctx.fillStyle = fillCol;
          ctx.fillRect(x0, barY - lineH * 0.5, spanW, lineH);
          ctx.restore();
        };
        if (underline) paintBar(y + fontPx * 0.14);
        if (strikethrough) paintBar(y - fontPx * 0.30);
      };

      const drawRubyAnnotations2D = (
        rubies: RubyAnnotationPlacement[],
        cueAlpha: number,
        fitScale: number
      ) => {
        for (const ruby of rubies) {
          const anim = evaluateGlyphAnimationFallback(
            timeSec,
            ruby.syllableIndex,
            ruby.sylStartSec,
            ruby.sylEndSec,
            cue.startMs / 1000,
            cue.endMs / 1000,
            style.effect,
            style.effectIntensity,
            style.effectSpeed
          );
          ctx.save();
          ctx.font = `700 ${ruby.fontPx}px ${cssFontFamily}`;
          ctx.globalAlpha = Math.max(0, Math.min(1, anim.alpha * cueAlpha));
          const fillCol = rgbaCss(
            anim.karaokeProgress > 0.45 ? style.karaokeColor : style.color
          );
          const strokeCol = rgbaCss(style.outlineColor);
          const lw = Math.max(0.8, style.outlineWidth * 0.9 * resScale * fitScale);

          if (ruby.isVertical) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const rChars = Array.from(ruby.text);
            const stepY = ruby.fontPx * 1.04;
            let ry = ruby.anchorY - (rChars.length * stepY) * 0.5;
            for (const rch of rChars) {
              if (!/\s/.test(rch)) {
                ctx.save();
                ctx.translate(ruby.centerX, ry + stepY * 0.5);
                if (shouldRotateCharInVertical(rch)) {
                  ctx.rotate(Math.PI * 0.5);
                }
                if (style.outlineWidth > 0) {
                  ctx.strokeStyle = strokeCol;
                  ctx.lineWidth = lw;
                  ctx.lineJoin = 'round';
                  ctx.strokeText(rch, 0, 0);
                }
                ctx.fillStyle = fillCol;
                ctx.fillText(rch, 0, 0);
                ctx.restore();
                totalRendered++;
              }
              ry += stepY;
            }
          } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            if (style.outlineWidth > 0) {
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = lw;
              ctx.lineJoin = 'round';
              ctx.strokeText(ruby.text, ruby.centerX, ruby.anchorY);
            }
            ctx.fillStyle = fillCol;
            ctx.fillText(ruby.text, ruby.centerX, ruby.anchorY);
            totalRendered += Array.from(ruby.text).filter((ch) => !/\s/.test(ch)).length;
          }
          ctx.restore();
        }
      };

      if (writingMode === 'vertical-rl') {
        const fallbackChars =
          shaped.length > 0
            ? shaped.map((sg) => ({
                syllableIndex: sg.syllableIndex,
                textChar: sg.textChar || '',
                isWhitespace: sg.isWhitespace,
                sylStartSec: sg.sylStartSec,
                sylEndSec: sg.sylEndSec,
                isMissingGlyph: sg.isMissingGlyph,
              }))
            : (() => {
                const segs =
                  cue.syllables.length > 0
                    ? cue.syllables
                    : [
                        {
                          id: 'syl-0',
                          text: cue.rawText,
                          relStartMs: 0,
                          relEndMs: cue.endMs - cue.startMs,
                        },
                      ];
                const list: Array<{
                  syllableIndex: number;
                  textChar: string;
                  isWhitespace: boolean;
                  sylStartSec: number;
                  sylEndSec: number;
                  isMissingGlyph: boolean;
                }> = [];
                const cueStartSec = cue.startMs / 1000;
                segs.forEach((seg, sIdx) => {
                  for (const ch of Array.from(seg.text)) {
                    list.push({
                      syllableIndex: sIdx,
                      textChar: ch,
                      isWhitespace: /\s/.test(ch),
                      sylStartSec: cueStartSec + seg.relStartMs / 1000,
                      sylEndSec: cueStartSec + seg.relEndMs / 1000,
                      isMissingGlyph: false,
                    });
                  }
                });
                return list;
              })();

        const vLayout = computeVerticalCueLayout({
          width,
          height,
          resScale,
          scaledFontPx,
          stackIdx: item.stackIdx,
          timeMs,
          cue,
          style,
          keyframes,
          items: fallbackChars,
        });
        const fitScale = vLayout.fitScale;
        ctx.font = `700 ${scaledFontPx * fitScale}px ${cssFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (vLayout.blurPx > 0) {
          ctx.filter = `blur(${(vLayout.blurPx * resScale).toFixed(2)}px)`;
        }
        const vOrig = style.transformOrigin ?? [0.5, 0.5];
        let vMinY = height;
        let vMaxY = 0;
        for (const off of vLayout.itemOffsets) {
          if (!off) continue;
          vMinY = Math.min(vMinY, off.centerY - off.stepY * 0.5);
          vMaxY = Math.max(vMaxY, off.centerY + off.stepY * 0.5);
        }
        applyCue3DAffine(
          vLayout.columnCenterX + (vOrig[0] - 0.5) * vLayout.cellW,
          vMaxY > vMinY ? vMinY + (vMaxY - vMinY) * vOrig[1] : height * 0.5
        );

        const vWordBounds = new Map<
          number,
          { startY: number; endY: number; alpha: number; progress: number; underline: boolean; strikethrough: boolean }
        >();
        for (let i = 0; i < fallbackChars.length; i++) {
          const fc = fallbackChars[i];
          const off = vLayout.itemOffsets[i];
          if (!off || fc.isWhitespace) continue;
          const charFlags = fmtLookup.flagsByChar[i];
          const wordIdx = fmtLookup.wordIndexByChar[i];
          const anim = pipeline.hasLoadedFonts()
            ? pipeline.evaluateGlyphAnimationWasm(
                timeSec,
                i,
                fallbackChars.length,
                fc.sylStartSec,
                fc.sylEndSec,
                cue.startMs / 1000,
                cue.endMs / 1000,
                style.effect,
                style.effectIntensity,
                style.effectSpeed
              )
            : evaluateGlyphAnimationFallback(
                timeSec,
                i,
                fc.sylStartSec,
                fc.sylEndSec,
                cue.startMs / 1000,
                cue.endMs / 1000,
                style.effect,
                style.effectIntensity,
                style.effectSpeed
              );
          ctx.save();
          ctx.font = resolveFontDecl(scaledFontPx * fitScale, charFlags?.bold, charFlags?.italic);
          ctx.globalAlpha = Math.max(0, Math.min(1, anim.alpha * vLayout.opacity));
          ctx.translate(
            off.centerX + anim.dx * resScale * fitScale,
            off.centerY + anim.dy * resScale * fitScale
          );
          if (anim.rot + off.rotRad !== 0) ctx.rotate(anim.rot + off.rotRad);
          const flipY = anim.rotX ? Math.max(0.05, Math.abs(Math.cos(anim.rotX))) : 1;
          const flipX = anim.rotY ? Math.max(0.05, Math.abs(Math.cos(anim.rotY))) : 1;
          if (anim.scale !== 1 || flipX !== 1 || flipY !== 1) {
            ctx.scale(anim.scale * flipX, anim.scale * flipY);
          }

          if (fc.isMissingGlyph) {
            const boxS = Math.max(10, scaledFontPx * fitScale * 0.72);
            ctx.strokeStyle = rgbaCss(
              anim.karaokeProgress > 0.5 ? style.karaokeColor : style.color
            );
            ctx.lineWidth = Math.max(2, 2.5 * resScale * fitScale);
            ctx.strokeRect(-boxS * 0.5, -boxS * 0.5, boxS, boxS);
          } else if (fc.textChar) {
            if (style.outlineWidth > 0) {
              ctx.strokeStyle = rgbaCss(style.outlineColor);
              ctx.lineWidth = Math.max(1, style.outlineWidth * 1.6 * resScale * fitScale);
              ctx.lineJoin = 'round';
              ctx.strokeText(fc.textChar, 0, 0);
            }
            ctx.fillStyle = rgbaCss(
              anim.karaokeProgress > 0.45 ? style.karaokeColor : style.color
            );
            ctx.fillText(fc.textChar, 0, 0);
          }
          ctx.restore();
          if (wordIdx > 0 && (charFlags?.underline || charFlags?.strikethrough)) {
            const prev = vWordBounds.get(wordIdx);
            const y0 = off.centerY - off.stepY * 0.46;
            const y1 = off.centerY + off.stepY * 0.46;
            if (!prev) {
              vWordBounds.set(wordIdx, {
                startY: y0,
                endY: y1,
                alpha: anim.alpha * vLayout.opacity,
                progress: anim.karaokeProgress,
                underline: Boolean(charFlags.underline),
                strikethrough: Boolean(charFlags.strikethrough),
              });
            } else {
              prev.startY = Math.min(prev.startY, y0);
              prev.endY = Math.max(prev.endY, y1);
              prev.progress = Math.max(prev.progress, anim.karaokeProgress);
            }
          }
          totalRendered++;
        }

        if (vWordBounds.size > 0) {
          const lineW = Math.max(1.5, scaledFontPx * fitScale * 0.068);
          for (const vb of vWordBounds.values()) {
            const col = rgbaCss(vb.progress > 0.45 ? style.karaokeColor : style.color);
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, vb.alpha));
            ctx.fillStyle = col;
            if (vb.underline) {
              ctx.fillRect(vLayout.columnCenterX + vLayout.cellW * 0.44 - lineW * 0.5, vb.startY, lineW, vb.endY - vb.startY);
            }
            if (vb.strikethrough) {
              ctx.fillRect(vLayout.columnCenterX - lineW * 0.5, vb.startY, lineW, vb.endY - vb.startY);
            }
            ctx.restore();
          }
        }

        if (vLayout.rubyPlacements.length > 0) {
          drawRubyAnnotations2D(vLayout.rubyPlacements, vLayout.opacity, fitScale);
        }
      } else if (shaped.length > 0) {
        const rawTotalW = shaped.reduce((acc, g) => acc + g.xAdvance * resScale, 0);
        const maxLineW = width * 0.92;
        const fitScale = rawTotalW > maxLineW && rawTotalW > 0 ? maxLineW / rawTotalW : 1.0;
        const totalWidth = rawTotalW * fitScale;
        ctx.font = `700 ${scaledFontPx * fitScale}px ${cssFontFamily}`;

        const placed = resolveTextCuePlacement(
          width,
          height,
          resScale,
          totalWidth,
          scaledFontPx,
          fitScale,
          item.stackIdx,
          timeMs,
          cue,
          style,
          keyframes
        );
        let cursorX = placed.cursorX;
        const baselineY = placed.baselineY;
        const kfAlpha = placed.opacity;
        const kfBlurPx = placed.blurPx;
        if (kfBlurPx > 0) {
          ctx.filter = `blur(${(kfBlurPx * resScale).toFixed(2)}px)`;
        }
        const hOrig = style.transformOrigin ?? [0.5, 0.5];
        applyCue3DAffine(
          placed.cursorX + totalWidth * hOrig[0],
          baselineY - scaledFontPx * fitScale * 0.72 + scaledFontPx * fitScale * 0.85 * hOrig[1]
        );
        const sylSpans: SyllableSpan1D[] = [];
        const hWordDeco = new Map<
          number,
          { start: number; end: number; alpha: number; progress: number; underline: boolean; strikethrough: boolean }
        >();

        for (let i = 0; i < shaped.length; i++) {
          const sg = shaped[i];
          const charFlags = fmtLookup.flagsByChar[sg.charIndexInLine];
          const wordIdx = fmtLookup.wordIndexByChar[sg.charIndexInLine];
          const anim = pipeline.evaluateGlyphAnimationWasm(
            timeSec,
            i,
            shaped.length,
            sg.sylStartSec,
            sg.sylEndSec,
            cue.startMs / 1000,
            cue.endMs / 1000,
            style.effect,
            style.effectIntensity,
            style.effectSpeed
          );

          const gx = cursorX + sg.xOffset * resScale * fitScale + anim.dx * resScale * fitScale;
          const gy = baselineY - sg.yOffset * resScale * fitScale + anim.dy * resScale * fitScale;
          const adv = sg.xAdvance * resScale * fitScale;

          if (!sg.isWhitespace) {
            sylSpans.push({
              syllableIndex: sg.syllableIndex,
              start: cursorX,
              end: cursorX + adv,
            });
            ctx.save();
            ctx.font = resolveFontDecl(scaledFontPx * fitScale, charFlags?.bold, charFlags?.italic);
            ctx.globalAlpha = Math.max(0, Math.min(1, anim.alpha * kfAlpha));
            ctx.translate(gx, gy);
            if (anim.rot !== 0) ctx.rotate(anim.rot);
            const flipY = anim.rotX ? Math.max(0.05, Math.abs(Math.cos(anim.rotX))) : 1;
            const flipX = anim.rotY ? Math.max(0.05, Math.abs(Math.cos(anim.rotY))) : 1;
            if (anim.scale !== 1 || flipX !== 1 || flipY !== 1) {
              ctx.scale(anim.scale * flipX, anim.scale * flipY);
            }

            if (sg.isMissingGlyph) {
              const boxW = Math.max(10, adv * 0.78);
              const boxH = Math.max(14, scaledFontPx * fitScale * 0.72);
              ctx.strokeStyle = rgbaCss(
                anim.karaokeProgress > 0.5 ? style.karaokeColor : style.color
              );
              ctx.lineWidth = Math.max(2, 2.5 * resScale * fitScale);
              ctx.strokeRect(2, -boxH, boxW, boxH);
            } else {
              const ch = sg.textChar || '';
              if (ch) {
                if (style.outlineWidth > 0) {
                  ctx.strokeStyle = rgbaCss(style.outlineColor);
                  ctx.lineWidth = Math.max(1, style.outlineWidth * 1.6 * resScale * fitScale);
                  ctx.lineJoin = 'round';
                  ctx.strokeText(ch, 0, 0);
                }
                ctx.fillStyle = rgbaCss(
                  anim.karaokeProgress > 0.45 ? style.karaokeColor : style.color
                );
                ctx.fillText(ch, 0, 0);
              }
            }
            ctx.restore();
            if (wordIdx > 0 && (charFlags?.underline || charFlags?.strikethrough)) {
              const prev = hWordDeco.get(wordIdx);
              if (!prev) {
                hWordDeco.set(wordIdx, {
                  start: cursorX,
                  end: cursorX + adv,
                  alpha: anim.alpha * kfAlpha,
                  progress: anim.karaokeProgress,
                  underline: Boolean(charFlags.underline),
                  strikethrough: Boolean(charFlags.strikethrough),
                });
              } else {
                prev.start = Math.min(prev.start, cursorX);
                prev.end = Math.max(prev.end, cursorX + adv);
                prev.progress = Math.max(prev.progress, anim.karaokeProgress);
              }
            }
            totalRendered++;
          }

          cursorX += adv;
        }

        if (hWordDeco.size > 0) {
          const strokeCol = rgbaCss(style.outlineColor);
          for (const wd of hWordDeco.values()) {
            const fillCol = rgbaCss(wd.progress > 0.45 ? style.karaokeColor : style.color);
            drawHorizontalDeco(
              wd.start,
              wd.end,
              baselineY,
              scaledFontPx * fitScale,
              wd.underline,
              wd.strikethrough,
              fillCol,
              strokeCol,
              wd.alpha,
              fitScale
            );
          }
        }

        const rubies = computeHorizontalRubyPlacements({
          cue,
          spans: sylSpans,
          baselineY,
          baseFontPx: scaledFontPx * fitScale,
        });
        if (rubies.length > 0) {
          drawRubyAnnotations2D(rubies, kfAlpha, fitScale);
        }
      } else {
        // Pure Canvas2D word/syllable fallback when HarfBuzz fonts are unavailable
        const segments =
          cue.syllables.length > 0
            ? cue.syllables
            : [{ id: 'syl-0', text: cue.rawText, relStartMs: 0, relEndMs: cue.endMs - cue.startMs }];
        const fullText = segments.map((s) => s.text).join('');
        const measuredW =
          typeof ctx.measureText === 'function'
            ? ctx.measureText(fullText).width
            : fullText.length * scaledFontPx * 0.55;
        const maxLineW = width * 0.92;
        const fitScale = measuredW > maxLineW && measuredW > 0 ? maxLineW / measuredW : 1.0;
        const totalWidth = measuredW * fitScale;
        ctx.font = `700 ${scaledFontPx * fitScale}px ${cssFontFamily}`;

        const placed = resolveTextCuePlacement(
          width,
          height,
          resScale,
          totalWidth,
          scaledFontPx,
          fitScale,
          item.stackIdx,
          timeMs,
          cue,
          style,
          keyframes
        );
        let cursorX = placed.cursorX;
        const baselineY = placed.baselineY;
        const kfAlpha = placed.opacity;
        const kfBlurPx = placed.blurPx;
        if (kfBlurPx > 0) {
          ctx.filter = `blur(${(kfBlurPx * resScale).toFixed(2)}px)`;
        }
        const fOrig = style.transformOrigin ?? [0.5, 0.5];
        applyCue3DAffine(
          placed.cursorX + totalWidth * fOrig[0],
          baselineY - scaledFontPx * fitScale * 0.72 + scaledFontPx * fitScale * 0.85 * fOrig[1]
        );
        const sylSpans: SyllableSpan1D[] = [];

        const cueStartSec = cue.startMs / 1000;
        let charOffset = 0;
        for (let sIdx = 0; sIdx < segments.length; sIdx++) {
          const seg = segments[sIdx];
          const sylStartSec = cueStartSec + seg.relStartMs / 1000;
          const sylEndSec = cueStartSec + seg.relEndMs / 1000;
          const anim = evaluateGlyphAnimationFallback(
            timeSec,
            sIdx,
            sylStartSec,
            sylEndSec,
            cue.startMs / 1000,
            cue.endMs / 1000,
            style.effect,
            style.effectIntensity,
            style.effectSpeed
          );

          const segStartX = cursorX;
          if (fmtLookup.hasAnyFormat) {
            const parts = seg.text.split(/(\s+)/).filter((p) => p.length > 0);
            const strokeCol = rgbaCss(style.outlineColor);
            const fillCol = rgbaCss(
              anim.karaokeProgress > 0.45 ? style.karaokeColor : style.color
            );
            const drawY = baselineY + anim.dy * resScale * fitScale;
            for (const part of parts) {
              const partChars = Array.from(part);
              const isWs = /^\s+$/.test(part);
              const flags = isWs ? undefined : fmtLookup.flagsByChar[charOffset];
              const fontDecl = resolveFontDecl(
                scaledFontPx * fitScale,
                flags?.bold,
                flags?.italic
              );
              ctx.font = fontDecl;
              const partW =
                typeof ctx.measureText === 'function'
                  ? ctx.measureText(part).width
                  : partChars.length * scaledFontPx * fitScale * 0.55;
              if (!isWs) {
                ctx.save();
                ctx.font = fontDecl;
                ctx.globalAlpha = Math.max(0, Math.min(1, anim.alpha * kfAlpha));
                if (style.outlineWidth > 0) {
                  ctx.strokeStyle = strokeCol;
                  ctx.lineWidth = Math.max(1, style.outlineWidth * 1.6 * resScale * fitScale);
                  ctx.lineJoin = 'round';
                  ctx.strokeText(part, cursorX, drawY);
                }
                ctx.fillStyle = fillCol;
                ctx.fillText(part, cursorX, drawY);
                ctx.restore();
                if (flags?.underline || flags?.strikethrough) {
                  drawHorizontalDeco(
                    cursorX,
                    cursorX + partW,
                    drawY,
                    scaledFontPx * fitScale,
                    Boolean(flags.underline),
                    Boolean(flags.strikethrough),
                    fillCol,
                    strokeCol,
                    anim.alpha * kfAlpha,
                    fitScale
                  );
                }
                totalRendered += partChars.length;
              }
              cursorX += partW;
              charOffset += partChars.length;
            }
          } else {
            const segW =
              typeof ctx.measureText === 'function'
                ? ctx.measureText(seg.text).width
                : seg.text.length * scaledFontPx * fitScale * 0.55;

            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, anim.alpha * kfAlpha));
            if (style.outlineWidth > 0) {
              ctx.strokeStyle = rgbaCss(style.outlineColor);
              ctx.lineWidth = Math.max(1, style.outlineWidth * 1.6 * resScale * fitScale);
              ctx.lineJoin = 'round';
              ctx.strokeText(seg.text, cursorX, baselineY + anim.dy * resScale * fitScale);
            }
            ctx.fillStyle = rgbaCss(
              anim.karaokeProgress > 0.45 ? style.karaokeColor : style.color
            );
            ctx.fillText(seg.text, cursorX, baselineY + anim.dy * resScale * fitScale);
            ctx.restore();

            cursorX += segW;
            const segChars = Array.from(seg.text);
            charOffset += segChars.length;
            totalRendered += segChars.filter((ch) => !/\s/.test(ch)).length;
          }

          sylSpans.push({
            syllableIndex: sIdx,
            start: segStartX,
            end: cursorX,
          });
        }

        const rubies = computeHorizontalRubyPlacements({
          cue,
          spans: sylSpans,
          baselineY,
          baseFontPx: scaledFontPx * fitScale,
        });
        if (rubies.length > 0) {
          drawRubyAnnotations2D(rubies, kfAlpha, fitScale);
        }
      }

      ctx.filter = 'none';
      ctx.restore();
    }

    return { renderedGlyphs: totalRendered, drawOrder };
  }
}
