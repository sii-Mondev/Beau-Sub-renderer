import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DynamicFontLoader,
  deriveFontFamilyFromFileName,
  detectFontFormatFromFileName,
  detectFontFormatFromUrl,
  isSafeFontSrcUrl,
  type FontFaceLike,
  type FontPipelineTarget,
  type FontSetLike,
} from '../src/engine/dynamicFontLoader';
import { WasmTextPipeline, type LoadedFontLike } from '../src/engine/wasmTextPipeline';
import {
  parseCsSubSource,
  serializeCsSubDocument,
} from '../src/parser/csSubParser';

function makeFakeEnv() {
  const events: string[] = [];
  const addedFaces: FontFaceLike[] = [];
  const registeredBuffers = new Map<string, ArrayBuffer>();
  const unregisteredFamilies: string[] = [];

  class FakeFontFace implements FontFaceLike {
    public family: string;
    public source: string | ArrayBuffer | ArrayBufferView;
    public descriptors?: { weight?: string; style?: string };
    public status = 'unloaded';

    constructor(
      family: string,
      source: string | ArrayBuffer | ArrayBufferView,
      descriptors?: { weight?: string; style?: string }
    ) {
      this.family = family;
      this.source = source;
      this.descriptors = descriptors;
      events.push(`ctor:${family}`);
    }

    async load(): Promise<FontFaceLike> {
      events.push(`load-start:${this.family}`);
      await Promise.resolve();
      this.status = 'loaded';
      events.push(`load-end:${this.family}`);
      return this;
    }
  }

  const fontSet: FontSetLike = {
    add(face: FontFaceLike) {
      events.push(`add:${face.family}`);
      addedFaces.push(face);
    },
    delete(face: FontFaceLike) {
      const idx = addedFaces.indexOf(face);
      if (idx === -1) return false;
      addedFaces.splice(idx, 1);
      events.push(`delete:${face.family}`);
      return true;
    },
  };

  const pipeline: FontPipelineTarget = {
    registerCustomFont(family: string, buffer: ArrayBuffer): boolean {
      events.push(`hb-register:${family}`);
      registeredBuffers.set(family, buffer);
      return true;
    },
    unregisterCustomFont(family: string): void {
      events.push(`hb-unregister:${family}`);
      registeredBuffers.delete(family);
      unregisteredFamilies.push(family);
    },
  };

  return {
    events,
    addedFaces,
    registeredBuffers,
    unregisteredFamilies,
    FakeFontFace,
    fontSet,
    pipeline,
  };
}

function makeFakeFontFile(name: string, byteSize = 64): File {
  const bytes = new Uint8Array(byteSize);
  for (let i = 0; i < byteSize; i++) bytes[i] = i % 256;
  return new File([bytes], name, { type: 'application/octet-stream' });
}

test('format detection, family derivation, and font src URL safety', () => {
  assert.equal(detectFontFormatFromFileName('MyDisplay.ttf'), 'truetype');
  assert.equal(detectFontFormatFromFileName('MyDisplay.OTF'), 'opentype');
  assert.equal(detectFontFormatFromFileName('font.woff2'), null);
  assert.equal(detectFontFormatFromFileName('malware.exe'), null);

  assert.equal(detectFontFormatFromUrl('/fonts/Brand.otf?v=2'), 'opentype');
  assert.equal(detectFontFormatFromUrl('/fonts/Brand.ttf'), 'truetype');
  assert.equal(detectFontFormatFromUrl('/fonts/NoExt', 'opentype'), 'opentype');

  assert.equal(deriveFontFamilyFromFileName('My_Cool-Font.ttf'), 'My Cool-Font');
  assert.equal(deriveFontFamilyFromFileName('HeroDisplay.otf'), 'HeroDisplay');
  assert.equal(deriveFontFamilyFromFileName('___.ttf'), 'CustomFont');

  assert.equal(isSafeFontSrcUrl('https://cdn.example.com/font.ttf'), true);
  assert.equal(isSafeFontSrcUrl('http://localhost:3000/fonts/test.otf'), true);
  assert.equal(isSafeFontSrcUrl('/fonts/local.ttf'), true);
  assert.equal(isSafeFontSrcUrl('./assets/local.otf'), true);
  assert.equal(isSafeFontSrcUrl('../assets/local.ttf'), true);
  assert.equal(isSafeFontSrcUrl('blob:https://example.com/1234'), true);
  assert.equal(isSafeFontSrcUrl('data:font/ttf;base64,AAAA'), true);

  assert.equal(isSafeFontSrcUrl('fonts/local.ttf'), true);
  assert.equal(isSafeFontSrcUrl('javascript:alert(1)'), false);
  assert.equal(isSafeFontSrcUrl('java\tscript:alert(1)'), false);
  assert.equal(isSafeFontSrcUrl('java\nscript:alert(1)'), false);
  assert.equal(isSafeFontSrcUrl('\\\\evil.example.com\\font.ttf'), false);
  assert.equal(isSafeFontSrcUrl('\\/evil.example.com/font.ttf'), false);
  assert.equal(isSafeFontSrcUrl('//evil.example.com/font.ttf'), false);
  assert.equal(isSafeFontSrcUrl('file:///etc/passwd'), false);
  assert.equal(isSafeFontSrcUrl(''), false);
});

test('DynamicFontLoader dual-loads TTF/OTF files in order and rejects unsupported files', async () => {
  const env = makeFakeEnv();
  const loader = new DynamicFontLoader({
    fontFaceCtor: env.FakeFontFace,
    fontSet: env.fontSet,
  });

  const ttf = makeFakeFontFile('Brand_Sans.ttf', 80);
  const otf = makeFakeFontFile('Display.otf', 96);
  const bad = makeFakeFontFile('unsupported.woff', 32);

  const result = await loader.loadFontFiles([ttf, otf, bad], env.pipeline);

  assert.equal(result.loaded.length, 2);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].fileName, 'unsupported.woff');
  assert.equal(env.addedFaces.length, 2);
  assert.equal(env.registeredBuffers.size, 2);

  // Verify load completes before FontSet.add and HarfBuzz registration
  const loadEndIdx = env.events.indexOf('load-end:Brand Sans');
  const addIdx = env.events.indexOf('add:Brand Sans');
  const hbIdx = env.events.indexOf('hb-register:Brand Sans');
  assert.ok(loadEndIdx !== -1 && addIdx > loadEndIdx && hbIdx > addIdx);

  // Verify buffer passed to FontFace is a separate copy from HarfBuzz buffer
  const added = env.addedFaces.find((f) => f.family === 'Brand Sans') as
    | (FontFaceLike & { source: ArrayBuffer })
    | undefined;
  const hbBuf = env.registeredBuffers.get('Brand Sans');
  assert.ok(added && hbBuf);
  assert.notEqual(added.source, hbBuf);
  assert.equal(added.source.byteLength, 80);
  assert.equal(hbBuf.byteLength, 80);

  assert.deepEqual(loader.getReadyFamilies(), ['Brand Sans', 'Display']);
});

test('DynamicFontLoader.syncDocumentFontFaces fetches once, deduplicates, blocks unsafe URLs, and handles HTTP errors', async () => {
  const env = makeFakeEnv();
  const fetchedUrls: string[] = [];

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    fetchedUrls.push(url);
    if (url.includes('missing.ttf')) {
      return new Response(null, { status: 404 });
    }
    return new Response(new Uint8Array([0, 1, 2, 3, 4, 5]), { status: 200 });
  };

  const loader = new DynamicFontLoader({
    fontFaceCtor: env.FakeFontFace,
    fontSet: env.fontSet,
    fetchFn: mockFetch,
  });

  // Upload a local font first — @font-face for the same family should not overwrite it
  await loader.loadFontFiles([makeFakeFontFile('LocalHero.ttf', 48)], env.pipeline);

  const first = await loader.syncDocumentFontFaces(
    [
      { family: 'LocalHero', srcUrl: 'https://cdn.example.com/local.ttf', format: 'truetype' },
      { family: 'CinemaDisplay', srcUrl: 'https://cdn.example.com/cinema.otf', format: 'opentype' },
      { family: 'UnsafeFont', srcUrl: 'javascript:alert(1)' },
      { family: 'MissingFont', srcUrl: 'https://cdn.example.com/missing.ttf', format: 'truetype' },
    ],
    env.pipeline
  );

  assert.equal(first.changed, true);
  assert.equal(first.loaded.length, 1);
  assert.equal(first.loaded[0].family, 'CinemaDisplay');
  assert.ok(first.errors.some((e) => e.toLowerCase().includes('unsafe')));
  assert.ok(first.errors.some((e) => e.includes('HTTP 404')));
  assert.deepEqual(fetchedUrls, [
    'https://cdn.example.com/cinema.otf',
    'https://cdn.example.com/missing.ttf',
  ]);

  // Second sync with the same ready @font-face should not refetch it
  const second = await loader.syncDocumentFontFaces(
    [{ family: 'CinemaDisplay', srcUrl: 'https://cdn.example.com/cinema.otf', format: 'opentype' }],
    env.pipeline
  );
  assert.equal(second.changed, false);
  assert.equal(fetchedUrls.length, 2);
});

test('DynamicFontLoader removeFont and clearAll clean up FontSet and pipeline', async () => {
  const env = makeFakeEnv();
  const loader = new DynamicFontLoader({
    fontFaceCtor: env.FakeFontFace,
    fontSet: env.fontSet,
  });

  await loader.loadFontFiles(
    [makeFakeFontFile('Alpha.ttf'), makeFakeFontFile('Beta.otf')],
    env.pipeline
  );

  const alpha = loader.getFonts().find((f) => f.family === 'Alpha');
  assert.ok(alpha);
  assert.equal(loader.removeFont(alpha.normalizedKey, env.pipeline), true);
  assert.equal(env.addedFaces.length, 1);
  assert.deepEqual(env.unregisteredFamilies, ['Alpha']);

  loader.clearAll(env.pipeline);
  assert.equal(loader.getFonts().length, 0);
  assert.equal(env.addedFaces.length, 0);
  assert.deepEqual(env.unregisteredFamilies, ['Alpha', 'Beta']);
});

test('parseCsSubSource parses @font-face, recognizes custom/known fonts, warns on unknown, and round-trips', () => {
  const src = `<doctype csSub>
<meta charset=utf-8>
<body>
  <span id="c1" class="hero">Dynamic Font Title
    time = 00:00.500, 3.000
  </span>
  <span id="c2" class="uploaded">Session Font Line
    time = 00:04.000, 2.500
  </span>
  <span id="c3" class="missing">Unknown Font Line
    time = 00:07.000, 2.000
  </span>
</body>
<styles>
@font-face {
  font-family: "CinemaDisplay";
  src: url("https://cdn.example.com/CinemaDisplay.otf") format("opentype");
  font-weight: 700;
  font-style: normal;
}
@font-face {
  font-family: "BadFont";
  src: url("javascript:alert(1)");
}
body {
  font-family: DejaVuSans-Bold;
}
.hero {
  font-family: "cinemadisplay";
}
.uploaded {
  font-family: "SessionSans";
}
.missing {
  font-family: "CompletelyMissingFont";
}
</styles>`;

  const doc = parseCsSubSource(src, { knownFonts: ['SessionSans'] });

  assert.ok(doc.fontFaces);
  assert.equal(doc.fontFaces.length, 1);
  assert.equal(doc.fontFaces[0].family, 'CinemaDisplay');
  assert.equal(doc.fontFaces[0].format, 'opentype');
  assert.equal(doc.fontFaces[0].weight, '700');
  assert.equal(doc.fontFaces[0].style, 'normal');

  assert.equal(doc.styles['.hero'].fontFamily, 'CinemaDisplay');
  assert.equal(doc.styles['.uploaded'].fontFamily, 'SessionSans');
  // Unknown font falls back to body fontFamily
  assert.equal(doc.styles['.missing'].fontFamily, 'DejaVuSans-Bold');

  // Verify warning for unsafe @font-face and unknown font, but NOT for CinemaDisplay or SessionSans
  assert.ok(doc.diagnostics.some((d) => d.message.includes('BadFont')));
  assert.ok(doc.diagnostics.some((d) => d.message.includes('CompletelyMissingFont')));
  assert.equal(
    doc.diagnostics.some((d) => d.message.includes('CinemaDisplay')),
    false
  );
  assert.equal(
    doc.diagnostics.some((d) => d.message.includes('SessionSans')),
    false
  );

  // Round-trip serialization preserves @font-face
  const serialized = serializeCsSubDocument(doc);
  assert.ok(serialized.includes('@font-face {'));
  assert.ok(serialized.includes('font-family: "CinemaDisplay";'));
  assert.ok(serialized.includes('format("opentype")'));

  const reparsed = parseCsSubSource(serialized, { knownFonts: ['SessionSans'] });
  assert.equal(reparsed.fontFaces?.length, 1);
  assert.equal(reparsed.fontFaces?.[0].family, 'CinemaDisplay');
  assert.equal(reparsed.styles['.hero'].fontFamily, 'CinemaDisplay');
});

test('WasmTextPipeline resolves custom fonts case-insensitively and protects bundled fonts from unregister', () => {
  const pipeline = new WasmTextPipeline();
  const makeMockFont = (upem: number): LoadedFontLike => ({
    upem,
    font: {
      glyphToJson: () => [],
      glyphExtents: () => null,
    },
  });

  pipeline.registerFontForTesting('DejaVuSans-Bold', makeMockFont(2048));
  pipeline.registerFontForTesting('BrandDisplay', makeMockFont(1000));

  assert.equal(pipeline.resolveFont('branddisplay').key, 'BrandDisplay');
  assert.equal(pipeline.resolveFont('BRANDDISPLAY').loaded?.upem, 1000);
  assert.equal(pipeline.resolveFont('DoesNotExist').key, 'DejaVuSans-Bold');

  // Bundled font cannot be unregistered
  pipeline.unregisterCustomFont('DejaVuSans-Bold');
  assert.equal(pipeline.resolveFont('DejaVuSans-Bold').loaded?.upem, 2048);

  // Custom font unregisters cleanly and falls back to bundled font
  pipeline.unregisterCustomFont('branddisplay');
  assert.equal(pipeline.resolveFont('BrandDisplay').key, 'DejaVuSans-Bold');
});
