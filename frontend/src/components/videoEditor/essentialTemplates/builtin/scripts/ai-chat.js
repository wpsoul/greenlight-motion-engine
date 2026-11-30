// AI Chat (MotionFast `ai-chat`): an AI chat composer that types a prompt in, the voice button morphing into a send
// button the moment the text starts, then (Final Click) a cursor slides in and clicks it under a smart zoom. Six skins
// (`model`) in three layouts: composer cards (Claude, ChatGPT, v0), a single-row pill with a brand logo (Minimal with
// Logo) and two terminal screens (Claude Code, OpenCode).
//
// Built from ordinary layers, every word a user would retype a TEXT layer and a field:
//   Outro          a null at the frame's centre: the exit (Shrink / Zoom In / Slide) over the whole frame.
//   Camera         a null at the frame's centre: the smart zoom toward the send button (Scale + Position).
//   Aura 1 / 2     two radial glows (Add) drifting behind the card (a ƒx of time).
//   Greeting …     one null per intro group (the greeting, the card, the chips / the terminal's rows), each growing,
//                  fading or sliding in on the Easing; its layers carry the group's fade (opacity is not inherited).
//   Card           the surface (fill + drop shadow), its glass sheen, its hairline; the attached pictures (photo slots,
//                  media 0–3) with their hairline and remove badge; the placeholder and the prompt as text layers (one
//                  per wrapped line, lines broken where MotionFast breaks them), typed by a Time-drive Opacity animator;
//                  the caret (a shape stepped with the typing, blinking once typed); the toolbar: icon buttons (small
//                  pictures), the tool pill (a stroked shape, its icon, its label), the model name / tier (text), the
//                  action button (fill, the voice glyph and the send arrow cross-fading, the press, the click's bloom).
//   Cursor         the hand / arrow (a picture) riding a null that slides in from a corner and dips with the press.
//
// Text widths: the toolbar is laid out from its labels and the prompt wraps, so the script asks the host to measure
// (measure(): the prompt and the placeholder with their character offsets, the greeting and every label) and build()
// reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter is used, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/aiChat.js).

const D0 = {
  model: 'claude',
  showGreeting: true, greeting: 'Back at it, Dima', placeholder: 'How can I help you today?',
  prompt: 'Draft a launch tweet for our new release', toolLabel: 'Research', modelName: 'Opus 5.0', modelTier: 'Max',
  chipsText: 'Create image · Brainstorm · Summarize text', boxTitle: 'Claude Code v2.0.0', userName: 'Meaghan',
  cwd: '/users/meaghan/code/apps', agentName: 'Build', provider: 'Moonshot AI', wordmark: 'opencode',
  logoSize: 38, logoPlate: true, logoPlateColor: '#FFFFFF', barHeight: 92,
  imageInputs: false, imageCount: 2, imageSize: 62, imageAspect: 'square', imageClose: true, imgAnim: 'pop', imgDur: 0.46, imgStagger: 0.12,
  styleSource: 'model', accent: '#D97757', surfaceColor: '#FFFFFF', surfaceAlpha: 1, greetingColor: '#F2EEE7', ink: '#2A2724',
  muted: '#8A8378', radius: 24, glass: false,
  scale: 1, width: 100, shadow: true,
  sansFamily: 'Inter, sans-serif', serifFamily: 'Georgia, "Times New Roman", serif', monoFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  aura: true, auraA: '#D97757', auraB: '#8b5cf6', auraIntensity: 0.5,
  intro: 'grow', introDur: 0.55, introStagger: 0.07, ease: 'aeSmooth', idle: 0.86, cps: 15, morphDur: 0.24, hold: 1.1, speed: 1,
  caret: true, byWord: false, outro: 'none', outroDur: 0.5,
  finalClick: true, cursorStyle: 'hand', cursorFrom: 'br', cursorSize: 100, clickDelay: 0.5, clickGlowSource: 'accent', clickGlow: '#D97757',
  smartZoom: true, zoomAmount: 2.5, zoomLead: 1.8, zoomEase: 'aeSmooth', zoomCenter: true, zoomOut: false, zoomOutDelay: 0.45,
};
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const EASING_OPTIONS = opt([['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'], ['expo', 'Expo'],
  ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'], ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']]);
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const select = (key, label, options, extra = {}) => ({ key, type: 'select', label, default: D0[key], options, ...extra });
const color = (key, label, extra = {}) => ({ key, type: 'color', label, default: D0[key], ...extra });
const text = (key, label, extra = {}) => ({ key, type: 'text', label, default: D0[key], ...extra });
const sw = (key, label, extra = {}) => ({ key, type: 'switch', label, default: D0[key], ...extra });
const isModel = (m) => ({ showIf: { key: 'model', equals: m } });
const custom = { showIf: { key: 'styleSource', equals: 'custom' } };
const imgs = { showIf: { key: 'imageInputs', truthy: true } };
const click = { showIf: { key: 'finalClick', truthy: true } };
const zoom = { showIf: { key: 'smartZoom', truthy: true } };
const fields = [
  { type: 'group', key: 'sec-model', label: 'Model' },
  select('model', 'Model', opt([['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['v0', 'v0'], ['minimal', 'Minimal with Logo'], ['claudeCode', 'Claude Code'], ['opencode', 'OpenCode']])),
  { type: 'group', key: 'sec-content', label: 'Content' },
  sw('showGreeting', 'Show Greeting'),
  text('greeting', 'Greeting', { showIf: { key: 'showGreeting', truthy: true } }),
  text('placeholder', 'Placeholder'),
  { key: 'prompt', type: 'textarea', label: 'Prompt', default: D0.prompt, rows: 2 },
  text('toolLabel', 'Tool Button'),
  text('modelName', 'Model Name'),
  text('modelTier', 'Tier'),
  text('chipsText', 'Chips (· separated)', isModel('chatgpt')),
  text('boxTitle', 'Box Title', isModel('claudeCode')),
  text('userName', 'User Name', isModel('claudeCode')),
  text('cwd', 'Working Dir', isModel('claudeCode')),
  text('agentName', 'Agent', isModel('opencode')),
  text('provider', 'Provider', isModel('opencode')),
  text('wordmark', 'Wordmark', isModel('opencode')),
  { key: 'media', type: 'media', label: 'Pictures (attached 1–4; Minimal: the logo)', slots: { from: 'media', max: 4 }, accept: 'image', ifFewer: 'keep' },
  { type: 'group', key: 'sec-logo', label: 'Logo' },
  range('logoSize', 'Logo Size', 0, 70, 1, { suffix: '%', ...isModel('minimal') }),
  sw('logoPlate', 'Logo Plate', isModel('minimal')),
  color('logoPlateColor', 'Plate Colour', isModel('minimal')),
  range('barHeight', 'Bar Height', 56, 130, 2, isModel('minimal')),
  { type: 'group', key: 'sec-images', label: 'Image Inputs' },
  sw('imageInputs', 'Enable Image Inputs'),
  range('imageCount', 'Placeholder Count', 1, 4, 1, imgs),
  range('imageSize', 'Thumb Size', 34, 110, 2, imgs),
  select('imageAspect', 'Thumb Aspect', opt([['square', 'Square 1:1'], ['landscape', 'Landscape 4:3'], ['portrait', 'Portrait 3:4'], ['wide', 'Wide 16:9']]), imgs),
  sw('imageClose', 'Remove Badge', imgs),
  select('imgAnim', 'Appearance', opt([['pop', 'Pop'], ['rise', 'Rise'], ['zoomIn', 'Zoom In'], ['slideLeft', 'Slide Left'], ['slideRight', 'Slide Right'], ['slideUp', 'Slide Up'],
    ['slideDown', 'Slide Down'], ['flip', 'Flip'], ['reveal', 'Clip Down'], ['revealUp', 'Clip Up'], ['blurIn', 'Blur In'], ['rotate', 'Spin']]), imgs),
  range('imgDur', 'Appearance Time', 0.1, 1.4, 0.02, { suffix: 's', ...imgs }),
  range('imgStagger', 'Appearance Stagger', 0, 0.5, 0.01, { suffix: 's', ...imgs }),
  { type: 'group', key: 'sec-look', label: 'Look' },
  select('styleSource', 'Colours', opt([['model', 'Follow Model'], ['custom', 'Custom']])),
  color('accent', 'Accent', custom),
  color('surfaceColor', 'Surface', custom),
  range('surfaceAlpha', 'Surface Opacity', 0, 1, 0.02, custom),
  color('greetingColor', 'Greeting Text', custom),
  color('ink', 'Card Text', custom),
  color('muted', 'Muted Text', custom),
  range('radius', 'Corner Radius', 0, 40, 1, custom),
  sw('glass', 'Glass Surface', custom),
  range('scale', 'Scale', 0.55, 1.6, 0.02, { suffix: 'x' }),
  range('width', 'Width', 55, 140, 1, { suffix: '%' }),
  sw('shadow', 'Drop Shadow'),
  sw('aura', 'Aura Glow'),
  color('auraA', 'Aura A', { showIf: { key: 'aura', truthy: true } }),
  color('auraB', 'Aura B', { showIf: { key: 'aura', truthy: true } }),
  range('auraIntensity', 'Aura Intensity', 0, 1.4, 0.02, { showIf: { key: 'aura', truthy: true } }),
  { type: 'group', key: 'sec-fonts', label: 'Fonts' },
  { key: 'sansFamily', type: 'font', label: 'Sans Font', default: D0.sansFamily },
  { key: 'serifFamily', type: 'font', label: 'Serif Font', default: D0.serifFamily, ...isModel('claude') },
  { key: 'monoFamily', type: 'font', label: 'Mono Font', default: D0.monoFamily },
  { type: 'group', key: 'sec-click', label: 'Final Click' },
  sw('finalClick', 'Final Click Button'),
  select('cursorStyle', 'Cursor', opt([['hand', 'Hand'], ['arrow', 'Mouse Arrow']]), click),
  select('cursorFrom', 'Enters From', opt([['br', 'Bottom Right'], ['bl', 'Bottom Left'], ['tr', 'Top Right'], ['tl', 'Top Left']]), click),
  range('cursorSize', 'Cursor Size', 50, 200, 5, { suffix: '%', ...click }),
  range('clickDelay', 'Hold Before Click', 0, 3, 0.05, { suffix: 's', ...click }),
  select('clickGlowSource', 'Click Glow', opt([['accent', 'Follow Button'], ['custom', 'Custom']]), click),
  color('clickGlow', 'Glow Colour', { showIf: { key: 'clickGlowSource', equals: 'custom' } }),
  sw('smartZoom', 'Smart Zoom To Button', click),
  range('zoomAmount', 'Zoom', 1, 3, 0.05, { suffix: 'x', ...zoom }),
  range('zoomLead', 'Zoom Starts Before', 0.1, 2.5, 0.05, { suffix: 's', ...zoom }),
  select('zoomEase', 'Zoom Easing', EASING_OPTIONS, zoom),
  sw('zoomCenter', 'Centre Button In View', zoom),
  sw('zoomOut', 'Zoom Back Out', zoom),
  range('zoomOutDelay', 'Zoom Out Delay', 0, 2, 0.05, { suffix: 's', showIf: { key: 'zoomOut', truthy: true } }),
  { type: 'group', key: 'sec-motion', label: 'Motion' },
  select('intro', 'Intro', opt([['grow', 'Grow'], ['fade', 'Fade'], ['slideUp', 'Slide Up'], ['none', 'None']])),
  range('introDur', 'Intro Duration', 0, 1.6, 0.02, { suffix: 's' }),
  range('introStagger', 'Intro Stagger', 0, 0.3, 0.01, { suffix: 's' }),
  select('ease', 'Easing', EASING_OPTIONS),
  range('idle', 'Idle Hold', 0, 3, 0.05, { suffix: 's' }),
  range('cps', 'Chars / Second', 4, 60, 1),
  sw('byWord', 'Type Word By Word'),
  range('morphDur', 'Send Morph', 0, 0.8, 0.02, { suffix: 's' }),
  sw('caret', 'Blinking Caret'),
  range('hold', 'Hold At End', 0, 3, 0.05, { suffix: 's' }),
  select('outro', 'Outro', opt([['shrink', 'Shrink'], ['zoom', 'Zoom In'], ['fade', 'Fade'], ['slideUp', 'Slide Up'], ['slideDown', 'Slide Down'], ['none', 'None']])),
  range('outroDur', 'Outro Duration', 0.1, 2, 0.02, { suffix: 's', showIf: { key: 'outro', in: ['shrink', 'zoom', 'fade', 'slideUp', 'slideDown'] } }),
  range('speed', 'Speed', 0.4, 2.5, 0.05, { suffix: 'x' }),
];
// MotionFast hides a row or a label whose text is empty; an empty field reads as its default here, so "none" is a space
const OPTIONAL_TEXT = ['greeting', 'placeholder', 'prompt', 'toolLabel', 'modelName', 'modelTier', 'chipsText', 'boxTitle', 'userName', 'cwd', 'agentName', 'provider', 'wordmark'];

/* ---- model skins (MotionFast's SKINS) ------------------------------------------------------------------------------ */
const SKINS = {
  claude: { family: 'composer', iconShape: 'circle', actionShape: 'squircle', toolIcon: 'compass', showModel: true, showTier: true, showChips: false, showMic: true, actionGlyph: 'wave',
    accent: '#D97757', surfaceColor: '#FFFFFF', surfaceAlpha: 1, ink: '#2A2724', greetingColor: '#F2EEE7', muted: '#8A8378', radius: 24, glass: false },
  chatgpt: { family: 'composer', iconShape: 'circle', actionShape: 'circle', toolIcon: 'sliders', showModel: false, showTier: false, showChips: true, showMic: true, actionGlyph: 'wave',
    accent: '#0D0D0D', surfaceColor: '#FFFFFF', surfaceAlpha: 1, ink: '#1F2023', greetingColor: '#ECECF1', muted: '#8F8F9E', radius: 28, glass: false },
  v0: { family: 'composer', iconShape: 'squircle', actionShape: 'squircle', toolIcon: 'folder', showModel: true, showTier: false, showChips: false, showMic: false, actionGlyph: 'mic',
    accent: '#FAFAFA', surfaceColor: '#111113', surfaceAlpha: 0.97, ink: '#F4F4F5', greetingColor: '#FAFAFA', muted: '#7C7C87', radius: 20, glass: true },
  minimal: { family: 'bar', iconShape: 'circle', actionShape: 'circle', toolIcon: '', showModel: false, showTier: false, showChips: false, showMic: true, actionGlyph: 'wave',
    accent: '#FFFFFF', surfaceColor: '#262626', surfaceAlpha: 1, ink: '#F6F4F1', greetingColor: '#F6F4F1', muted: '#9A9A9A', radius: 999, glass: false },
  claudeCode: { family: 'cli', iconShape: 'circle', actionShape: 'circle', toolIcon: '', showModel: false, showTier: false, showChips: false, showMic: false, actionGlyph: 'wave',
    accent: '#D97757', surfaceColor: '#0E0E0D', surfaceAlpha: 0.92, ink: '#E6E2DA', greetingColor: '#E6E2DA', muted: '#7C766C', radius: 12, glass: false },
  opencode: { family: 'cli', iconShape: 'circle', actionShape: 'circle', toolIcon: '', showModel: false, showTier: false, showChips: false, showMic: false, actionGlyph: 'wave',
    accent: '#2B7FFF', surfaceColor: '#0A0A0B', surfaceAlpha: 0.9, ink: '#E4E4E7', greetingColor: '#E4E4E7', muted: '#71717A', radius: 10, glass: false },
};
const ASPECT_RATIO = { square: 1, landscape: 4 / 3, portrait: 3 / 4, wide: 16 / 9 };

/* ---- small helpers (a built-in imports nothing) -------------------------------------------------------------------- */
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const nf = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fx = (code) => ({ type: 'custom', params: { code } });
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
const rgbOf = (hex) => {
  const c = String(hex == null ? '#000000' : hex).trim();
  if (c.charAt(0) !== '#') return [0, 0, 0];
  const h = c.slice(1);
  const n = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
  const v = parseInt(n, 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
// MotionFast's withAlpha: a hex colour at alpha a (anything else as it is)
const withAlpha = (col, a) => {
  const c = String(col == null ? '#000000' : col).trim();
  if (c.charAt(0) !== '#') return c;
  const [r, g, b] = rgbOf(c);
  return `rgba(${r},${g},${b},${r4(clamp01(a))})`;
};
const isLight = (hex) => { const [r, g, b] = rgbOf(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140; };
const hslCss = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

// ── MotionFast's eases (mtl.js getEase), and the app's key curve for each where one is the same curve ───────────────
function bezierEase(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => { x = clamp01(x); let lo = 0, hi = 1; for (let i = 0; i < 48; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
}
const tableOf = (s) => s.split(',').map(Number);
const ELASTIC = tableOf('0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1');
const OVERSHOOT = tableOf('0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1');
const IMPULSE = tableOf('0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1');
const SWING = tableOf('0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1');
const sampled = (vals) => (t) => { t = clamp01(t); const i = t * (vals.length - 1); const lo = Math.floor(i); const hi = Math.min(vals.length - 1, lo + 1); return lerp(vals[lo], vals[hi], i - lo); };
const powerOut = (k) => (t) => 1 - Math.pow(1 - clamp01(t), k);
const backOutC = (c) => (t) => { t = clamp01(t); return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const bounceOut = (t) => {
  t = clamp01(t);
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
};
const BACK_C = 1.70158;
const BACK = (c) => [1 / 3, (c + 3) / 3, 2 / 3, 1];   // backOut(t, c) is this bezier exactly (its x handles are ⅓ / ⅔)
const AE = { aeIn: [0.3141666673, 0, 0.0875000209, 1], aeSmooth: [0.8820833270, 0, 0.2445833683, 1], aeOut: [0.8699999754, 0, 0.6433336333, 1] };
const QUAD_OUT = [1 / 3, 2 / 3, 2 / 3, 1];   // easeOutQuad
// name → [MotionFast's function, the app's key easing ([name] or ['Custom', bezier]: the same curve), or null = fitted]
const EASES = {
  smooth: [bezierEase(0.5, 0, 0, 1), ['Custom', [0.5, 0, 0, 1]]],
  power2: [powerOut(3), ['Custom', [1 / 3, 1, 2 / 3, 1]]],
  power3: [powerOut(4), ['Cubic Out']],
  power4: [powerOut(5), ['Power']],
  back: [backOutC(BACK_C), ['Custom', BACK(BACK_C)]],
  bounce: [bounceOut, ['Bounce Out']],
  expo: [(t) => (clamp01(t) === 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))), null],   // (the app's Expo Out is GSAP's: fitted)
  natural: [bezierEase(0.8, 0, 0.2, 1), ['Natural']],
  slowDown: [bezierEase(0, 0, 0, 1), ['Slow Down']],
  elastic: [sampled(ELASTIC), null],                                                  // MotionFast's own table
  overshoot: [sampled(OVERSHOOT), ['Overshoot']],
  impulse: [sampled(IMPULSE), ['Impulse']],
  swing: [sampled(SWING), ['Swing']],
  aeIn: [bezierEase(...AE.aeIn), ['AE In (arrive)']],
  aeSmooth: [bezierEase(...AE.aeSmooth), ['AE Smooth']],
  aeOut: [bezierEase(...AE.aeOut), ['AE Out (leave)']],
  linear: [(t) => clamp01(t), ['Linear']],
  quadOut: [(t) => { t = clamp01(t); return 1 - (1 - t) * (1 - t); }, ['Custom', QUAD_OUT]],
};
// → [MotionFast's function, the app's curve or null]; an own curve is { fn, curve }
const easeOf = (name) => (typeof name === 'object' && name ? [name.fn, name.curve || null] : (EASES[name] || EASES.smooth));
const aeSmooth = EASES.aeSmooth[0], aeIn = EASES.aeIn[0];

// the piece of a timing curve (a bezier whose x handles are ⅓ and ⅔, so its parameter is its time) between u0 and u1,
// as a Custom bezier of its own (de Casteljau, normalised to its ends)
function cutBez(bz, u0, u1) {
  const L = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  const split = (Q, u) => {
    const a = L(Q[0], Q[1], u), b = L(Q[1], Q[2], u), c = L(Q[2], Q[3], u), d = L(a, b, u), e = L(b, c, u), f = L(d, e, u);
    return [[Q[0], a, d, f], [f, e, c, Q[3]]];
  };
  const right = split([[0, 0], [bz[0], bz[1]], [bz[2], bz[3]], [1, 1]], u0)[1];
  const Q = split(right, u0 >= 1 ? 0 : (u1 - u0) / (1 - u0))[0];
  const dx = Q[3][0] - Q[0][0], dy = (Q[3][1] - Q[0][1]) || 1e-9;
  return [(Q[1][0] - Q[0][0]) / dx, (Q[1][1] - Q[0][1]) / dy, (Q[2][0] - Q[0][0]) / dx, (Q[2][1] - Q[0][1]) / dy];
}
// MotionFast's press release: 1 − clamp01(backOut(x)) — the spring cut where it first returns to 1 (x = 1 / (c + 1))
const RELEASE_CUT = 1 / (BACK_C + 1);
const RELEASE = { fn: (u) => backOutC(BACK_C)(u * RELEASE_CUT), curve: ['Custom', cutBez(BACK(BACK_C), 0, RELEASE_CUT)] };

// ── keys: any function of time as fitted cubic pieces (code-window's fitVec) ───────────────────────────────────────
function fitVec(F, t0, t1, tol) {
  const dim = F(t0).length;
  const tl = Array.isArray(tol) ? tol : new Array(dim).fill(tol);
  const err = (a, b) => { let m = 0; for (let c = 0; c < dim; c += 1) m = Math.max(m, Math.abs(a[c] - b[c]) / tl[c]); return m; };
  const out = [];
  const piece = (a, b, depth) => {
    const h = b - a, fa = F(a), fb = F(b);
    const e = Math.min(1e-4, h / 8);
    const da = F(a + e), db = F(b - e);
    let dom = 0, big = -1;
    for (let c = 0; c < dim; c += 1) { const s = Math.abs(fb[c] - fa[c]) / tl[c]; if (s > big) { big = s; dom = c; } }
    const flat = big <= 1e-3;
    let ok = true, n1 = 0, n2 = 0;
    if (flat) { for (let i = 1; i < 16 && ok; i += 1) if (err(F(a + (i / 16) * h), fa) > 1) ok = false; }
    else {
      const dy = fb[dom] - fa[dom];
      n1 = ((((da[dom] - fa[dom]) / e) * h) / 3) / dy; n2 = 1 - ((((fb[dom] - db[dom]) / e) * h) / 3) / dy;
      ok = n1 >= -3 && n1 <= 4 && n2 >= -3 && n2 <= 4;
      for (let i = 1; i < 16 && ok; i += 1) {
        const u = i / 16, m = 1 - u, B = 3 * m * m * u * n1 + 3 * m * u * u * n2 + u * u * u;
        const v = F(a + u * h);
        for (let c = 0; c < dim; c += 1) if (Math.abs(fa[c] + (fb[c] - fa[c]) * B - v[c]) > tl[c]) { ok = false; break; }
      }
    }
    if (!ok && depth < 16 && h > 1e-3) { piece(a, a + h / 2, depth + 1); piece(a + h / 2, b, depth + 1); return; }
    if (flat || !ok) out.push([a, fa, 'Linear']); else out.push([a, fa, 'Custom', [1 / 3, n1, 2 / 3, n2]]);
  };
  piece(t0, t1, 0);
  out.push([t1, F(t1), 'Linear']);
  return out;
}

/*
 * A MOVE: one value going from a (until t0) to b (from t1), in template seconds:
 *   mv(t0, t1, a, b, ease)   between them a + (b − a) · ease(u); ease = an EASES name or { fn, curve }
 *   fmv(t0, t1, f)           between them f(t) (any function of time; fitted)
 * A track is several moves combined ('mul' for opacity and scale: base × Π; 'add' for places: base + Σ): where only one
 * move runs at a time and it has an app curve, its keys are that curve exactly; where moves overlap (or one has no app
 * curve) the combined value is fitted (cubic pieces within tol).
 */
const mv = (t0, t1, a, b, ease) => ({ t0, t1: Math.max(t1, t0 + 1e-4), a, b, ease });
const fmv = (t0, t1, f) => { const t1b = Math.max(t1, t0 + 1e-4); return { t0, t1: t1b, f, a: f(t0), b: f(t1b) }; };
const moveAt = (m, t) => {
  if (t <= m.t0) return m.a;
  if (t >= m.t1) return m.b;
  return m.f ? m.f(t) : m.a + (m.b - m.a) * easeOf(m.ease)[0]((t - m.t0) / (m.t1 - m.t0));
};
// (lo / hi: the layer's span — keys outside it would be squeezed into it; a move that crosses an edge is fitted inside)
function movesTrack(moves, op, base, tol, lo = 0, hi = Infinity) {
  const ms = moves.filter((m) => m && (m.f || Math.abs(m.b - m.a) > 1e-9)).sort((x, y) => x.t0 - y.t0);
  const value = op === 'add' ? (t) => base + ms.reduce((acc, m) => acc + moveAt(m, t), 0) : (t) => ms.reduce((acc, m) => acc * moveAt(m, t), base);
  if (!ms.length) return { entries: [[lo, value(lo)]], value };
  const clusters = [];
  for (const m of ms) {
    const c = clusters[clusters.length - 1];
    if (c && m.t0 < c.t1 - 1e-9) { c.ms.push(m); c.t1 = Math.max(c.t1, m.t1); } else clusters.push({ t0: m.t0, t1: m.t1, ms: [m] });
  }
  const entries = [[lo, value(lo), 'Linear']];
  for (const c of clusters) {
    const a = Math.max(lo, c.t0), b = Math.min(hi, c.t1);
    if (b <= a + 1e-9) continue;   // (wholly outside the span: its constant effect is in value())
    const one = c.ms.length === 1 && !c.ms[0].f ? c.ms[0] : null;
    const curve = one ? easeOf(one.ease)[1] : null;
    if (one && curve && c.t0 >= lo && c.t1 <= hi) {
      entries.push([c.t0, value(c.t0), curve[0], curve[1]]);
      entries.push([c.t1, value(c.t1), 'Linear']);
    } else for (const e of fitVec((t) => [value(t)], a, b, tol)) entries.push([e[0], e[1][0], e[2], e[3]]);
  }
  return { entries, value };
}

/* ---- icons: MotionFast's 24-unit glyphs as SVG ------------------------------------------------------------------- */
const GLYPH = {
  plus: { s: 'M-7 0L7 0M0 -7L0 7' },
  compass: { s: '<circle r="8.6"/>', f: 'M4.24 -4.24L2.12 2.12L-4.24 4.24L-2.12 -2.12Z', raw: true },
  sliders: { s: 'M-8 -4.6L8 -4.6M-8 4.6L8 4.6', fRaw: '<circle cx="-2.6" cy="-4.6" r="2.7"/><circle cx="3.4" cy="4.6" r="2.7"/>' },
  folder: { s: 'M-8 6.4L-8 -5.6L-2.6 -5.6L-0.8 -3.2L8 -3.2L8 6.4Z' },
  mic: { s: 'M-2.9 -5.9A2.9 2.9 0 0 1 2.9 -5.9L2.9 -1.5A2.9 2.9 0 0 1 -2.9 -1.5Z M-6.4 -1.6L-6.4 0.4A6.4 6.4 0 0 0 6.4 0.4L6.4 -1.6 M0 6.8L0 9.2M-3.4 9.2L3.4 9.2' },
  wave: { s: [4.2, 8, 5.6, 9, 4.6].map((h, i) => `M${r4((i - 2) * 3.7)} ${-h}L${r4((i - 2) * 3.7)} ${h}`).join('') },
  send: { s: 'M0 7.4L0 -7.6M-6 -1.8L0 -8L6 -1.8' },
  chevron: { s: 'M-4 -2L0 2.4L4 -2' },
  close: { s: 'M-4.4 -4.4L4.4 4.4M4.4 -4.4L-4.4 4.4' },
  image: { s: 'M-5.6 -6.4L5.6 -6.4A2.4 2.4 0 0 1 8 -4L8 4A2.4 2.4 0 0 1 5.6 6.4L-5.6 6.4A2.4 2.4 0 0 1 -8 4L-8 -4A2.4 2.4 0 0 1 -5.6 -6.4Z M-8 4.6L-1.6 -1.4L3.2 3L5.4 1L8 3.6',
    fRaw: '<circle cx="-3.2" cy="-2.2" r="1.9"/>' },
  sunburst: { fRaw: Array.from({ length: 8 }, (_, i) => { const l = i % 2 === 0 ? 10 : 7; return `<path transform="rotate(${r4((i / 8) * 360)})" d="M0 ${-l}Q1.5 -2.6 0 0Q-1.5 -2.6 0 ${-l}Z"/>`; }).join('') },
};
// a glyph's SVG markup in its 24-unit space: stroked parts (round caps and joins, `weight` units) and filled parts
function glyphSvg(name, col, weight) {
  const g = GLYPH[name];
  if (!g) return '';
  let out = '';
  if (g.s) out += g.s.startsWith('<') ? `<g fill="none" stroke="${esc(col)}" stroke-width="${r4(weight)}">${g.s}</g>`
    : `<path d="${g.s}" fill="none" stroke="${esc(col)}" stroke-width="${r4(weight)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (g.f) out += `<path d="${g.f}" fill="${esc(col)}"/>`;
  if (g.fRaw) out += `<g fill="${esc(col)}">${g.fRaw}</g>`;
  return out;
}
// MotionFast's icon(ctx, name, cx, cy, size, col, weight) as a picture `side` frame px square centred on (cx, cy)
// (side ≥ size: the glyph's 24 units span `size` px); q = how many raster px a frame px gets (sharp under the zoom)
function glyphPicture(name, size, col, weight, side, q, extra = '') {
  const k = size / 24;
  const S = side;
  return svgUrl(S * q, S * q, `${r4(-S / 2)} ${r4(-S / 2)} ${r4(S)} ${r4(S)}`,
    `${extra}<g transform="scale(${r6(k)})" stroke-linecap="round" stroke-linejoin="round">${glyphSvg(name, col, weight)}</g>`);
}

/* ---- the cursors (MotionFast's getCursor: tip at the origin, its shadow in raster px) ---------------------------- */
const HAND_VB = 36, HAND_SPAN = 32, HAND_TIP = [14.5, 2];
const HAND_OUTER = 'M30.74 15.19a13.66 13.66 0 0 0-6.87-3.83 26 26 0 0 0-5.87-.78v-5.3A3.4 3.4 0 0 0 14.5 2 3.4 3.4 0 0 0 11 5.28v10L9.4 13.7a3.77 3.77 0 0 0-5.28 0A3.67 3.67 0 0 0 3 16.33a3.6 3.6 0 0 0 1 2.56l4.66 5.52a11.5 11.5 0 0 0 1.43 4 10.1 10.1 0 0 0 2 2.54v1.92a1.07 1.07 0 0 0 1 1.08H27a1.07 1.07 0 0 0 1-1.08v-2.7a12.8 12.8 0 0 0 3-8.36v-6a1 1 0 0 0-.26-.62Z';
const HAND_INNER = 'M29 21.86a10.72 10.72 0 0 1-2.6 7.26 1.1 1.1 0 0 0-.4.72V32H14.14v-1.48a1 1 0 0 0-.44-.83 7.3 7.3 0 0 1-1.82-2.23 9.1 9.1 0 0 1-1.2-3.52 1 1 0 0 0-.23-.59l-4.92-5.82a1.7 1.7 0 0 1 0-2.42 1.760 1.76 0 0 1 2.47 0l3 3v3.14l2-1V5.28A1.42 1.42 0 0 1 14.5 4 1.42 1.42 0 0 1 16 5.28v11.8l2 .43v-4.92a24 24 0 0 1 2.51.18V18l1.6.35V13c.41.08.83.17 1.26.28a15 15 0 0 1 1.53.49v5.15l1.6.35V14.5a11 11 0 0 1 2.5 1.73Z';
const ARROW_VB = 28, ARROW_SPAN = 27.3, ARROW_TIP = [0.7, 0.7];
const ARROW_PATH = 'M0.7 0.7 L0.7 25.1 L6.6 19.3 L10.3 28 L14.1 26.4 L10.4 17.9 L17.9 17.9 Z';
function cursorPicture(kind, rawSize, q) {
  const size = Math.max(20, Math.round(rawSize));
  const arrow = kind === 'arrow';
  const vb = arrow ? ARROW_VB : HAND_VB;
  const tip = arrow ? ARROW_TIP : HAND_TIP;
  const k = size / (arrow ? ARROW_SPAN : HAND_SPAN);
  const pad = Math.ceil(size * 0.18);
  const side = Math.ceil(vb * k) + pad * 2;
  // the white silhouette with its shadow (canvas shadowBlur 3.2 = σ 1.6, offset 1.6 raster px), then the line art
  const defs = '<filter id="s" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="1.6" stdDeviation="1.6" flood-color="#000000" flood-opacity="0.5"/></filter>';
  const body = arrow
    ? `<g filter="url(#s)"><path transform="translate(${pad} ${pad}) scale(${r6(k)})" d="${ARROW_PATH}" fill="#ffffff"/></g>`
      + `<path transform="translate(${pad} ${pad}) scale(${r6(k)})" d="${ARROW_PATH}" fill="none" stroke="#141414" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>`
    : `<g filter="url(#s)"><path transform="translate(${pad} ${pad}) scale(${r6(k)})" d="${HAND_OUTER}" fill="#ffffff"/></g>`
      + `<path transform="translate(${pad} ${pad}) scale(${r6(k)})" d="${HAND_OUTER}${HAND_INNER}" fill="#141414" fill-rule="evenodd"/>`;
  return { url: svgUrl(side * q, side * q, `0 0 ${side} ${side}`, body, defs), side, ox: pad + tip[0] * k, oy: pad + tip[1] * k };
}

/* ---- what measure() and build() both read --------------------------------------------------------------------------- */
function inputs(settings) {
  const p = { ...D0, ...settings };
  // a field of only spaces is MotionFast's empty text
  for (const k of OPTIONAL_TEXT) { const v = String(p[k] == null ? '' : p[k]); p[k] = v.trim() ? v : ''; }
  // (a canvas draws a line break as a space: one space per character, so the typing counts what MotionFast counts)
  for (const k of OPTIONAL_TEXT) p[k] = p[k].replace(/[\r\n]/g, ' ');
  const sk = SKINS[p.model] || SKINS.claude;
  const cust = p.styleSource === 'custom';
  const accent = cust ? p.accent : sk.accent;
  const r = {
    sk, family: sk.family, accent,
    glow: p.clickGlowSource === 'custom' ? p.clickGlow : accent,
    greeting: p.showGreeting === false ? '' : p.greeting,
    surfaceColor: cust ? p.surfaceColor : sk.surfaceColor,
    surfaceAlpha: cust ? num(p.surfaceAlpha, 1) : sk.surfaceAlpha,
    greetingColor: cust ? p.greetingColor : sk.greetingColor,
    ink: cust ? p.ink : sk.ink,
    muted: cust ? p.muted : sk.muted,
    radius: cust ? num(p.radius, 24) : sk.radius,
    glass: cust ? p.glass !== false : sk.glass,
  };
  return { p, r, sk };
}
// a long text as requests of at most 256 characters (cut after a space where it can), with where each starts
function chunksOf(s) {
  const chars = Array.from(String(s));
  const out = [];
  let i = 0;
  while (i < chars.length) {
    let j = Math.min(chars.length, i + 240);
    if (j < chars.length) { const sp = chars.lastIndexOf(' ', j); if (sp > i + 40) j = sp + 1; }
    out.push({ start: i, text: chars.slice(i, j).join('') });
    i = j;
  }
  return out;
}
// the sizes the composer lays its text out at (MotionFast drawComposer), in frame px
function composerSizes(p, W, H) {
  const s = (H / 1080) * (num(p.scale, 1) || 1);
  const nat = Math.min((H > W ? 1000 : 1120) * s, W * 0.88);
  const u = nat / 768;
  return { s, u, nat, inputSize: 17 * u, metaSize: 13.5 * u };
}
function barSizes(p, W, H) {
  const s = (H / 1080) * (num(p.scale, 1) || 1);
  const nat = Math.min((H > W ? 1000 : 1120) * s, W * 0.88);
  const u = nat / 768;
  const B = Math.max(24, num(p.barHeight, 92) * u);
  return { s, u, nat, B, textSize: B * 0.3 };
}

export default {
  id: 'ai-chat',
  name: 'AI Chat',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    for (const k of OPTIONAL_TEXT) if (typeof settings[k] === 'string' && !settings[k].trim()) settings[k] = ' ';
    // one list: the logo on Minimal with Logo, the attached pictures on the composer skins
    const urls = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).filter((u) => typeof u === 'string' && u);
    const list = params.model === 'minimal' ? urls(params.logoImages).slice(0, 1) : urls(params.images).slice(0, 4);
    return { settings, media: list.map((url) => ({ url })) };
  },
  // the prompt and the placeholder (with their character offsets: MotionFast wraps them), the greeting and every label
  measure({ settings, frame }) {
    const { p, r, sk } = inputs(settings);
    const W = frame.W, H = frame.H;
    const out = [];
    const add = (key, s, font, size, weight) => { if (s) out.push({ key, text: s, font, size: r4(size), weight }); };
    const addLong = (key, s, font, size, weight) => chunksOf(s).forEach((c, i) => add(`${key}[${i}]`, c.text, font, size, weight));
    if (r.family === 'composer') {
      const z = composerSizes(p, W, H);
      const gClaude = p.model === 'claude';
      add('greeting', r.greeting, gClaude ? p.serifFamily : p.sansFamily, (gClaude ? 40 : 36) * z.u, gClaude ? 400 : 600);
      addLong('prompt', p.prompt, p.sansFamily, z.inputSize, 420);
      addLong('ph', p.placeholder, p.sansFamily, z.inputSize, 420);
      add('tool', p.toolLabel, p.sansFamily, z.metaSize, 500);
      if (sk.showModel) { add('modelName', p.modelName, p.sansFamily, z.metaSize, 620); if (sk.showTier) add('tier', p.modelTier, p.sansFamily, z.metaSize, 500); }
      if (sk.showChips) String(p.chipsText || '').split('·').map((x) => x.trim()).filter(Boolean).slice(0, 12).forEach((c, i) => add(`chip[${i}]`, c, p.sansFamily, z.metaSize, 500));
    } else if (r.family === 'bar') {
      const z = barSizes(p, W, H);
      add('greeting', r.greeting, p.sansFamily, 36 * z.u, 600);
      addLong('prompt', p.prompt, p.sansFamily, z.textSize, 400);
      addLong('ph', p.placeholder, p.sansFamily, z.textSize, 400);
    } else {
      // the terminals: every mono text at 100 px (the layout scales it), "M" for the column width as MotionFast measures it
      const mono = p.monoFamily, REF = 100;
      add('mono.M', 'M', mono, REF, 500);
      if (p.model === 'claudeCode') {
        add('title', p.boxTitle, mono, REF, 600);
        add('welcome', `Welcome back, ${p.userName}`, mono, REF, 500);
        add('modelName', p.modelName, mono, REF, 500);
        add('cwd', p.cwd, mono, REF, 500);
        add('gt', '>', mono, REF, 500);
        addLong('prompt', p.prompt, mono, REF, 500);
        addLong('ph', p.placeholder, mono, REF, 500);
      } else {
        add('wordmark', p.wordmark, mono, REF, 700);
        addLong('row', p.placeholder + p.prompt, mono, REF, 500);
        add('agent', p.agentName, mono, REF, 500);
        add('status', `${p.modelName}  ·  ${p.provider}`, mono, REF, 500);
      }
    }
    return out;
  },
  build({ settings, media, frame, metrics }) {
    const { p, r, sk } = inputs(settings);
    const W = frame.W, H = frame.H;
    const warnings = [];
    const M = metrics || {};
    let estimated = 0;
    const est = (s, size) => ({ width: Array.from(String(s || '')).length * 0.55 * size, ascent: size * 0.93, descent: size * 0.24, middle: size * 0.3 });
    // a text's metrics as the host measured them (scaled from the size it was measured at), else an estimate
    const metric = (k, s, size, at = size) => {
      const m = k && M[k];
      if (m && Number.isFinite(m.width)) { const f = size / at; return { width: m.width * f, ascent: num(m.ascent, at * 0.93) * f, descent: num(m.descent, at * 0.24) * f, middle: num(m.middle, at * 0.3) * f }; }
      if (s) estimated += 1;
      return est(s, size);
    };
    // a long measured text's offsets (n + 1 numbers, where each character starts), joined from its chunks
    const offsetsOf = (k, s, size) => {
      const chars = Array.from(String(s));
      const offs = [0];
      let x = 0;
      let missing = false;
      for (const [i, c] of chunksOf(s).entries()) {
        const m = M[`${k}[${i}]`];
        const n = Array.from(c.text).length;
        if (m && Array.isArray(m.offsets) && m.offsets.length === n + 1) {
          for (let j = 1; j <= n; j += 1) offs.push(x + m.offsets[j]);
          x += m.offsets[n];
        } else {
          missing = true;
          for (let j = 1; j <= n; j += 1) offs.push(x + j * 0.55 * size);
          x += n * 0.55 * size;
        }
      }
      if (missing && chars.length) estimated += 1;
      const m0 = M[`${k}[0]`];
      const box = m0 && Number.isFinite(m0.ascent) ? { ascent: m0.ascent, descent: m0.descent, middle: m0.middle } : { ascent: size * 0.93, descent: size * 0.24, middle: size * 0.3 };
      return { chars, offs, ...box };
    };
    // MotionFast's wrapText (greedy, keeps each line's start in the ORIGINAL string), on measured offsets
    const wrap = (T, maxW) => {
      const s = T.chars;
      const wOf = (a, b) => T.offs[b] - T.offs[a];
      const out = [];
      let start = 0, lastSpace = -1;
      for (let i = 0; i < s.length; i += 1) {
        if (s[i] === ' ') lastSpace = i;
        if (i > start && wOf(start, i + 1) > maxW) {
          const brk = lastSpace > start ? lastSpace : i;
          out.push({ start, end: brk });
          start = lastSpace > start ? brk + 1 : brk;
          lastSpace = -1;
        }
      }
      out.push({ start, end: s.length });
      return out.map((l) => ({ ...l, text: s.slice(l.start, l.end).join(''), w: wOf(l.start, l.end) }));
    };

    // ── timeline (MotionFast phasesOf, in its own seconds; ÷ speed = the template's) ──
    const SP = Math.max(0.05, num(p.speed, 1) || 1);
    const T = (t) => t / SP;
    const imgOn = !!p.imageInputs && r.family === 'composer';
    const nSlots = imgOn ? Math.min(4, (media || []).length || Math.max(0, Math.round(num(p.imageCount, 2)))) : 0;
    const introDur = num(p.introDur, 0.55), stg = num(p.introStagger, 0.07);
    const intro = p.intro === 'none' ? 0 : introDur + stg * 3;
    const imgStart = intro * 0.85;
    const imgStg = num(p.imgStagger, 0.12), imgDur = num(p.imgDur, 0.46);
    const imgTime = nSlots ? (nSlots - 1) * imgStg + imgDur : 0;
    const typeStart = Math.max(intro, imgStart + imgTime) + num(p.idle, 0.86);
    const cps = Math.max(1, num(p.cps, 15));
    const promptChars = Array.from(p.prompt);
    const words = p.prompt.match(/\S+\s*/g) || [];
    const units = p.byWord ? words.length : promptChars.length;
    const typeEnd = typeStart + units / cps;
    const hold = num(p.hold, 1.1);
    const outSpan = p.outro === 'none' ? 0 : Math.max(0, num(p.outroDur, 0.5));
    const CLICK_TRAVEL = 0.8, PRESS_DUR = 0.16, RELEASE_DUR = 0.36, BLOOM_DUR = 0.85, ZOOM_OUT_DUR = 0.7, BTN_IN_DUR = 0.3;
    let clickT = Infinity, outroStart;
    if (!p.finalClick) outroStart = typeEnd + hold;
    else {
      clickT = typeEnd + Math.max(0, num(p.clickDelay, 0.5));
      const zoomTail = p.smartZoom !== false && p.zoomOut ? num(p.zoomOutDelay, 0.45) + ZOOM_OUT_DUR : 0;
      outroStart = clickT + Math.max(hold, PRESS_DUR + RELEASE_DUR, zoomTail);
    }
    const total = outroStart + outSpan;
    const D = r4(Math.max(0.6, total / SP));
    // the time (template s) MotionFast shows `n` typed units: floor(rt × cps) ≥ n
    const unitAt = (n) => T(typeStart + n / cps);
    // characters shown after `n` units (byWord: whole words with their spaces)
    const charsAfter = (n) => (p.byWord ? words.slice(0, n).reduce((a, w) => a + Array.from(w).length, 0) : n);

    // ── the zoom: text and pictures drawn Q × larger and zoomed back, so they are sharp under it ──
    const zoomOn = !!p.finalClick && p.smartZoom !== false && Math.max(1, num(p.zoomAmount, 2.5)) > 1.001;
    const Qz = zoomOn ? Math.max(1, Math.ceil(Math.max(1, num(p.zoomAmount, 2.5)) * 2) / 2) : 1;
    const qText = (size) => Math.max(1, Math.min(Qz, Math.floor((1000 / Math.max(1, size)) * 2) / 2));

    // ── the layer list and its places ──
    const layers = [];
    const C = { x: W / 2, y: H / 2 };
    const anchors = new Map([['outro', C], ['camera', C]]);
    // a point (frame px, MotionFast's coordinates before the camera) as Pan X / Y under a parent whose anchor is known
    const at = (parent, x, y) => { const a = anchors.get(parent) || C; return { panX: r6(((x - a.x) / W) * 100), panY: r6(((y - a.y) / H) * 100) }; };
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1 = D) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    // entries [t (template s), value, easing, bezier] → a track on a layer starting at f, L long
    const trackOn = (f, L, entries) => {
      const byPos = new Map();
      for (const [t, v, e, b] of entries) {
        const k = { position: r4(Math.min(100, Math.max(0, ((t - f) / L) * 100))), value: typeof v === 'number' ? String(r6(v)) : String(v), easing: e || 'Linear' };
        if (e === 'Custom' && Array.isArray(b)) k.bezier = b.map((x) => r4(x));
        byPos.set(k.position, k);
      }
      return [...byPos.values()].sort((a, b) => a.position - b.position);
    };
    // a keyed property from moves; a place past ±1150 px holds value / m and a ƒx multiplies back
    const setMoves = (ly, prop, moves, op, base, tol) => {
      const f = ly.freeStart || 0, L = lenOf(ly);
      const { entries } = movesTrack(moves, op, base, tol, f, f + L);
      if (entries.length === 1 && Math.abs(entries[0][1] - base) < 1e-9 && !(ly.propertyKeyframes || {})[prop]) return;
      const big = Math.max(...entries.map((e) => Math.abs(e[1])));
      const isPlace = prop === 'translateX' || prop === 'translateY';
      let m = 1;
      if (isPlace && big > 1150) m = Math.ceil(big / 1150);
      ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}), [prop]: trackOn(f, L, entries.map(([t, v, e, b]) => [t, v / m, e, b])) };
      if (m > 1) ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx(`value*${m}`) };
    };
    const TOL = { opacity: 0.002, scale: 0.0005, place: 0.05 };

    // the outro: ONE transform over the whole frame (camera and cursor included) and a fade on every layer
    const outro = { key: 'outro', type: 'null', name: 'Outro' };
    const outFade = [];
    if (outSpan > 0) {
      const o0 = T(outroStart), o1 = T(outroStart + outSpan);
      const slide = p.outro === 'slideUp' || p.outro === 'slideDown';
      // (a slide holds its opacity for the first 30 % of its travel)
      outFade.push(slide ? mv(o0 + (o1 - o0) * 0.3, o1, 1, 0, p.ease) : mv(o0, o1, 1, 0, p.ease));
      if (p.outro === 'shrink' || p.outro === 'zoom') setMoves(outro, 'scale', [mv(o0, o1, 1, p.outro === 'zoom' ? 1.14 : 0.9, p.ease)], 'mul', 1, TOL.scale);
      else if (slide) setMoves(outro, 'translateY', [mv(o0, o1, 0, (p.outro === 'slideUp' ? -1 : 1) * H * 0.22, p.ease)], 'add', 0, TOL.place);
    }
    layers.push(outro);
    const camera = { key: 'camera', type: 'null', name: 'Camera', ...child('outro') };
    layers.push(camera);

    // a layer's opacity: its own moves × its group's intro fade × the outro's fade (opacity is not inherited)
    const groupFade = new Map();
    const fadeOf = (group) => [...(groupFade.get(group) || []), ...outFade];
    // (twice: MotionFast fills the surface twice, each under the fade's alpha o, so it shows 1 − (1 − a1 o)(1 − a o); the
    // app fills it twice inside the layer and fades once: the layer's fade is that ÷ its alpha at rest)
    const push = (ly, group, own = [], twice = null) => {
      let fades = fadeOf(group);
      if (twice) {
        const G = (o) => 1 - (1 - twice[0] * o) * (1 - twice[1] * o);
        fades = fades.map((m) => fmv(m.t0, m.t1, (t) => G(moveAt(m, t)) / G(1)));
      }
      const moves = [...fades, ...own];
      if (moves.length) setMoves(ly, 'opacity', moves, 'mul', 1, TOL.opacity);
      layers.push(ly);
      return ly;
    };
    // an intro group: a null at (x, y) growing / sliding in about it (MotionFast introXform); its fade for its layers
    const ease = p.ease;
    const addGroup = (key, name, i, x, y, fs) => {
      anchors.set(key, { x, y });
      const g = { key, type: 'null', name, ...child('camera'), ...at('camera', x, y) };
      if (p.intro !== 'none') {
        const t0 = T(i * stg), t1 = T(i * stg + Math.max(0.0001, introDur));
        groupFade.set(key, [mv(t0, t1, 0, 1, 'quadOut')]);
        if (p.intro === 'grow') setMoves(g, 'scale', [mv(t0, t1, 0.95, 1, ease)], 'mul', 1, TOL.scale);
        else if (p.intro === 'slideUp') setMoves(g, 'translateY', [mv(t0, t1, fs * 1.6, 0, ease)], 'add', 0, TOL.place);
      }
      layers.push(g);
      return g;
    };

    // ── text layers: one line each, centred on its measured width (no wrap, a tight box), Q × larger under the zoom ──
    const textLine = (key, name, parent, str, o) => {
      const q = qText(o.size);
      const w = Math.max(1, o.width);
      return {
        key, type: 'text', name, ...child(parent), textContent: str, textColor: o.color, textFontFamily: o.family, textFontWeight: o.weight,
        textFontSizeUnit: 'px', textFontSize: r4(o.size * q), textAlign: 'center', textLineHeight: 1, textNoWrap: true,
        textWidthUnit: 'px', textWidthPx: r4((w + o.size * 1.5) * q), ...(q > 1 ? { zoom: r6(1 / q) } : {}),
        // MotionFast draws on the 'middle' line at y; a text layer centres its font box
        ...at(parent, o.left + w / 2, o.y + o.middle - (o.ascent - o.descent) / 2),
      };
    };
    // a small picture centred on (x, y), drawn q × larger and zoomed back
    const pic = (key, name, parent, x, y, url, q) => ({ key, type: 'image', name, ...child(parent), src: url, ...(q > 1 ? { zoom: r6(1 / q) } : {}), ...at(parent, x, y) });
    const rect = (w, h, rr) => ({ shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(w), shapeHeightPx: r4(h), borderRadius: r4(Math.max(0, Math.min(rr, Math.abs(w) / 2, Math.abs(h) / 2))) });

    // ── the aura: two radial glows (Add) drifting behind the block (MotionFast drawAura; its 40 px blur of a ramp this
    //    wide changes it by under 1 %: left out) ──
    const addAura = (x, y, w, h) => {
      if (p.aura === false) return;
      const amt = num(p.auraIntensity, 0.5);
      const blobs = [[p.auraA, w * 0.5, -0.26, -0.3, 0.31, 0.0], [p.auraB, w * 0.42, 0.3, 0.28, 0.24, 2.1]];
      blobs.forEach(([col, rr, ox, oy, sp, ph0], i) => {
        const bx = x + w / 2 + w * ox, by = y + h / 2 + h * oy;
        push({ key: `aura[${i}]`, type: 'shape', name: `Aura ${i + 1}`, blendMode: 'add', ...child('camera'), ...at('camera', bx, by), ...rect(rr * 2, rr * 2, 0),
          shapeFillColor: 'rgba(0,0,0,0)',
          shapeBackground: { type: 'gradient', solidColor: '#000000', gradientCss: `radial-gradient(circle, ${withAlpha(col, 0.5 * amt)} 0%, ${withAlpha(col, 0)} ${r4(100 / Math.SQRT2)}%, ${withAlpha(col, 0)} 100%)` },
          // the drift: sin / cos of the clock (MotionFast's timeSec = the template's own seconds)
          propertyKeyframes: { translateX: trackOn(0, D, [[0, 0]]), translateY: trackOn(0, D, [[0, 0]]) },
          propertyKeyframeFx: { translateX: fx(`value+sin(time*${nf(sp)}+${nf(ph0)})*${nf(w * 0.05)}`), translateY: fx(`value+cos(time*${nf(sp * 1.3)}+${nf(ph0)})*${nf(h * 0.1)}`) } }, null);
      });
    };

    // ── the surface (MotionFast surface()): fill + drop shadow, glass sheen, hairline ──
    const addSurface = (keyBase, parent, group, x, y, w, h, rad, light, s) => {
      const a = r.surfaceAlpha, a1 = Math.max(0.4, a);
      const cx = x + w / 2, cy = y + h / 2;
      const shadowOn = p.shadow !== false;
      // MotionFast fills a shadowed copy at max(0.4, a), then the surface at a; the app paints a shadowed fill twice, so the
      // fill is f with 1 − (1 − f)² = 1 − (1 − a1)(1 − a), and its shadow (a canvas shadow takes its caster's alpha) × a1 / f
      const f = shadowOn ? 1 - Math.sqrt((1 - a1) * (1 - a)) : a;
      const shA = (light ? 0.2 : 0.5) * (f > 0 ? Math.min(1, a1 / f) : 1);
      push({ key: keyBase, type: 'shape', name: 'Surface', ...child(parent), ...at(parent, cx, cy), ...rect(w, h, rad), shapeFillColor: withAlpha(r.surfaceColor, f),
        ...(shadowOn ? { shadows: [{ x: 0, y: r4(14 * s), blur: r4(40 * s), spread: 0, color: light ? `rgba(24,20,14,${r4(shA)})` : `rgba(0,0,0,${r4(shA)})`, inset: false }] } : {}) }, group, [], shadowOn ? [a1, a] : null);
      if (r.glass) {
        push({ key: `${keyBase}.glass`, type: 'shape', name: 'Glass', ...child(parent), ...at(parent, cx, cy), ...rect(w, h, rad), shapeFillColor: 'rgba(255,255,255,0)',
          shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: `linear-gradient(180deg, ${light ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.075)'} 0%, rgba(255,255,255,0) 80%)` } }, group);
      }
      // the hairline: MotionFast strokes the outline inset by half its width
      const lw = Math.max(1, 1.2 * s);
      push({ key: `${keyBase}.line`, type: 'shape', name: 'Hairline', ...child(parent), ...at(parent, cx, cy), ...rect(w - lw, h - lw, rad),
        shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(lw), borderColor: light ? 'rgba(24,20,14,0.11)' : (r.glass ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.08)') }, group);
    };

    // ── the final click: the press, the bloom, the cursor, the camera ──
    const clickOn = !!p.finalClick;
    const tc = T(clickT), tp = T(clickT + PRESS_DUR), tr = T(clickT + PRESS_DUR + RELEASE_DUR * RELEASE_CUT);
    // MotionFast pressAt(): 0 → 1 on AE In over 0.16 s, back to 0 on the spring cut at its first return. A value at rest
    // `rest`, `pressed` at the bottom: as moves to add ('add') or multiply ('mul')
    const pressMoves = (rest, pressed, op) => {
      if (!clickOn) return [];
      return op === 'add'
        ? [mv(tc, tp, 0, pressed - rest, 'aeIn'), mv(tp, tr, 0, rest - pressed, RELEASE)]
        : [mv(tc, tp, 1, pressed / rest, 'aeIn'), mv(tp, tr, 1, rest / pressed, RELEASE)];
    };
    const pressAt = (t) => {
      const rt = t * SP - clickT;
      if (!clickOn || rt < 0) return 0;
      return rt < PRESS_DUR ? aeIn(clamp01(rt / PRESS_DUR)) : 1 - clamp01(backOutC(BACK_C)(clamp01((rt - PRESS_DUR) / RELEASE_DUR)));
    };
    // the bloom: a radial glow from the button's centre, growing on AE In and fading on AE Smooth (under the button)
    const addBloom = (key, parent, group, cx, cy, rr) => {
      if (!clickOn) return;
      const R0 = rr * 3.1, col = r.glow, tb = T(clickT + BLOOM_DUR);
      const ly = { key, type: 'shape', name: 'Click bloom', ...child(parent), ...at(parent, cx, cy), ...span(tc, tb), ...rect(R0 * 2, R0 * 2, 0),
        shapeFillColor: 'rgba(0,0,0,0)',
        shapeBackground: { type: 'gradient', solidColor: '#000000', gradientCss: `radial-gradient(circle, ${withAlpha(col, 0.62)} 0%, ${withAlpha(col, 0.34)} ${r4(42 / Math.SQRT2)}%, ${withAlpha(col, 0)} ${r4(100 / Math.SQRT2)}%, ${withAlpha(col, 0)} 100%)` } };
      setMoves(ly, 'scale', [mv(tc, tb, 1.35 / 3.1, 1, 'aeIn')], 'mul', 1, TOL.scale);
      push(ly, group, [mv(tc, tb, 1, 0, 'aeSmooth')]);
    };
    // the cursor: slides in from a corner on AE In over 0.8 s, lands on the button, dips with the press
    const addCursor = (tg) => {
      if (!clickOn || !tg) return;
      const tipX = tg.cx + tg.r * 0.1, tipY = tg.cy + tg.r * 0.2;
      const from = String(p.cursorFrom || 'br');
      const ox = (from === 'bl' || from === 'tl') ? -1 : 1;
      const oy = (from === 'tr' || from === 'tl') ? -1.15 : 1;
      const far = Math.max(W, H) * 0.34;
      const t0 = T(clickT - CLICK_TRAVEL);
      const cur = cursorPicture(p.cursorStyle === 'arrow' ? 'arrow' : 'hand', tg.r * 2.8 * (num(p.cursorSize, 100) / 100), Qz);
      anchors.set('cursor', { x: tipX, y: tipY });
      const nul = { key: 'cursor', type: 'null', name: 'Cursor', ...child('camera'), ...at('camera', tipX, tipY), ...span(Math.max(0, t0)) };
      setMoves(nul, 'translateX', [mv(t0, tc, ox * far, 0, 'aeIn'), ...pressMoves(0, tg.r * 0.2, 'add')], 'add', 0, TOL.place);
      setMoves(nul, 'translateY', [mv(t0, tc, oy * far * 0.85, 0, 'aeIn'), ...pressMoves(0, tg.r * 0.2, 'add')], 'add', 0, TOL.place);
      setMoves(nul, 'scale', pressMoves(1, 0.93, 'mul'), 'mul', 1, TOL.scale);
      layers.push(nul);
      // the picture with its tip on the null; MotionFast fades it in as clamp01(2.4 × travel)
      const ly = pic('cursorPic', 'Cursor', 'cursor', tipX + cur.side / 2 - cur.ox, tipY + cur.side / 2 - cur.oy, cur.url, Qz);
      Object.assign(ly, span(Math.max(0, t0)));
      push(ly, null, [mv(t0, tc, 0, 1, { fn: (u) => clamp01(aeIn(u) * 2.4), curve: null })]);
    };
    // the smart zoom: Camera Scale 1 → amount on the zoom easing and its Position on the same ramp (exact keys); the zoom
    // back out is the same ramp down. screen = d + z (q − f) (d the centring, f the button) = C + Tr + z (q − C) with
    // Tr = −k · m · (f − C), m = amount (centred) or amount − 1
    const addCamera = (tg) => {
      if (!zoomOn || !tg) return;
      const amt = Math.max(1, num(p.zoomAmount, 2.5));
      const ze = p.zoomEase || 'aeSmooth';
      const lead = Math.max(0.05, num(p.zoomLead, 1.8));
      const k0 = T(clickT - lead);
      const out = p.zoomOut ? [T(clickT + num(p.zoomOutDelay, 0.45)), T(clickT + num(p.zoomOutDelay, 0.45) + ZOOM_OUT_DUR)] : null;
      const mm = p.zoomCenter === false ? amt - 1 : amt;
      const ramp = (full) => [mv(k0, tc, 0, full, ze), ...(out ? [mv(out[0], out[1], 0, -full, ze)] : [])];
      setMoves(camera, 'scale', ramp(amt - 1), 'add', 1, TOL.scale);
      setMoves(camera, 'translateX', ramp(-(tg.cx - C.x) * mm), 'add', 0, TOL.place);
      setMoves(camera, 'translateY', ramp(-(tg.cy - C.y) * mm), 'add', 0, TOL.place);
    };

    // ── the action button (MotionFast drawItem 'action'): the bloom; a Press null (the click) over the fill (0.94 → 1 with
    //    the morph), the idle glyph rising out and the send arrow rising in; the press fades the arrow ──
    const addAction = (keyBase, parent, group, cx, cy, size, shape, glyph, m) => {
      const rr = size / 2;
      const md = num(p.morphDur, 0.24);
      const mStart = T(typeStart);
      // (morph 0: MotionFast switches the moment the first character shows)
      const instant = !(md > 0);
      const mEnd = instant ? unitAt(1) : T(typeStart + md);
      const eMove = (a, b) => (instant ? mv(mEnd - 1e-4, mEnd, a, b, 'linear') : mv(mStart, mEnd, a, b, 'aeSmooth'));
      const morphs = !instant || units > 0;
      addBloom(`${keyBase}.bloom`, parent, group, cx, cy, rr);
      anchors.set(keyBase, { x: cx, y: cy });
      const press = { key: keyBase, type: 'null', name: 'Send button', ...child(parent), ...at(parent, cx, cy) };
      setMoves(press, 'scale', pressMoves(1, 0.66, 'mul'), 'mul', 1, TOL.scale);
      layers.push(press);
      const fill = { key: `${keyBase}.fill`, type: 'shape', name: 'Send fill', ...child(keyBase), ...at(keyBase, cx, cy), ...rect(size, size, shape === 'circle' ? rr : size * 0.28), shapeFillColor: m.actionBg };
      if (morphs) setMoves(fill, 'scale', [eMove(0.94, 1)], 'mul', 1, TOL.scale);
      else fill.zoom = 0.94;
      push(fill, group);
      const q = Qz;
      // the idle glyph: up by r · 0.55 · e, scale 1 → 0.55, alpha 1 − aeIn(1.7 e); not drawn once e = 1
      const idle = pic(`${keyBase}.idle`, 'Voice glyph', keyBase, cx, cy, glyphPicture(glyph, m.icon, m.actionFg, m.stroke, m.icon * 1.6, q), q);
      if (morphs) {
        Object.assign(idle, span(0, mEnd));
        setMoves(idle, 'translateY', [eMove(0, -rr * 0.55)], 'add', 0, TOL.place);
        setMoves(idle, 'scale', [eMove(1, 0.55)], 'mul', 1, TOL.scale);
      }
      push(idle, group, morphs && !instant ? [mv(mStart, mEnd, 1, 0, { fn: (u) => aeIn(clamp01(aeSmooth(u) * 1.7)), curve: null })] : []);
      if (!morphs) return;
      // the send arrow: from r · 0.55 below, scale 0.55 → 1, alpha aeSmooth((e − 0.22) / 0.78); the press: × (1 − 1.15 press)
      const sendSize = m.icon * 1.08;
      const send = pic(`${keyBase}.send`, 'Send arrow', keyBase, cx, cy, glyphPicture('send', sendSize, m.actionFg, m.stroke, sendSize * 1.6, q), q);
      Object.assign(send, span(instant ? mEnd : mStart));
      setMoves(send, 'translateY', [eMove(rr * 0.55, 0)], 'add', 0, TOL.place);
      setMoves(send, 'scale', [eMove(0.55, 1)], 'mul', 1, TOL.scale);
      const own = instant ? [] : [mv(mStart, mEnd, 0, 1, { fn: (u) => aeSmooth(clamp01((aeSmooth(u) - 0.22) / 0.78)), curve: null })];
      if (clickOn) own.push(fmv(tc, T(clickT + PRESS_DUR + RELEASE_DUR), (t) => clamp01(1 - pressAt(t) * 1.15)));
      push(send, group, own);
    };

    // ── typing: the unit (character, or word By Word) that shows prompt character i, and a text layer typed from it ──
    const unitOfChar = (i) => {
      if (!p.byWord) return i + 1;
      let n = 0, c = 0;
      while (n < words.length && c <= i) { c += Array.from(words[n]).length; n += 1; }
      return n;
    };
    const stagger = 1 / (cps * SP);
    const typeOn = (ly, firstChar) => {
      const tFirst = unitAt(unitOfChar(firstChar));
      Object.assign(ly, span(tFirst));
      ly.textAnimators = [{ aid: 'a1', name: 'Type', enabled: true,
        range: { drive: 'time', animate: 'in', basedOn: p.byWord ? 'words' : 'chars', order: 'forward', delay: r6(tFirst - (ly.freeStart || 0)), stagger: r6(stagger), duration: 0, curve: 'Linear' },
        effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }] }];
      return ly;
    };
    const firstT = unitAt(1);
    // ── a caret: a box whose left edge / middle steps with the typing (Hold keys at `places` [t, x, y]); it blinks on
    //    MotionFast's clock (on for 0.53 s, off for 0.53 s, from 0) outside its steady stretch [a, b) — a ƒx factor ──
    const caretLayer = (key, name, group, col, w, h, t0, t1, places, steady) => {
      const ly = { key, type: 'shape', name, ...child(group), ...at(group, places[0][1] + w / 2, places[0][2]), ...rect(w, h, 0), shapeFillColor: col, ...span(t0, t1) };
      const f = ly.freeStart || 0, L = lenOf(ly);
      if (places.length > 1) {
        ly.propertyKeyframes = {
          translateX: trackOn(f, L, places.map(([t, cx]) => [Math.max(t, f), cx - places[0][1], 'Hold'])),
          translateY: trackOn(f, L, places.map(([t, , cy]) => [Math.max(t, f), cy - places[0][2], 'Hold'])),
        };
      }
      push(ly, group);
      if (!(steady && steady[0] <= f && steady[1] >= f + L)) {
        const T0 = `(time+${nf(f)})`;
        const blink = `1-(floor(${T0}/0.53)-2*floor(${T0}/1.06))`;
        const code = steady ? `(${T0}>=${nf(steady[0])}&&${T0}<${nf(steady[1])}?1:${blink})` : `(${blink})`;
        if (!ly.propertyKeyframes?.opacity) ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}), opacity: trackOn(f, L, [[f, 1]]) };
        ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), opacity: fx(`value*${code}`) };
      }
      return ly;
    };
    const thinPlaces = (places) => {
      if (places.length <= 990) return places;
      warnings.push('The prompt is long: the caret steps every few characters.');
      const k = Math.ceil(places.length / 990);
      return places.filter((_, i) => i % k === 0);
    };
    // ── MotionFast's typedBlock (composer and bar): the placeholder lines (muted, a caret's gap in) until the first character,
    //    then the prompt lines typed; a bar caret (steady until every line's text is typed, then blinking) ──
    const addTypedBlock = (o) => {
      const caretOn = p.caret !== false;
      const gapX = caretOn ? o.caretH * 0.24 : 0;
      o.phLines.forEach((ln, i) => {
        if (!ln.text) return;
        const ly = textLine(`ph[${i}]`, i ? `Placeholder ${i + 1}` : 'Placeholder', o.group, ln.text,
          { ...o.HT, width: ln.w, size: o.size, family: o.family, weight: o.weight, color: r.muted, left: o.x0 + gapX, y: o.lineY(i) });
        if (units > 0) Object.assign(ly, span(0, firstT));
        push(ly, o.group);
      });
      if (units > 0) {
        o.promptLines.forEach((ln, i) => {
          if (!ln.text) return;
          push(typeOn(textLine(`prompt[${i}]`, i ? `Prompt ${i + 1}` : 'Prompt', o.group, ln.text,
            { ...o.PT, width: ln.w, size: o.size, family: o.family, weight: o.weight, color: r.ink, left: o.x0, y: o.lineY(i) }), ln.start), o.group);
        });
      }
      if (!caretOn) return;
      const cw = Math.max(1.5, o.caretH * 0.07);
      caretLayer('caretIdle', 'Caret (placeholder)', o.group, r.muted, cw, o.caretH, 0, units > 0 ? firstT : D, [[0, o.x0, o.lineY(0)]], [0, Infinity]);
      if (!(units > 0)) return;
      // where typedBlock puts it after `chars` shown characters; it blinks once its count of every line's text is reached
      // (a space dropped at a break is not in that count)
      const totalShown = o.promptLines.reduce((a, l) => a + (l.end - l.start), 0);
      const placeAfter = (chars) => {
        let cx = o.x0, cy = o.lineY(0);
        o.promptLines.forEach((ln, i) => {
          const shown = Math.max(0, Math.min(ln.end - ln.start, chars - ln.start));
          if (shown > 0) { cx = o.x0 + (o.PT.offs[ln.start + shown] - o.PT.offs[ln.start]) + o.caretH * 0.07; cy = o.lineY(i); }
        });
        return [cx, cy];
      };
      const places = [];
      let blinkFrom = null;
      for (let n = 1; n <= units; n += 1) {
        const chars = charsAfter(n);
        const [cx, cy] = placeAfter(chars);
        const t = n === 1 ? firstT : unitAt(n) - 1e-3;   // (a hair before: a still at that instant shows the new place)
        if (!places.length || cx !== places[places.length - 1][1] || cy !== places[places.length - 1][2]) places.push([t, cx, cy]);
        if (blinkFrom === null && chars >= totalShown) blinkFrom = unitAt(n);
      }
      caretLayer('caret', 'Caret', o.group, r.ink, cw, o.caretH, firstT, D, thinPlaces(places), [0, blinkFrom === null ? T(typeEnd) : blinkFrom]);
    };

    // ════ the composer cards (Claude, ChatGPT, v0) ════
    let target = null;
    if (r.family === 'composer') {
      const z = composerSizes(p, W, H);
      const { s, u } = z;
      const skin = p.model;
      const light = isLight(r.surfaceColor);
      const widthF = Math.max(0.3, Math.min(2, num(p.width, 100) / 100));
      const cardW = Math.max(120, Math.min(z.nat * widthF, W * 0.94));
      const pad = 16 * u, gap = 8 * u, inputSize = z.inputSize, inLineH = inputSize * 1.5, btn = 36 * u, metaSize = z.metaSize;
      const m = {
        pad, gap, btn, icon: 17 * u, stroke: 1.75, light, iconShape: sk.iconShape,
        hair: light ? 'rgba(24,20,14,0.13)' : 'rgba(255,255,255,0.14)', hairW: Math.max(1, 1.15 * u),
        iconInk: light ? '#3d3833' : r.ink, labelInk: r.muted, nameInk: r.ink,
        actionBg: r.accent, actionFg: isLight(r.accent) ? '#16161a' : '#ffffff',
      };
      const sans = p.sansFamily;
      // the greeting, shrunk to fit the card's width
      const gClaude = skin === 'claude';
      const gWeight = gClaude ? 400 : 600, gFamily = gClaude ? p.serifFamily : sans;
      const gBase = (gClaude ? 40 : 36) * u;
      let gSize = gBase;
      if (r.greeting) {
        const need = metric('greeting', r.greeting, gSize, gBase).width + (gClaude ? gSize * 1.3 : 0);
        if (need > cardW) gSize *= cardW / need;
      }
      const gBlock = r.greeting ? gSize * 1.2 + 30 * u : 0;
      // the rows: the skin decides which exist; a cleared label only hides that label
      const leftItems = [{ kind: 'icon', glyph: 'plus' }];
      if (p.toolLabel) leftItems.push({ kind: 'pill', glyph: sk.toolIcon || 'sliders', label: p.toolLabel });
      const rightItems = [];
      if (sk.showModel && p.modelName) rightItems.push({ kind: 'model', label: p.modelName, tier: sk.showTier ? p.modelTier : '' });
      if (sk.showMic) rightItems.push({ kind: 'icon', glyph: 'mic' });
      rightItems.push({ kind: 'action', glyph: sk.actionGlyph });
      const toolM = metric('tool', p.toolLabel, metaSize);
      const modelItem = rightItems.find((it) => it.kind === 'model');
      const nameM = modelItem ? metric('modelName', p.modelName, metaSize) : null;
      const tierM = modelItem && modelItem.tier ? metric('tier', p.modelTier, metaSize) : null;
      const measureItem = (it) => {
        if (it.kind === 'pill') return pad * 0.85 * 2 + m.icon + gap * 0.7 + toolM.width;
        if (it.kind === 'model') return nameM.width + (it.tier ? gap * 0.62 + tierM.width : 0) + gap * 0.55 + m.icon * 0.7;
        return btn;
      };
      // the pictures' band
      const thumbH = num(p.imageSize, 62) * u;
      const thumbW = thumbH * (ASPECT_RATIO[p.imageAspect] || 1);
      const imgBand = nSlots ? thumbH + gap * 1.4 : 0;
      // the prompt and the placeholder, wrapped where MotionFast wraps them
      const PT = offsetsOf('prompt', p.prompt, inputSize);
      const HT = offsetsOf('ph', p.placeholder, inputSize);
      const promptLines = wrap(PT, cardW - pad * 2);
      const phLines = wrap(HT, cardW - pad * 2);
      const nLines = Math.max(1, promptLines.length, phLines.length);
      const cardH = pad + imgBand + nLines * inLineH + gap * 1.4 + btn + pad;
      const chips = sk.showChips ? String(p.chipsText || '').split('·').map((c) => c.trim()).filter(Boolean).slice(0, 12) : [];
      const chipH = 32 * u, chipGap = 9 * u;
      const blockH = gBlock + cardH + (chips.length ? chipGap + chipH : 0);
      const y0 = (H - blockH) / 2;
      const x = (W - cardW) / 2;
      const cardY = y0 + gBlock;
      target = { cx: x + cardW - pad - btn / 2, cy: cardY + cardH - pad - btn / 2, r: btn / 2 };

      addAura(x, y0, cardW, blockH);

      // the greeting (on the project's background, outside the card)
      if (r.greeting) {
        const gy = y0 + gSize * 0.6;
        addGroup('greet', 'Greeting', 0, W / 2, gy, gSize);
        const gm = metric('greeting', r.greeting, gSize, gBase);
        const common = { ...gm, size: gSize, family: gFamily, weight: gWeight, color: r.greetingColor, y: gy };
        if (gClaude) {
          const ic = gSize * 0.42, ig = ic * 1.15;
          const gx = W / 2 - (ic * 2 + ig + gm.width) / 2;
          push(pic('sunburst', 'Sunburst', 'greet', gx + ic, gy, glyphPicture('sunburst', ic * 2.1, r.accent, 2, ic * 2.1 * 1.1, Qz), Qz), 'greet');
          push(textLine('greeting', 'Greeting', 'greet', r.greeting, { ...common, left: gx + ic * 2 + ig }), 'greet');
        } else {
          push(textLine('greeting', 'Greeting', 'greet', r.greeting, { ...common, left: W / 2 - gm.width / 2 }), 'greet');
        }
      }

      // the card
      addGroup('card', 'Card', 1, W / 2, cardY + cardH / 2, inputSize);
      addSurface('surface', 'card', 'card', x, cardY, cardW, cardH, Math.min(r.radius * u, cardH / 2), light, s);

      // the attached pictures (photo slots, media 0–3; without one, MotionFast's stand-in plate)
      if (nSlots) {
        const rr = thumbH * 0.16;
        const anim = p.imgAnim;
        const baseEase = easeOf(ease);
        const overshoots = ['back', 'elastic', 'overshoot', 'impulse', 'swing'].includes(ease);
        for (let i = 0; i < nSlots; i += 1) {
          const tx = x + pad + i * (thumbW + gap) + thumbW / 2, ty = cardY + pad + thumbH / 2;
          const t0 = T(imgStart + i * imgStg), t1 = T(imgStart + i * imgStg + Math.max(0.0001, imgDur));
          const gk = `thumb[${i}]`;
          anchors.set(gk, { x: tx, y: ty });
          const g = { key: gk, type: 'null', name: `Picture ${i + 1}`, ...child('card'), ...at('card', tx, ty) };
          // MotionFast's entrance(): Pop on backOut(1.9), the slides on backOut, the rest on the Easing
          const eIn = anim === 'pop' ? { fn: backOutC(1.9), curve: ['Custom', BACK(1.9)] } : (String(anim).indexOf('slide') === 0 ? 'back' : ease);
          const slide = thumbH * 0.9;
          const sc = (a, b) => setMoves(g, 'scale', [mv(t0, t1, a, b, eIn)], 'mul', 1, TOL.scale);
          const pl = (prop, a, b) => setMoves(g, prop, [mv(t0, t1, a, b, eIn)], 'add', 0, TOL.place);
          if (anim === 'pop') sc(0.4, 1);
          else if (anim === 'zoomIn') { sc(1.02, 2); g.propertyKeyframeFx = { scale: fx('value-1') }; }   // (keys hold 1 + the scale: a Scale key stops at 0.1)
          else if (anim === 'rotate') { sc(0.1, 1); setMoves(g, 'rotate', [mv(t0, t1, -0.35 * 180, 0, eIn)], 'add', 0, 0.01); }
          else if (anim === 'slideLeft') pl('translateX', -slide, 0);
          else if (anim === 'slideRight') pl('translateX', slide, 0);
          else if (anim === 'slideUp') pl('translateY', -slide, 0);
          else if (anim === 'slideDown') pl('translateY', slide, 0);
          else if (anim === 'flip') { setMoves(g, 'scaleY', [mv(t0, t1, 1.05, 2, eIn)], 'mul', 1, TOL.scale); g.propertyKeyframeFx = { scaleY: fx('value-1') }; }
          else if (anim === 'blurIn') sc(1.1, 1);
          else if (anim !== 'reveal' && anim !== 'revealUp') { pl('translateY', thumbH * 0.5, 0); sc(0.92, 1); }
          layers.push(g);
          // its alpha: clamp01(Easing(prog))
          const fadeIn = [mv(t0, t1, 0, 1, overshoots || !baseEase[1] ? { fn: (q2) => clamp01(baseEase[0](q2)), curve: null } : ease)];
          const hue = ((i + 1) * 63 + 190) % 360;
          const example = svgUrl(thumbW, thumbH, `${r4(-thumbW / 2)} ${r4(-thumbH / 2)} ${r4(thumbW)} ${r4(thumbH)}`,
            `<rect x="${r4(-thumbW / 2)}" y="${r4(-thumbH / 2)}" width="${r4(thumbW)}" height="${r4(thumbH)}" fill="url(#g)"/><g transform="scale(${r6((thumbH * 0.42) / 24)})" stroke-linecap="round" stroke-linejoin="round">${glyphSvg('image', 'rgba(255,255,255,0.55)', 1.8)}</g>`,
            `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${r4(-thumbW / 2)}" y1="${r4(-thumbH / 2)}" x2="${r4(thumbW / 2)}" y2="${r4(thumbH / 2)}"><stop offset="0" stop-color="${hslCss(hue, 30, 42)}"/><stop offset="1" stop-color="${hslCss((hue + 52) % 360, 26, 26)}"/></linearGradient>`);
          const parts = [];
          parts.push({ key: `thumb[${i}].pic`, type: 'image', name: `Picture ${i + 1}`, media: i, src: example, box: { w: r4(thumbW), h: r4(thumbH), fit: 'cover', radius: r4(rr) },
            photoSlot: { note: `Attached picture ${i + 1}` }, ...child(gk), ...at(gk, tx, ty) });
          parts.push({ key: `thumb[${i}].line`, type: 'shape', name: 'Picture hairline', ...child(gk), ...at(gk, tx, ty), ...rect(thumbW, thumbH, rr), shapeFillColor: 'rgba(0,0,0,0)',
            borderWidth: r4(m.hairW), borderColor: light ? 'rgba(24,20,14,0.16)' : 'rgba(255,255,255,0.16)' });
          if (p.imageClose !== false) {
            const br = thumbH * 0.145;
            parts.push(pic(`thumb[${i}].badge`, 'Remove badge', gk, tx + thumbW / 2 - br * 1.1, ty - thumbH / 2 + br * 1.1,
              // (Blur In: room around the badge for its blur, which a picture's plate would clip)
              glyphPicture('close', br * 1.25, '#ffffff', 2.8, br * 2.2 + (anim === 'blurIn' ? thumbH * 0.22 * 4 : 0), 2, `<circle r="${r4(br)}" fill="rgba(16,16,18,0.8)"/>`), 2));
          }
          // Clip Down / Up: one matte (a white box growing linearly from the top or the bottom) for every part
          if (anim === 'reveal' || anim === 'revealUp') {
            const mk = `thumb[${i}].matte`;
            const dir = anim === 'reveal' ? -1 : 1;
            const mt = { key: mk, type: 'shape', name: 'Picture reveal', ...child(gk), ...at(gk, tx, ty), ...rect(thumbW, thumbH, 0), shapeFillColor: '#ffffff' };
            setMoves(mt, 'shapeHeightPx', [mv(t0, t1, 0.05, thumbH, 'linear')], 'add', 0, 0.05);
            setMoves(mt, 'translateY', [mv(t0, t1, dir * (thumbH - 0.05) / 2, 0, 'linear')], 'add', 0, TOL.place);
            layers.push(mt);
            for (const pt of parts) pt.trackMatte = { sourceId: mk, mode: 'alpha' };
          }
          // Blur In: MotionFast blurs the whole tile (ctx.filter) from 0.22 × its height to 0 on the Easing: the layer blur
          // on each part (keys past 39 px hold value / m and a ƒx multiplies back)
          if (anim === 'blurIn') {
            for (const pt of parts) {
              const big = thumbH * 0.22, mb = big > 39 ? Math.ceil(big / 39) : 1;
              setMoves(pt, 'blur', [mv(t0, t1, big / mb, 0, ease)], 'add', 0, 0.02);
              if (mb > 1) pt.propertyKeyframeFx = { ...(pt.propertyKeyframeFx || {}), blur: fx(`value*${mb}`) };
            }
          }
          for (const pt of parts) push(pt, 'card', fadeIn);
        }
      }

      // the placeholder (before typing: muted, a caret's gap in) and the prompt (typed), one layer per wrapped line; the caret
      addTypedBlock({ group: 'card', PT, HT, promptLines, phLines, family: sans, weight: 420, size: inputSize, x0: x + pad,
        lineY: (i) => cardY + pad + imgBand + inLineH * (i + 0.5), caretH: inputSize * 1.15 });

      // the toolbar: the plus button (+ the tool pill) on the left; the model name, the mic and the action on the right
      const barCy = cardY + cardH - pad - btn / 2;
      const q = Qz;
      const iconButton = (key, name, glyph, bx) => {
        const side = btn + m.hairW + 2;
        const ring = m.iconShape === 'circle'
          ? `<circle r="${r4(btn / 2)}" fill="none" stroke="${m.hair}" stroke-width="${r4(m.hairW)}"/>`
          : `<rect x="${r4(-btn / 2)}" y="${r4(-btn / 2)}" width="${r4(btn)}" height="${r4(btn)}" rx="${r4(btn * 0.28)}" fill="none" stroke="${m.hair}" stroke-width="${r4(m.hairW)}"/>`;
        const url = svgUrl(side * q, side * q, `${r4(-side / 2)} ${r4(-side / 2)} ${r4(side)} ${r4(side)}`,
          `${ring}<g transform="scale(${r6(m.icon / 24)})" stroke-linecap="round" stroke-linejoin="round">${glyphSvg(glyph, m.iconInk, m.stroke)}</g>`);
        push(pic(key, name, 'card', bx + btn / 2, barCy, url, q), 'card');
      };
      let lx = x + pad;
      for (const it of leftItems) {
        if (it.kind === 'icon') iconButton('plusBtn', 'Plus button', it.glyph, lx);
        else if (it.kind === 'pill') {
          const w = measureItem(it);
          push({ key: 'pill', type: 'shape', name: 'Tool pill', ...child('card'), ...at('card', lx + w / 2, barCy), ...rect(w, btn, btn / 2), shapeFillColor: 'rgba(0,0,0,0)',
            borderWidth: r4(m.hairW), borderColor: m.hair }, 'card');
          push(pic('pillIcon', 'Tool icon', 'card', lx + pad * 0.85 + m.icon / 2, barCy, glyphPicture(it.glyph, m.icon, m.iconInk, m.stroke, m.icon * 1.25, q), q), 'card');
          push(textLine('tool', 'Tool label', 'card', it.label, { ...toolM, size: metaSize, family: sans, weight: 500, color: m.labelInk, left: lx + pad * 0.85 + m.icon + gap * 0.7, y: barCy }), 'card');
        }
        lx += measureItem(it) + gap;
      }
      let rx = x + cardW - pad;
      for (let i = rightItems.length - 1; i >= 0; i -= 1) {
        const it = rightItems[i];
        rx -= measureItem(it);
        if (it.kind === 'action') addAction('action', 'card', 'card', rx + btn / 2, barCy, btn, sk.actionShape, it.glyph, m);
        else if (it.kind === 'icon') iconButton('micBtn', 'Mic button', it.glyph, rx);
        else if (it.kind === 'model') {
          push(textLine('modelName', 'Model name', 'card', it.label, { ...nameM, size: metaSize, family: sans, weight: 620, color: m.nameInk, left: rx, y: barCy }), 'card');
          let cx = rx + nameM.width;
          if (it.tier) {
            cx += gap * 0.62;
            push(textLine('tier', 'Tier', 'card', it.tier, { ...tierM, size: metaSize, family: sans, weight: 500, color: m.labelInk, left: cx, y: barCy }), 'card');
            cx += tierM.width;
          }
          cx += gap * 0.55;
          push(pic('chevron', 'Chevron', 'card', cx + m.icon * 0.35, barCy, glyphPicture('chevron', m.icon * 0.7, m.labelInk, m.stroke, m.icon * 0.7 * 1.3, q), q), 'card');
        }
        rx -= (it.kind === 'model' ? gap * 1.6 : gap);
      }

      // the chips (ChatGPT): under the card, leaving as the typing starts
      if (chips.length) {
        const cy = cardY + cardH + chipGap + chipH / 2;
        addGroup('chips', 'Chips', 2, W / 2, cy, chipH);
        const cms = chips.map((c, i) => metric(`chip[${i}]`, c, metaSize));
        const widths = cms.map((cm) => cm.width + pad * 1.7);
        let cx = W / 2 - (widths.reduce((a, b) => a + b, 0) + chipGap * (chips.length - 1)) / 2;
        const g0 = T(typeStart), g1 = T(typeStart + 0.34);
        chips.forEach((c, i) => {
          const ck = `chip[${i}]`;
          const ccx = cx + widths[i] / 2;
          anchors.set(ck, { x: ccx, y: cy });
          const nul = { key: ck, type: 'null', name: `Chip ${i + 1}`, ...child('chips'), ...at('chips', ccx, cy) };
          setMoves(nul, 'translateY', [mv(g0, g1, 0, 8 * u * (i + 1) * 0.35, 'aeSmooth')], 'add', 0, TOL.place);
          layers.push(nul);
          const gone = [mv(g0, g1, 1, 0, 'aeSmooth')];
          push({ key: `${ck}.plate`, type: 'shape', name: 'Chip', ...child(ck), ...at(ck, ccx, cy), ...rect(widths[i], chipH, chipH / 2),
            shapeFillColor: withAlpha(r.surfaceColor, r.surfaceAlpha * 0.92), borderWidth: r4(m.hairW), borderColor: m.hair }, 'chips', gone);
          push(textLine(`${ck}.label`, 'Chip label', ck, c, { ...cms[i], size: metaSize, family: sans, weight: 500, color: r.muted, left: ccx - cms[i].width / 2, y: cy }), 'chips', gone);
          cx += widths[i] + chipGap;
        });
      }
    }

    // a measured text's offsets and font box scaled from the size it was measured at
    const scaleT = (Tm, f) => ({ ...Tm, offs: Tm.offs.map((v) => v * f), ascent: Tm.ascent * f, descent: Tm.descent * f, middle: Tm.middle * f });
    const lineOf = (Tm) => ({ start: 0, end: Tm.chars.length, text: Tm.chars.join(''), w: Tm.offs[Tm.chars.length] });

    // ════ the bar (Minimal with Logo): plus · logo · prompt · mic · send in one pill ════
    if (r.family === 'bar') {
      const z = barSizes(p, W, H);
      const { s, u, B } = z;
      const light = isLight(r.surfaceColor);
      const widthF = Math.max(0.3, Math.min(2, num(p.width, 100) / 100));
      const cardW = Math.max(120, Math.min(z.nat * widthF, W * 0.94));
      const iconSize = B * 0.34, sendD = B * 0.65, sideGap = B * 0.22;
      const sans = p.sansFamily;
      const gBase = 36 * u;
      let gSize = gBase;
      if (r.greeting) { const need = metric('greeting', r.greeting, gSize, gBase).width; if (need > cardW) gSize *= cardW / need; }
      const gBlock = r.greeting ? gSize * 1.2 + 30 * u : 0;
      const blockH = gBlock + B;
      const y0 = (H - blockH) / 2, x = (W - cardW) / 2;
      const y = y0 + gBlock, cy = y + B / 2;
      target = { cx: x + cardW - B * 0.46, cy, r: sendD / 2 };
      addAura(x, y0, cardW, blockH);
      if (r.greeting) {
        const gy = y0 + gSize * 0.6;
        addGroup('greet', 'Greeting', 0, W / 2, gy, gSize);
        const gm = metric('greeting', r.greeting, gSize, gBase);
        push(textLine('greeting', 'Greeting', 'greet', r.greeting, { ...gm, size: gSize, family: sans, weight: 600, color: r.greetingColor, left: W / 2 - gm.width / 2, y: gy }), 'greet');
      }
      addGroup('card', 'Bar', 1, W / 2, cy, B * 0.3);
      addSurface('surface', 'card', 'card', x, y, cardW, B, Math.min(r.radius * u, B / 2), light, s);
      const q = Qz;
      const plusCx = x + B * 0.39;
      push(pic('plus', 'Plus', 'card', plusCx, cy, glyphPicture('plus', iconSize, r.muted, 1.75, iconSize * 0.8, q), q), 'card');
      let textX = plusCx + iconSize * 0.29 + sideGap;
      // the logo (media 0): on a plate it is boxed; bare it keeps its aspect up to 3.4 × the box
      const logoBox = clamp01(num(p.logoSize, 38) / 100) * B;
      if (logoBox >= 2) {
        const plate = p.logoPlate !== false;
        const plateCol = typeof p.logoPlateColor === 'string' && p.logoPlateColor ? p.logoPlateColor : '#FFFFFF';
        const lm = (media || [])[0];
        const iw = num(lm?.w, 0), ih = num(lm?.h, 0);
        const h = logoBox;
        const w = !plate && lm && lm.url && iw > 0 && ih > 0 ? Math.min(logoBox * (iw / ih), logoBox * 3.4) : logoBox;
        const lcx = textX + w / 2;
        if (plate) push({ key: 'logoPlate', type: 'shape', name: 'Logo plate', ...child('card'), ...at('card', lcx, cy), ...rect(w, h, h * 0.22), shapeFillColor: plateCol }, 'card');
        const inset = plate ? h * 0.16 : 0;
        const bw = w - inset * 2, bh = h - inset * 2;
        // without a logo, MotionFast's neutral mark (a sunburst), drawn at the box's size
        const mark = h * (plate ? 0.6 : 0.86);
        const example = svgUrl(bw, bh, `${r4(-bw / 2)} ${r4(-bh / 2)} ${r4(bw)} ${r4(bh)}`,
          `<g transform="scale(${r6(mark / 24)})">${glyphSvg('sunburst', plate ? (isLight(plateCol) ? '#1B1B1E' : '#FFFFFF') : r.ink, 2)}</g>`);
        push({ key: 'logo', type: 'image', name: 'Logo', media: 0, src: example, box: { w: r4(bw), h: r4(bh), fit: 'contain', radius: 0 }, photoSlot: { note: 'Logo' }, ...child('card'), ...at('card', lcx, cy) }, 'card');
        textX += w + sideGap;
      }
      const sendCx = x + cardW - B * 0.46;
      addAction('action', 'card', 'card', sendCx, cy, sendD, sk.actionShape, sk.actionGlyph,
        { icon: sendD * 0.74, stroke: 2.3, actionBg: r.accent, actionFg: isLight(r.accent) ? '#16161a' : '#ffffff' });
      let textRight = sendCx - sendD / 2 - sideGap;
      if (sk.showMic) {
        const micCx = sendCx - B * 0.64;
        push(pic('mic', 'Mic', 'card', micCx, cy, glyphPicture('mic', iconSize, r.muted, 1.75, iconSize * 0.9, q), q), 'card');
        textRight = micCx - iconSize * 0.3 - sideGap;
      }
      // one line, never wrapped: shrunk until the longer of the prompt and the placeholder fits, with room for the caret
      const base = B * 0.3;
      const PT0 = offsetsOf('prompt', p.prompt, base), HT0 = offsetsOf('ph', p.placeholder, base);
      const slotW = Math.max(8, textRight - textX);
      const needW = Math.max(PT0.offs[PT0.chars.length], HT0.offs[HT0.chars.length]) + base * 0.24;
      const fk = needW > slotW ? slotW / needW : 1;
      const PT = scaleT(PT0, fk), HT = scaleT(HT0, fk);
      const size = base * fk;
      addTypedBlock({ group: 'card', PT, HT, promptLines: [lineOf(PT)], phLines: [lineOf(HT)], family: sans, weight: 400, size, x0: textX, lineY: () => cy, caretH: size * 1.2 });
    }

    // ════ the terminals (Claude Code, OpenCode) ════
    if (r.family === 'cli') {
      const s = (H / 1080) * (num(p.scale, 1) || 1);
      const mono = p.monoFamily;
      const REF = 100;   // (every mono text is measured at 100 px and scaled)
      const ratio = metric('mono.M', 'M', REF).width / REF;
      const len = (v) => String(v).length;
      const capped = (n) => Math.min(n, 72);
      const cc = p.model === 'claudeCode';
      // the screen is as many columns as its longest line (a long prompt wraps past 72); Width asks for more columns
      const longest = cc
        ? Math.max(len(p.boxTitle) + 6, len(`Welcome back, ${p.userName}`) + 4, len(p.modelName) + 4, len(p.cwd) + 4, capped(len(p.prompt) + 6), capped(len(p.placeholder) + 6))
        : Math.max(len(p.wordmark) * 1.9 + 2, capped(len(p.placeholder) + len(p.prompt) + 4), len(p.agentName + p.modelName + p.provider) + 8);
      const widthF = Math.max(0.3, Math.min(2, num(p.width, 100) / 100));
      const need = Math.max(46, longest + 4 + (p.finalClick ? 3 : 0));
      const cols = Math.max(need, Math.round(need * widthF));
      const fs = Math.min(26 * s, (W * 0.86) / (cols * ratio));
      const kf = fs / REF;
      const charW = ratio * fs;
      const lineH = fs * 1.72, k = fs / 26, rad = r.radius * k;
      const boxW = Math.min(cols * charW, W * 0.88);
      const x = (W - boxW) / 2;
      const light = isLight(r.surfaceColor);
      const btnR = fs * 0.95;
      const textRight = p.finalClick ? boxW - fs * 1.1 - btnR * 2 - charW * 0.6 : boxW - fs * 1.2;
      const q = Qz;
      const mtext = (key, name, group, str, mk, size, weight, color, left, yy) => {
        if (!str) return null;
        const m0 = metric(mk, str, size, REF);
        return push(textLine(key, name, group, str, { ...m0, size, family: mono, weight, color, left, y: yy }), group);
      };
      // the send circle the terminals grow for the final click: in on backOut over 0.3 s (alpha × 1.6), the press, the bloom
      const addSendCircle = (group, bx, by) => {
        if (!clickOn) return;
        const ta0 = T(clickT - CLICK_TRAVEL), ta1 = T(clickT - CLICK_TRAVEL + BTN_IN_DUR);
        addBloom('action.bloom', group, group, bx, by, btnR);
        anchors.set('action', { x: bx, y: by });
        const nul = { key: 'action', type: 'null', name: 'Send button', ...child(group), ...at(group, bx, by), ...span(Math.max(0, ta0)) };
        setMoves(nul, 'scale', [mv(ta0, ta1, 0.55, 1, 'back'), ...pressMoves(1, 0.66, 'mul')], 'mul', 1, TOL.scale);
        layers.push(nul);
        const fadeIn = mv(ta0, T(clickT - CLICK_TRAVEL + BTN_IN_DUR / 1.6), 0, 1, 'linear');
        const circ = { key: 'action.fill', type: 'shape', name: 'Send circle', ...child('action'), ...at('action', bx, by), ...rect(btnR * 2, btnR * 2, btnR), shapeFillColor: r.accent, ...span(Math.max(0, ta0)) };
        push(circ, group, [fadeIn]);
        const fg = isLight(r.accent) ? '#16161a' : '#ffffff';
        const arrow = pic('action.send', 'Send arrow', 'action', bx, by, glyphPicture('send', btnR * 1.5, fg, 2.2, btnR * 1.5 * 1.6, q), q);
        Object.assign(arrow, span(Math.max(0, ta0)));
        push(arrow, group, [fadeIn, fmv(tc, T(clickT + PRESS_DUR + RELEASE_DUR), (t) => clamp01(1 - pressAt(t) * 1.15))]);
      };
      // the typed mono lines (MotionFast typedMonoLines): `head` characters of the run are the muted lead-in, the rest typed
      const addMonoRun = (group, Tm, lines, x0, lineY, headLen, typed, keyHead, keyInk) => {
        lines.forEach((ln, i) => {
          const a = ln.start, b = ln.end, hEnd = Math.min(b, headLen), iStart = Math.max(a, headLen);
          if (hEnd > a) {
            const str = Tm.chars.slice(a, hEnd).join('');
            const ly = textLine(`${keyHead}[${i}]`, i ? `Placeholder ${i + 1}` : 'Placeholder', group, str,
              { ...Tm, width: Tm.offs[hEnd] - Tm.offs[a], size: fs, family: mono, weight: 500, color: r.muted, left: x0, y: lineY(i) });
            if (typed === 'until' && units > 0) Object.assign(ly, span(0, firstT));
            push(ly, group);
          }
          if (b > iStart && typed !== 'until' && units > 0) {
            const str = Tm.chars.slice(iStart, b).join('');
            push(typeOn(textLine(`${keyInk}[${i}]`, i ? `Prompt ${i + 1}` : 'Prompt', group, str,
              { ...Tm, width: Tm.offs[b] - Tm.offs[iStart], size: fs, family: mono, weight: 500, color: r.ink, left: x0 + Tm.offs[iStart] - Tm.offs[a], y: lineY(i) }), iStart - headLen), group);
          }
        });
      };
      // where typedMonoLines leaves the caret: after the last visible character of the run (typedEnd), on its line
      const monoCaretAt = (Tm, lines, x0, lineY, typedEnd) => {
        let cx = x0, cy = lineY(0);
        lines.forEach((ln, i) => {
          const vis = Math.max(0, Math.min(ln.end - ln.start, typedEnd - ln.start));
          if (vis > 0) { cx = x0 + Tm.offs[ln.start + vis] - Tm.offs[ln.start]; cy = lineY(i); }
        });
        return [cx, cy];
      };
      const caretSteps = (place) => {
        const places = [[0, ...place(0)]];
        for (let n = 1; n <= units; n += 1) {
          const [cx, cy] = place(charsAfter(n));
          const t = n === 1 ? firstT : unitAt(n) - 1e-3;
          if (cx !== places[places.length - 1][1] || cy !== places[places.length - 1][2]) places.push([t, cx, cy]);
        }
        return thinPlaces(places);
      };
      // (steady while typing, blinking before and once typed)
      const steadyTyping = units > 0 ? [firstT, unitAt(units)] : null;

      if (cc) {
        const promptX = fs * 1.2 + charW * 2;
        const promptMaxW = Math.max(charW * 8, textRight - promptX);
        const PT = scaleT(offsetsOf('prompt', p.prompt, REF), kf), HT = scaleT(offsetsOf('ph', p.placeholder, REF), kf);
        const pLines = wrap(PT, promptMaxW), hLines = wrap(HT, promptMaxW);
        const nLines = Math.max(1, pLines.length, hLines.length);
        const boxH = lineH * 3 + fs * 1.9, promptH = lineH * (1.1 + nLines), totalH = boxH + fs * 1.1 + promptH;
        const y = (H - totalH) / 2;
        const py = y + boxH + fs * 1.1 + promptH / 2;
        target = { cx: x + boxW - fs * 1.1 - btnR, cy: py, r: btnR };
        addAura(x, y, boxW, totalH);
        // the welcome box: surface, its dashed accent border (a picture, the title's gap punched out), the title, the rows
        addGroup('box', 'Welcome box', 0, W / 2, y + boxH / 2, fs);
        addSurface('surface', 'box', 'box', x, y, boxW, boxH, rad, light, s);
        const lw = Math.max(1, 1.6 * k);
        const tSize = fs * 0.86;
        const tm = p.boxTitle ? metric('title', p.boxTitle, tSize, REF) : null;
        const pad = lw + 2;
        const rr = Math.max(0, Math.min(rad, boxW / 2, boxH / 2));
        const gapRect = tm ? `<rect x="${r4(fs * 1.2)}" y="${r4(-2.5 * k)}" width="${r4(tm.width + fs * 0.9)}" height="${r4(5 * k)}" fill="#000000"/>` : '';
        push(pic('box.border', 'Dashed border', 'box', x + boxW / 2, y + boxH / 2,
          svgUrl((boxW + pad * 2) * q, (boxH + pad * 2) * q, `${r4(-pad)} ${r4(-pad)} ${r4(boxW + pad * 2)} ${r4(boxH + pad * 2)}`,
            `<rect width="${r4(boxW)}" height="${r4(boxH)}" rx="${r4(rr)}" fill="none" stroke="${withAlpha(r.accent, 0.72)}" stroke-width="${r4(lw)}" stroke-dasharray="${r4(7 * k)} ${r4(6 * k)}"${tm ? ' mask="url(#g)"' : ''}/>`,
            tm ? `<mask id="g" maskUnits="userSpaceOnUse" x="${r4(-pad)}" y="${r4(-pad)}" width="${r4(boxW + pad * 2)}" height="${r4(boxH + pad * 2)}"><rect x="${r4(-pad)}" y="${r4(-pad)}" width="${r4(boxW + pad * 2)}" height="${r4(boxH + pad * 2)}" fill="#ffffff"/>${gapRect}</mask>` : ''), q), 'box');
        if (tm) push(textLine('title', 'Box title', 'box', p.boxTitle, { ...tm, size: tSize, family: mono, weight: 600, color: r.accent, left: x + fs * 1.2 + fs * 0.45, y }), 'box');
        const ly0 = y + fs * 1.15 + lineH * 0.5;
        push(pic('sunburst', 'Sunburst', 'box', x + fs * 1.2 + charW * 0.5, ly0, glyphPicture('sunburst', fs * 0.85, r.accent, 2, fs * 0.85 * 1.1, q), q), 'box');
        mtext('welcome', 'Welcome', 'box', `Welcome back, ${p.userName}`, 'welcome', fs, 500, r.ink, x + fs * 1.2 + charW * 2, ly0);
        mtext('modelName', 'Model name', 'box', p.modelName, 'modelName', fs, 500, r.muted, x + fs * 1.2, ly0 + lineH);
        mtext('cwd', 'Working dir', 'box', p.cwd, 'cwd', fs, 500, r.muted, x + fs * 1.2, ly0 + lineH * 2);
        // the prompt box: '>', the placeholder (muted) until typing, the prompt typed, the block caret, the send circle
        addGroup('card', 'Prompt box', 1, W / 2, py, fs);
        addSurface('promptSurface', 'card', 'card', x, py - promptH / 2, boxW, promptH, rad, light, s);
        const top = py - (nLines * lineH) / 2;
        const lineY = (i) => top + lineH * (i + 0.5);
        mtext('chevronGt', 'Prompt sign', 'card', '>', 'gt', fs, 500, r.accent, x + fs * 1.2, lineY(0));
        const tx = x + promptX;
        addMonoRun('card', HT, hLines, tx, lineY, HT.chars.length, 'until', 'ph', 'phInk');
        addMonoRun('card', PT, pLines, tx, lineY, 0, 'typed', 'phHead', 'prompt');
        if (p.caret !== false) {
          const cw = charW * 0.62, ch = fs * 1.15;
          caretLayer('caret', 'Caret', 'card', withAlpha(r.accent, 0.85), cw, ch, 0, D,
            caretSteps((chars) => (chars > 0 ? (([cx, cy]) => [cx + charW * 0.1, cy])(monoCaretAt(PT, pLines, tx, lineY, chars)) : [tx, lineY(0)])), steadyTyping);
        }
        addSendCircle('card', x + boxW - fs * 1.1 - btnR, py);
      } else {
        const wmSize = fs * 1.9;
        const rowX = fs * 1.2;
        const rowMaxW = Math.max(charW * 8, textRight - rowX);
        const P0 = Array.from(p.placeholder).length;
        const RT = scaleT(offsetsOf('row', p.placeholder + p.prompt, REF), kf);
        const rowLines = wrap(RT, rowMaxW);
        const nRow = Math.max(1, rowLines.length);
        const rowH = lineH * (1.2 + nRow);
        const totalH = wmSize * 1.5 + fs * 1.4 + rowH + fs * 2.4;
        const y = (H - totalH) / 2;
        const ry = y + wmSize * 1.5 + fs * 1.4 + rowH / 2;
        target = { cx: x + boxW - fs * 1.1 - btnR, cy: ry, r: btnR };
        addAura(x, y, boxW, totalH);
        // the wordmark and its accent underline
        addGroup('brand', 'Wordmark', 0, W / 2, y + wmSize * 0.6, wmSize);
        if (p.wordmark) {
          const wm = metric('wordmark', p.wordmark, wmSize, REF);
          push(textLine('wordmark', 'Wordmark', 'brand', p.wordmark, { ...wm, size: wmSize, family: mono, weight: 700, color: r.ink, left: x, y: y + wmSize * 0.6 }), 'brand');
          const uh = Math.max(2, 3 * k);
          push({ key: 'underline', type: 'shape', name: 'Underline', ...child('brand'), ...at('brand', x + wm.width / 2, y + wmSize * 1.18 + uh / 2), ...rect(wm.width, uh, 0), shapeFillColor: r.accent }, 'brand');
        }
        // the row: surface, accent bar, the placeholder + prompt as one wrapped run, the block caret, the send circle
        addGroup('card', 'Prompt row', 1, W / 2, ry, fs);
        addSurface('surface', 'card', 'card', x, ry - rowH / 2, boxW, rowH, rad, light, s);
        const bh = rowH - 12 * k, bw = Math.max(2, 3.5 * k);
        push({ key: 'accentBar', type: 'shape', name: 'Accent bar', ...child('card'), ...at('card', x + bw / 2, ry - rowH / 2 + 6 * k + bh / 2), ...rect(bw, bh, 0), shapeFillColor: r.accent }, 'card');
        const rowTop = ry - (nRow * lineH) / 2;
        const lineY = (i) => rowTop + lineH * (i + 0.5);
        addMonoRun('card', RT, rowLines, x + rowX, lineY, P0, 'typed', 'ph', 'prompt');
        if (p.caret !== false) {
          caretLayer('caret', 'Caret', 'card', withAlpha(r.accent, 0.9), charW * 0.62, fs * 1.15, 0, D,
            caretSteps((chars) => monoCaretAt(RT, rowLines, x + rowX, lineY, P0 + chars)), steadyTyping);
        }
        addSendCircle('card', x + boxW - fs * 1.1 - btnR, ry);
        // the status line: the agent (accent) · model · provider (muted)
        addGroup('status', 'Status', 2, W / 2, ry + rowH / 2 + fs * 1.2, fs);
        const sSize = fs * 0.86, sy = ry + rowH / 2 + fs * 1.3;
        const am = p.agentName ? metric('agent', p.agentName, sSize, REF) : { width: 0 };
        if (p.agentName) push(textLine('agent', 'Agent', 'status', p.agentName, { ...am, size: sSize, family: mono, weight: 500, color: r.accent, left: x, y: sy }), 'status');
        const st = `${p.modelName}  ·  ${p.provider}`;
        const sm = metric('status', st, sSize, REF);
        push(textLine('modelProvider', 'Model · provider', 'status', st, { ...sm, size: sSize, family: mono, weight: 500, color: r.muted, left: x + am.width + charW * 1.6, y: sy }), 'status');
      }
    }

    addCursor(target);
    addCamera(target);

    if (layers.length > 400) { warnings.push('More than 400 layers: the last ones are left out.'); layers.length = 400; }
    if (estimated) warnings.push('No text metrics from the host: the layout is an estimate (0.55 em a letter); lines may break elsewhere.');
    return { duration: D, layers, warnings };
  },
};
