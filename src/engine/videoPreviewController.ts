import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { BackdropMode, VideoPreviewState } from '../types/subtitleModel';

export const INITIAL_VIDEO_STATE: VideoPreviewState = {
  status: 'idle',
  sourceUrl: null,
  fileName: null,
  width: 0,
  height: 0,
  durationMs: null,
  progress: 0,
  remuxed: false,
  message: null,
  error: null,
};

const REMUX_EXTENSIONS = new Set([
  'mkv',
  'avi',
  'flv',
  'wmv',
  'ts',
  'm2ts',
  'mts',
  'divx',
  'xvid',
  'asf',
  'vob',
]);

const REMUX_MIME_PREFIXES = [
  'video/x-matroska',
  'video/matroska',
  'video/x-msvideo',
  'video/avi',
  'video/msvideo',
  'video/x-flv',
  'video/x-ms-wmv',
  'video/mp2t',
];

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx + 1).toLowerCase().trim();
}

export function needsFfmpegRemux(fileName: string, mimeType = ''): boolean {
  const ext = getFileExtension(fileName);
  if (REMUX_EXTENSIONS.has(ext)) return true;
  const mime = mimeType.toLowerCase().trim();
  return REMUX_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
}

export function isLikelyVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  const ext = getFileExtension(file.name);
  const videoExts = new Set([
    'mp4',
    'm4v',
    'webm',
    'mov',
    'ogg',
    'ogv',
    ...REMUX_EXTENSIONS,
  ]);
  return videoExts.has(ext);
}

/**
 * Automatically switches studio timeline duration to the loaded video's duration,
 * reverting to the cue-computed duration when no video is loaded.
 */
export function resolveTimelineDurationMs(
  cueDurationMs: number,
  videoDurationMs: number | null | undefined
): number {
  if (
    typeof videoDurationMs === 'number' &&
    Number.isFinite(videoDurationMs) &&
    videoDurationMs > 0
  ) {
    return Math.max(100, Math.round(videoDurationMs));
  }
  return Math.max(100, Math.round(cueDurationMs));
}

/**
 * Returns whether WebGL2 / Canvas2D should draw the synthetic test backdrop pattern.
 * When a video is loaded and Video backdrop mode is active, renderers clear to
 * transparent RGBA so the underlying HTML5 <video> layer shows through.
 */
export function shouldRenderTestBackdrop(
  debugBackdrop: boolean,
  backdropMode: BackdropMode,
  hasVideo: boolean
): boolean {
  if (hasVideo && backdropMode === 'video') return false;
  return debugBackdrop;
}

const LOCAL_FFMPEG_BASE = '/ffmpeg';
const CDN_FFMPEG_BASE = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';

export class VideoPreviewController {
  private ffmpeg: FFmpeg | null = null;
  private coreLoaded = false;
  private jobGen = 0;

  private async ensureFfmpeg(
    onStatus: (msg: string) => void,
    onProgress: (ratio: number) => void,
    activeGen: number
  ): Promise<FFmpeg> {
    if (this.ffmpeg && this.coreLoaded) {
      return this.ffmpeg;
    }

    onStatus('Loading single-threaded FFmpeg WASM…');
    onProgress(0.05);

    const ff = new FFmpeg();
    ff.on('progress', ({ progress }) => {
      if (activeGen !== this.jobGen) return;
      const clamped = Number.isFinite(progress)
        ? Math.max(0.02, Math.min(0.99, progress))
        : 0;
      onProgress(clamped);
    });

    const loadFromBase = async (baseUrl: string) => {
      const coreURL = await toBlobURL(`${baseUrl}/ffmpeg-core.js`, 'text/javascript');
      const wasmURL = await toBlobURL(`${baseUrl}/ffmpeg-core.wasm`, 'application/wasm');
      await ff.load({ coreURL, wasmURL });
    };

    try {
      await loadFromBase(LOCAL_FFMPEG_BASE);
    } catch {
      if (activeGen !== this.jobGen) {
        throw new Error('CANCELLED');
      }
      await loadFromBase(CDN_FFMPEG_BASE);
    }

    if (activeGen !== this.jobGen) {
      try {
        ff.terminate();
      } catch {
        // ignore termination error
      }
      throw new Error('CANCELLED');
    }

    this.ffmpeg = ff;
    this.coreLoaded = true;
    return ff;
  }

  public cancel(): void {
    this.jobGen++;
    if (this.ffmpeg) {
      try {
        this.ffmpeg.terminate();
      } catch {
        // ignore terminate errors
      }
      this.ffmpeg = null;
      this.coreLoaded = false;
    }
  }

  public dispose(): void {
    this.cancel();
  }

  public async prepareVideoFile(
    file: File,
    onUpdate: (patch: Partial<VideoPreviewState>) => void
  ): Promise<{ url: string; remuxed: boolean } | null> {
    const activeGen = ++this.jobGen;

    if (!needsFfmpegRemux(file.name, file.type)) {
      return {
        url: URL.createObjectURL(file),
        remuxed: false,
      };
    }

    return this.runFfmpegJob(file, 'remux', activeGen, onUpdate);
  }

  public async transcodeFallback(
    file: File,
    onUpdate: (patch: Partial<VideoPreviewState>) => void
  ): Promise<{ url: string; remuxed: boolean } | null> {
    const activeGen = ++this.jobGen;
    return this.runFfmpegJob(file, 'transcode', activeGen, onUpdate);
  }

  private async runFfmpegJob(
    file: File,
    mode: 'remux' | 'transcode',
    activeGen: number,
    onUpdate: (patch: Partial<VideoPreviewState>) => void
  ): Promise<{ url: string; remuxed: boolean } | null> {
    const ext = getFileExtension(file.name) || 'mkv';
    const inputName = `input_${activeGen}.${ext}`;
    const outputName = `output_${activeGen}.mp4`;

    onUpdate({
      status: 'loading-ffmpeg',
      fileName: file.name,
      progress: 0.04,
      message: 'Loading FFmpeg WASM core…',
      error: null,
    });

    let ff: FFmpeg;
    try {
      ff = await this.ensureFfmpeg(
        (msg) => onUpdate({ message: msg }),
        (ratio) => onUpdate({ progress: ratio }),
        activeGen
      );
    } catch (err) {
      if (activeGen !== this.jobGen || (err instanceof Error && err.message === 'CANCELLED')) {
        return null;
      }
      throw new Error(
        err instanceof Error
          ? `Failed to load FFmpeg WASM: ${err.message}`
          : 'Failed to load FFmpeg WASM core.'
      );
    }

    if (activeGen !== this.jobGen) return null;

    const isTranscode = mode === 'transcode';
    onUpdate({
      status: isTranscode ? 'transcoding' : 'remuxing',
      progress: 0.08,
      message: isTranscode
        ? `Transcoding ${file.name} to H.264/AAC MP4…`
        : `Remuxing ${ext.toUpperCase()} stream to MP4…`,
    });

    try {
      const inputBytes = await fetchFile(file);
      if (activeGen !== this.jobGen) return null;
      await ff.writeFile(inputName, inputBytes);
      if (activeGen !== this.jobGen) return null;

      const args = isTranscode
        ? [
            '-i',
            inputName,
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '26',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            'faststart',
            '-y',
            outputName,
          ]
        : [
            '-i',
            inputName,
            '-c',
            'copy',
            '-movflags',
            'faststart',
            '-y',
            outputName,
          ];

      const exitCode = await ff.exec(args);
      if (activeGen !== this.jobGen) return null;

      if (exitCode !== 0 && !isTranscode) {
        // Retry automatically with software transcode when stream copy fails
        try {
          await ff.deleteFile(inputName);
        } catch {
          // ignore cleanup failure
        }
        return this.runFfmpegJob(file, 'transcode', activeGen, onUpdate);
      }

      if (exitCode !== 0) {
        throw new Error(`FFmpeg exited with code ${exitCode}.`);
      }

      const outData = await ff.readFile(outputName);
      if (activeGen !== this.jobGen) return null;

      const bytes =
        outData instanceof Uint8Array
          ? new Uint8Array(outData)
          : new TextEncoder().encode(outData);
      if (bytes.byteLength === 0) {
        throw new Error('FFmpeg produced an empty output file.');
      }

      const blob = new Blob([bytes], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      return { url, remuxed: true };
    } catch (err) {
      if (activeGen !== this.jobGen) return null;
      throw err;
    } finally {
      try {
        await ff.deleteFile(inputName);
      } catch {
        // ignore missing temp file
      }
      try {
        await ff.deleteFile(outputName);
      } catch {
        // ignore missing temp file
      }
    }
  }
}
