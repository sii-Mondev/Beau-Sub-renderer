import assert from 'node:assert/strict';
import test from 'node:test';
import { Canvas2DFallbackRenderer } from '../src/engine/canvas2dFallbackRenderer';
import {
  getFileExtension,
  needsFfmpegRemux,
  resolveTimelineDurationMs,
  shouldRenderTestBackdrop,
} from '../src/engine/videoPreviewController';
import { WasmTextPipeline } from '../src/engine/wasmTextPipeline';
import { DEFAULT_BODY_STYLE } from '../src/parser/csSubParser';

test('needsFfmpegRemux routes MKV/AVI/legacy containers to FFmpeg WASM while keeping MP4/WebM/MOV direct', () => {
  assert.equal(getFileExtension('Episode_01.MKV'), 'mkv');
  assert.equal(needsFfmpegRemux('episode.mkv'), true);
  assert.equal(needsFfmpegRemux('fansub.AVI'), true);
  assert.equal(needsFfmpegRemux('clip.flv'), true);
  assert.equal(needsFfmpegRemux('stream.m2ts'), true);
  assert.equal(needsFfmpegRemux('video.bin', 'video/x-matroska'), true);
  assert.equal(needsFfmpegRemux('video.bin', 'video/x-msvideo'), true);

  assert.equal(needsFfmpegRemux('clip.mp4', 'video/mp4'), false);
  assert.equal(needsFfmpegRemux('clip.webm', 'video/webm'), false);
  assert.equal(needsFfmpegRemux('clip.mov', 'video/quicktime'), false);
});

test('resolveTimelineDurationMs switches automatically to loaded video duration and reverts cleanly', () => {
  assert.equal(resolveTimelineDurationMs(21000, null), 21000);
  assert.equal(resolveTimelineDurationMs(21000, undefined), 21000);
  assert.equal(resolveTimelineDurationMs(21000, 0), 21000);
  assert.equal(resolveTimelineDurationMs(21000, Number.NaN), 21000);
  assert.equal(resolveTimelineDurationMs(21000, 145620.4), 145620);
  assert.equal(resolveTimelineDurationMs(21000, 8250), 8250);
});

test('shouldRenderTestBackdrop clears canvas transparently when video mode is active and honors pattern toggle', () => {
  assert.equal(shouldRenderTestBackdrop(true, 'video', true), false);
  assert.equal(shouldRenderTestBackdrop(false, 'video', true), false);
  assert.equal(shouldRenderTestBackdrop(true, 'pattern', true), true);
  assert.equal(shouldRenderTestBackdrop(false, 'pattern', true), false);
  assert.equal(shouldRenderTestBackdrop(true, 'video', false), true);
  assert.equal(shouldRenderTestBackdrop(false, 'pattern', false), false);
});

test('Canvas2D fallback keeps stage transparent (clearRect only) when video backdrop is active', () => {
  const calls: string[] = [];
  const fakeCtx = {
    clearRect: () => calls.push('clearRect'),
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    fillRect: () => calls.push('fillRect'),
    strokeRect: () => calls.push('strokeRect'),
    beginPath: () => calls.push('beginPath'),
    moveTo: () => calls.push('moveTo'),
    lineTo: () => calls.push('lineTo'),
    stroke: () => calls.push('stroke'),
    fill: () => calls.push('fill'),
    arc: () => calls.push('arc'),
    ellipse: () => calls.push('ellipse'),
    rect: () => calls.push('rect'),
    closePath: () => calls.push('closePath'),
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    set fillStyle(_v: string | CanvasGradient) {},
    set strokeStyle(_v: string) {},
    set lineWidth(_v: number) {},
    set globalAlpha(_v: number) {},
  } as unknown as CanvasRenderingContext2D;

  const renderer = new Canvas2DFallbackRenderer();
  const pipeline = new WasmTextPipeline();
  const drawBackdrop = shouldRenderTestBackdrop(true, 'video', true);
  renderer.renderFrame(
    fakeCtx,
    1280,
    720,
    500,
    'bauhaus-grid',
    [],
    { body: DEFAULT_BODY_STYLE },
    pipeline,
    drawBackdrop,
    { bass: 0, mid: 0, treble: 0, rms: 0 },
    undefined,
    []
  );

  assert.equal(calls.includes('clearRect'), true);
  assert.equal(calls.includes('fillRect'), false);
});
