// Code Window (MotionFast `code-window`): an editor / terminal window that reveals its content line by line (lines,
// wipe, words / tokens with an entrance each, or a typewriter), with an optional camera walk down the block that
// pulls back to centre it.
//
// Built from ordinary layers, every word a TEXT layer:
//   Window           a null at the window's centre: the intro (grow / slide) and the camera walk (zoom + focus).
//   Aura             three soft colour blobs drifting behind the window (Add, blurred).
//   Window parts     the drop shadow, the surface, the glass sheen and specular, the chrome bar and its hairline, the
//                    rim (a stroked outline with its gradient), the traffic lights (one small picture), the title.
//   Body             a null that scrolls the lines when the block is taller than the window.
//   Line i           its number (gutter), its code as text layers by syntax colour: one layer per colour per line
//                    (by syntax kind; the other letters spaces: a monospace grid keeps every letter in its column), or one per token in
//                    the Words reveal and with a proportional font; the reveal (rise / wipe / typed) on each, a matte
//                    per line for the wipe and the typewriter. Terminal lines: the prompt or status glyph, the words,
//                    a progress bar (its fill a keyed outline, its percentage a COUNTER text placeholder).
//   Caret            the typewriter's block caret (stepped with the head, blinking at rest).
// Why a layer per colour and not per line: a text layer has at most 8 animators and 6 gradient colours, and a line of
// code has more colour runs than that (`const scale = spring({ frame, fps: 30 });` has 11); a layer per colour per line
// is ~3 layers a line, one per token would be ~6.
//
// Text widths: the grid is MotionFast's (a column = the width of "M" at the code font), so the script asks the host to
// measure "M", every line and the title (measure()) and build() reads `metrics`. Without metrics (node tools) an
// estimate of 0.6 em a column, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/codeWindow.js).
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const EASING_OPTIONS = opt([['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'], ['expo', 'Expo'],
  ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'], ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']]);

/* ---- syntax + terminal palettes ------------------------------------------ */
const THEMES = {
  aurora: {
    ui: { ttl: '#8fa3b8', gut: '#3d4f61' },
    syn: { kw: '#c792ea', str: '#c3e88d', num: '#f78c6c', com: '#4f6c85', fn: '#82aaff', type: '#ffcb6b', punct: '#7fdbca', id: '#d6deeb', prop: '#80cbc4', tag: '#7fdbca' },
    term: { prompt: '#7fdbca', command: '#d6deeb', log: '#8ba0b8', success: '#c3e88d', error: '#ff7b72', comment: '#4f6c85', bar: '#82aaff', barBg: '#1e2740', caret: '#82aaff' },
  },
  ember: {
    ui: { ttl: '#a8b3bf', gut: '#4d5560' },
    syn: { kw: '#ff7b72', str: '#ffa657', num: '#f2cc60', com: '#6e7681', fn: '#d2a8ff', type: '#79c0ff', punct: '#ff9ab8', id: '#e6edf3', prop: '#7ee787', tag: '#7ee787' },
    term: { prompt: '#ffa657', command: '#f3e9e6', log: '#a5928c', success: '#7ee787', error: '#ff7b72', comment: '#6b5751', bar: '#ff7b72', barBg: '#2a1a1d', caret: '#ffa657' },
  },
  mint: {
    ui: { ttl: '#8d9791', gut: '#3a423e' },
    syn: { kw: '#63e6b1', str: '#b9c7c1', num: '#8fd8bd', com: '#4a544f', fn: '#eef5f1', type: '#63e6b1', punct: '#6d7a74', id: '#cfd8d3', prop: '#a7b5ae', tag: '#63e6b1' },
    term: { prompt: '#63e6b1', command: '#e9f0ee', log: '#9aa5a0', success: '#5ddba4', error: '#ff6b5e', comment: '#5a635e', bar: '#63e6b1', barBg: '#242926', caret: '#63e6b1' },
  },
  ice: {
    ui: { ttl: '#9fb0c4', gut: '#41506a' },
    syn: { kw: '#93c5fd', str: '#a5f3fc', num: '#fcd34d', com: '#5b6a7d', fn: '#e0e7ff', type: '#c4b5fd', punct: '#7dd3fc', id: '#e2e8f0', prop: '#99f6e4', tag: '#7dd3fc' },
    term: { prompt: '#7dd3fc', command: '#e2e8f0', log: '#8fa2ba', success: '#99f6e4', error: '#fb7185', comment: '#5b6a7d', bar: '#7dd3fc', barBg: '#22314a', caret: '#7dd3fc' },
  },
  paper: {
    ui: { ttl: '#6b736e', gut: '#a8b0aa' },
    syn: { kw: '#8250df', str: '#0a7d4b', num: '#b8541a', com: '#98a09b', fn: '#0550ae', type: '#953800', punct: '#5c6560', id: '#1b1f1d', prop: '#0a7d4b', tag: '#0550ae' },
    term: { prompt: '#1f7a5c', command: '#1b1f1d', log: '#5c6560', success: '#1f7a5c', error: '#c0392b', comment: '#98a09b', bar: '#1f7a5c', barBg: '#dcdfd9', caret: '#1f7a5c' },
  },
};

const KEYWORDS = {
  tsx: 'const let var function return import from export default if else for while new class extends implements async await of in try catch finally throw switch case break continue do null undefined true false this super typeof instanceof delete yield type interface enum namespace declare as satisfies readonly public private protected static',
  js: 'const let var function return import from export default if else for while new class extends async await of in try catch finally throw switch case break continue do null undefined true false this super typeof instanceof delete yield',
  py: 'def class return import from as if elif else for while in not and or is None True False try except finally raise with lambda yield pass break continue global nonlocal async await assert del',
  sh: 'cd ls echo export sudo npm npx yarn pnpm bun git docker curl mkdir rm cp mv cat grep if then fi for do done while case esac function source set',
  json: 'true false null',
};
const HASH_COMMENT = { py: true, sh: true };
const GLYPH = { success: '✓', error: '✗', comment: '#' };

const WORD_ANIMS = [
  { value: 'rise', label: 'Rise' },
  { value: 'zoomOut', label: 'Zoom Out' },
  { value: 'zoomIn', label: 'Zoom In' },
  { value: 'rotate', label: 'Spin' },
  { value: 'elastic', label: 'Elastic Pop' },
  { value: 'slideLeft', label: 'Slide Left' },
  { value: 'slideRight', label: 'Slide Right' },
  { value: 'slideUp', label: 'Slide Up' },
  { value: 'slideDown', label: 'Slide Down' },
  { value: 'flip', label: '3D Flip' },
  { value: 'reveal', label: 'Clip Down' },
  { value: 'revealUp', label: 'Clip Up' },
  { value: 'revealLeft', label: 'Clip Left' },
  { value: 'revealRight', label: 'Clip Right' },
  { value: 'blurIn', label: 'Blur In' },
];

/* ---- params --------------------------------------------------------------- */
const SAMPLE_CODE = `export const Hero = () => {
  const frame = useCurrentFrame();
  const scale = spring({ frame, fps: 30 });

  return (
    <AbsoluteFill style={{ opacity: scale }}>
      <GlassCard title="hero.tsx" aura />
    </AbsoluteFill>
  );
};`;
const SAMPLE_SESSION = `$ npx create-video@latest
# scaffolding a new Remotion project
… resolving dependencies |0.2
%100 installing packages
✓ 412 packages added in 3.2s
$ npm run build |0.35
… bundling compositions
✓ Build ready — out/video.mp4
✗ 1 peer warning (ignored)`;

const D0 = {
  type: 'code',
  code: SAMPLE_CODE,
  script: SAMPLE_SESSION,
  lang: 'tsx',
  prompt: '$',
  title: 'hero.tsx',
  terminalTitle: '~/projects/greenlight',
  titleAlign: 'left',
  theme: 'aurora',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',

  autoSize: true,
  panelW: 1180,
  panelH: 620,
  fontSize: 30,
  radius: 22,
  surfaceColor: '#0a0a0a',
  surfaceAlpha: 0.6,
  chromeColor: '#161616',
  glass: true,
  trafficLights: true,
  lineNumbers: true,
  scanline: false,
  aura: true,
  auraA: '#7c5cff',
  auraB: '#00d2b8',
  auraIntensity: 0.75,

  revealMode: 'lines',
  lineStagger: 0.13,
  lineDur: 0.55,
  ease: 'aeSmooth',
  wordAnims: 'rise',
  wordStagger: 0.035,

  cps: 40,
  newlinePause: 0.1,
  runGap: 0.34,
  outGap: 0.16,
  barDur: 1.1,
  caret: true,
  endPrompt: true,

  walk: false,
  zoom: 2.2,
  focusX: 0.08,
  pullback: 1.15,
  pullEase: 'aeSmooth',

  intro: 'grow',
  introDur: 0.6,
  hold: 0.9,
  speed: 1,
};

const MF_FIELDS = [
  { type: 'section', key: 'sec-content', label: 'Content' },
  {
    key: 'type',
    label: 'Type',
    type: 'select', display: 'tags',
    options: [
      { value: 'code', label: 'Code Block' },
      { value: 'terminal', label: 'Terminal' },
    ],
  },
  { key: 'code', label: 'Code', type: 'textarea', rows: 8, showIf: { key: 'type', equals: 'code' } },
  {
    key: 'lang',
    label: 'Language',
    type: 'select',
    showIf: { key: 'type', equals: 'code' },
    options: [
      { value: 'tsx', label: 'TypeScript / TSX' },
      { value: 'js', label: 'JavaScript' },
      { value: 'py', label: 'Python' },
      { value: 'sh', label: 'Shell' },
      { value: 'json', label: 'JSON' },
    ],
  },
  // Session DSL: "$ cmd" types out, "✓ ok" / "✗ fail" / "# note" are status lines,
  // "%45 label" is a progress bar, and "|0.6" appended to any line adds a delay.
  { key: 'script', label: 'Session', type: 'textarea', rows: 8, showIf: { key: 'type', equals: 'terminal' } },
  { key: 'prompt', label: 'Prompt', type: 'text', showIf: { key: 'type', equals: 'terminal' } },
  { key: 'title', label: 'Title', type: 'text', showIf: { key: 'type', equals: 'code' } },
  { key: 'terminalTitle', label: 'Title', type: 'text', showIf: { key: 'type', equals: 'terminal' } },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select', display: 'tags',
    options: [
      { value: 'aurora', label: 'Aurora' },
      { value: 'ember', label: 'Ember' },
      { value: 'mint', label: 'Mono Mint' },
      { value: 'ice', label: 'Ice' },
      { value: 'paper', label: 'Paper (light)' },
    ],
  },
  { key: 'fontFamily', label: 'Mono Font', type: 'font' },

  { type: 'section', key: 'sec-window', label: 'Window' },
  { key: 'autoSize', label: 'Auto Size To Content', type: 'switch' },
  { key: 'panelW', label: 'Width', type: 'range', min: 400, max: 1700, step: 10, showIf: { key: 'autoSize', equals: false } },
  { key: 'panelH', label: 'Height', type: 'range', min: 200, max: 1000, step: 10, showIf: { key: 'autoSize', equals: false } },
  { key: 'fontSize', label: 'Font Size', type: 'range', min: 14, max: 56, step: 1 },
  { key: 'radius', label: 'Corner Radius', type: 'range', min: 0, max: 48, step: 1 },
  { key: 'surfaceColor', label: 'Surface', type: 'color' },
  { key: 'surfaceAlpha', label: 'Surface Opacity', type: 'range', min: 0, max: 1, step: 0.02 },
  { key: 'chromeColor', label: 'Chrome Bar', type: 'color' },
  {
    key: 'titleAlign',
    label: 'Title Align',
    type: 'select',
    options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }],
  },
  { key: 'glass', label: 'Glass Surface', type: 'switch' },
  { key: 'trafficLights', label: 'Traffic Lights', type: 'switch' },
  { key: 'lineNumbers', label: 'Line Numbers', type: 'switch', showIf: { key: 'type', equals: 'code' } },
  { key: 'scanline', label: 'Scanline Sheen', type: 'switch' },
  { key: 'aura', label: 'Aura Glow', type: 'switch' },
  { key: 'auraA', label: 'Aura A', type: 'color', showIf: { key: 'aura' } },
  { key: 'auraB', label: 'Aura B', type: 'color', showIf: { key: 'aura' } },
  { key: 'auraIntensity', label: 'Aura Intensity', type: 'range', min: 0, max: 1.4, step: 0.02, showIf: { key: 'aura' } },

  { type: 'section', key: 'sec-reveal', label: 'Reveal' },
  {
    key: 'revealMode',
    label: 'Mode',
    type: 'select',
    options: [
      { value: 'lines', label: 'Lines' },
      { value: 'wipe', label: 'Wipe' },
      { value: 'words', label: 'Words / Tokens' },
      { value: 'type', label: 'Typewriter' },
    ],
  },
  { key: 'lineStagger', label: 'Line Stagger', type: 'range', min: 0.01, max: 0.6, step: 0.01, suffix: 's', showIf: { key: 'type', equals: 'code' } },
  { key: 'lineDur', label: 'Reveal Duration', type: 'range', min: 0.05, max: 1.6, step: 0.02, suffix: 's' },
  { key: 'ease', label: 'Easing', type: 'select', options: EASING_OPTIONS },
  { key: 'wordAnims', label: 'Word Animation', type: 'select', options: WORD_ANIMS, showIf: { key: 'revealMode', equals: 'words' } },
  { key: 'wordStagger', label: 'Word Stagger', type: 'range', min: 0, max: 0.3, step: 0.005, suffix: 's', showIf: { key: 'revealMode', equals: 'words' } },

  { type: 'section', key: 'sec-typing', label: 'Typing' },
  { key: 'cps', label: 'Chars / Second', type: 'range', min: 8, max: 140, step: 1 },
  { key: 'newlinePause', label: 'Newline Pause', type: 'range', min: 0, max: 0.7, step: 0.01, suffix: 's', showIf: { key: 'type', equals: 'code' } },
  { key: 'runGap', label: 'Run Pause', type: 'range', min: 0, max: 1.5, step: 0.02, suffix: 's', showIf: { key: 'type', equals: 'terminal' } },
  { key: 'outGap', label: 'Output Gap', type: 'range', min: 0, max: 1, step: 0.01, suffix: 's', showIf: { key: 'type', equals: 'terminal' } },
  { key: 'barDur', label: 'Progress Bar Time', type: 'range', min: 0.2, max: 3, step: 0.05, suffix: 's', showIf: { key: 'type', equals: 'terminal' } },
  { key: 'caret', label: 'Blinking Caret', type: 'switch' },
  { key: 'endPrompt', label: 'Idle Prompt At End', type: 'switch', showIf: { key: 'type', equals: 'terminal' } },

  { type: 'section', key: 'sec-walk', label: 'Camera Walk' },
  { key: 'walk', label: 'Enable Walk', type: 'switch' },
  { key: 'zoom', label: 'Zoom', type: 'range', min: 1.2, max: 4, step: 0.05, suffix: 'x', showIf: { key: 'walk' } },
  { key: 'focusX', label: 'Focus X', type: 'range', min: 0, max: 1, step: 0.02, showIf: { key: 'walk' } },
  { key: 'pullback', label: 'Pull Back', type: 'range', min: 0.3, max: 2.4, step: 0.05, suffix: 's', showIf: { key: 'walk' } },
  { key: 'pullEase', label: 'Pull Easing', type: 'select', options: EASING_OPTIONS, showIf: { key: 'walk' } },

  { type: 'section', key: 'sec-timing', label: 'Timing' },
  {
    key: 'intro',
    label: 'Window Intro',
    type: 'select',
    options: [
      { value: 'grow', label: 'Grow' },
      { value: 'fade', label: 'Fade' },
      { value: 'slideUp', label: 'Slide Up' },
      { value: 'none', label: 'None' },
    ],
  },
  { key: 'introDur', label: 'Intro Duration', type: 'range', min: 0, max: 1.6, step: 0.02, suffix: 's' },
  { key: 'hold', label: 'Hold At End', type: 'range', min: 0, max: 3, step: 0.05, suffix: 's' },
  { key: 'speed', label: 'Speed', type: 'range', min: 0.4, max: 2.5, step: 0.05, suffix: 'x' },
];


const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const splitLines = (t) => String(t || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const rgbOf = (hex) => { const n = parseInt(String(hex || '#ffffff').slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${r4(clamp01(a))})`;
const hexA = (hex, a) => rgba(rgbOf(hex), a);
const mixRgb = (a, b, k) => { const pa = rgbOf(a), pb = rgbOf(b); return [0, 1, 2].map((i) => Math.round(lerp(pa[i], pb[i], k))); };
const colOf = (v) => `#${v.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`;
const svgUrl = (body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}`;

// ── MotionFast's eases (mtl.js getEase), the beziers solved exactly ──────────────────────────────────────────────────
function bezierEase(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => { x = clamp01(x); let lo = 0, hi = 1; for (let i = 0; i < 48; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
}
const table = (s) => s.split(',').map(Number);
const ELASTIC = table('0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1');
const OVERSHOOT = table('0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1');
const IMPULSE = table('0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1');
const SWING = table('0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1');
const sampled = (vals) => (t) => { t = clamp01(t); const i = t * (vals.length - 1); const lo = Math.floor(i); const hi = Math.min(vals.length - 1, lo + 1); return lerp(vals[lo], vals[hi], i - lo); };
const powerOut = (k) => (t) => 1 - Math.pow(1 - clamp01(t), k);
const backOut = (t) => { t = clamp01(t); const c1 = 1.70158; return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const bounceOut = (t) => {
  t = clamp01(t);
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
};
const AE = { aeIn: [0.3141666673, 0, 0.0875000209, 1], aeSmooth: [0.8820833270, 0, 0.2445833683, 1], aeOut: [0.8699999754, 0, 0.6433336333, 1] };
const EASES = {
  smooth: () => bezierEase(0.5, 0, 0, 1), power2: () => powerOut(3), power3: () => powerOut(4), power4: () => powerOut(5),
  back: () => backOut, bounce: () => bounceOut, expo: () => (t) => (clamp01(t) === 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))),
  natural: () => bezierEase(0.8, 0, 0.2, 1), slowDown: () => bezierEase(0, 0, 0, 1),
  elastic: () => sampled(ELASTIC), overshoot: () => sampled(OVERSHOOT), impulse: () => sampled(IMPULSE), swing: () => sampled(SWING),
  aeIn: () => bezierEase(...AE.aeIn), aeSmooth: () => bezierEase(...AE.aeSmooth), aeOut: () => bezierEase(...AE.aeOut),
  aeLate: () => bezierEase(...AE.aeOut), aeSnappy: () => bezierEase(...AE.aeIn),
};
const easeMemo = new Map();
const getEase = (name) => { const k = EASES[name] ? name : 'smooth'; if (!easeMemo.has(k)) easeMemo.set(k, EASES[k]()); return easeMemo.get(k); };
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInCubic = (t) => clamp01(t) ** 3;

// ── keys: any function of time as fitted cubic pieces ─────────────────────────────────────────────────────────────
// F(t) → number[] (components in units where `tol[c]` is the allowed error). One piece = one Custom bezier with x
// handles at ⅓ / ⅔ (a cubic in time) shared by every component (each must be affine in it, else the piece splits); a
// jump (found by scanning, located by bisection) is a Hold key 1 ms before it and the new value ½ ms before it.
function fitVec(F, t0, t1, tol, breaks = []) {
  const dim = F(t0).length;
  const tl = Array.isArray(tol) ? tol : new Array(dim).fill(tol);
  const err = (a, b) => { let m = 0; for (let c = 0; c < dim; c += 1) m = Math.max(m, Math.abs(a[c] - b[c]) / tl[c]); return m; };
  // jumps
  const jumps = [];
  const step = 1 / 480;
  const ts = [];
  for (let t = t0; t < t1 - 1e-9; t += step) ts.push(t);
  ts.push(t1);
  const vs = ts.map(F);
  const dv = ts.slice(1).map((_, i) => err(vs[i], vs[i + 1]));
  for (let i = 0; i < dv.length; i += 1) {
    if (!(dv[i] > 1)) continue;
    const nb = Math.max(i > 0 ? dv[i - 1] : 0, i + 1 < dv.length ? dv[i + 1] : 0);
    if (dv[i] < 4 * nb) continue;                  // a fast move, not a jump
    let a = ts[i], b = ts[i + 1], fa = vs[i];
    for (let k = 0; k < 40 && b - a > 2e-7; k += 1) { const m = (a + b) / 2, fm = F(m); if (err(fa, fm) > 0.5) b = m; else { a = m; fa = fm; } }
    if (err(F(a), F(b)) > 0.5 && b - t0 > 0.002 && t1 - b > 0.002) jumps.push(b);
  }
  const cuts = [...new Set([t0, ...breaks.filter((b) => b > t0 + 1e-6 && b < t1 - 1e-6), ...jumps, t1].map((v) => Math.round(v * 1e7) / 1e7))].sort((a, b) => a - b);
  const isJump = new Set(jumps.map((v) => Math.round(v * 1e7) / 1e7));
  const out = [];
  const piece = (a, b, G, depth) => {
    const h = b - a, fa = G(a), fb = G(b);
    const e = Math.min(1e-4, h / 8);
    const da = G(a + e), db = G(b - e);
    // the dominant component sets the handles
    let dom = 0, big = -1;
    for (let c = 0; c < dim; c += 1) { const s = Math.abs(fb[c] - fa[c]) / tl[c]; if (s > big) { big = s; dom = c; } }
    const flat = big <= 1e-3;
    let ok = true, n1 = 0, n2 = 0;
    if (flat) { for (let i = 1; i < 16 && ok; i += 1) if (err(G(a + (i / 16) * h), fa) > 1) ok = false; }
    else {
      const dy = fb[dom] - fa[dom];
      n1 = ((((da[dom] - fa[dom]) / e) * h) / 3) / dy; n2 = 1 - ((((fb[dom] - db[dom]) / e) * h) / 3) / dy;
      ok = n1 >= -3 && n1 <= 4 && n2 >= -3 && n2 <= 4;
      for (let i = 1; i < 16 && ok; i += 1) {
        const u = i / 16, m = 1 - u, B = 3 * m * m * u * n1 + 3 * m * u * u * n2 + u * u * u;
        const v = G(a + u * h);
        for (let c = 0; c < dim; c += 1) if (Math.abs(fa[c] + (fb[c] - fa[c]) * B - v[c]) > tl[c]) { ok = false; break; }
      }
    }
    if (!ok && depth < 16 && h > 1e-3) { piece(a, a + h / 2, G, depth + 1); piece(a + h / 2, b, G, depth + 1); return; }
    if (flat || !ok) out.push([a, fa, 'Linear']); else out.push([a, fa, 'Custom', [1 / 3, n1, 2 / 3, n2]]);
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i], b = cuts[i + 1];
    const jumpEnd = isJump.has(b);
    const bEnd = jumpEnd ? b - 0.001 : b;
    const start = i > 0 && isJump.has(a) ? a - 0.0005 : a;
    // a segment after a jump starts ½ ms early with the new value
    const G = (t) => F(Math.max(a, Math.min(t, jumpEnd ? b - 1e-6 : b)));
    const first = out.length;
    if (bEnd > start + 1e-6) piece(start, bEnd, G, 0);
    if (jumpEnd) out.push([bEnd, G(bEnd), 'Hold']);
    if (out.length === first) out.push([start, G(start), 'Linear']);
  }
  out.push([t1, F(t1), 'Linear']);
  // drop Linear keys inside a flat run
  return out.filter((k, i) => !(i > 0 && i + 1 < out.length && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && err(k[1], out[i - 1][1]) < 1e-6 && err(out[i + 1][1], k[1]) < 1e-6));
}
// entries → a track for a layer starting at t0, L seconds long (positions in % of its span)
function trackOf(t0, L, entries, fmt = (v) => v) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) {
    const position = r4(Math.min(100, Math.max(0, ((t - t0) / L) * 100)));
    const val = fmt(v);
    const k = { position, value: typeof val === 'number' ? String(r6(val)) : String(val), easing: e || 'Linear' };
    if (e === 'Custom' && Array.isArray(b)) k.bezier = b.map((x) => r4(x));
    byPos.set(position, k);
  }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}
const isConst = (entries, tol = 1e-9) => entries.every((k) => k[1].every((v, c) => Math.abs(v - entries[0][1][c]) <= tol));

/* ---- content parsers — both produce the same line/token shape --------------
   line  = { kind, tokens:[{ text, col, kind }], chars, pre, textCol, pct, delay }
   Token `col` is a character column; monospace makes x = col * charW exact. */
function tokenizeCode(src, lang) {
  const kw = new Set((KEYWORDS[lang] || KEYWORDS.js).split(/\s+/));
  const hash = !!HASH_COMMENT[lang];
  const rows = [[]];
  let col = 0;
  const push = (text, kind) => {
    const parts = String(text).split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) { rows.push([]); col = 0; }
      if (!parts[i]) continue;
      if (kind !== 'ws') rows[rows.length - 1].push({ text: parts[i], col, kind });
      col += parts[i].length;
    }
  };
  const re = new RegExp(
    '(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*' + (hash ? '|#[^\\n]*' : '') + ')'
    + '|(`(?:\\\\[\\s\\S]|[^`\\\\])*`|"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"|\'(?:\\\\[\\s\\S]|[^\'\\\\\\n])*\')'
    + '|(\\b\\d[\\w.]*\\b)'
    + '|(<\\/?[A-Za-z][\\w.-]*|\\/>)'
    + '|([A-Za-z_$][\\w$]*)'
    + '|(\\s+)'
    + '|([^\\s])', 'g');
  let m;
  let prev = '';
  while ((m = re.exec(src))) {
    if (m[1]) { push(m[1], 'com'); prev = ''; continue; }
    if (m[2]) { push(m[2], 'str'); prev = ''; continue; }
    if (m[3]) { push(m[3], 'num'); prev = ''; continue; }
    if (m[4]) { push(m[4], 'tag'); prev = ''; continue; }
    if (m[5]) {
      const w = m[5];
      const rest = src.slice(re.lastIndex);
      let kind = 'id';
      if (kw.has(w)) kind = 'kw';
      else if (/^\s*\(/.test(rest)) kind = 'fn';
      else if (prev === '.') kind = 'prop';
      else if (/^[A-Z]/.test(w)) kind = 'type';
      push(w, kind); prev = w; continue;
    }
    if (m[6]) { push(m[6], 'ws'); continue; }
    push(m[7], 'punct'); prev = m[7];
  }
  return rows.map((tokens) => ({
    kind: 'code', tokens, pre: null, textCol: 0, delay: 0, pct: 0,
    chars: tokens.length ? tokens[tokens.length - 1].col + tokens[tokens.length - 1].text.length : 0,
  }));
}

function parseSession(src, prompt) {
  const promptCols = String(prompt == null ? '$' : prompt).length + 1;
  return String(src == null ? '' : src).split(/\r?\n/).map((raw) => {
    let s = raw.replace(/\s+$/, '');
    let delay = 0;
    const d = s.match(/\|\s*([0-9]*\.?[0-9]+)\s*$/);
    if (d) { delay = parseFloat(d[1]); s = s.slice(0, d.index).replace(/\s+$/, ''); }

    let kind = 'log';
    let text = s;
    let pct = 0;
    let m;
    if (!s.trim()) kind = 'blank';
    else if ((m = s.match(/^\s*(?:\$|>)\s?(.*)$/))) { kind = 'command'; text = m[1]; }
    else if ((m = s.match(/^\s*(?:✓|\+)\s?(.*)$/))) { kind = 'success'; text = m[1]; }
    else if ((m = s.match(/^\s*(?:✗|×|!)\s?(.*)$/))) { kind = 'error'; text = m[1]; }
    else if ((m = s.match(/^\s*#\s?(.*)$/))) { kind = 'comment'; text = m[1]; }
    else if ((m = s.match(/^\s*%\s*(\d{1,3})\s?(.*)$/))) { kind = 'bar'; pct = Math.min(100, +m[1]); text = m[2] || ''; }
    else text = s.replace(/^\s{0,2}/, '');

    const pre = kind === 'command'
      ? { text: String(prompt == null ? '$' : prompt), kind: 'prompt', cols: promptCols }
      : (GLYPH[kind] ? { text: GLYPH[kind], kind, cols: 2 } : null);

    // words as tokens so the word-animation presets work in the terminal too
    const tokens = [];
    if (kind !== 'blank' && kind !== 'bar') {
      const wre = /\S+/g;
      let w;
      while ((w = wre.exec(text))) tokens.push({ text: w[0], col: w.index, kind });
    }
    return { kind, text, pct, delay, tokens, pre, textCol: pre ? pre.cols : 0, chars: text.length };
  });
}

const contentOf = (p) => (isCode(p) ? tokenizeCode(p.code, p.lang) : parseSession(p.script, p.prompt));

/* ---- schedule — the one timeline both types share ------------------------- */
function lineSpan(p, line) {
  return p.revealMode === 'words'
    ? num(p.lineDur, 0.55) + Math.max(0, line.tokens.length - 1) * num(p.wordStagger, 0.035)
    : num(p.lineDur, 0.55);
}
function buildSchedule(p, lines) {
  const cps = Math.max(1, num(p.cps, 40));
  const start = [];
  const end = [];
  if (isCode(p)) {
    if (p.revealMode === 'type') {
      let acc = 0;
      for (const l of lines) {
        start.push(acc);
        const d = l.chars / cps;
        end.push(acc + d);
        acc += d + num(p.newlinePause, 0.1);
      }
    } else {
      const stag = num(p.lineStagger, 0.13);
      lines.forEach((l, i) => { const s0 = i * stag; start.push(s0); end.push(s0 + lineSpan(p, l)); });
    }
  } else {
    let acc = 0;
    for (const l of lines) {
      acc += l.delay || 0;
      start.push(acc);
      let d;
      if (l.kind === 'command') d = l.chars / cps + num(p.runGap, 0.34);
      else if (l.kind === 'bar') d = num(p.barDur, 1.1);
      else if (l.kind === 'blank') d = 0.06;
      else if (p.revealMode === 'type') d = l.chars / cps + num(p.outGap, 0.16);
      else d = lineSpan(p, l) + num(p.outGap, 0.16);
      end.push(acc + d);
      acc += d;
    }
  }
  return { start, end, total: end.length ? Math.max.apply(null, end) : 0 };
}
function phasesOf(p, revealDur) {
  const intro = p.intro === 'none' ? 0 : num(p.introDur, 0.6);
  const revealStart = p.walk ? intro * 0.35 : intro * 0.62;
  const revealEnd = revealStart + revealDur;
  const pullStart = revealEnd + PULL_GAP;
  const pullEnd = p.walk ? pullStart + num(p.pullback, 1.15) : revealEnd;
  return { intro, revealStart, revealEnd, pullStart, pullEnd, total: pullEnd + num(p.hold, 0.9) };
}


const BLINK = 0.53, PULL_GAP = 0.12, BAR_COLS = 26, BAR_LABEL_COLS = 8, SMOOTH_TAPS = 13;
const MAX_LAYERS = 398;
const TOL_PX = 0.15, TOL_A = 0.003;
const REQ_MAX = 128, REQ_TEXT = 256, REQ_CHARS = 4096;
const isCode = (p) => p.type !== 'terminal';
const KAPPA = 0.5522847498;
const easeOutQuad = (t) => { t = clamp01(t); return 1 - (1 - t) * (1 - t); };
const elasticOut = (t) => { t = clamp01(t); if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1; };
const withAlpha = (c, a) => (String(c || '#000000').trim().charAt(0) === '#' ? hexA(String(c).trim().length === 4 ? `#${String(c).trim().slice(1).split('').map((x) => x + x).join('')}` : c, a) : String(c));
// a line as one string: its tokens at their columns (code), or its text (terminal)
const lineString = (l) => {
  let s = '';
  for (const tk of l.tokens) { if (s.length < tk.col) s += ' '.repeat(tk.col - s.length); s += tk.text; }
  return s;
};
const titleOf = (p) => String((isCode(p) ? p.title : p.terminalTitle) || '');
const fields = MF_FIELDS.map((f) => (f.type === 'section' ? { type: 'group', key: f.key, label: f.label } : { ...f, default: D0[f.key] }));

// MotionFast's word entrance (wordAnim), the same numbers
function wordAnim(anim, prog, fs, w, baseEase) {
  const ease = anim === 'elastic' ? elasticOut : (String(anim).indexOf('slide') === 0 ? backOut : baseEase);
  const e = ease(prog);
  const slide = fs * 1.6;
  const o = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, clip: null, alpha: clamp01(baseEase(prog)), blur: 0, w, h: fs * 1.45, e };
  switch (anim) {
    case 'zoomIn': o.sx = o.sy = lerp(0.02, 1, e); break;
    case 'rotate': o.sx = o.sy = lerp(0.02, 1, e); o.rot = lerp(Math.PI * 0.5, 0, e); break;
    case 'elastic': o.sx = o.sy = lerp(0.35, 1, e); o.dy = lerp(fs * 1.2, 0, e); break;
    case 'slideLeft': o.dx = lerp(-slide, 0, e); break;
    case 'slideRight': o.dx = lerp(slide, 0, e); break;
    case 'slideUp': o.dy = lerp(-slide, 0, e); break;
    case 'slideDown': o.dy = lerp(slide, 0, e); break;
    case 'flip': o.sy = lerp(0.02, 1, e); break;
    case 'reveal': o.clip = 'down'; o.dy = lerp(fs * 0.35, 0, e); break;
    case 'revealUp': o.clip = 'up'; o.dy = lerp(-fs * 0.35, 0, e); break;
    case 'revealLeft': o.clip = 'left'; o.dx = lerp(-fs * 0.3, 0, e); break;
    case 'revealRight': o.clip = 'right'; o.dx = lerp(fs * 0.3, 0, e); break;
    case 'blurIn': o.blur = lerp(fs * 0.5, 0, e); o.sx = o.sy = lerp(1.12, 1, e); break;
    case 'zoomOut': o.sx = o.sy = lerp(2.6, 1, e); break;
    default: o.dy = lerp(fs * 0.75, 0, e); o.sx = o.sy = lerp(0.92, 1, e); break;
  }
  return o;
}
function measureReqs(p, lines, fs0) {
  const family = String(p.fontFamily || D0.fontFamily);
  const out = [{ key: 'M', text: 'M', font: family, size: r4(fs0), weight: 500 }];
  let chars = 1;
  const title = titleOf(p);
  if (title && Array.from(title).length <= REQ_TEXT) { out.push({ key: 'title', text: title, font: family, size: r4(fs0 * 0.72), weight: 500 }); chars += Array.from(title).length; }
  // the gutter's numbers and the prompt / status glyphs (their own widths: MotionFast right-aligns / left-aligns them)
  const small = new Set();
  if (isCode(p) && p.lineNumbers !== false) lines.forEach((_, i) => small.add(String(i + 1)));
  if (!isCode(p)) { for (const l of lines) if (l.pre) small.add(l.pre.text); small.add(String(p.prompt == null ? '$' : p.prompt)); }
  const keyOfSmall = new Map();
  for (const t of small) {
    const len = Array.from(t).length;
    if (!t || out.length >= REQ_MAX || len > REQ_TEXT || chars + len > REQ_CHARS) continue;
    keyOfSmall.set(t, `w[${keyOfSmall.size}]`);
    out.push({ key: keyOfSmall.get(t), text: t, font: family, size: r4(fs0), weight: 500 });
    chars += len;
  }
  const seen = new Map();
  lines.forEach((l, i) => {
    const s = lineString(l);
    if (!s.trim() || seen.has(s)) return;
    const len = Array.from(s).length;
    if (out.length >= REQ_MAX || len > REQ_TEXT || chars + len > REQ_CHARS) return;
    seen.set(s, `line[${i}]`);
    out.push({ key: `line[${i}]`, text: s, font: family, size: r4(fs0), weight: 500 });
    chars += len;
  });
  return { reqs: out, keyOfLine: seen, keyOfSmall };
}

export default {
  id: 'code-window',
  name: 'Code Window',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && params[d.key] !== undefined) settings[d.key] = Array.isArray(params[d.key]) ? params[d.key][0] : params[d.key];
    return { settings, media: [] };
  },
  measure({ settings, frame }) {
    const p = { ...D0, ...settings };
    return measureReqs(p, contentOf(p), num(p.fontSize, 30) * (frame.H / 1080)).reqs;
  },
  build({ settings, frame, metrics }) {
    const p = { ...D0, ...settings };
    const { W, H } = frame;
    const s = H / 1080;
    const warnings = [];
    const M = metrics || {};
    const theme = THEMES[p.theme] || THEMES.aurora;
    const code = isCode(p);
    const lines = contentOf(p);
    const n = lines.length;
    const speed = num(p.speed, 1) || 1;
    const sched = buildSchedule(p, lines);
    const ph = phasesOf(p, sched.total);
    const D = r6(Math.max(0.6, ph.total / speed));
    const family = String(p.fontFamily || D0.fontFamily);
    const fs0 = num(p.fontSize, 30) * s;
    const { keyOfLine, keyOfSmall } = measureReqs(p, lines, fs0);
    let estimated = 0;
    const mM = M.M;
    const charW0 = mM && Number.isFinite(mM.width) ? mM.width : (estimated += 1, fs0 * 0.6);

    // ── MotionFast's geometry ──
    const gutterCols = code && p.lineNumbers !== false ? String(n).length + 2 : 0;
    const cols = lines.reduce((a, l) => Math.max(a, l.textCol + (l.kind === 'bar' ? BAR_COLS + BAR_LABEL_COLS + l.chars : l.chars)), 0);
    const rows = n + (!code && p.endPrompt !== false ? 1 : 0);
    const contentW = (cw, f) => (gutterCols + Math.max(cols, 20)) * cw + f * 1.05 * 2 + f * 0.7;
    const contentH = (f) => f * 1.95 + f * 0.88 + rows * (f * 1.64) + f * 0.9;
    const maxW = W * 0.92, maxH = H * 0.9;
    const auto = p.autoSize !== false;
    const boxW = auto ? Math.min(contentW(charW0, fs0), maxW) : Math.min(num(p.panelW, 1180) * s, maxW);
    const boxH = auto ? Math.min(contentH(fs0), maxH) : Math.min(num(p.panelH, 620) * s, maxH);
    const fit = Math.min(1, boxW / contentW(charW0, fs0), auto ? boxH / contentH(fs0) : 1);
    const k = fit < 0.999 ? fit : 1;
    const fs = fs0 * k, cw = charW0 * k;
    const lineH = fs * 1.64, chromeH = fs * 1.95, padX = fs * 1.05, padTop = fs * 0.88, padBot = fs * 0.9;
    const gutterW = gutterCols * cw;
    const pw = auto ? contentW(cw, fs) : boxW;
    const phh = auto ? Math.min(contentH(fs), maxH) : boxH;
    const x0 = (W - pw) / 2, y0 = (H - phh) / 2;
    const bodyX = x0 + padX + gutterW, bodyY = y0 + chromeH + padTop;
    const bodyH = phh - chromeH - padTop - padBot;
    const visibleLines = Math.max(1, Math.floor(bodyH / lineH + 0.001));
    const barW = cw * BAR_COLS;
    const cx0 = x0 + pw / 2, cy0 = y0 + phh / 2;     // the window's centre: the Window null
    const beat = n > 1 ? Math.max(0.04, (sched.start[n - 1] - sched.start[0]) / (n - 1)) : 0;
    const win = Math.min(0.9, Math.max(0.3, (beat || 0.2) * 2.5));
    // a line's metrics (from its whole string at fs0, scaled by the fit), its token widths from the offsets
    const lineMetric = (i) => {
      const key = keyOfLine.get(lineString(lines[i]));
      const m = key && M[key];
      if (m && Number.isFinite(m.width) && Array.isArray(m.offsets)) return { offsets: m.offsets.map((v) => v * k), ascent: num(m.ascent, fs0 * 0.95) * k, descent: num(m.descent, fs0 * 0.25) * k, middle: num(m.middle, fs0 * 0.35) * k };
      if (lineString(lines[i]).trim()) estimated += 1;
      const len = Array.from(lineString(lines[i])).length;
      return { offsets: Array.from({ length: len + 1 }, (_, c) => c * cw), ascent: fs * 0.95, descent: fs * 0.25, middle: fs * 0.35 };
    };
    const mets = lines.map((_, i) => lineMetric(i));
    // monospace grid: every measured line's letters on its columns
    const mono = mets.every((m) => m.offsets.every((o, c) => Math.abs(o - c * cw) < 0.02 * fs));
    const mDrop = (m) => m.middle - (m.ascent - m.descent) / 2;
    const refM = mM && Number.isFinite(mM.width) ? { ascent: num(mM.ascent, fs0 * 0.95) * k, descent: num(mM.descent, fs0 * 0.25) * k, middle: num(mM.middle, fs0 * 0.35) * k } : { ascent: fs * 0.95, descent: fs * 0.25, middle: fs * 0.35 };
    const drop = mDrop(refM);
    const smallW = (t) => { const m = keyOfSmall.has(t) && M[keyOfSmall.get(t)]; return m && Number.isFinite(m.width) ? m.width * k : Array.from(t).length * cw; };

    // ── MotionFast's clock (t = template seconds × speed; the blink and the aura on the real seconds) ──
    const rawIndex = (stt) => {
      if (!n) return 0;
      for (let i = n - 1; i >= 0; i -= 1) {
        if (stt >= sched.start[i]) {
          const next = i + 1 < n ? sched.start[i + 1] : Math.max(sched.end[i], sched.start[i] + 0.0001);
          return i + clamp01((stt - sched.start[i]) / Math.max(0.0001, next - sched.start[i]));
        }
      }
      return 0;
    };
    const box = (fn, stt) => { let acc = 0; for (let i = 0; i < SMOOTH_TAPS; i += 1) acc += fn(stt + win * (i / (SMOOTH_TAPS - 1) - 0.5)); return acc / SMOOTH_TAPS; };
    const aeSmooth = getEase('aeSmooth');
    const lineEase = getEase(p.ease);
    const z = num(p.zoom, 2.2);
    const vW = W / z, vH = H / z;
    const fxC = vW >= pw ? x0 + pw / 2 : x0 + vW / 2 + (pw - vW) * clamp01(num(p.focusX, 0.08));
    const focusYAt = (stt) => {
      if (vH >= phh) return y0 + phh / 2;
      const ly = bodyY + lineH * (rawIndex(stt) + 0.5);
      return Math.min(Math.max(ly, y0 + vH / 2), y0 + phh - vH / 2);
    };
    const overflow = Math.max(0, rows - visibleLines);
    const at0 = (T) => {
      const t = Math.max(0, T) * speed;
      const stt = t - ph.revealStart;
      const introP = ph.intro > 0 ? clamp01(t / ph.intro) : 1;
      const iE = aeSmooth(introP);
      let alpha = p.intro === 'none' ? 1 : clamp01(introP * 1.6);
      let scale = 1, dy = 0;
      if (p.intro === 'grow') scale = lerp(0.94, 1, iE);
      if (p.intro === 'slideUp') dy = lerp(fs * 2.2, 0, iE);
      if (p.walk) { scale = 1; dy = 0; alpha = clamp01(introP * 2); }
      let px = cx0, py = cy0 + dy, kk = scale;
      if (p.walk) {
        const pull = num(p.pullback, 1.15);
        const pullP = pull > 0 ? clamp01((t - ph.pullStart) / pull) : 1;
        const pe = getEase(p.pullEase)(pullP);
        const kz = lerp(z, 1, pe);
        const fyC = box(focusYAt, stt);
        const fx = lerp(fxC, W / 2, pe), fy = lerp(fyC, H / 2, pe);
        px = W / 2 + kz * (cx0 - fx); py = H / 2 + kz * (cy0 - fy); kk = kz;
      }
      const ai = box(rawIndex, stt);
      const scroll = overflow > 0 ? Math.min(overflow, Math.max(0, ai - (visibleLines - 2))) * lineH : 0;
      return { T, t, stt, alpha, px, py, kk, scroll };
    };
    const cache = new Map();
    const st = (T) => { const key = Math.round(T * 1e7); let v = cache.get(key); if (!v) { v = at0(T); if (cache.size > 300000) cache.clear(); cache.set(key, v); } return v; };

    // ── layers ──
    const layers = [];
    const span = (t0, t1) => {
      const a = Math.max(0, Math.min(Math.floor(t0 * 1e4) / 1e4, D - 0.1));
      let b = Math.min(D, Math.ceil(t1 * 1e4) / 1e4);
      if (b - a < 0.1) b = Math.min(D, a + 0.1);
      return { t0: a, t1: b, fields: b >= D - 1e-9 ? (a > 0 ? { freeStart: r4(a) } : {}) : { ...(a > 0 ? { freeStart: r4(a) } : {}), trimEnd: r4(b - a) } };
    };
    const ALL = span(0, D);
    const breaksAll = [...new Set([...sched.start, ...sched.end].map((x) => (x + ph.revealStart) / speed).concat([ph.intro, ph.revealEnd, ph.pullStart, ph.pullEnd].map((x) => x / speed)))].filter((b) => b > 0 && b < D);
    const keysOf = (sp, f, tol, breaks = breaksAll) => {
      const e = fitVec((T) => [f(T)], sp.t0, sp.t1, tol, breaks);
      if (isConst(e, tol * 1e-3)) return { value: e[0][1][0] };
      return { keys: trackOf(sp.t0, sp.t1 - sp.t0, e, (v) => v[0]) };
    };
    const NEUTRAL = { opacity: 1, scale: 1, scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, rotate: 0 };
    const assemble = (layer, sp, spec, extraKf = {}, breaks) => {
      const pk = {}, out = { ...layer, ...sp.fields };
      for (const [prop, [f, tol]] of Object.entries(spec)) {
        const kk = keysOf(sp, f, tol, breaks);
        if (kk.keys) { pk[prop] = kk.keys; continue; }
        const v = kk.value;
        if (prop === 'translateX' || prop === 'translateY') { if (Math.abs(v) > 1e-9) out[prop === 'translateX' ? 'panX' : 'panY'] = r6((out[prop === 'translateX' ? 'panX' : 'panY'] || 0) + (v / (prop === 'translateX' ? W : H)) * 100); }
        else if (prop === 'scale') { if (Math.abs(v - 1) > 1e-9) out.zoom = r6(v); }
        else if (!(prop in NEUTRAL) || Math.abs(v - NEUTRAL[prop]) > 1e-9) pk[prop] = trackOf(0, 1, [[0, [v], 'Linear']], (x) => x[0]);
      }
      Object.assign(pk, extraKf);
      return Object.keys(pk).length ? { ...out, propertyKeyframes: pk } : out;
    };
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const at = (x, y) => ({ panX: r6(((x - cx0) / W) * 100), panY: r6(((y - cy0) / H) * 100) });   // relative to the window's centre
    const blurOf = (sigma) => r6(((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2) * (1080 / H));
    const rect = (w, h, r) => ({ shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(Math.max(1, w)), shapeHeightPx: r4(Math.max(1, h)), borderRadius: r4(Math.max(0, Math.min(r, w / 2, h / 2))) });
    const alphaAt = (T) => st(T).alpha;
    // under the walk's zoom a text layer is rasterised at its own size (soft at 2.2×): drawn Qt × larger, zoomed back
    const Qt = p.walk ? Math.max(1, Math.min(Math.ceil(z * 2) / 2, Math.floor((1000 / Math.max(1, fs)) * 2) / 2)) : 1;
    const sharp = (size) => (Qt > 1 ? { textFontSize: r4(size * Qt), zoom: r6(1 / Qt) } : { textFontSize: r4(size) });

    layers.push(assemble({ key: 'window', type: 'null', name: 'Window', panX: r6(((cx0 - W / 2) / W) * 100), panY: r6(((cy0 - H / 2) / H) * 100) }, ALL, {
      translateX: [(T) => st(T).px - cx0, TOL_PX], translateY: [(T) => st(T).py - cy0, TOL_PX], scale: [(T) => st(T).kk, 2e-4],
    }));
    const inWin = child('window');

    // the aura: three radial blobs (0.55 × intensity → 0 at r), Add, drifting on the real seconds. MotionFast blurs them
    // 38 px; a blur of a ramp that wide changes it by ~1 % and a Fast Blur costs ~5 ms a frame: none here
    if (p.aura !== false) {
      const amt = num(p.auraIntensity, 0.75);
      const blobs = [[p.auraA, pw * 0.52, -0.26, -0.22, 0.31, 0.0], [p.auraB, pw * 0.44, 0.30, 0.24, 0.24, 2.1], [p.auraA, pw * 0.30, 0.18, -0.34, 0.19, 4.0]];
      blobs.forEach(([col, r, ox, oy, sp0, ph0], i) => {
        const c = withAlpha(col, 1);
        const rgb = /rgba?\((\d+),(\d+),(\d+)/.exec(c) || [0, 255, 255, 255];
        const base = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
        const bx = (T) => pw * ox + Math.sin(T * sp0 + ph0) * pw * 0.06, by = (T) => phh * oy + Math.cos(T * sp0 * 1.3 + ph0) * phh * 0.08;
        layers.push(assemble({ key: `aura[${i}]`, type: 'shape', name: `Aura ${i + 1}`, blendMode: 'add', ...inWin, ...at(cx0, cy0), shapeType: 'rectangle', shapeSizeUnit: 'px',
          shapeWidthPx: r4(2 * r), shapeHeightPx: r4(2 * r), shapeFillColor: rgba(base, 0),
          shapeBackground: { type: 'gradient', solidColor: '#000000', gradientCss: `radial-gradient(circle, ${rgba(base, 0.55 * amt)} 0%, ${rgba(base, 0)} ${r4(100 / Math.SQRT2)}%, ${rgba(base, 0)} 100%)` } }, ALL, {
          translateX: [bx, TOL_PX], translateY: [by, TOL_PX],
        }, {}, []));
      });
    }

    // ── the window ──
    const rad = num(p.radius, 22) * s;
    const sa = num(p.surfaceAlpha, 0.6);
    const surf = p.surfaceColor || D0.surfaceColor;
    const opacityAll = { opacity: [alphaAt, TOL_A] };
    // MotionFast fills once with the shadow (alpha a1) and once more. A shape with a drop shadow paints its fill twice
    // (the shadow pass and the crisp copy: engine/textPaint.js), so its fill is 1 − √(1 − a1) and the shadow's colour
    // makes up the weaker caster (a canvas shadow takes the caster's alpha)
    const a1 = Math.max(0.35, sa), aF = 1 - Math.sqrt(1 - Math.min(0.999, a1));
    layers.push(assemble({ key: 'shadow', type: 'shape', name: 'Window shadow', ...inWin, ...at(cx0, cy0), ...rect(pw, phh, rad), shapeFillColor: withAlpha(surf, aF),
      shadows: [{ x: 0, y: r4(22 * s), blur: r4(54 * s), spread: 0, color: `rgba(0,0,0,${r4(Math.min(1, (0.55 * a1) / aF))})`, inset: false }] }, ALL, opacityAll));
    layers.push(assemble({ key: 'surface', type: 'shape', name: 'Window surface', ...inWin, ...at(cx0, cy0), ...rect(pw, phh, rad), shapeFillColor: withAlpha(surf, sa) }, ALL, opacityAll));
    if (p.glass !== false) {
      layers.push(assemble({ key: 'sheen', type: 'shape', name: 'Glass sheen', ...inWin, ...at(cx0, cy0), ...rect(pw, phh, rad), shapeFillColor: 'rgba(255,255,255,0)',
        shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: 'linear-gradient(180deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0) 55%, rgba(255,255,255,0) 100%)' } }, ALL, opacityAll));
      // MotionFast's specular from (x, y) to (x + 0.85 w, y + h): on the box's CSS line through its centre
      const ang = Math.atan2(phh, 0.85 * pw);
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const Lc = pw * ux + phh * uy;
      const posOf = (X, Y) => (((X - pw / 2) * ux + (Y - phh / 2) * uy) / Lc + 0.5) * 100;
      const pE = posOf(0.85 * pw, phh), pS = posOf(0, 0);
      const stopAt = (f) => r4(pS + (pE - pS) * f);
      layers.push(assemble({ key: 'spec', type: 'shape', name: 'Glass specular', ...inWin, ...at(cx0, cy0), ...rect(pw, phh, rad), shapeFillColor: 'rgba(255,255,255,0)',
        shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: `linear-gradient(${r4(90 + ang * 180 / Math.PI)}deg, rgba(255,255,255,0.07) ${stopAt(0)}%, rgba(255,255,255,0.015) ${stopAt(0.28)}%, rgba(255,255,255,0) ${stopAt(1)}%, rgba(255,255,255,0) 100%)` } }, ALL, opacityAll));
    }
    // the chrome bar (its top corners the window's) and its hairline
    const rTop = Math.min(rad, chromeH, pw / 2);
    layers.push(assemble({ key: 'chrome', type: 'shape', name: 'Chrome bar', ...inWin, ...at(cx0, y0 + chromeH / 2), shapeType: 'rectangle', shapeSizeUnit: 'px',
      shapeWidthPx: r4(pw), shapeHeightPx: r4(chromeH), borderRadiusLinked: false, borderRadius: r4(rTop), borderRadiusTL: r4(rTop), borderRadiusTR: r4(rTop), borderRadiusBR: 0, borderRadiusBL: 0,
      shapeFillColor: withAlpha(p.chromeColor || D0.chromeColor, Math.min(1, sa * 0.55 + 0.12)) }, ALL, opacityAll));
    const hair = Math.max(1, s);
    layers.push(assemble({ key: 'chromeLine', type: 'shape', name: 'Chrome hairline', ...inWin, ...at(cx0, y0 + chromeH - hair / 2), ...rect(pw, hair, 0), shapeFillColor: 'rgba(255,255,255,0.09)' }, ALL, opacityAll));
    // the rim: MotionFast strokes the outline inset by half its width
    const lw = Math.max(1, 1.4 * s);
    const rrPath = (w, h, r) => {
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      const K = KAPPA * r;
      const raw = [[r, 0, [-K, 0], [0, 0]], [w - r, 0, [0, 0], [K, 0]], [w, r, [0, -K], [0, 0]], [w, h - r, [0, 0], [0, K]], [w - r, h, [K, 0], [0, 0]], [r, h, [0, 0], [-K, 0]], [0, h - r, [0, K], [0, 0]], [0, r, [0, 0], [0, -K]]];
      const pts = [];
      for (const a of raw) { const prev = pts[pts.length - 1]; if (prev && Math.abs(prev[0] - a[0]) < 1e-9 && Math.abs(prev[1] - a[1]) < 1e-9) prev[3] = a[3]; else pts.push([...a]); }
      const last = pts[pts.length - 1];
      if (pts.length > 1 && Math.abs(last[0] - pts[0][0]) < 1e-9 && Math.abs(last[1] - pts[0][1]) < 1e-9) { pts[0][2] = last[2]; pts.pop(); }
      return { closed: true, points: pts.map(([x, y, hi, ho]) => ({ x: r4(x / w - 0.5), y: r4(y / h - 0.5), hIn: { x: r4(hi[0] / w), y: r4(hi[1] / h) }, hOut: { x: r4(ho[0] / w), y: r4(ho[1] / h) }, manual: true })) };
    };
    const rimCss = 'linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.05) 100%)';
    layers.push(assemble({ key: 'rim', type: 'shape', name: 'Window rim', ...inWin, ...at(cx0, cy0), shapeType: 'path', shapePath: rrPath(pw - lw, phh - lw, rad), shapePathRenderMode: 'stroke',
      shapeSizeUnit: 'px', shapeWidthPx: r4(pw - lw), shapeHeightPx: r4(phh - lw), lineWidth: r4(lw), lineCap: 'butt', lineJoin: 'miter',
      shapeFillColor: p.glass !== false ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.1)',
      ...(p.glass !== false ? { shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: rimCss } } : {}) }, ALL, opacityAll));
    // traffic lights (one small picture) and the title
    const dotR = fs * 0.24;
    let tx = x0 + padX;
    if (p.trafficLights !== false) {
      const wDots = dotR * 2 + dotR * 3.1 * 2;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(wDots * 2)}" height="${r4(dotR * 4)}" viewBox="0 0 ${r4(wDots)} ${r4(dotR * 2)}">${['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${r4(dotR + i * dotR * 3.1)}" cy="${r4(dotR)}" r="${r4(dotR)}" fill="${c}" fill-opacity="0.66"/>`).join('')}</svg>`;
      layers.push(assemble({ key: 'lights', type: 'image', name: 'Traffic lights', src: svgUrl(svg), zoom: 0.5, ...inWin, ...at(tx + wDots / 2, y0 + chromeH / 2) }, ALL, opacityAll));
      tx += dotR * 3.1 * 3 + fs * 0.4;
    }
    const title = titleOf(p);
    if (title) {
      const tm = M.title && Number.isFinite(M.title.width) ? { width: M.title.width * k, ascent: num(M.title.ascent, fs0 * 0.7) * k, descent: num(M.title.descent, fs0 * 0.18) * k, middle: num(M.title.middle, fs0 * 0.25) * k } : (estimated += 1, { width: Array.from(title).length * 0.6 * fs * 0.72, ascent: fs * 0.68, descent: fs * 0.18, middle: fs * 0.25 });
      const cxT = p.titleAlign === 'center' ? x0 + pw / 2 : tx + tm.width / 2;
      layers.push(assemble({ key: 'title', type: 'text', name: 'Title', textContent: title, textColor: withAlpha(theme.ui.ttl, 0.8), textFontFamily: family, textFontWeight: 500,
        textFontSizeUnit: 'px', textFontSize: r4(fs * 0.72), textAlign: 'center', textNoWrap: true, textLineHeight: 1, ...inWin, ...(p.walk ? sharp(fs * 0.72) : {}),
        ...at(cxT, y0 + chromeH / 2 + fs * 0.02 + mDrop(tm)) }, ALL, opacityAll));
    }

    // ── the body ──
    layers.push(assemble({ key: 'body', type: 'null', name: 'Body', ...inWin, ...at(cx0, cy0) }, ALL, { translateY: [(T) => -st(T).scroll, TOL_PX] }));
    const inBody = child('body');
    const bodyTop = y0 + chromeH, bodyBot = y0 + phh;
    if (overflow > 0) layers.push({ key: 'bodyCut', type: 'shape', name: 'Body cut', ...inWin, ...at(cx0, (bodyTop + bodyBot) / 2), ...rect(pw, bodyBot - bodyTop, 0), shapeFillColor: '#ffffff' });
    const cut = overflow > 0 ? { trackMatte: { sourceId: 'bodyCut', mode: 'alpha' } } : {};
    const typedOf = (l) => (code ? p.revealMode === 'type' : (l.kind === 'command' || (p.revealMode === 'type' && l.kind !== 'bar' && l.kind !== 'blank')));
    const tokenColor = (kind) => (code ? (theme.syn[kind] || theme.syn.id) : (theme.term[kind] || theme.term.log));
    const cps = Math.max(1, num(p.cps, 40));
    // a line's state at T (MotionFast's draw loop)
    const lineAt = (i, T) => {
      const g = st(T);
      const l = lines[i];
      const y = bodyY + lineH * (i + 0.5) - g.scroll;
      if (g.stt < sched.start[i] || y < bodyTop - lineH || y > bodyBot + lineH) return null;
      const prog = clamp01((g.stt - sched.start[i]) / Math.max(0.0001, sched.end[i] - sched.start[i]));
      const head = typedOf(l) ? Math.max(0, Math.min(l.chars, Math.floor((g.stt - sched.start[i]) * cps))) : -1;
      if (head === 0) return null;
      const fade = Math.min(clamp01((y - bodyTop) / (lineH * 1.15)), clamp01((bodyBot - y) / (lineH * 1.15)));
      return { g, prog, head, a: g.alpha * (0.14 + 0.86 * fade) };
    };
    const lineSpanOf = (i) => {
      const t0 = (sched.start[i] + ph.revealStart) / speed;
      let first = null, last = null;
      for (let q = 0; ; q += 1) { const T = Math.min(D, t0 + q / 120); if (lineAt(i, T)) { if (first === null) first = T; last = T; } if (T >= D) break; }
      return first === null ? null : span(Math.max(0, first - 1 / 120), Math.min(D, last + 1 / 120));
    };
    const words = p.revealMode === 'words';
    const anim = (Array.isArray(p.wordAnims) ? p.wordAnims[0] : p.wordAnims) || 'rise';
    // `w`: the line's width — its box is that (+ a margin), not the default 86 % of the frame: a token layer's plate is
    // then the token, which is what keeps a block of per-token layers cheap (under the walk's zoom above all)
    const textBase = (text, size, color, w = 0) => ({ type: 'text', textContent: text, textColor: color, textFontFamily: family, textFontWeight: 500, textFontSizeUnit: 'px', ...sharp(size),
      textAlign: 'center', textNoWrap: true, textLineHeight: 1, ...(w > 0 ? { textWidthPx: r4((w * 1.15 + size * 1.5) * Qt) } : {}), ...inBody, ...cut });
    for (let i = 0; i < n; i += 1) {
      const l = lines[i];
      const sp = lineSpanOf(i);
      if (!sp) continue;
      const yMid = bodyY + lineH * (i + 0.5);
      const textX = bodyX + l.textCol * cw;
      const lk = `line[${i}]`;
      // gutter
      if (code && p.lineNumbers !== false) {
        const label = String(i + 1);
        const wN = smallW(label);
        layers.push(assemble({ ...textBase(label, fs, theme.ui.gut, wN), key: `${lk}.num`, name: `Line ${i + 1} number`, ...at(bodyX - cw * 1.2 - wN / 2, yMid + drop) }, sp, {
          opacity: [(T) => { const r = lineAt(i, T); return r ? r.a * clamp01(r.head > -1 ? 1 : r.prog * 2) * 0.85 : 0; }, TOL_A],
        }));
      }
      if (l.kind === 'blank') continue;
      if (l.kind === 'bar') {
        // the bar: its track, its fill (a pill whose width is keyed), the percentage (a COUNTER placeholder) and label
        const hb = fs * 0.46;
        const e = (T) => { const r = lineAt(i, T); return r ? easeOutQuad(r.prog) : 0; };
        const op = { opacity: [(T) => { const r = lineAt(i, T); return r ? r.a * clamp01(r.prog * 4) : 0; }, TOL_A] };
        layers.push(assemble({ key: `${lk}.track`, type: 'shape', name: 'Progress track', ...inBody, ...cut, ...at(bodyX + barW / 2, yMid), ...rect(barW, hb, hb / 2), shapeFillColor: theme.term.barBg }, sp, op));
        const fillW = (T) => { const pct = (l.pct / 100) * e(T); return pct > 0.001 ? Math.max(hb, barW * pct) : 0; };
        const fe = fitVec((T) => [fillW(T)], sp.t0, sp.t1, 0.2, breaksAll);
        const pathOf = (v) => JSON.stringify(rrPath(Math.max(hb, v[0]), hb, hb / 2).points.map((q) => ({ ...q, x: r4((q.x + 0.5) * (Math.max(hb, v[0]) / barW) - 0.5) })));
        layers.push(assemble({ key: `${lk}.fill`, type: 'shape', name: 'Progress fill', ...inBody, ...cut, ...at(bodyX + barW / 2, yMid), shapeType: 'path', shapeSizeUnit: 'px',
          shapeWidthPx: r4(barW), shapeHeightPx: r4(hb), shapePathRenderMode: 'fill', shapePath: { closed: true, points: JSON.parse(pathOf(fe[0][1])) }, shapeFillColor: theme.term.bar }, sp, {
          opacity: [(T) => { const r = lineAt(i, T); return r && fillW(T) > 0 ? r.a * clamp01(r.prog * 4) : 0; }, TOL_A],
        }, { shapePath: trackOf(sp.t0, sp.t1 - sp.t0, fe, pathOf) }));
        // "NN%  label": MotionFast rounds; the counter truncates, so its progress runs half a unit ahead
        const size = fs * 0.86;
        const label = `{{{COUNTER:0-${Math.max(1, l.pct)}; style=count; width=fit; digits=natural; kf=1}}}%${l.text ? `  ${l.text}` : ''}`;
        const estW = (Array.from(String(l.pct)).length + 1 + (l.text ? 2 + Array.from(l.text).length : 0)) * cw * 0.86;
        // (a left-aligned No Wrap layer starts its line 0.43 × the frame's width left of its centre)
        void estW;
        layers.push(assemble({ ...textBase(label, size, theme.term.log), textAlign: 'left', key: `${lk}.pct`, name: 'Progress label',
          ...at(bodyX + barW + cw * 1.2 + 0.43 * W, yMid + drop * 0.86) }, sp, op, {
          'ph:1': trackOf(sp.t0, sp.t1 - sp.t0, fitVec((T) => [Math.min(100, l.pct > 0 ? ((l.pct * e(T) + 0.5) / Math.max(1, l.pct)) * 100 : 100)], sp.t0, sp.t1, 0.05, breaksAll), (v) => v[0]),
        }));
        continue;
      }
      // the prompt / status glyph: shown at once (6 × its progress)
      if (l.pre) {
        layers.push(assemble({ ...textBase(l.pre.text, fs, tokenColor(l.pre.kind), smallW(l.pre.text)), key: `${lk}.pre`, name: `${l.pre.text} (line ${i + 1})`, ...at(bodyX + smallW(l.pre.text) / 2, yMid + drop) }, sp, {
          opacity: [(T) => { const r = lineAt(i, T); return r ? r.a * clamp01((r.head > -1 ? 1 : r.prog) * 6) : 0; }, TOL_A],
        }));
      }
      const typed = typedOf(l);
      const m = mets[i];
      const offs = m.offsets;
      // the text layers: per colour (grid fonts, no per-word motion) or per token
      const groups = [];
      if (!words && mono) {
        // (by syntax kind, so a theme change keeps the same layers)
        const byKind = new Map();
        for (const tk of l.tokens) { if (!byKind.has(tk.kind)) byKind.set(tk.kind, []); byKind.get(tk.kind).push(tk); }
        for (const [kind, tks] of byKind) {
          const c = tokenColor(kind);
          const c0 = tks[0].col, c1 = tks[tks.length - 1].col + tks[tks.length - 1].text.length;
          const chars = new Array(c1 - c0).fill(' ');
          for (const tk of tks) Array.from(tk.text).forEach((ch, q) => { chars[tk.col - c0 + q] = ch; });
          groups.push({ text: chars.join(''), col: c0, len: c1 - c0, color: c, tks });
        }
      } else for (const tk of l.tokens) groups.push({ text: tk.text, col: tk.col, len: tk.text.length, color: tokenColor(tk.kind), tks: [tk] });
      const off = (c) => (c < offs.length ? offs[c] : c * cw);
      // typed / wipe: one matte per line (its right edge at the head, or MotionFast's growing clip)
      const matteKey = `${lk}.cut`;
      const needsMatte = typed || (!words && p.revealMode === 'wipe');
      if (needsMatte) {
        const Wm = (l.chars + 2) * cw;
        const left = textX - cw * 0.4;
        if (typed) {
          // the typed head: a continuous column keyed (straight lines), floored by an ƒx to MotionFast's whole letters
          const colAt = (T) => { const g = st(T); return Math.max(0, Math.min(l.chars, (g.stt - sched.start[i]) * cps)); };
          const ke = fitVec((T) => [colAt(T)], sp.t0, sp.t1, 0.001, breaksAll);
          layers.push({ ...assemble({ key: matteKey, type: 'shape', name: `Line ${i + 1} reveal`, ...inBody, ...cut, ...at(left - Wm / 2, yMid), ...rect(Wm, lineH * 2, 0), shapeFillColor: '#ffffff' }, sp, {},
            { translateX: trackOf(sp.t0, sp.t1 - sp.t0, ke, (v) => v[0]) }),
          propertyKeyframeFx: { translateX: { type: 'custom', params: { code: `floor(value+0.000001)*${r6(cw)}+${r6(cw * 0.4)}` } } } });
        } else {
          const edge = (T) => { const r = lineAt(i, T); return r ? (l.chars + 1) * cw * lineEase(r.prog) + cw : 0; };
          layers.push(assemble({ key: matteKey, type: 'shape', name: `Line ${i + 1} reveal`, ...inBody, ...cut, ...at(left - Wm / 2, yMid), ...rect(Wm, lineH * 2, 0), shapeFillColor: '#ffffff' }, sp, {
            translateX: [edge, TOL_PX],
          }));
        }
      }
      groups.forEach((gp, gi) => {
        if (words) {
          // one entrance per token (MotionFast: centred on its box of len × column, from its stagger)
          const tk = gp.tks[0];
          const wi = l.tokens.indexOf(tk);
          const ls = Math.max(0.0001, lineSpan(p, l));
          const spanW = Math.max(0.0001, num(p.lineDur, 0.55) / ls);
          const stag = num(p.wordStagger, 0.035);
          const w = tk.text.length * cw;
          const cxk = textX + tk.col * cw + w / 2;
          const oAt = (T) => { const r = lineAt(i, T); if (!r) return null; const wp = clamp01((r.prog - (wi * stag) / ls) / spanW); return wp <= 0 ? null : { r, o: wordAnim(anim, wp, fs, w, lineEase), wp }; };
          const key = `${lk}.w[${gi}]`;
          const clip = wordAnim(anim, 0.5, fs, w, lineEase).clip;
          if (clip) {
            // the token's clip: a box of (w + a column) × 1.45 em growing from one side
            const cwB = w + cw, chB = fs * 1.45;
            const vert = clip === 'down' || clip === 'up';
            const grow = (T) => { const q = oAt(T); const e = q ? clamp01(q.wp) : 0; return e; };
            layers.push(assemble({ key: `${key}.cut`, type: 'shape', name: `${tk.text} reveal`, ...inBody, ...cut, ...at(cxk, yMid), ...rect(cwB, chB, 0), shapeFillColor: '#ffffff' }, sp, {
              translateX: [(T) => { const q = oAt(T); const dx = q ? q.o.dx : 0; const e = grow(T); return dx + (vert ? 0 : (clip === 'left' ? -(1 - e) * cwB : (1 - e) * cwB)); }, TOL_PX],
              translateY: [(T) => { const q = oAt(T); const dy = q ? q.o.dy : 0; const e = grow(T); return dy + (!vert ? 0 : (clip === 'down' ? -(1 - e) * chB : (1 - e) * chB)); }, TOL_PX],
            }));
          }
          const layer = assemble({ ...textBase(tk.text, fs, gp.color, Math.max(w, off(tk.col + tk.text.length) - off(tk.col))), key, name: `${tk.text} (line ${i + 1})`, ...at(cxk, yMid + drop), ...(clip ? { trackMatte: { sourceId: `${key}.cut`, mode: 'alpha' } } : {}) }, sp, {
            translateX: [(T) => { const q = oAt(T); return q ? q.o.dx : 0; }, TOL_PX],
            translateY: [(T) => { const q = oAt(T); return q ? q.o.dy + drop * (q.o.sy - 1) : 0; }, TOL_PX],
            scaleX: [(T) => { const q = oAt(T); return q ? Math.max(0.001, q.o.sx) : 1; }, 3e-4],
            scaleY: [(T) => { const q = oAt(T); return q ? Math.max(0.001, q.o.sy) : 1; }, 3e-4],
            rotate: [(T) => { const q = oAt(T); return q ? (q.o.rot * 180) / Math.PI : 0; }, 0.01],
            opacity: [(T) => { const q = oAt(T); return q ? q.r.a * q.o.alpha : 0; }, TOL_A],
          });
          if (anim === 'blurIn') {
            const bk = fitVec((T) => { const q = oAt(T); return [blurOf(q && q.o.blur > 0.15 ? q.o.blur : 0)]; }, sp.t0, sp.t1, 0.03, breaksAll);
            layers.push({ ...layer, effects: [{ id: 'fastBlur', eid: 'blur', enabled: true, mix: 100, params: { blurriness: r6(bk[0][1][0]), iterations: 3, dimensions: 0, repeatEdges: 0 } }],
              propertyKeyframes: { ...(layer.propertyKeyframes || {}), ...(isConst(bk, 1e-6) ? {} : { 'fx:blur:blurriness': trackOf(sp.t0, sp.t1 - sp.t0, bk, (v) => v[0]) }) } });
          } else layers.push(layer);
          return;
        }
        // a group's line: its left at its column; MotionFast draws each token at col × column
        const gw = mono ? gp.len * cw : off(gp.col + gp.len) - off(gp.col);
        const cxg = textX + gp.col * cw + gw / 2;
        const rise = !typed && p.revealMode !== 'wipe';
        layers.push(assemble({ ...textBase(gp.text, fs, gp.color, gw), key: `${lk}.t[${gi}]`, name: `${gp.text.trim()} (line ${i + 1})`, ...at(cxg, yMid + drop),
          ...(needsMatte ? { trackMatte: { sourceId: matteKey, mode: 'alpha' } } : {}) }, sp, {
          translateY: [(T) => { if (!rise) return 0; const r = lineAt(i, T); return r ? fs * 0.5 * (1 - lineEase(r.prog)) : 0; }, TOL_PX],
          opacity: [(T) => { const r = lineAt(i, T); if (!r) return 0; if (!rise) return r.a; const q = r.prog; return r.a * (q * q * (3 - 2 * q)); }, TOL_A],
        }));
      });
      if (layers.length > MAX_LAYERS - 8 && i + 1 < n) { warnings.push(`Too many layers: lines ${i + 2}–${n} are left out (400 layers at most).`); break; }
    }

    // ── the caret (MotionFast: the last drawn line's typing head; at rest, blinking at the end) ──
    if (p.caret !== false) {
      const caretAt = (T) => {
        const g = st(T);
        let last = -1, lastHead = -1;
        for (let i = 0; i < n; i += 1) { const r = lineAt(i, T); if (r) { last = i; lastHead = r.head; } }
        if (last < 0) return null;
        const l = lines[last];
        const done = g.stt >= sched.total;
        const blink = Math.floor(Math.max(0, T) / BLINK) % 2 === 0;
        // (stateless: the place is kept where the caret is hidden, only its opacity says whether it shows)
        // `col`: a continuous column whose floor is MotionFast's (the ƒx floors it)
        let col = l.textCol + l.chars + 0.5, cy = bodyY + lineH * (last + 0.5) - g.scroll, on = false;
        if (lastHead > -1 && lastHead < l.chars) { col = l.textCol + Math.max(0, Math.min(l.chars, (g.stt - sched.start[last]) * cps)); on = true; }
        else if (done && !code && p.endPrompt !== false) { cy = bodyY + lineH * (n + 0.5) - g.scroll; col = String(p.prompt == null ? '$' : p.prompt).length + 1.5; on = blink; }
        else if (done && code && p.revealMode === 'type') on = blink;
        return { col, cy, a: on ? g.alpha * 0.95 : 0, on };
      };
      const anyCaret = (() => { for (let q = 0; q <= D * 60; q += 1) { const c = caretAt(q / 60); if (c && c.on) return true; } return false; })();
      if (anyCaret) {
        const cwC = cw * 0.62, chC = fs * 1.16;
        const ce = fitVec((T) => { const c = caretAt(T); return c ? [c.col, c.cy - cy0] : [0.5, bodyY + lineH / 2 - cy0]; }, 0, D, [0.001, TOL_PX], breaksAll);
        layers.push({ ...assemble({ key: 'caret', type: 'shape', name: 'Caret', ...inWin, ...at(cx0, cy0), ...rect(cwC, chC, 0), shapeFillColor: theme.term.caret, ...cut }, ALL, {
          opacity: [(T) => { const c = caretAt(T); return c ? c.a : 0; }, TOL_A],
        }, { translateX: trackOf(0, D, ce, (v) => v[0]), translateY: trackOf(0, D, ce, (v) => v[1]) }),
        propertyKeyframeFx: { translateX: { type: 'custom', params: { code: `floor(value+0.000001)*${r6(cw)}+${r6(bodyX + cwC / 2 - cx0)}` } } } });
      }
      // the idle prompt at the end (terminal)
      if (!code && p.endPrompt !== false) {
        const sp = span(Math.min(D - 0.1, (sched.total + ph.revealStart) / speed), D);
        const pr = String(p.prompt == null ? '$' : p.prompt);
        layers.push(assemble({ ...textBase(pr, fs, theme.term.prompt, smallW(pr)), key: 'endPrompt', name: 'Prompt', ...at(bodyX + smallW(pr) / 2, bodyY + lineH * (n + 0.5) + drop) }, sp, {
          opacity: [(T) => (st(T).stt >= sched.total ? st(T).alpha : 0), TOL_A],
        }));
      }
    }

    // ── the scanline sheen ──
    if (p.scanline) {
      layers.push({ key: 'scanCut', type: 'shape', name: 'Scanline cut', ...inWin, ...at(cx0, cy0), ...rect(pw, phh, rad), shapeFillColor: '#ffffff' });
      const band = phh * 0.36;
      layers.push(assemble({ key: 'scanline', type: 'shape', name: 'Scanline', ...inWin, ...at(cx0, y0), ...rect(pw, band, 0), shapeFillColor: 'rgba(255,255,255,0)',
        shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: 'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.035) 50%, rgba(255,255,255,0) 100%)' },
        trackMatte: { sourceId: 'scanCut', mode: 'alpha' } }, ALL, {
        translateY: [(T) => ((Math.max(0, T) * 0.18) % 1) * phh, TOL_PX], opacity: [alphaAt, TOL_A],
      }, {}, []));
    }
    if (layers.length > 400) { warnings.push(`Too many layers (${layers.length}): the last lines are left out (400 layers at most).`); layers.length = 400; }
    if (estimated) warnings.push('No text metrics from the host: the columns are an estimate (0.6 em).');
    return { duration: D, layers, warnings };
  },
};
