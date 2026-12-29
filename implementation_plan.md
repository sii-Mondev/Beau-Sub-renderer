# Grouped Cue & Canvas-Wide Effect Presets

Integrate every extra preset from the imported CSS effects sheet into the studio's preset library with exact CSS names, grouped clearly into **Cue Effects** (applied to individual text/SVG cues) and **Canvas-Wide Effects** (fullscreen ambient shaders controlled by a `scene-effect` CSS property).

## User Review & Critical Decisions

> [!IMPORTANT]
> The four design decisions below were confirmed during clarification and drive the entire architecture.

- **Confirmed Decision 1 — Canvas-Wide Rendering**: The 8 canvas-wide scene effects (`snow`, `rain`, `starfield`, `fireflies`, `confetti`, `hearts`, `matrix`, `old-movie`) will render in **WebGL2/GLSL live preview only** (no Canvas2D fallback implementation for ambient particles).
- **Confirmed Decision 2 — Script Authoring Model**: Authors trigger canvas-wide scene effects via a new **`scene-effect`** CSS style property (plus matching `scene-intensity` / `scene-speed` tuning) alongside a UI picker.
- **Confirmed Decision 3 — UI Placement**: Both **Cue Effects** and **Canvas-Wide Effects** will appear in a **grouped dropdown and searchable preset picker inside the Dialog/Styles editor**.
- **Confirmed Decision 4 — Exact Preset Names**: All extra presets retain their **exact CSS preset IDs** (such as `slide-in-left`, `typewriter`, `star-wars-scroll`, `snow`) alongside the existing built-in effects, with no prefix renaming and no lossy merging.

> [!NOTE]
> `tests/advanced-effects.css` contains **42 distinct cue-level effect classes** (8 BurnIn presets, 9 motion/entrance presets, 21 word/karaoke/color/3D/glitch presets, and 4 cinematic presets) plus **8 canvas-wide scene overlays**. Every single one will be registered as its own selectable preset ID so existing CSS names work 1-to-1.

## 1. Overview & Core Concept

- **What It Does**: Expands the studio from a small fixed list of 10 effects into a categorized preset library spanning **Cue Effects** (per-cue motion, typography, karaoke, glow, glitch, 3D flips, and cinematic crawls) and **Canvas-Wide Effects** (fullscreen procedural WebGL2 particle, overlay, and vignette shaders).
- **Target Audience / Persona**: Subtitle authors, fansubbers, karaoke stylists, and motion editors who want instant access to familiar ASSA/CSS preset names without hand-authoring complex `@keyframes` blocks.
- **Key Value**: One-click discovery in the editor, consistent script round-tripping in `.cssub` files, and real-time GPU-accelerated preview directly behind active subtitles.

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Apply a Cue Effect**: Select a cue in the Dialog/Styles editor, open the grouped **Cue Effect** dropdown (`<optgroup>` categories) or click the compact **Preset Picker** toggle, browse/search across subcategories, and click any preset to immediately update the style rule and preview live on the canvas.
  2. **Apply a Canvas-Wide Scene Effect**: In the Dialog/Styles editor toolbar/panel header (always accessible even when no cue is selected), pick a **Canvas-Wide Effect** (`None`, `Snow`, `Rain`, `Starfield`, `Fireflies`, `Confetti`, `Hearts`, `Matrix`, `Old Movie`) and optionally tune intensity and speed. This writes `scene-effect` into the `body` rule (or active cue style when selected) and immediately activates the fullscreen WebGL2 overlay pass.
  3. **Script Authoring Round-Trip**: Editing `effect: slide-in-left;` or `scene-effect: matrix;` directly in the `.cssub` Code tab updates the pickers, and using the pickers serializes back cleanly into CSS.
- **Visual Identity & Theme**:
  - Follows the studio's existing **Bauhaus light-studio dashboard aesthetic**: `#F4F2ED` warm canvas, `#FFFFFF` flat surface panels, `#141413` ink text, `#D1CBC0` hairline borders, `#D9381E` vermilion primary active accent, `#1D4ED8` cobalt secondary accent, and `#D97706` amber highlight accent.
  - **Zero-Pill & Single-Elevation Discipline**: Category headers and effect counts are rendered as quiet unboxed typography with `·` separators and `tabular-nums`. No rounded pill badges, no nested shadowed cards, and no decorative status dots.
  - **Typography & Control Density**: Display headings paired with crisp mono IDs (`font-mono`), single-line `whitespace-nowrap shrink-0` buttons and filter tabs (`All`, `Cue Effects`, `Canvas-Wide`), and compact hairline-separated preset rows.
- **Interactive Feedback & Motion**:
  - Live client-side search filter inside the preset picker with an explicit empty-state message and **Clear Search** action.
  - Active preset selection highlights cleanly with `#141413` ink background and `#F4F2ED` text, settling in under `200ms`.
  - When the renderer falls back to Canvas2D (no WebGL2), the **Canvas-Wide Effects** control displays a brief quiet note that ambient scene shaders require WebGL2 live preview.

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Single Source of Truth Preset Registry**
  - *Chosen Approach*: Define one structured registry describing every preset's exact ID, human label, scope (`cue` vs. `canvas`), subgroup (`Motion`, `Burn-In`, `Word & Karaoke`, `Stylized & Glitch`, `3D & Cinematic`, `Built-In`, `Atmospheric`), and short behavior hint.
  - *Why*: Eliminates drift between TypeScript types, parser validation, grouped dropdowns, picker filtering, and tests.
  - *Alternatives Considered*: Hardcoding option lists separately in the parser and UI components (error-prone with 60+ total IDs).

- **Decision 2 — Dedicated Fullscreen WebGL2 Scene Pass**
  - *Chosen Approach*: Render all 8 canvas-wide effects via one new GLSL ES 3.00 fragment shader pass driven by `u_sceneEffect`, `u_sceneIntensity`, `u_sceneSpeed`, `u_time`, `u_resolution`, and `u_audioBands`, blended with premultiplied alpha directly between the backdrop/video plane and subtitle cues.
  - *Why*: Zero vertex buffer allocations, guaranteed 60fps particle animation at 1080p/720p, and full compatibility with transparent video overlay mode.
  - *Alternatives Considered*: DOM/CSS pseudo-element overlays (would break canvas capture and drift out of sync when scrubbing playback).

- **Decision 3 — Exact CSS Preset Semantics Over Approximation Loss**
  - *Chosen Approach*: Route cue-plane motions (`scroll-up`, `scroll-down`, `slide-in-left`, `slide-in-right`, `bounce-in`, `slow-zoom-in`, `slow-zoom-out`, `tv-close`, `rotate-in`, `tilt-bounce`, `rolling-captions`, `cinematic-title`, `lower-third`, `star-wars-scroll`, `end-credits-scroll`, `word-spacing`, `font-size-change`, `font-size-bounce-in`, `font-kerning`) through our existing 3D matrix + cue-placement pipeline, and route per-glyph/word animations (`typewriter`, `typewriter-highlight`, `word-by-word`, `karaoke`, `fancy-karaoke`, `smooth-fill`, `word-pop`, `single-word-pop`, `highlight-box`, `bold-captions`, `blur-in-words`, `scramble-reveal`, `word-flip-3d`, `rainbow-pulse`, `wave`, `wave-blue`, `glitch`, `neon-burst`, `audio-text-pulse`, `fade`, `fade-in`, `fade-out`, `fade-in-out`) through the glyph animation evaluator with optional color/glow/blur/chroma overrides.
  - *Why*: Preserves true perspective foreshortening for 3D presets (`rotate-in`, `rolling-captions`, `word-flip-3d`, `star-wars-scroll`), keeps exact timing shapes normalized to each cue's duration, and avoids mutating the user's custom fragment shader.

- **Decision 4 — Safe C++ Core Parity**
  - *Chosen Approach*: Keep `GLYPH_FRAG_SRC` untouched and avoid breaking the existing C++ export contract (`01-core-glsl-renderer` keeps its current verified shaders and compiles cleanly). Note in the UI that the new canvas-wide scene shader is WebGL2 live preview only, matching your confirmed choice.

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────┐
│                     Effect Preset Registry                         │
│   Scope: "cue" (52 total: 10 built-in + 42 extra)                 │
│          "canvas" (8 scene effects + "none")                      │
│   Subgroups: Built-In │ Burn-In │ Motion │ Word & Karaoke │       │
│              Stylized & Glitch │ 3D & Cinematic │ Canvas Scenes   │
└──────────────┬─────────────────────────────────────┬───────────────┘
               │                                     │
               ▼                                     ▼
┌──────────────────────────────┐      ┌──────────────────────────────┐
│   .cssub Parser & Serializer │      │   Dialog / Styles Editor     │
│  • VALID_EFFECTS (all cue)   │      │  • Grouped <optgroup> select │
│  • VALID_SCENE_EFFECTS (8+0) │◄────►│  • Searchable preset picker  │
│  • scene-effect property     │      │  • Scope tabs: Cue │ Canvas  │
│  • scene-intensity / speed   │      │  • Scene intensity/speed     │
└──────────────┬───────────────┘      └──────────────────────────────┘
               │
               ▼
┌────────────────────────────────────────────────────────────────────┐
│                      Real-Time Render Engine                       │
│                                                                    │
│  ┌────────────────────────┐   ┌─────────────────────────────────┐  │
│  │  Cue Evaluation Layer  │   │   WebGL2 Scene Shader Pass      │  │
│  │  • Cue-plane 3D/scale/ │   │   • Fullscreen triangle pass    │  │
│  │    opacity/blur/slide  │   │   • 8 procedural GLSL modes:    │  │
│  │  • Per-glyph & word    │   │     snow, rain, starfield,      │  │
│  │    timing/flip/chroma  │   │     fireflies, confetti,        │  │
│  │  • Audio-reactive pulse│   │     hearts, matrix, old-movie   │  │
│  └───────────┬────────────┘   └───────────────┬─────────────────┘  │
│              │                                │                    │
│              └──────────────┬─────────────────┘                    │
│                             ▼                                      │
│     WebGL2 Viewport (Backdrop/Video → Scene Pass → SVG/Text Cues)  │
│     Canvas2D Fallback (Cue Effects only; skips Scene Pass)         │
└────────────────────────────────────────────────────────────────────┘
```

### Data Model & State
- **Cue Effect Union (`EffectId`)**: Keeps all 10 existing IDs and adds all 42 distinct cue-level IDs from `advanced-effects.css`.
- **Canvas Scene Effect Union (`SceneEffectId`)**: `'none' | 'snow' | 'rain' | 'starfield' | 'fireflies' | 'confetti' | 'hearts' | 'matrix' | 'old-movie'`.
- **Style Rule Extensions**: Adds optional `sceneEffect?: SceneEffectId`, `sceneIntensity?: number` (`0..3`, default `1`), and `sceneSpeed?: number` (`0.1..4`, default `1`). Active scene resolution checks the currently active cue's style rule first (if set and not `'none'`), then falls back to `body.sceneEffect`.
- **Cue Animation Result Extensions**: Supports optional per-cue/per-glyph modulation (for example color pulse tinting, highlight box fill flag, horizontal clip progress for `typewriter`, blur boost for `blur-in-words` / `scramble-reveal` / `cinematic-title`, and audio-driven scale for `audio-text-pulse`) without changing the vertex buffer layout.

### Interactive Component & State Mapping
- **Grouped Effect Dropdown (Selected Text Cue Inspector)**: Selecting an option writes `{ effect }` directly to the cue's CSS style selector, updating the live `.cssub` source and preview immediately.
- **Canvas-Wide Scene Effect Bar (Editor Panel)**: Changing the dropdown or intensity/speed sliders updates `body` (or the selected cue's style when toggled to "This cue"), immediately switching `u_sceneEffect` on the WebGL2 pass with zero shader recompilation.
- **Grouped Preset Picker Panel**: Collapsible browser inside the Dialog/Styles editor with segmented filter buttons (`All`, `Cue Effects`, `Canvas-Wide`), live text search, clear-search recovery, and click-to-apply rows grouped by subcategory with tabular counts.
- **Parser Diagnostics & Round-Trip**: Unknown `scene-effect` values emit a clean warning and fall back to `'none'`; valid values round-trip cleanly during serialization.
- **Verification**: Automated unit tests will cover registry completeness (all 42 cue + 8 canvas IDs present and unique), parser/serializer round-tripping of `scene-effect` and new cue IDs, representative animation evaluators (3D, typewriter, bounce, karaoke, scroll, glitch, audio pulse), and build/typecheck cleanliness.
