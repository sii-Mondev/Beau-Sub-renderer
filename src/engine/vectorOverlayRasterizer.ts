export const DEFAULT_BAUHAUS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="180" viewBox="0 0 960 180">
  <!-- Clean Bauhaus Lower-Third Framing Overlay (NanoSVG-compatible geometry) -->
  <rect x="20" y="18" width="920" height="144" fill="#141413" fill-opacity="0.48" />
  <rect x="20" y="18" width="12" height="144" fill="#D9381E" />
  <rect x="928" y="18" width="12" height="144" fill="#1D4ED8" />
  <line x1="32" y1="18" x2="928" y2="18" stroke="#F4F2ED" stroke-width="2" stroke-opacity="0.45" />
  <line x1="32" y1="162" x2="928" y2="162" stroke="#D97706" stroke-width="3" stroke-opacity="0.85" />
  <circle cx="64" cy="48" r="10" fill="#D97706" />
  <polygon points="884,136 908,136 896,112" fill="#D9381E" />
</svg>`;

export interface RasterizedSvgBitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

function parseSvgDimensions(svgSource: string): { width: number; height: number } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgSource, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg) return { width: 960, height: 180 };

    const wAttr = svg.getAttribute('width');
    const hAttr = svg.getAttribute('height');
    const vbAttr = svg.getAttribute('viewBox');

    let w = wAttr ? parseFloat(wAttr) : 0;
    let h = hAttr ? parseFloat(hAttr) : 0;

    if ((!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) && vbAttr) {
      const parts = vbAttr
        .trim()
        .split(/[\s,]+/)
        .map((n) => parseFloat(n));
      if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
        w = parts[2];
        h = parts[3];
      }
    }

    if (!Number.isFinite(w) || w <= 0) w = 640;
    if (!Number.isFinite(h) || h <= 0) h = 180;

    const maxEdge = 1024;
    const scale = Math.min(maxEdge / Math.max(w, h), 2.0);
    return {
      width: Math.max(16, Math.round(w * scale)),
      height: Math.max(16, Math.round(h * scale)),
    };
  } catch {
    return { width: 960, height: 180 };
  }
}

/**
 * Rasterizes an inline SVG document into straight RGBA8 pixels for WebGL2 upload
 * (browser equivalent to C++ NanoSVG nsvgParse + nsvgRasterize).
 */
export async function rasterizeSvgToRgba(
  svgSource: string
): Promise<RasterizedSvgBitmap> {
  const trimmed = svgSource.trim();
  if (!trimmed.toLowerCase().includes('<svg')) {
    throw new Error('SVG markup must contain a root <svg> element.');
  }

  const dims = parseSvgDimensions(trimmed);
  const blob = new Blob([trimmed], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to parse or rasterize SVG graphic.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable for SVG rasterization.');
    }

    ctx.clearRect(0, 0, dims.width, dims.height);
    ctx.drawImage(img, 0, 0, dims.width, dims.height);
    const imgData = ctx.getImageData(0, 0, dims.width, dims.height);
    return {
      width: dims.width,
      height: dims.height,
      data: new Uint8Array(imgData.data.buffer),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
