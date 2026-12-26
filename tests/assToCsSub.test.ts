import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assAlignmentToCss,
  convertAssDrawingToSvgPath,
  convertAssToCsSub,
  convertAssToCsSubAsync,
  DEFAULT_SAMPLE_ASS,
  extractAssFontNames,
  parseAssAlpha,
  parseAssColor,
  parseAssTimestampMs,
} from '../src/converter/assToCsSub';
import {
  buildGoogleFontsCss2Url,
  clearGoogleFontsLookupCache,
  resolveFontFamilies,
  type AssFontResolution,
} from '../src/converter/googleFontsLookup';
import { isValidSvgPathData, parseCsSubSource } from '../src/parser/csSubParser';

test('parseAssColor swaps BGR to RGB and inverts alpha channel', () => {
  const opaqueOrange = parseAssColor('&H0008B3EA&');
  assert.ok(opaqueOrange);
  assert.equal(opaqueOrange.hex, '#EAB308');
  assert.equal(opaqueOrange.cssOpacity, 1);

  const halfTransparentRed = parseAssColor('&H800000FF&');
  assert.ok(halfTransparentRed);
  assert.equal(halfTransparentRed.rgbHex, '#FF0000');
  assert.equal(halfTransparentRed.hex, '#FF00007F');
  assert.ok(Math.abs(halfTransparentRed.cssOpacity - 127 / 255) < 0.001);

  const fullyTransparent = parseAssColor('&HFF112233');
  assert.ok(fullyTransparent);
  assert.equal(fullyTransparent.hex, '#33221100');
  assert.equal(fullyTransparent.cssOpacity, 0);

  const shortHex = parseAssColor('&H00FF00&');
  assert.ok(shortHex);
  assert.equal(shortHex.hex, '#00FF00');
});

test('parseAssAlpha maps ASS opacity bytes cleanly', () => {
  assert.equal(parseAssAlpha('&H00&'), 1);
  assert.equal(parseAssAlpha('&HFF&'), 0);
  assert.ok(Math.abs((parseAssAlpha('&H80&') ?? -1) - 127 / 255) < 0.001);
});

test('parseAssTimestampMs converts centisecond ASS times accurately', () => {
  assert.equal(parseAssTimestampMs('0:00:00.00'), 0);
  assert.equal(parseAssTimestampMs('0:00:03.90'), 3900);
  assert.equal(parseAssTimestampMs('0:01:23.45'), 83450);
  assert.equal(parseAssTimestampMs('1:02:03.05'), 3723050);
  assert.equal(parseAssTimestampMs('bad-time'), null);
});

test('assAlignmentToCss maps numpad 1..9 alignments correctly', () => {
  assert.deepEqual(assAlignmentToCss(1), { align: 'left', vAlign: 'bottom' });
  assert.deepEqual(assAlignmentToCss(2), { align: 'center', vAlign: 'bottom' });
  assert.deepEqual(assAlignmentToCss(5), { align: 'center', vAlign: 'middle' });
  assert.deepEqual(assAlignmentToCss(9), { align: 'right', vAlign: 'top' });
});

test('convertAssDrawingToSvgPath handles \\p1 and \\p2 coordinate scaling and closing', () => {
  const tri = convertAssDrawingToSvgPath('m 70 0 l 140 120 l 0 120 c', 1, 2);
  assert.ok(tri);
  assert.ok(isValidSvgPathData(tri.d));
  assert.equal(tri.viewBox, '0 0 144 124');
  assert.ok(tri.d.includes('Z'));

  const scaled = convertAssDrawingToSvgPath('m 0 0 l 200 0 l 200 100 l 0 100 c', 2, 0);
  assert.ok(scaled);
  assert.equal(scaled.viewBox, '0 0 100 50');

  const bezier = convertAssDrawingToSvgPath('m 0 0 b 20 50 80 50 100 0', 1, 0);
  assert.ok(bezier);
  assert.ok(bezier.d.includes('C '));
  assert.ok(isValidSvgPathData(bezier.d));
});

test('extractAssFontNames collects style fonts and inline \\fn overrides uniquely', () => {
  const fonts = extractAssFontNames(DEFAULT_SAMPLE_ASS);
  assert.ok(fonts.includes('DejaVuSans-Bold'));
  assert.ok(fonts.includes('Montserrat'));
  assert.ok(fonts.includes('LegacyFansubProX'));
  assert.ok(fonts.includes('DejaVuSerif-Bold'));
});

test('Google Fonts lookup resolves bundled, verifies hits, and falls back to DejaVuSans on miss', async () => {
  const cache = new Map<string, AssFontResolution>();
  const mockFetch = async (input: string | URL | Request): Promise<Response> => {
    const url = String(input);
    if (url === buildGoogleFontsCss2Url('Montserrat')) {
      return new Response('@font-face { font-family: "Montserrat"; src: url(x.woff2); }', {
        status: 200,
        headers: { 'Content-Type': 'text/css' },
      });
    }
    return new Response('Not found', { status: 404 });
  };

  const map = await resolveFontFamilies(
    ['DejaVuSans-Bold', 'Montserrat', 'MissingFansubFont'],
    { fetchFn: mockFetch as typeof fetch, cache }
  );

  assert.equal(map.get('dejavusans-bold')?.status, 'bundled');
  assert.equal(map.get('dejavusans-bold')?.resolvedName, 'DejaVuSans-Bold');

  assert.equal(map.get('montserrat')?.status, 'google-font');
  assert.equal(map.get('montserrat')?.resolvedName, 'Montserrat');

  assert.equal(map.get('missingfansubfont')?.status, 'fallback');
  assert.equal(map.get('missingfansubfont')?.resolvedName, 'DejaVuSans');
  assert.ok(map.get('missingfansubfont')?.warning?.includes('DejaVuSans'));

  // Calling again uses cache without failing
  const second = await convertAssToCsSubAsync(DEFAULT_SAMPLE_ASS, {
    fetchFn: async () => {
      throw new Error('Should not refetch cached fonts');
    },
    cache,
  });
  assert.equal(second.summary.googleFontCount, 1);
  assert.ok(second.summary.fontFallbackCount >= 1);
});

test('convertAssToCsSub converts styles, karaoke, overrides, drawings, strips unsupported tags, and round-trips through parseCsSubSource', () => {
  clearGoogleFontsLookupCache();
  const fontMap = new Map<string, AssFontResolution>([
    [
      'montserrat',
      {
        originalName: 'Montserrat',
        resolvedName: 'Montserrat',
        status: 'google-font',
      },
    ],
    [
      'legacyfansubprox',
      {
        originalName: 'LegacyFansubProX',
        resolvedName: 'DejaVuSans',
        status: 'fallback',
        warning: 'Font "LegacyFansubProX" was not found on Google Fonts. Falling back to DejaVuSans.',
      },
    ],
  ]);

  const res = convertAssToCsSub(DEFAULT_SAMPLE_ASS, { fontResolutions: fontMap });

  assert.equal(res.summary.playResX, 1920);
  assert.equal(res.summary.playResY, 1080);
  assert.equal(res.summary.styleCount, 3);
  assert.equal(res.summary.dialogueCount, 4);
  assert.equal(res.summary.svgCueCount, 1);
  assert.equal(res.summary.commentCount, 1);
  assert.ok(res.summary.karaokeSyllableCount >= 10);

  // Verify generated .cssub contains expected constructs
  assert.ok(res.cssubSource.includes('font-family: Montserrat;'));
  assert.ok(res.cssubSource.includes('font-family: DejaVuSans;'));
  assert.ok(res.cssubSource.includes('syllable ='));
  assert.ok(res.cssubSource.includes('syllabletime ='));
  assert.ok(res.cssubSource.includes('<svg id="svg#001"'));
  assert.ok(res.cssubSource.includes('shape: path;'));
  assert.ok(res.cssubSource.includes('view-box:'));
  assert.ok(res.cssubSource.includes('layer: 2;'));
  // Ensure raw override braces never leaked into dialogue text
  assert.ok(!res.cssubSource.includes('\\kf'));
  assert.ok(!res.cssubSource.includes('\\fad'));
  assert.ok(!res.cssubSource.includes('\\move('));
  assert.ok(!res.cssubSource.includes('\\blur'));

  // Verify unified @keyframes emitted for \move, \fad, and \blur transition, plus font fallback warning
  assert.ok(res.cssubSource.includes('@keyframes assMove_'));
  assert.ok(res.cssubSource.includes('@keyframes assFade_'));
  assert.ok(res.cssubSource.includes('@keyframes assBlur_'));
  assert.ok(res.cssubSource.includes('12.5%'));
  assert.ok(res.cssubSource.includes('62.5%'));
  assert.ok(res.diagnostics.some((d) => d.message.includes('@keyframes assMove_') && d.severity === 'info'));
  assert.ok(res.diagnostics.some((d) => d.message.includes('@keyframes assFade_') && d.severity === 'info'));
  assert.ok(res.diagnostics.some((d) => d.message.includes('@keyframes assBlur_') && d.severity === 'info'));
  assert.ok(res.diagnostics.some((d) => d.category === 'font' && d.severity === 'warning'));

  // Verify zero parse errors on canonical csSub round-trip
  const reparsed = parseCsSubSource(res.cssubSource);
  const errors = reparsed.diagnostics.filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0, `Unexpected parse errors: ${JSON.stringify(errors)}`);
  assert.equal(reparsed.cues.length, 4);
  assert.equal(reparsed.svgCues.length, 1);
  assert.equal(reparsed.svgCues[0].layer, 2);

  // Verify karaoke cue timings round-trip
  const firstCue = reparsed.cues[0];
  assert.equal(firstCue.rawText, 'Form follows function');
  assert.equal(firstCue.syllables.length, 5);
  assert.equal(firstCue.syllables[0].relEndMs - firstCue.syllables[0].relStartMs, 650);
});

test('convertAssToCsSub scales coordinates against non-1080p PlayResX/PlayResY', () => {
  const ass = `[Script Info]
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVuSans,40,&H00FFFFFF,&H0000FFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,2,2,20,20,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\pos(640,360)\\fs48\\c&H001E38D9&}Scaled Cue
`;
  const res = convertAssToCsSub(ass);
  assert.ok(res.cssubSource.includes('left: 50%;'));
  assert.ok(res.cssubSource.includes('top: 50%;'));
  assert.ok(res.cssubSource.includes('font-size: 72px;')); // 48 * (1080 / 720) = 72
  assert.ok(res.cssubSource.includes('color: #D9381E;'));
  assert.equal(res.document.cues.length, 1);
  assert.equal(res.document.diagnostics.filter((d) => d.severity === 'error').length, 0);
});
