import type {
  CustomFontFormat,
  CustomFontSource,
  FontFaceRule,
  LoadedCustomFont,
} from '../types/subtitleModel';

export interface FontPipelineTarget {
  registerCustomFont: (family: string, buffer: ArrayBuffer) => boolean;
  unregisterCustomFont: (family: string) => void;
}

export interface FontFaceLike {
  family: string;
  status?: string;
  load: () => Promise<FontFaceLike>;
}

export interface FontSetLike {
  add: (face: FontFaceLike) => unknown;
  delete: (face: FontFaceLike) => boolean;
}

export interface DynamicFontLoaderOptions {
  fontFaceCtor?: new (
    family: string,
    source: string | ArrayBuffer | ArrayBufferView,
    descriptors?: { weight?: string; style?: string }
  ) => FontFaceLike;
  fontSet?: FontSetLike;
  fetchFn?: typeof fetch;
}

interface InternalFontEntry extends LoadedCustomFont {
  fontFace?: FontFaceLike;
  buffer?: ArrayBuffer;
}

export interface LoadFontFilesResult {
  loaded: LoadedCustomFont[];
  rejected: Array<{ fileName: string; reason: string }>;
}

export interface SyncFontFacesResult {
  changed: boolean;
  loaded: LoadedCustomFont[];
  errors: string[];
}

export function normalizeFontFamilyKey(name: string): string {
  return name
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function detectFontFormatFromFileName(fileName: string): CustomFontFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.ttf')) return 'truetype';
  if (lower.endsWith('.otf')) return 'opentype';
  return null;
}

export function detectFontFormatFromUrl(
  url: string,
  explicitFormat?: FontFaceRule['format']
): CustomFontFormat {
  if (explicitFormat === 'opentype') return 'opentype';
  if (explicitFormat === 'truetype') return 'truetype';
  const cleanPath = url.split(/[?#]/)[0].toLowerCase();
  if (cleanPath.endsWith('.otf')) return 'opentype';
  return 'truetype';
}

export function deriveFontFamilyFromFileName(fileName: string): string {
  const withoutExt = fileName.trim().replace(/\.(ttf|otf)$/i, '');
  const cleaned = withoutExt
    .replace(/[_]+/g, ' ')
    .replace(/[^\w\s-]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'CustomFont';
}

export function isSafeFontSrcUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  // Browsers treat "\" like "/" and drop tabs/newlines, which can disguise a URL
  if (/[\\\u0000-\u001f]/.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  // No scheme means a relative path such as "fonts/a.ttf" or "/fonts/a.ttf"
  if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('blob:') ||
    lower.startsWith('data:font/') ||
    lower.startsWith('data:application/font') ||
    lower.startsWith('data:application/x-font') ||
    lower.startsWith('data:application/octet-stream')
  ) {
    return true;
  }
  return false;
}

const SUPERSEDED_MESSAGE = 'Replaced or removed before loading finished.';

export function formatFontByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toSnapshot(entry: InternalFontEntry): LoadedCustomFont {
  return {
    id: entry.id,
    family: entry.family,
    normalizedKey: entry.normalizedKey,
    source: entry.source,
    format: entry.format,
    byteSize: entry.byteSize,
    status: entry.status,
    fileName: entry.fileName,
    srcUrl: entry.srcUrl,
    error: entry.error,
  };
}

/**
 * Dual-registers custom TTF/OTF fonts into both the browser CSS Font Loading API
 * (`new FontFace()` + `document.fonts`) and the HarfBuzz WebAssembly text pipeline.
 * All fonts are kept strictly in memory for the current session.
 */
export class DynamicFontLoader {
  private entries = new Map<string, InternalFontEntry>();
  private pending = new Map<string, Promise<LoadedCustomFont>>();
  private listeners = new Set<() => void>();
  /** Latest @font-face URL requested per family, so late downloads can be dropped */
  private wantedUrls = new Map<string, string>();
  private seq = 1;

  private readonly customFontFaceCtor?: DynamicFontLoaderOptions['fontFaceCtor'];
  private readonly customFontSet?: FontSetLike;
  private readonly customFetchFn?: typeof fetch;

  constructor(options?: DynamicFontLoaderOptions) {
    this.customFontFaceCtor = options?.fontFaceCtor;
    this.customFontSet = options?.fontSet;
    this.customFetchFn = options?.fetchFn;
  }

  private getFontFaceCtor(): DynamicFontLoaderOptions['fontFaceCtor'] | null {
    if (this.customFontFaceCtor) return this.customFontFaceCtor;
    if (typeof FontFace !== 'undefined') {
      return FontFace as unknown as DynamicFontLoaderOptions['fontFaceCtor'];
    }
    return null;
  }

  private getFontSet(): FontSetLike | null {
    if (this.customFontSet) return this.customFontSet;
    if (typeof document !== 'undefined' && document.fonts) {
      return document.fonts as unknown as FontSetLike;
    }
    return null;
  }

  private getFetchFn(): typeof fetch | null {
    if (this.customFetchFn) return this.customFetchFn;
    if (typeof fetch === 'function') return fetch;
    return null;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  public getFonts(): LoadedCustomFont[] {
    return Array.from(this.entries.values()).map(toSnapshot);
  }

  public getReadyFamilies(): string[] {
    return Array.from(this.entries.values())
      .filter((e) => e.status === 'ready')
      .map((e) => e.family);
  }

  public getKnownFamilies(): string[] {
    return Array.from(this.entries.values()).map((e) => e.family);
  }

  public async awaitReady(families?: string[]): Promise<void> {
    if (this.pending.size === 0) return;
    if (!families || families.length === 0) {
      await Promise.allSettled(Array.from(this.pending.values()));
      return;
    }
    const targets: Promise<LoadedCustomFont>[] = [];
    for (const f of families) {
      const p = this.pending.get(normalizeFontFamilyKey(f));
      if (p) targets.push(p);
    }
    if (targets.length > 0) {
      await Promise.allSettled(targets);
    }
  }

  private removeExistingBrowserFace(existing: InternalFontEntry | undefined): void {
    if (!existing?.fontFace) return;
    const fontSet = this.getFontSet();
    if (fontSet) {
      try {
        fontSet.delete(existing.fontFace);
      } catch {
        // Ignore removal errors on detached font sets
      }
    }
  }

  public async registerFontBuffer(params: {
    family: string;
    buffer: ArrayBuffer;
    format: CustomFontFormat;
    source: CustomFontSource;
    fileName?: string;
    srcUrl?: string;
    weight?: string;
    style?: string;
    pipeline?: FontPipelineTarget | null;
  }): Promise<LoadedCustomFont> {
    const family = params.family.replace(/^['"]+|['"]+$/g, '').trim() || 'CustomFont';
    const key = normalizeFontFamilyKey(family);
    const prev = this.entries.get(key);
    if (params.source === 'upload') this.wantedUrls.delete(key);

    const entry: InternalFontEntry = {
      id: prev?.id ?? `font-${this.seq++}`,
      family,
      normalizedKey: key,
      source: params.source,
      format: params.format,
      byteSize: params.buffer.byteLength,
      status: 'loading',
      fileName: params.fileName,
      srcUrl: params.srcUrl,
    };
    this.entries.set(key, entry);
    this.emit();

    const task = (async (): Promise<LoadedCustomFont> => {
      try {
        if (params.buffer.byteLength === 0) {
          throw new Error('Font file is empty.');
        }

        // 1. Register via CSS Font Loading API (new FontFace() -> document.fonts)
        let registeredFace: FontFaceLike | undefined;
        const FontFaceCtor = this.getFontFaceCtor();
        const fontSet = this.getFontSet();
        if (FontFaceCtor && fontSet) {
          const descriptors: { weight?: string; style?: string } = {};
          if (params.weight) descriptors.weight = params.weight;
          if (params.style) descriptors.style = params.style;
          const cssCopy = params.buffer.slice(0);
          const face = new FontFaceCtor(family, cssCopy, descriptors);
          const loadedFace = await face.load();
          // Removed, cleared, or replaced while loading: register nothing
          if (this.entries.get(key) !== entry) {
            return { ...toSnapshot(entry), status: 'error', error: SUPERSEDED_MESSAGE };
          }
          this.removeExistingBrowserFace(prev);
          fontSet.add(loadedFace);
          registeredFace = loadedFace;
        } else if (this.entries.get(key) !== entry) {
          return { ...toSnapshot(entry), status: 'error', error: SUPERSEDED_MESSAGE };
        }

        // 2. Dual-register the same bytes into HarfBuzz WASM for WebGL2 SDF atlas
        if (params.pipeline) {
          const hbCopy = params.buffer.slice(0);
          const ok = params.pipeline.registerCustomFont(family, hbCopy);
          if (!ok) {
            if (registeredFace && fontSet) {
              try {
                fontSet.delete(registeredFace);
              } catch {
                // ignore
              }
            }
            throw new Error(`Could not parse "${family}" as a valid TTF/OTF font.`);
          }
        }

        entry.fontFace = registeredFace;
        entry.buffer = params.buffer;
        entry.status = 'ready';
        entry.error = undefined;
        this.emit();
        return toSnapshot(entry);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : `Failed to load font "${family}".`;
        entry.status = 'error';
        entry.error = message;
        this.emit();
        return toSnapshot(entry);
      } finally {
        // A newer load for this family owns the pending slot
        if (this.entries.get(key) === entry) this.pending.delete(key);
      }
    })();

    this.pending.set(key, task);
    return task;
  }

  public async loadFontFiles(
    files: File[],
    pipeline?: FontPipelineTarget | null
  ): Promise<LoadFontFilesResult> {
    const loaded: LoadedCustomFont[] = [];
    const rejected: Array<{ fileName: string; reason: string }> = [];
    const validFiles: Array<{ file: File; format: CustomFontFormat }> = [];

    for (const file of files) {
      const format = detectFontFormatFromFileName(file.name);
      if (!format) {
        rejected.push({
          fileName: file.name,
          reason: 'Only .ttf and .otf font files are supported.',
        });
        continue;
      }
      validFiles.push({ file, format });
    }

    const results = await Promise.all(
      validFiles.map(async ({ file, format }) => {
        const family = deriveFontFamilyFromFileName(file.name);
        try {
          const buffer = await file.arrayBuffer();
          return await this.registerFontBuffer({
            family,
            buffer,
            format,
            source: 'upload',
            fileName: file.name,
            pipeline,
          });
        } catch (err) {
          return {
            id: `err-${this.seq++}`,
            family,
            normalizedKey: normalizeFontFamilyKey(family),
            source: 'upload' as const,
            format,
            byteSize: file.size,
            status: 'error' as const,
            fileName: file.name,
            error:
              err instanceof Error
                ? err.message
                : `Failed reading "${file.name}".`,
          };
        }
      })
    );

    for (const r of results) {
      if (r.status === 'ready') {
        loaded.push(r);
      } else {
        rejected.push({
          fileName: r.fileName ?? r.family,
          reason: r.error ?? 'Font load failed.',
        });
      }
    }

    return { loaded, rejected };
  }

  public async syncDocumentFontFaces(
    fontFaces: FontFaceRule[],
    pipeline?: FontPipelineTarget | null
  ): Promise<SyncFontFacesResult> {
    const loaded: LoadedCustomFont[] = [];
    const errors: string[] = [];
    let changed = false;

    const fetchFn = this.getFetchFn();
    const tasks: Promise<void>[] = [];

    for (const ff of fontFaces) {
      const family = ff.family.trim();
      const srcUrl = ff.srcUrl.trim();
      if (!family || !srcUrl) continue;

      const key = normalizeFontFamilyKey(family);
      const existing = this.entries.get(key);
      // Skip if already loaded/loading from the same URL or uploaded locally
      if (existing) {
        if (existing.source === 'upload' && existing.status === 'ready') continue;
        if (
          existing.srcUrl === srcUrl &&
          (existing.status === 'ready' || existing.status === 'loading')
        ) {
          if (this.pending.has(key)) {
            tasks.push(
              this.pending.get(key)!.then(() => undefined)
            );
          }
          continue;
        }
      }

      if (!isSafeFontSrcUrl(srcUrl)) {
        errors.push(`Blocked unsafe @font-face URL for "${family}".`);
        continue;
      }

      if (!fetchFn) {
        errors.push(`Cannot fetch @font-face "${family}": fetch unavailable.`);
        continue;
      }

      const format = detectFontFormatFromUrl(srcUrl, ff.format);
      this.wantedUrls.set(key, srcUrl);
      tasks.push(
        (async () => {
          try {
            const resp = await fetchFn(srcUrl);
            if (!resp.ok) {
              throw new Error(`HTTP ${resp.status} loading "${srcUrl}"`);
            }
            const buffer = await resp.arrayBuffer();
            if (this.wantedUrls.get(key) !== srcUrl) return;
            const res = await this.registerFontBuffer({
              family,
              buffer,
              format,
              source: 'url',
              srcUrl,
              weight: ff.weight,
              style: ff.style,
              pipeline,
            });
            changed = true;
            if (res.status === 'ready') {
              loaded.push(res);
            } else if (res.error && res.error !== SUPERSEDED_MESSAGE) {
              errors.push(res.error);
            }
          } catch (err) {
            if (this.wantedUrls.get(key) !== srcUrl) return;
            const msg =
              err instanceof Error
                ? err.message
                : `Failed to fetch @font-face "${family}".`;
            errors.push(msg);
            const errEntry: InternalFontEntry = {
              id: existing?.id ?? `font-${this.seq++}`,
              family,
              normalizedKey: key,
              source: 'url',
              format,
              byteSize: 0,
              status: 'error',
              srcUrl,
              error: msg,
              fontFace: this.entries.get(key)?.fontFace,
            };
            this.entries.set(key, errEntry);
            changed = true;
            this.emit();
          }
        })()
      );
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }

    return { changed, loaded, errors };
  }

  public removeFont(normalizedKey: string, pipeline?: FontPipelineTarget | null): boolean {
    const entry = this.entries.get(normalizedKey);
    if (!entry) return false;
    this.removeExistingBrowserFace(entry);
    pipeline?.unregisterCustomFont(entry.family);
    this.entries.delete(normalizedKey);
    this.pending.delete(normalizedKey);
    this.wantedUrls.delete(normalizedKey);
    this.emit();
    return true;
  }

  public clearAll(pipeline?: FontPipelineTarget | null): void {
    for (const entry of this.entries.values()) {
      this.removeExistingBrowserFace(entry);
      pipeline?.unregisterCustomFont(entry.family);
    }
    this.entries.clear();
    this.pending.clear();
    this.wantedUrls.clear();
    this.emit();
  }
}
