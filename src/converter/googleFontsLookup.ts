export const BUNDLED_STUDIO_FONTS = [
  'DejaVuSans-Bold',
  'DejaVuSans',
  'DejaVuSerif-Bold',
  'JetBrainsMono-Bold',
] as const;

export type BundledStudioFont = (typeof BUNDLED_STUDIO_FONTS)[number];

export type AssFontStatus = 'bundled' | 'google-font' | 'fallback' | 'pending';

export interface AssFontResolution {
  originalName: string;
  resolvedName: string;
  status: AssFontStatus;
  googleFontsUrl?: string;
  warning?: string;
}

export interface FontLookupOptions {
  fetchFn?: typeof fetch;
  cache?: Map<string, AssFontResolution>;
}

const FALLBACK_FONT: BundledStudioFont = 'DejaVuSans';

const BUNDLED_ALIASES: Record<string, BundledStudioFont> = {
  dejavusans: 'DejaVuSans',
  'dejavu sans': 'DejaVuSans',
  'dejavusans-regular': 'DejaVuSans',
  'dejavusans-bold': 'DejaVuSans-Bold',
  'dejavusans bold': 'DejaVuSans-Bold',
  'dejavu sans bold': 'DejaVuSans-Bold',
  'dejavuserif-bold': 'DejaVuSerif-Bold',
  'dejavuserif bold': 'DejaVuSerif-Bold',
  'dejavu serif bold': 'DejaVuSerif-Bold',
  'jetbrainsmono-bold': 'JetBrainsMono-Bold',
  'jetbrainsmono bold': 'JetBrainsMono-Bold',
  'jetbrains mono bold': 'JetBrainsMono-Bold',
  'jetbrains mono': 'JetBrainsMono-Bold',
};

const sessionFontCache = new Map<string, AssFontResolution>();

export function normalizeFontKey(rawName: string): string {
  return rawName.replace(/['"]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanFontName(rawName: string): string {
  return rawName.replace(/['"]/g, '').trim().replace(/\s+/g, ' ');
}

export function matchBundledStudioFont(rawName: string): BundledStudioFont | null {
  const key = normalizeFontKey(rawName);
  if (!key) return FALLBACK_FONT;
  if (BUNDLED_ALIASES[key]) return BUNDLED_ALIASES[key];
  const exact = BUNDLED_STUDIO_FONTS.find((f) => f.toLowerCase() === key);
  return exact ?? null;
}

export function buildGoogleFontsCss2Url(familyName: string): string {
  const encoded = encodeURIComponent(cleanFontName(familyName)).replace(/%20/g, '+');
  return `https://fonts.googleapis.com/css2?family=${encoded}&display=swap`;
}

export function peekCachedFontResolution(
  rawName: string,
  cache: Map<string, AssFontResolution> = sessionFontCache
): AssFontResolution {
  const cleaned = cleanFontName(rawName) || FALLBACK_FONT;
  const bundled = matchBundledStudioFont(cleaned);
  if (bundled) {
    return {
      originalName: cleaned,
      resolvedName: bundled,
      status: 'bundled',
    };
  }
  const cached = cache.get(normalizeFontKey(cleaned));
  if (cached) return cached;

  return {
    originalName: cleaned,
    resolvedName: FALLBACK_FONT,
    status: 'pending',
    googleFontsUrl: buildGoogleFontsCss2Url(cleaned),
  };
}

export function clearGoogleFontsLookupCache(): void {
  sessionFontCache.clear();
}

export async function resolveFontFamily(
  rawName: string,
  options?: FontLookupOptions
): Promise<AssFontResolution> {
  const cleaned = cleanFontName(rawName);
  if (!cleaned) {
    return {
      originalName: FALLBACK_FONT,
      resolvedName: FALLBACK_FONT,
      status: 'bundled',
    };
  }

  const bundled = matchBundledStudioFont(cleaned);
  if (bundled) {
    return {
      originalName: cleaned,
      resolvedName: bundled,
      status: 'bundled',
    };
  }

  const cache = options?.cache ?? sessionFontCache;
  const key = normalizeFontKey(cleaned);
  const existing = cache.get(key);
  if (existing) {
    return existing;
  }

  const url = buildGoogleFontsCss2Url(cleaned);
  const fetchImpl = options?.fetchFn ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);

  if (!fetchImpl) {
    const fallback: AssFontResolution = {
      originalName: cleaned,
      resolvedName: FALLBACK_FONT,
      status: 'fallback',
      googleFontsUrl: url,
      warning: `Font "${cleaned}" could not be verified on Google Fonts (fetch unavailable). Falling back to ${FALLBACK_FONT}.`,
    };
    cache.set(key, fallback);
    return fallback;
  }

  try {
    const res = await fetchImpl(url, { method: 'GET' });
    if (!res.ok) {
      const fallback: AssFontResolution = {
        originalName: cleaned,
        resolvedName: FALLBACK_FONT,
        status: 'fallback',
        googleFontsUrl: url,
        warning: `Font "${cleaned}" was not found on Google Fonts (HTTP ${res.status}). Falling back to ${FALLBACK_FONT}.`,
      };
      cache.set(key, fallback);
      return fallback;
    }

    const cssText = await res.text();
    if (!/@font-face/i.test(cssText)) {
      const fallback: AssFontResolution = {
        originalName: cleaned,
        resolvedName: FALLBACK_FONT,
        status: 'fallback',
        googleFontsUrl: url,
        warning: `Font "${cleaned}" returned no @font-face definition from Google Fonts. Falling back to ${FALLBACK_FONT}.`,
      };
      cache.set(key, fallback);
      return fallback;
    }

    const matched: AssFontResolution = {
      originalName: cleaned,
      resolvedName: cleaned,
      status: 'google-font',
      googleFontsUrl: url,
    };
    cache.set(key, matched);
    return matched;
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'network error';
    const fallback: AssFontResolution = {
      originalName: cleaned,
      resolvedName: FALLBACK_FONT,
      status: 'fallback',
      googleFontsUrl: url,
      warning: `Google Fonts lookup failed for "${cleaned}" (${detail}). Falling back to ${FALLBACK_FONT}.`,
    };
    cache.set(key, fallback);
    return fallback;
  }
}

export async function resolveFontFamilies(
  names: string[],
  options?: FontLookupOptions
): Promise<Map<string, AssFontResolution>> {
  const uniqueByKey = new Map<string, string>();
  for (const name of names) {
    const cleaned = cleanFontName(name);
    if (!cleaned) continue;
    const key = normalizeFontKey(cleaned);
    if (!uniqueByKey.has(key)) {
      uniqueByKey.set(key, cleaned);
    }
  }

  const result = new Map<string, AssFontResolution>();
  const entries = Array.from(uniqueByKey.entries());
  const resolvedList = await Promise.all(
    entries.map(([, original]) => resolveFontFamily(original, options))
  );

  for (let i = 0; i < entries.length; i++) {
    result.set(entries[i][0], resolvedList[i]);
  }
  return result;
}
