export interface Transform3DState {
  perspectivePx?: number;
  rotateXDeg?: number;
  rotateYDeg?: number;
  rotateZDeg?: number;
  translateXPx?: number;
  translateYPx?: number;
  translateZPx?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface Preview3DParams {
  /** 0 disables perspective foreshortening; typical range 300..1600 px */
  perspectivePx: number;
  rotateXDeg: number;
  rotateYDeg: number;
  rotateZDeg: number;
}

export const DEFAULT_PREVIEW_3D: Preview3DParams = {
  perspectivePx: 0,
  rotateXDeg: 0,
  rotateYDeg: 0,
  rotateZDeg: 0,
};

const DEG_TO_RAD = Math.PI / 180;

export function hasActive3DTransform(t?: Transform3DState | null): boolean {
  if (!t) return false;
  return Boolean(
    (t.perspectivePx !== undefined && t.perspectivePx > 0) ||
      (t.rotateXDeg !== undefined && Math.abs(t.rotateXDeg) > 1e-4) ||
      (t.rotateYDeg !== undefined && Math.abs(t.rotateYDeg) > 1e-4) ||
      (t.rotateZDeg !== undefined && Math.abs(t.rotateZDeg) > 1e-4) ||
      (t.translateXPx !== undefined && Math.abs(t.translateXPx) > 1e-4) ||
      (t.translateYPx !== undefined && Math.abs(t.translateYPx) > 1e-4) ||
      (t.translateZPx !== undefined && Math.abs(t.translateZPx) > 1e-4) ||
      (t.scaleX !== undefined && Math.abs(t.scaleX - 1) > 1e-4) ||
      (t.scaleY !== undefined && Math.abs(t.scaleY - 1) > 1e-4)
  );
}

export function isPreview3DActive(p?: Preview3DParams | null): boolean {
  if (!p) return false;
  return (
    p.perspectivePx > 0 ||
    Math.abs(p.rotateXDeg) > 1e-4 ||
    Math.abs(p.rotateYDeg) > 1e-4 ||
    Math.abs(p.rotateZDeg) > 1e-4
  );
}

function parseAngleDeg(raw: string): number | null {
  const m = raw.trim().match(/^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(deg|rad|turn)?$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = (m[2] ?? 'deg').toLowerCase();
  if (unit === 'rad') return val * (180 / Math.PI);
  if (unit === 'turn') return val * 360;
  return val;
}

function parseLengthPx(
  raw: string,
  viewportW = 1920,
  viewportH = 1080,
  fontPx = 64,
  axisRef = viewportH
): number | null {
  const m = raw.trim().match(/^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(px|vw|vh|em|%)?$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = (m[2] ?? 'px').toLowerCase();
  if (unit === 'vw') return (val / 100) * viewportW;
  if (unit === 'vh') return (val / 100) * viewportH;
  if (unit === 'em') return val * fontPx;
  if (unit === '%') return (val / 100) * axisRef;
  return val;
}

/** Number or percentage. The sign is kept (mirroring); only the size is clamped. */
function parseScaleFactor(raw: string): number | null {
  const m = raw.trim().match(/^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(%)?$/i);
  if (!m) return null;
  const val = parseFloat(m[1]) / (m[2] ? 100 : 1);
  if (!Number.isFinite(val)) return null;
  const size = Math.max(0.01, Math.min(8, Math.abs(val)));
  return val < 0 ? -size : size;
}

/**
 * Parses a CSS `transform` declaration supporting perspective(), rotateX/Y/Z(),
 * rotate(), translateX/Y/Z(), translate(), translate3d(), scale(), scaleX/Y(), and none.
 */
export function parseCssTransform3D(
  rawValue: string,
  viewportW = 1920,
  viewportH = 1080,
  fontPx = 64,
  /** Receives a message for every part of the value that gets ignored */
  warnings?: string[]
): Transform3DState | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'none') {
    return {
      perspectivePx: 0,
      rotateXDeg: 0,
      rotateYDeg: 0,
      rotateZDeg: 0,
      translateXPx: 0,
      translateYPx: 0,
      translateZPx: 0,
      scaleX: 1,
      scaleY: 1,
    };
  }

  const out: Transform3DState = {};
  let matchedAny = false;
  const fnRe = /([a-zA-Z0-9]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;

  const leftover = trimmed.replace(fnRe, '').trim();
  if (leftover) warnings?.push(`Ignored unrecognized transform text "${leftover}"`);
  fnRe.lastIndex = 0;

  const checked = (value: number | null, source: string): number | null => {
    if (value === null) warnings?.push(`Ignored invalid transform value in "${source}"`);
    return value;
  };

  while ((match = fnRe.exec(trimmed)) !== null) {
    const fn = match[1].toLowerCase();
    const source = match[0];
    const args = match[2]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (fn === 'perspective' && args.length >= 1) {
      const px = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportH), source);
      if (px !== null && px > 0) {
        out.perspectivePx = Math.max(80, Math.min(4000, px));
        matchedAny = true;
      } else if (px !== null) {
        warnings?.push(`Ignored non-positive perspective in "${source}"`);
      }
    } else if (fn === 'rotatex' && args.length >= 1) {
      const deg = checked(parseAngleDeg(args[0]), source);
      if (deg !== null) {
        out.rotateXDeg = (out.rotateXDeg ?? 0) + deg;
        matchedAny = true;
      }
    } else if (fn === 'rotatey' && args.length >= 1) {
      const deg = checked(parseAngleDeg(args[0]), source);
      if (deg !== null) {
        out.rotateYDeg = (out.rotateYDeg ?? 0) + deg;
        matchedAny = true;
      }
    } else if ((fn === 'rotatez' || fn === 'rotate') && args.length >= 1) {
      const deg = checked(parseAngleDeg(args[0]), source);
      if (deg !== null) {
        out.rotateZDeg = (out.rotateZDeg ?? 0) + deg;
        matchedAny = true;
      }
    } else if (fn === 'translatex' && args.length >= 1) {
      const px = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportW), source);
      if (px !== null) {
        out.translateXPx = (out.translateXPx ?? 0) + px;
        matchedAny = true;
      }
    } else if (fn === 'translatey' && args.length >= 1) {
      const px = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportH), source);
      if (px !== null) {
        out.translateYPx = (out.translateYPx ?? 0) + px;
        matchedAny = true;
      }
    } else if (fn === 'translatez' && args.length >= 1) {
      const px = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportH), source);
      if (px !== null) {
        out.translateZPx = (out.translateZPx ?? 0) + px;
        matchedAny = true;
      }
    } else if (fn === 'translate' && args.length >= 1) {
      const tx = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportW), source);
      if (tx !== null) {
        out.translateXPx = (out.translateXPx ?? 0) + tx;
        matchedAny = true;
      }
      if (args.length >= 2) {
        const ty = checked(parseLengthPx(args[1], viewportW, viewportH, fontPx, viewportH), source);
        if (ty !== null) {
          out.translateYPx = (out.translateYPx ?? 0) + ty;
          matchedAny = true;
        }
      }
    } else if (fn === 'translate3d' && args.length >= 3) {
      const tx = checked(parseLengthPx(args[0], viewportW, viewportH, fontPx, viewportW), source);
      const ty = checked(parseLengthPx(args[1], viewportW, viewportH, fontPx, viewportH), source);
      const tz = checked(parseLengthPx(args[2], viewportW, viewportH, fontPx, viewportH), source);
      if (tx !== null && ty !== null && tz !== null) {
        out.translateXPx = (out.translateXPx ?? 0) + tx;
        out.translateYPx = (out.translateYPx ?? 0) + ty;
        out.translateZPx = (out.translateZPx ?? 0) + tz;
        matchedAny = true;
      }
    } else if (fn === 'scale' && args.length >= 1) {
      const sx = checked(parseScaleFactor(args[0]), source);
      const sy = args.length >= 2 ? checked(parseScaleFactor(args[1]), source) : sx;
      if (sx !== null && sy !== null) {
        out.scaleX = (out.scaleX ?? 1) * sx;
        out.scaleY = (out.scaleY ?? 1) * sy;
        matchedAny = true;
      }
    } else if (fn === 'scalex' && args.length >= 1) {
      const sx = checked(parseScaleFactor(args[0]), source);
      if (sx !== null) {
        out.scaleX = (out.scaleX ?? 1) * sx;
        matchedAny = true;
      }
    } else if (fn === 'scaley' && args.length >= 1) {
      const sy = checked(parseScaleFactor(args[0]), source);
      if (sy !== null) {
        out.scaleY = (out.scaleY ?? 1) * sy;
        matchedAny = true;
      }
    } else {
      warnings?.push(`Ignored unsupported or incomplete transform "${source}"`);
    }
  }

  return matchedAny ? out : null;
}

/**
 * Parses CSS `transform-origin` into normalized [originX, originY] in 0..1.
 */
export function parseCssTransformOrigin(rawValue: string): [number, number] | null {
  const tokens = rawValue
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const parseAxis = (tok: string, isY: boolean): number | null => {
    if (tok === 'center') return 0.5;
    if (!isY && tok === 'left') return 0;
    if (!isY && tok === 'right') return 1;
    if (isY && tok === 'top') return 0;
    if (isY && tok === 'bottom') return 1;
    if (tok.endsWith('%')) {
      const v = parseFloat(tok);
      if (Number.isFinite(v)) return Math.max(0, Math.min(1, v / 100));
    }
    return null;
  };

  const t0 = tokens[0];
  const t1 = tokens[1] ?? 'center';
  // Handle swapped keyword order like `top left`
  if (t0 === 'top' || t0 === 'bottom') {
    const oy = parseAxis(t0, true) ?? 0.5;
    const ox = parseAxis(t1, false) ?? 0.5;
    return [ox, oy];
  }
  const ox = parseAxis(t0, false);
  const oy = parseAxis(t1, true);
  if (ox === null && oy === null) return null;
  return [ox ?? 0.5, oy ?? 0.5];
}

export function mergeTransform3D(
  base?: Transform3DState | null,
  override?: Transform3DState | null
): Transform3DState {
  return {
    perspectivePx: override?.perspectivePx ?? base?.perspectivePx ?? 0,
    rotateXDeg: (base?.rotateXDeg ?? 0) + (override?.rotateXDeg ?? 0),
    rotateYDeg: (base?.rotateYDeg ?? 0) + (override?.rotateYDeg ?? 0),
    rotateZDeg: (base?.rotateZDeg ?? 0) + (override?.rotateZDeg ?? 0),
    translateXPx: (base?.translateXPx ?? 0) + (override?.translateXPx ?? 0),
    translateYPx: (base?.translateYPx ?? 0) + (override?.translateYPx ?? 0),
    translateZPx: (base?.translateZPx ?? 0) + (override?.translateZPx ?? 0),
    scaleX: (base?.scaleX ?? 1) * (override?.scaleX ?? 1),
    scaleY: (base?.scaleY ?? 1) * (override?.scaleY ?? 1),
  };
}

export function interpolateTransform3D(
  a: Transform3DState | undefined,
  b: Transform3DState | undefined,
  t: number
): Transform3DState {
  const lerp = (v0: number, v1: number) => v0 + (v1 - v0) * t;
  const p0 = a?.perspectivePx ?? b?.perspectivePx ?? 0;
  const p1 = b?.perspectivePx ?? a?.perspectivePx ?? 0;
  return {
    perspectivePx: lerp(p0, p1),
    rotateXDeg: lerp(a?.rotateXDeg ?? 0, b?.rotateXDeg ?? 0),
    rotateYDeg: lerp(a?.rotateYDeg ?? 0, b?.rotateYDeg ?? 0),
    rotateZDeg: lerp(a?.rotateZDeg ?? 0, b?.rotateZDeg ?? 0),
    translateXPx: lerp(a?.translateXPx ?? 0, b?.translateXPx ?? 0),
    translateYPx: lerp(a?.translateYPx ?? 0, b?.translateYPx ?? 0),
    translateZPx: lerp(a?.translateZPx ?? 0, b?.translateZPx ?? 0),
    scaleX: lerp(a?.scaleX ?? 1, b?.scaleX ?? 1),
    scaleY: lerp(a?.scaleY ?? 1, b?.scaleY ?? 1),
  };
}

export function composeTransform3DWithPreview(
  cueTransform: Transform3DState | null | undefined,
  preview?: Preview3DParams | null
): Transform3DState {
  const base = cueTransform ?? {};
  if (!preview || !isPreview3DActive(preview)) {
    return {
      perspectivePx: base.perspectivePx ?? 0,
      rotateXDeg: base.rotateXDeg ?? 0,
      rotateYDeg: base.rotateYDeg ?? 0,
      rotateZDeg: base.rotateZDeg ?? 0,
      translateXPx: base.translateXPx ?? 0,
      translateYPx: base.translateYPx ?? 0,
      translateZPx: base.translateZPx ?? 0,
      scaleX: base.scaleX ?? 1,
      scaleY: base.scaleY ?? 1,
    };
  }
  const cueP = base.perspectivePx ?? 0;
  const perspectivePx =
    preview.perspectivePx > 0
      ? cueP > 0
        ? Math.min(cueP, preview.perspectivePx)
        : preview.perspectivePx
      : cueP;
  return {
    perspectivePx,
    rotateXDeg: (base.rotateXDeg ?? 0) + preview.rotateXDeg,
    rotateYDeg: (base.rotateYDeg ?? 0) + preview.rotateYDeg,
    rotateZDeg: (base.rotateZDeg ?? 0) + preview.rotateZDeg,
    translateXPx: base.translateXPx ?? 0,
    translateYPx: base.translateYPx ?? 0,
    translateZPx: base.translateZPx ?? 0,
    scaleX: base.scaleX ?? 1,
    scaleY: base.scaleY ?? 1,
  };
}

/**
 * Evaluates built-in cue-plane 3D effect presets (tilt-crawl, carousel-3d).
 * Note: per-glyph `flip-3d` is evaluated per character in wasmTextPipeline / SubtitleRenderer.
 */
export function evaluateCue3DEffect(
  timeMs: number,
  startMs: number,
  endMs: number,
  effect: string,
  intensity: number,
  speed: number,
  viewportH: number
): Transform3DState | null {
  const safeIntensity = Math.max(0, Math.min(3, Number.isFinite(intensity) ? intensity : 1));
  const safeSpeed = Math.max(0.1, Math.min(4, Number.isFinite(speed) ? speed : 1));
  const durMs = Math.max(100, endMs - startMs);
  const progress = Math.max(0, Math.min(1, (timeMs - startMs) / durMs));
  const fastProg = Math.max(0, Math.min(1, progress * safeSpeed));
  const easeOut = 1 - Math.pow(1 - fastProg, 2);
  const tSec = timeMs / 1000;
  const viewportW = viewportH * (16 / 9);

  if (effect === 'tilt-crawl') {
    const crawlSpan = viewportH * 0.42 * safeIntensity;
    return {
      perspectivePx: Math.max(360, viewportH * 0.65),
      rotateXDeg: 28 * safeIntensity,
      translateYPx: (0.45 - progress) * crawlSpan * 2.0,
      scaleX: 1.05 - progress * 0.25 * safeIntensity,
      scaleY: 1.05 - progress * 0.25 * safeIntensity,
    };
  }

  if (effect === 'carousel-3d') {
    const angle = Math.sin(tSec * 2.1 * safeSpeed) * 32 * safeIntensity;
    return {
      perspectivePx: Math.max(420, viewportH * 0.8),
      rotateYDeg: angle,
      rotateXDeg: Math.cos(tSec * 1.4 * safeSpeed) * 6 * safeIntensity,
    };
  }

  if (effect === 'rotate-in') {
    return {
      perspectivePx: 600,
      rotateXDeg: -30 * (1 - easeOut) * safeIntensity,
    };
  }

  if (effect === 'rolling-captions') {
    return {
      perspectivePx: Math.max(500, viewportH * 0.9),
      rotateXDeg: 70 * (1 - easeOut) * safeIntensity,
      translateYPx: 64 * (1 - easeOut) * safeIntensity,
    };
  }

  if (effect === 'star-wars-scroll') {
    const scale = 1.3 + (0.35 - 1.3) * progress;
    return {
      perspectivePx: Math.max(380, viewportH * 0.6),
      rotateXDeg: 25 * safeIntensity,
      translateYPx: (0.4 - progress * 1.0) * viewportH * 0.85,
      scaleX: Math.max(0.2, scale),
      scaleY: Math.max(0.2, scale),
    };
  }

  if (effect === 'end-credits-scroll') {
    return {
      translateYPx: (0.55 - progress * 1.1) * viewportH,
    };
  }

  if (effect === 'scroll-up') {
    return { translateYPx: 24 * (1 - easeOut) * safeIntensity };
  }

  if (effect === 'scroll-down') {
    return { translateYPx: -24 * (1 - easeOut) * safeIntensity };
  }

  if (effect === 'slide-in-left') {
    const slideT = Math.min(1, progress * 3.2 * safeSpeed);
    const s = 1 - Math.pow(1 - slideT, 2);
    return { translateXPx: -viewportW * 0.6 * (1 - s) * safeIntensity };
  }

  if (effect === 'slide-in-right') {
    const slideT = Math.min(1, progress * 3.2 * safeSpeed);
    const s = 1 - Math.pow(1 - slideT, 2);
    return { translateXPx: viewportW * 0.6 * (1 - s) * safeIntensity };
  }

  if (effect === 'lower-third') {
    const slideT = Math.min(1, progress * 3.0 * safeSpeed);
    const s = 1 - Math.pow(1 - slideT, 2);
    return { translateXPx: -viewportW * 0.08 * (1 - s) * safeIntensity };
  }

  if (effect === 'tilt-bounce') {
    const stops: Array<[number, number]> = [
      [0, -10],
      [0.2, 10],
      [0.4, -6],
      [0.6, 4],
      [0.8, -2],
      [1.0, 0],
    ];
    let deg = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, v0] = stops[i];
      const [p1, v1] = stops[i + 1];
      if (progress >= p0 && progress <= p1) {
        const u = (progress - p0) / (p1 - p0);
        deg = v0 + (v1 - v0) * u;
        break;
      }
    }
    return { rotateZDeg: deg * safeIntensity };
  }

  if (effect === 'bounce-in') {
    const bT = Math.min(1, progress * 2.5 * safeSpeed);
    let s = 1;
    if (bT < 0.6) s = 0.25 + (1.15 - 0.25) * (bT / 0.6);
    else if (bT < 0.8) s = 1.15 + (0.92 - 1.15) * ((bT - 0.6) / 0.2);
    else s = 0.92 + (1.0 - 0.92) * ((bT - 0.8) / 0.2);
    return { scaleX: s, scaleY: s };
  }

  if (effect === 'font-size-bounce-in') {
    const stops: Array<[number, number]> = [
      [0, 0.5],
      [0.2, 1.2],
      [0.4, 0.9],
      [0.6, 1.05],
      [1.0, 1.0],
    ];
    let s = 1;
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, v0] = stops[i];
      const [p1, v1] = stops[i + 1];
      if (progress >= p0 && progress <= p1) {
        const u = (progress - p0) / (p1 - p0);
        s = v0 + (v1 - v0) * u;
        break;
      }
    }
    return { scaleX: s, scaleY: s };
  }

  if (effect === 'font-size-change') {
    const s = 1.0 + 0.2 * progress * safeIntensity;
    return { scaleX: s, scaleY: s };
  }

  if (effect === 'slow-zoom-in') {
    const s = 0.8 + 0.2 * progress;
    return { scaleX: s, scaleY: s };
  }

  if (effect === 'slow-zoom-out') {
    const s = 1.2 - 0.2 * progress;
    return { scaleX: s, scaleY: s };
  }

  if (effect === 'tv-close') {
    let sy = 1;
    if (progress < 0.7) sy = 1 + (0.02 - 1) * (progress / 0.7);
    else sy = Math.max(0.01, 0.02 * (1 - (progress - 0.7) / 0.3));
    return { scaleX: 1, scaleY: sy };
  }

  return null;
}

/**
 * Builds a column-major 4x4 homogeneous clip-space matrix transforming canvas pixel
 * coordinates (top-left origin, +Z toward viewer) around pivot `(originPxX, originPxY)`
 * into WebGL2 / OpenGL ES 3.0 NDC clip space with exact pinhole perspective `w = 1 - z / D`.
 */
export function buildCueTransformMatrix(
  width: number,
  height: number,
  originPxX: number,
  originPxY: number,
  state: Transform3DState,
  resScale = 1
): Float32Array {
  const W = Math.max(1, width);
  const H = Math.max(1, height);
  const rx = (state.rotateXDeg ?? 0) * DEG_TO_RAD;
  const ry = (state.rotateYDeg ?? 0) * DEG_TO_RAD;
  const rz = (state.rotateZDeg ?? 0) * DEG_TO_RAD;
  const sx = state.scaleX ?? 1;
  const sy = state.scaleY ?? 1;
  const tx = (state.translateXPx ?? 0) * resScale;
  const ty = (state.translateYPx ?? 0) * resScale;
  const tz = (state.translateZPx ?? 0) * resScale;
  const rawP = (state.perspectivePx ?? 0) * resScale;
  const invD = rawP > 1 ? 1 / rawP : 0;

  // Rotation matrix R = Rz * Ry * Rx (applied to scaled local vector)
  const cx = Math.cos(rx), sinX = Math.sin(rx);
  const cy = Math.cos(ry), sinY = Math.sin(ry);
  const cz = Math.cos(rz), sinZ = Math.sin(rz);

  // R = Rz * Ry * Rx (row-major elements for readability)
  const r00 = cz * cy;
  const r01 = cz * sinY * sinX - sinZ * cx;
  const r02 = cz * sinY * cx + sinZ * sinX;

  const r10 = sinZ * cy;
  const r11 = sinZ * sinY * sinX + cz * cx;
  const r12 = sinZ * sinY * cx - cz * sinX;

  const r20 = -sinY;
  const r21 = cy * sinX;
  const r22 = cy * cx;

  // Incorporate scale(sx, sy, 1) into linear columns
  const a00 = r00 * sx, a01 = r01 * sy, a02 = r02;
  const a10 = r10 * sx, a11 = r11 * sy, a12 = r12;
  const a20 = r20 * sx, a21 = r21 * sy, a22 = r22;

  // Offset from pivot (originPxX, originPxY, 0): local = A * (p - origin) + t
  // local = A * p + b, where b = t - A * origin
  const bx = tx - (a00 * originPxX + a01 * originPxY);
  const by = ty - (a10 * originPxX + a11 * originPxY);
  const bz = tz - (a20 * originPxX + a21 * originPxY);

  // Perspective mapping in clip space around pivot (ox, oy):
  //   w     = 1 - invD * local.z
  //   clipX = ndcOx * w + (2 / W) * local.x
  //   clipY = ndcOy * w - (2 / H) * local.y
  //   clipZ = -invD * local.z   (subtle depth for hardware clipping/ordering)
  const ndcScaleX = 2 / W;
  const ndcScaleY = -2 / H;
  const ndcOx = ndcScaleX * originPxX - 1;
  const ndcOy = ndcScaleY * originPxY + 1;

  // Row 3 (w): [ -invD*a20, -invD*a21, -invD*a22, 1 - invD*bz ]
  const w0 = -invD * a20;
  const w1 = -invD * a21;
  const w2 = -invD * a22;
  const w3 = 1 - invD * bz;

  // Row 0 (clipX): ndcOx * wRow + ndcScaleX * a0Row
  const m00 = ndcOx * w0 + ndcScaleX * a00;
  const m01 = ndcOx * w1 + ndcScaleX * a01;
  const m02 = ndcOx * w2 + ndcScaleX * a02;
  const m03 = ndcOx * w3 + ndcScaleX * bx;

  // Row 1 (clipY): ndcOy * wRow + ndcScaleY * a1Row
  const m10 = ndcOy * w0 + ndcScaleY * a10;
  const m11 = ndcOy * w1 + ndcScaleY * a11;
  const m12 = ndcOy * w2 + ndcScaleY * a12;
  const m13 = ndcOy * w3 + ndcScaleY * by;

  // Row 2 (clipZ): clamp to gentle normalized range so nothing clips near/far planes
  const zScale = -invD * 0.25;
  const m20 = zScale * a20;
  const m21 = zScale * a21;
  const m22 = zScale * a22;
  const m23 = zScale * bz;

  // Column-major Float32Array for gl.uniformMatrix4fv(..., false, mat)
  return new Float32Array([
    m00, m10, m20, w0,
    m01, m11, m21, w1,
    m02, m12, m22, w2,
    m03, m13, m23, w3,
  ]);
}

/**
 * Projects a pixel-space point using the same 4x4 matrix used by WebGL2/GLSL.
 */
export function projectPointWithMatrix(
  mat: Float32Array,
  width: number,
  height: number,
  px: number,
  py: number,
  pz = 0
): { x: number; y: number; w: number; scale: number } {
  const clipX = mat[0] * px + mat[4] * py + mat[8] * pz + mat[12];
  const clipY = mat[1] * px + mat[5] * py + mat[9] * pz + mat[13];
  const clipW = mat[3] * px + mat[7] * py + mat[11] * pz + mat[15];
  const safeW = Math.max(clipW, 0.05);
  const ndcX = clipX / safeW;
  const ndcY = clipY / safeW;
  return {
    x: (ndcX + 1) * 0.5 * width,
    y: (1 - ndcY) * 0.5 * height,
    w: safeW,
    scale: 1 / safeW,
  };
}
