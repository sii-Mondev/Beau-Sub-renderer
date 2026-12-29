export interface GrammarPreset {
  id: string;
  name: string;
  description: string;
  grammarJs: string;
  corpusTxt: string;
}

export const DSL_HELPER_SNIPPETS: Array<{
  label: string;
  snippet: string;
  hint: string;
}> = [
  {
    label: 'seq()',
    snippet: `my_rule: $ => seq('keyword', field('value', $.identifier), ';'),\n`,
    hint: 'Ordered sequence of child rules',
  },
  {
    label: 'choice()',
    snippet: `my_choice: $ => choice($.option_a, $.option_b),\n`,
    hint: 'Ordered alternation across candidate rules',
  },
  {
    label: 'repeat()',
    snippet: `items: $ => repeat($.item),\n`,
    hint: 'Zero or more repetitions',
  },
  {
    label: 'repeat1()',
    snippet: `non_empty_list: $ => repeat1($.number),\n`,
    hint: 'One or more repetitions',
  },
  {
    label: 'optional()',
    snippet: `maybe_attr: $ => optional($.attribute),\n`,
    hint: 'Zero or one occurrence',
  },
  {
    label: 'field()',
    snippet: `field('selector', $.css_selector)`,
    hint: 'Attach a named field label in the S-expression CST',
  },
  {
    label: 'token()',
    snippet: `comment: $ => token(seq('/*', /[^*]*\\*+([^/*][^*]*\\*+)*/, '/')),\n`,
    hint: 'Atomic lexeme rule without skipping extras internally',
  },
  {
    label: 'prec.left()',
    snippet: `expr: $ => prec.left(1, seq($.expr, '+', $.expr)),\n`,
    hint: 'Left-associative precedence wrapper',
  },
];

export const GRAMMAR_PRESETS: GrammarPreset[] = [
  {
    id: 'cssub-full',
    name: 'csSub HTML/CSS Rules (Preloaded)',
    description:
      'Complete Tree-sitter grammar.js covering all csSub TS parser rules: doctype/meta, <span>/<svg>, karaoke/ruby, Vertical/writing-mode, @font-face, @keyframes, multi-track animations, and CSS SVG shapes.',
    grammarJs: `module.exports = grammar({
  name: 'cssub',

  extras: $ => [
    /\\s+/,
    $.comment,
  ],

  rules: {
    source_file: $ => repeat($._item),

    _item: $ => choice(
      $.doctype_declaration,
      $.meta_declaration,
      $.body_block,
      $.styles_block,
    ),

    comment: $ => token(seq(
      '/*',
      /[^*]*\\*+([^/*][^*]*\\*+)*/,
      '/',
    )),

    doctype_declaration: $ => seq(
      token(/<!?[dD][oO][cC][tT][yY][pP][eE]/),
      optional('='),
      field('format', choice($.quoted_string, $.identifier)),
      optional('/'),
      '>',
    ),

    meta_declaration: $ => seq(
      token(/<[mM][eE][tT][aA]/),
      repeat(seq(
        field('key', $.identifier),
        optional(seq(
          '=',
          field('value', choice($.quoted_string, $.attr_unquoted)),
        )),
      )),
      optional('/'),
      '>',
    ),

    body_block: $ => seq(
      '<body>',
      repeat(choice($.cue_span, $.cue_svg)),
      '</body>',
    ),

    cue_span: $ => seq(
      '<span',
      repeat($.attribute),
      '>',
      repeat(field('text', $.cue_text)),
      repeat($.cue_property),
      '</span>',
    ),

    cue_svg: $ => seq(
      '<svg',
      repeat($.attribute),
      '>',
      repeat($.svg_property),
      '</svg>',
    ),

    attribute: $ => seq(
      field('name', $.identifier),
      '=',
      field('value', choice($.quoted_string, $.attr_unquoted)),
    ),

    cue_text: $ => /(?!\\s*(?:time|ruby|format|(?:syll?ab(?:le|el|l)?s?|sylb?|sylla|syllble|sllable)(?:[-_]*(?:times?|tim|tme|tiem|t))?)\\s*=)[^\\r\\n<]+/i,

    cue_property: $ => choice(
      $.time_property,
      $.syllabletime_property,
      $.syllable_property,
      $.ruby_property,
      $.format_property,
    ),

    svg_property: $ => choice(
      $.time_property,
      $.layer_property,
    ),

    layer_property: $ => seq(
      choice('layer', 'z-index'),
      '=',
      field('depth', $.signed_number),
    ),

    time_property: $ => seq(
      'time',
      '=',
      field('start', $.timestamp),
      choice(
        seq(',', field('duration', $.number)),
        seq('->', field('end', $.timestamp)),
      ),
    ),

    _syllable_key: $ => /(?:syll?ab(?:le|el|l)?s?|sylb?|sylla|syllble|sllable)/i,
    _syllable_time_key: $ => /(?:syll?ab(?:le|el|l)?s?|sylb?|sylla|sllable)[-_]*(?:times?|tim|tme|tiem|t)/i,
    ignored_syllable_token: $ => /(?!\\s*(?:time|ruby|format|layer|z-index|[A-Za-z_-]+)\\s*=)[^\\s<]+/i,

    syllable_property: $ => seq(
      $._syllable_key,
      '=',
      repeat(choice(field('count', $.integer), $.ignored_syllable_token)),
    ),

    syllabletime_property: $ => seq(
      $._syllable_time_key,
      '=',
      repeat(choice(field('duration', $.number), $.ignored_syllable_token)),
    ),

    ruby_property: $ => seq(
      token(/[rR][uU][bB][yY]/),
      '=',
      repeat1(field('annotation', $.ruby_annotation)),
    ),

    ruby_annotation: $ => /(?!\\s*(?:time|ruby|format|(?:syll?ab(?:le|el|l)?s?|sylb?|sylla|syllble|sllable)(?:[-_]*(?:times?|tim|tme|tiem|t))?)\\s*=)[^\\s<]+/i,

    format_property: $ => seq(
      token(/[fF][oO][rR][mM][aA][tT]/),
      '=',
      repeat1(field('entry', $.format_token)),
    ),

    format_token: $ => /[1-9]\\d*:[biusBIUS]+/,

    styles_block: $ => seq(
      '<styles>',
      repeat(choice($.font_face_rule, $.keyframes_rule, $.css_rule)),
      '</styles>',
    ),

    font_face_rule: $ => seq(
      token(/@[fF][oO][nN][tT]-[fF][aA][cC][eE]/),
      '{',
      repeat($.css_declaration),
      '}',
    ),

    keyframes_rule: $ => seq(
      token(/@[kK][eE][yY][fF][rR][aA][mM][eE][sS]/),
      field('name', $.identifier),
      '{',
      repeat($.keyframe_block),
      '}',
    ),

    keyframe_block: $ => seq(
      field('selector', $.keyframe_selector),
      repeat(seq(',', field('selector', $.keyframe_selector))),
      '{',
      repeat($.css_declaration),
      '}',
    ),

    keyframe_selector: $ => choice(
      'from',
      'to',
      /\\d+(?:\\.\\d+)?%/,
    ),

    css_rule: $ => seq(
      field('selector', $.css_selector),
      repeat(seq(',', field('selector', $.css_selector))),
      '{',
      repeat($.css_declaration),
      '}',
    ),

    css_declaration: $ => seq(
      field('property', $.css_property_name),
      ':',
      field('value', $.css_value),
      optional(';'),
    ),

    css_selector: $ => /[.#]?[A-Za-z_][\\w-]*/,
    css_property_name: $ => /[a-z-]+/,
    css_value: $ => /[^;\\r\\n}]+/,
    timestamp: $ => /\\d+(?::\\d+)?(?::\\d+)?(?:\\.\\d+)?/,
    integer: $ => /\\d+(?![.\\d])/,
    number: $ => /\\d+(?:\\.\\d+)?/,
    signed_number: $ => /-?\\d+(?:\\.\\d+)?/,
    identifier: $ => /[A-Za-z_][\\w-]*/,
    attr_unquoted: $ => /[^\\s/>]+/,
    quoted_string: $ => choice(/"[^"]*"/, /'[^']*'/),
  },
});`,
    corpusTxt: `================================================================================
Complete csSub Showcase (All TS Parser Rules)
================================================================================
/* Full csSub document exercising every TS parser rule */
<doctype csSub>
<meta charset=utf-8>

<body>
  <span id="cue#001" class="protagonist">Form follows function
    time = 00:00.300, 4.000
    syllable = 4 3 4 4 4
    syllabletime = 0.65 0.60 0.60 0.70 0.75
  </span>

  <span id="cue#002" class="hero Vertical">日本語テスト
    time = 00:04.500 -> 00:08.500
    syllable = 2 1 3
    syllabletime = 1.20 0.80 1.40
    ruby = にほん ご _
  </span>

  <svg id="svg#001" class="emblem">
    time = 00:00.300, 4.000
    layer = 2
  </svg>

  <svg id="svg#002" class="vector-path">
    time = 00:04.500, 4.000
    z-index = 0
  </svg>
</body>

<styles>
@font-face {
  font-family: "MyDisplay";
  src: url("https://example.com/MyDisplay.ttf") format("truetype");
  font-weight: 700;
  font-style: normal;
}

body {
  font-family: DejaVuSans-Bold;
  font-size: 62px;
  letter-spacing: 0.5px;
  color: #F4F2ED;
  karaoke-color: #EAB308;
  outline-color: #141413;
  outline-width: 3.4;
  shadow-offset: 3px 4px;
  shadow-color: #09090B;
  effect: wipe-glow;
  effect-intensity: 1.0;
  effect-speed: 1.0;
  align: center;
  bottom-margin: 118px;
}

.protagonist, .hero {
  font-family: "MyDisplay";
  left: 10.42%;
  top: 46.3%;
  vertical-align: top;
  opacity: 0.95;
  filter: blur(1px);
  animation: assMove_cue1 4s linear both, assFade_cue1 4s linear both, assBlur_cue1 4s linear both;
  animation-delay: -1500ms;
  animation-play-state: paused;
  layer: 1;
  effect: bauhaus-slide;
}

.Vertical {
  writing-mode: vertical-rl;
  karaoke-color: #D9381E;
}

.emblem {
  shape: polygon;
  points: 70,14 126,114 14,114;
  width: 140px;
  height: 140px;
  fill: #EAB308;
  fill-opacity: 0.9;
  stroke: #141413;
  stroke-width: 5;
  stroke-opacity: 1;
  scale: 1.0;
  effect: svg-rotate;
}

.vector-path {
  shape: path;
  view-box: 0 0 140 120;
  d: M 70 0 L 140 120 L 0 120 Z;
  fill: #1D4ED8;
  effect: svg-swing;
}

@keyframes assMove_cue1 {
  0%, 12.5% { left: 10.42%; top: 46.3%; }
  62.5%, 100% { left: 41.67%; top: 46.3%; }
}

@keyframes assFade_cue1 {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes assBlur_cue1 {
  0% { filter: blur(1px); }
  100% { filter: blur(5px); }
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (comment)
  (doctype_declaration
    format: (identifier))
  (meta_declaration
    key: (identifier)
    value: (attr_unquoted))
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (cue_property
        (syllable_property
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number))))
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          end: (timestamp)))
      (cue_property
        (syllable_property
          count: (integer)
          count: (integer)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          duration: (number)
          duration: (number)))
      (cue_property
        (ruby_property
          annotation: (ruby_annotation)
          annotation: (ruby_annotation)
          annotation: (ruby_annotation))))
    (cue_svg
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      (svg_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (svg_property
        (layer_property
          depth: (signed_number))))
    (cue_svg
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      (svg_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (svg_property
        (layer_property
          depth: (signed_number)))))
  (styles_block
    (font_face_rule
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (keyframes_rule
      name: (identifier)
      (keyframe_block
        selector: (keyframe_selector)
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value)))
      (keyframe_block
        selector: (keyframe_selector)
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value))))
    (keyframes_rule
      name: (identifier)
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value)))
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))))
    (keyframes_rule
      name: (identifier)
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value)))
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))))))

================================================================================
Valid csSub File with Explicit Closing Tags & Syllable Counts
================================================================================
/*this is a valid csSub file*/
<doctype csSub>
<meta charset= utf-8>

<body>
<span id="cue#001" class="protagonist">Oh no! im late for school
  time = 00:05.00, 2.500
  syllable = 2 3 2 4 3 6
  syllabletime = 0.2 0.3 0.25 0.2 0.3 0.4
</span>
</body>

<styles>
body {
  font-size: 62px;
  color: #F4F2ED;
}

.protagonist {
  karaoke-color: #D9381E;
  effect: bauhaus-slide;
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (comment)
  (doctype_declaration
    format: (identifier))
  (meta_declaration
    key: (identifier)
    value: (attr_unquoted))
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (cue_property
        (syllable_property
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)))))
  (styles_block
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))))

================================================================================
Arrow Timestamp Range Syntax
================================================================================
<body>
  <span id="cue#002" class="chorus">Kinetic rhythm
    time = 00:04.100 -> 00:08.100
  </span>
</body>
--------------------------------------------------------------------------------
(source_file
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          end: (timestamp))))))

================================================================================
Timed SVG Cue with CSS Shape, Layer Ordering & svg-rotate / svg-swing
================================================================================
<body>
  <svg id="svg#001" class="emblem">
    time = 00:00.300, 3.600
  </svg>
  <svg id="svg#002" class="backdrop-badge">
    time = 00:04.100, 4.000
    layer = 0
  </svg>
</body>

<styles>
.emblem {
  shape: polygon;
  points: 70,14 126,114 14,114;
  fill: #EAB308;
  layer: 2;
  effect: svg-rotate;
}

.backdrop-badge {
  shape: rect;
  fill: #1D4ED8;
  z-index: 0;
  effect: svg-swing;
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (body_block
    (cue_svg
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      (svg_property
        (time_property
          start: (timestamp)
          duration: (number))))
    (cue_svg
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      (svg_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (svg_property
        (layer_property
          depth: (signed_number)))))
  (styles_block
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))))

================================================================================
Forgiving Doctype, Ignored Meta Charset & Fuzzy Optional Syllable Typos
================================================================================
<DOCTYPE = "CSSUB">
<meta charset =utf8 />

<body>
<span id="cue#typo" class="body">Equation 1 + 1 = 2
  time = 00:01.00, 2.000
  sylable = 2 oops 4
  syllabel_time = 0.4 bad 0.6
</span>
</body>
--------------------------------------------------------------------------------
(source_file
  (doctype_declaration
    format: (quoted_string))
  (meta_declaration
    key: (identifier)
    value: (attr_unquoted))
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (cue_property
        (syllable_property
          count: (integer)
          (ignored_syllable_token)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          (ignored_syllable_token)
          duration: (number))))))

================================================================================
CSS @keyframes Motion Stops & Animation Shorthand
================================================================================
<styles>
.cue-move {
  left: 10.42%;
  top: 46.3%;
  vertical-align: top;
  animation: move-cue-001 4s linear both;
}

@keyframes move-cue-001 {
  12.5% { left: 10.42%; top: 46.3%; }
  62.5% { left: 41.67%; top: 46.3%; }
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (styles_block
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (keyframes_rule
      name: (identifier)
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value)))
      (keyframe_block
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value))))))

================================================================================
Unified Multi-Tag Animation & Comma-Separated @keyframes Stops
================================================================================
<styles>
.cue-unified {
  animation: assMove_cue1 4s linear both, assFade_cue1 4s linear both, assBlur_cue1 4s linear both;
  animation-delay: -1500ms;
  animation-play-state: paused;
}

@keyframes assMove_cue1 {
  0%, 12.5% { left: 5.21%; top: 18.52%; }
  62.5%, 100% { left: 26.04%; top: 18.52%; }
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (styles_block
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (keyframes_rule
      name: (identifier)
      (keyframe_block
        selector: (keyframe_selector)
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value)))
      (keyframe_block
        selector: (keyframe_selector)
        selector: (keyframe_selector)
        (css_declaration
          property: (css_property_name)
          value: (css_value))
        (css_declaration
          property: (css_property_name)
          value: (css_value))))))

================================================================================
Dynamic @font-face Declaration Inside Styles
================================================================================
<styles>
@font-face {
  font-family: "MyDisplay";
  src: url("https://example.com/MyDisplay.ttf") format("truetype");
  font-weight: 700;
}
</styles>
--------------------------------------------------------------------------------
(source_file
  (styles_block
    (font_face_rule
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))))

================================================================================
Vertical Writing Class & Optional Furigana Ruby Property
================================================================================
<body>
<span id="cue#vert" class="Vertical">日本語テスト
  time = 00:02.000, 4.000
  syllable = 2 1 3
  syllabletime = 1.20 0.80 1.40
  ruby = にほん ご _
</span>
</body>
--------------------------------------------------------------------------------
(source_file
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (cue_property
        (syllable_property
          count: (integer)
          count: (integer)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          duration: (number)
          duration: (number)))
      (cue_property
        (ruby_property
          annotation: (ruby_annotation)
          annotation: (ruby_annotation)
          annotation: (ruby_annotation))))))

================================================================================
Per-Word Formatting Property (Bold, Italic, Underline, Strikethrough)
================================================================================
<body>
<span id="cue#001" class="protagonist">Oh no! im late for school
  time = 00:05.00, 2.500
  syllable = 2 3 2 4 3 6
  syllabletime = 0.2 0.3 0.25 0.2 0.3 0.4
  format = 2:i 4:bu
</span>
</body>
--------------------------------------------------------------------------------
(source_file
  (body_block
    (cue_span
      (attribute
        name: (identifier)
        value: (quoted_string))
      (attribute
        name: (identifier)
        value: (quoted_string))
      text: (cue_text)
      (cue_property
        (time_property
          start: (timestamp)
          duration: (number)))
      (cue_property
        (syllable_property
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)
          count: (integer)))
      (cue_property
        (syllabletime_property
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)
          duration: (number)))
      (cue_property
        (format_property
          entry: (format_token)
          entry: (format_token))))))

================================================================================
Unclosed Span Tag Expects Error
:error
================================================================================
<body>
  <span class="body">Missing closing span tag
    time = 00:01.00, 1.500
</body>
--------------------------------------------------------------------------------
(ERROR)

================================================================================
Unclosed SVG Tag Expects Error
:error
================================================================================
<body>
  <svg id="svg#bad" class="emblem">
    time = 00:01.00, 1.500
</body>
--------------------------------------------------------------------------------
(ERROR)`,
  },
  {
    id: 'audio-reactive-draft',
    name: 'Audio-Reactive CSS Rule Draft',
    description:
      'Prototype grammar extending <styles> with @audio-band or KissFFT modulation declarations before adding to C++/GLSL.',
    grammarJs: `module.exports = grammar({
  name: 'cssub_audio_draft',

  extras: $ => [/\\s+/, $.comment],

  rules: {
    source_file: $ => repeat(choice($.styles_block, $.audio_rule)),

    comment: $ => token(seq('/*', /[^*]*\\*+([^/*][^*]*\\*+)*/, '/')),

    styles_block: $ => seq(
      '<styles>',
      repeat(choice($.audio_rule, $.css_rule)),
      '</styles>',
    ),

    audio_rule: $ => seq(
      '@audio',
      field('band', choice('sub-bass', 'bass', 'mid', 'treble')),
      '{',
      repeat($.css_declaration),
      '}',
    ),

    css_rule: $ => seq(
      field('selector', $.css_selector),
      '{',
      repeat($.css_declaration),
      '}',
    ),

    css_declaration: $ => seq(
      field('property', $.css_property_name),
      ':',
      field('value', $.css_value),
      optional(';'),
    ),

    css_selector: $ => /[.#]?[A-Za-z_][\\w-]*/,
    css_property_name: $ => /[a-z-]+/,
    css_value: $ => /[^;\\r\\n}]+/,
  },
});`,
    corpusTxt: `================================================================================
Audio Band Modulation Block Inside Styles
================================================================================
<styles>
  @audio bass {
    fft-window: 1024;
    glow-gain: 1.85;
  }

  .chorus {
    effect: kinetic-wave;
  }
</styles>
--------------------------------------------------------------------------------
(source_file
  (styles_block
    (audio_rule
      (css_declaration
        property: (css_property_name)
        value: (css_value))
      (css_declaration
        property: (css_property_name)
        value: (css_value)))
    (css_rule
      selector: (css_selector)
      (css_declaration
        property: (css_property_name)
        value: (css_value)))))`,
  },
];
