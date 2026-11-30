// Gradient Sweep Text (MotionFast `gradient-sweep-text`, its look: Helvetica Neue 700, the cream → coral → magenta →
// blue band). The field is its words, one line per beat.
//
// One line at a time in the middle of the frame, each sized to 76 % of the width: a light band (cream core → coral →
// magenta → blue → deep blue) sweeps across it left to right; ahead of the band the line is hidden and out of focus,
// behind it a soft blue outline over a faint dark interior stays, then the line fades as the next one sweeps in.
// As layers, one text layer per line:
//   the text           sized and centred like MotionFast's (its ink on the frame's middle), pushed in 5 % on Sine
//                      Smooth over its life, fading out over its last 24 % (Ease Out);
//   Gradient Sweep     the app's effect in Silhouette mode (band + cool fill + outline, the layer's own pixels never
//                      shown) with the template's palette, band, blurs, bloom and outline. Its band crosses the layer's
//                      box, which is wider than the line, so the layer starts a little before the line (hidden: the
//                      band is not there yet) and the sweep's duration is fitted to put the band where MotionFast's
//                      is while it is on the letters.
// Each line is sized by its measured width: measure() asks the host for every line at 200 px (widths and ink scale
// with the size); without metrics (node tools) the widths are estimated, with a warning. MotionFast's sixth colour
// (Violet, between Hot and Cool) has no stop in the effect: its Cool is set halfway between MotionFast's Violet and Cool.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif", fontWeight: 700,
  fitWidth: 76, maxFontSize: 620, speed: 0.6, lineDuration: 1.0, lineOverlap: 20, pushIn: 5,
  bandWidth: 78, coreWidth: 20, gradientAngle: 14,
  colorCore: '#ffe2a4', colorWarm: '#ffa05c', colorHot: '#ef3f7f', colorViolet: '#b258e2', colorCool: '#4a82e6', colorDeep: '#16305e',
  leadBlur: 52, trailBlur: 12, glow: 30, glowRadius: 70, strokeWidth: 3.2, strokeColor: '#78b0ff', strokeOpacity: 90,
  strokeFade: 90, coolFill: 34,
};
const OVERSHOOT = 0.85, EXIT_FADE = 0.24, HOLD_IN = 0.15, TAIL_HOLD = 0.3;
const FX_OVER = 1.15;   // the effect's overshoot (adjustmentEffects.js gradientSweep: over = R × 1.15)
const MAX_LINES = 20;
const clamp01 = (u) => Math.min(1, Math.max(0, u));
const sine = (u) => (1 - Math.cos(Math.PI * clamp01(u))) / 2;
// the effect's easings (its `easing` select): 0 Sine, 1 Linear, 2 Smooth (in-out cubic), 3 Ease Out (out cubic)
const FX_EASES = [sine, clamp01, (u) => { const r = clamp01(u); return r < 0.5 ? 4 * r * r * r : 1 - Math.pow(-2 * r + 2, 3) / 2; }, (u) => 1 - Math.pow(1 - clamp01(u), 3)];
// The effect's palette ramp (core → warm → hot → cool → deep at 24 / 50 / 76 / 94 % past its core) sits further out
// than MotionFast's (16 / 36 / 76 / 92 % past a 20 % core, with a violet between): a 10 % core puts its stops within
// 0.06 of the band's half-width of MotionFast's
const FX_CORE = 10;
// its Cool stop: halfway between MotionFast's Violet and Cool (the effect has no Violet stop; with Cool alone the
// band's leading side reads as a crisp blue where MotionFast's is a violet haze)
const mixHex = (a, b, t) => `#${[0, 2, 4].map((i) => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - t) + parseInt(b.slice(1 + i, 3 + i), 16) * t).toString(16).padStart(2, '0')).join('')}`;
const FX_COOL = mixHex(P.colorViolet, P.colorCool, 0.5);
// The effect sweeps the layer's BOX, and a text layer's box is its plate: the frame, or the line when the line is
// wider than the frame. So each line is laid out at 1 / ZOOM its size and shown at zoom ZOOM: it overflows its plate,
// the plate (the effect's box) becomes the line itself, and the band travels the line as MotionFast's does. The
// effect's px fields count in that box (its height / 1080), so they are set ÷ ZOOM.
const ZOOM = 0.6;
// MotionFast blurs with canvas blur(N px), a Gaussian of σ = N; the effect gathers 28 taps on a disc of radius N
// weighted exp(−2.2 r²), σ ≈ 0.48 N. Matching σ (N ÷ 0.48) breaks the disc into ghost rings at these radii (seen in
// 9:16), so the radii are MotionFast's, and at most ~55 px on screen (past that the disc rings even at MotionFast's
// radius, which a portrait frame reaches): the lead and the bloom are about half as soft as MotionFast's, less in 9:16.
const RING_FREE = 55;

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Lines', default: 'Great\ndesign\ntakes time', rows: 4, maxLength: 400 },
];

// ── keys (the ready presets' lib.js, inlined: a built-in imports nothing) ──
const r4 = (v) => Math.round(Number(v) * 1e4) / 1e4;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** One key: t seconds on a layer `D` seconds long → { position (% of the layer), value (string), easing, bezier? }. */
function key(t, D, value, easing = 'Linear', bezier = null) {
  const k = { position: r4(clamp((t / D) * 100, 0, 100)), value: String(typeof value === 'number' ? r4(value) : value), easing };
  if (easing === 'Custom' && Array.isArray(bezier)) k.bezier = bezier.map((v) => r4(v));
  return k;
}

/** A track from [t, value, easing?, bezier?] entries: sorted, a key at a time already keyed replaces it. */
function track(D, entries) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}

// ── where a text layer draws a line against MotionFast's canvas (lib.js) ──
/**
 * How much lower a text layer draws its line than MotionFast's canvas textBaseline 'middle' at the same point, px:
 * the text draw centres the font box; measured from the 'middle' line the font box reaches midAscent up and
 * midDescent down, so its centre is (midDescent − midAscent) / 2 below that line. A preset moves the layer up by
 * this. Without real metrics (node) Inter's (0.0633 em).
 */
function middleShift(measure, font) {
  const size = Number(font.size) || 96;
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  if (m && Number.isFinite(m.midAscent) && Number.isFinite(m.midDescent)) return (m.midAscent - m.midDescent) / 2;
  return 0.0633 * size;
}

/**
 * Where the editor's text draw puts a row's alphabetic baseline, px below the top of the row's line box: it centres
 * the font box (alphabetic ascent + descent) in a line box `lineHeightPx` tall. A MotionFast row drawn with
 * textBaseline 'alphabetic' at (row top + b) needs the layer moved down by b − baselineInRow(…). Without real metrics
 * (node) an estimate (ascent 0.95 em, descent 0.25 em).
 */
function baselineInRow(measure, font, lineHeightPx) {
  const size = Number(font.size) || 96;
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  const A = m && Number.isFinite(m.alphaAscent) ? m.alphaAscent : 0.95 * size;
  const Dd = m && Number.isFinite(m.alphaDescent) ? m.alphaDescent : 0.25 * size;
  return lineHeightPx / 2 + (A - Dd) / 2;
}

/**
 * How far below a one-row text layer's centre MotionFast's line sits when it centres the line's INK on a point (the
 * text draw centres the font box): put the layer's centre that much ABOVE the point, i.e. centre = point − this.
 * Without real metrics (node) 0.
 */
function inkCentreShift(measure, text, font) {
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  const ink = typeof measure?.ink === 'function' ? measure.ink(text, font) : null;
  if (!m || !ink || !Number.isFinite(m.alphaAscent) || !Number.isFinite(ink.ascent)) return 0;
  // baseline below the layer centre: (A − D) / 2; the ink's centre below the baseline: (inkD − inkA) / 2
  return (m.alphaAscent - m.alphaDescent) / 2 + (ink.descent - ink.ascent) / 2;
}

// ── text metrics: the host measures what measure() asks for; build reads each width back by its text and font ──
const NARROW = new Set([...'iljI.,:;!|\'`']);
const SLIM = new Set([...'ftr()[]{}/\\-"']);
const WIDE = new Set([...'mwMW@%']);
function estimateWidth(text, font = {}) {
  const size = Number(font.size) || 100;
  const weight = Number(font.weight) || 400;
  let em = 0;
  const chars = Array.from(String(text || ''));
  for (const ch of chars) {
    if (ch === ' ') em += 0.27;
    else if (NARROW.has(ch)) em += 0.27;
    else if (SLIM.has(ch)) em += 0.36;
    else if (WIDE.has(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (/[0-9]/.test(ch)) em += 0.6;
    else em += 0.56;
  }
  const ls = Number(font.letterSpacing) || 0;
  return em * size * (1 + (weight - 400) / 2400) + (chars.length > 1 ? ls * (chars.length - 1) : 0);
}
const r3 = (v) => { const x = Math.round(Number(v) * 1000) / 1000; return Object.is(x, -0) ? 0 : x; };
const weightOf = (f) => Math.round(Math.min(900, Math.max(100, Number(f.weight) || 400)));
const faceKey = (f) => `${f.family}|${weightOf(f)}|${f.style === 'italic' ? 'i' : 'n'}`;
// the requests for [text, font] pairs: one per distinct text and font, within the host's caps (the rest are estimated)
function requestsFor(wants) {
  const out = [];
  const seen = new Set();
  const families = new Set();
  let chars = 0;
  for (const [text, f] of wants) {
    const t = String(text ?? '');
    const n = Array.from(t).length;
    if (!n || n > 256 || /[\r\n]/.test(t)) continue;
    const size = r3(f.size), ls = r3(Number(f.letterSpacing) || 0);
    const id = `${faceKey(f)}|${size}|${ls}|${t}`;
    if (seen.has(id)) continue;
    if (out.length >= 128 || chars + n > 4096 || (!families.has(f.family) && families.size >= 8)) continue;
    seen.add(id); families.add(f.family); chars += n;
    out.push({ key: `t${out.length}`, text: t, font: f.family, size, weight: weightOf(f), italic: f.style === 'italic', letterSpacing: ls });
  }
  return out;
}
// measure(text, font) → px as the text layer draws it: the host's width for that text and font; else the part of a
// measured line (its character offsets); else the same at another size, scaled; else an estimate (est.n counts them).
// measure.metrics(font) / measure.ink(text, font): the font box and a text's ink, or null without metrics.
function measurerFor(metrics, wants) {
  const M = metrics && typeof metrics === 'object' ? metrics : {};
  const got = [];
  for (const r of requestsFor(wants)) {
    const m = M[r.key];
    if (m && Number.isFinite(m.width)) got.push({ ...r, face: faceKey({ family: r.font, weight: r.weight, style: r.italic ? 'italic' : '' }), m });
  }
  const exact = new Map(got.map((g) => [`${g.face}|${g.size}|${g.letterSpacing}|${g.text}`, g]));
  const est = { n: 0 };
  const part = (g, s) => {
    const o = g.m.offsets;
    const at = g.text.indexOf(s);
    if (!Array.isArray(o) || at < 0) return null;
    const n = o.length - 1;
    const a = Array.from(g.text.slice(0, at)).length, b = a + Array.from(s).length;
    if (b > n) return null;
    const O = (k) => (k < n ? o[k] : o[n] + g.letterSpacing);
    return O(b) - O(a) - g.letterSpacing;
  };
  const find = (s, f) => {
    const face = faceKey(f), size = r3(f.size), ls = r3(Number(f.letterSpacing) || 0);
    const hit = exact.get(`${face}|${size}|${ls}|${s}`);
    if (hit) return hit.m.width;
    for (const g of got) if (g.face === face && g.size === size && g.letterSpacing === ls) { const w = part(g, s); if (w !== null) return w; }
    for (const g of got) {
      if (g.face !== face || g.size === size || !(g.size > 0) || Math.abs(g.letterSpacing / g.size - ls / size) > 1e-6) continue;
      const w = g.text === s ? g.m.width : part(g, s);
      if (w !== null) return w * (size / g.size);
    }
    return null;
  };
  const measure = (text, font) => {
    const s = String(text ?? '');
    if (!s) return 0;
    const w = find(s, font);
    if (w !== null) return w;
    est.n += 1;
    return estimateWidth(s, font);
  };
  const boxed = (g) => Number.isFinite(g.m.ascent) && Number.isFinite(g.m.descent) && Number.isFinite(g.m.middle);
  measure.metrics = (font) => {
    const face = faceKey(font), size = r3(font.size);
    let g = got.find((x) => x.face === face && x.size === size && boxed(x)), k = 1;
    if (!g) { g = got.find((x) => x.face === face && x.size > 0 && boxed(x)); if (g) k = size / g.size; }
    if (!g) return null;
    const a = g.m.ascent * k, d = g.m.descent * k, mid = g.m.middle * k;
    return { midAscent: a - mid, midDescent: d + mid, alphaAscent: a, alphaDescent: d };
  };
  measure.ink = (text, font) => {
    const face = faceKey(font), size = r3(font.size), s = String(text ?? '');
    const inked = (x) => x.face === face && x.text === s && Number.isFinite(x.m.inkAscent) && Number.isFinite(x.m.inkDescent);
    let g = got.find((x) => inked(x) && x.size === size), k = 1;
    if (!g) { g = got.find((x) => inked(x) && x.size > 0); if (g) k = size / g.size; }
    return g ? { ascent: g.m.inkAscent * k, descent: g.m.inkDescent * k } : null;
  };
  return { measure, est };
}

const PROBE = { family: P.fontFamily, size: 200, weight: P.fontWeight, letterSpacing: 0 };
const linesOf = (settings) => String(settings.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
const wantsOf = (lines) => lines.slice(0, MAX_LINES).map((l) => [l, PROBE]);

export default {
  id: 'gradient-sweep-text',
  name: 'Gradient Sweep Text',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings }) {
    return requestsFor(wantsOf(linesOf(settings)));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const all = linesOf(settings);
    const lines = all.slice(0, MAX_LINES);
    const lineDur = P.lineDuration / P.speed;
    const step = lineDur * (1 - P.lineOverlap / 100);
    const holdIn = HOLD_IN / P.speed;
    const D = r4(Math.max(0.6, holdIn + Math.max(0, lines.length - 1) * step + lineDur + TAIL_HOLD / P.speed));
    if (!lines.length) return { duration: D, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const { measure, est } = measurerFor(metrics, wantsOf(lines));
    const ang = (P.gradientAngle * Math.PI) / 180;

    const layers = lines.map((line, i) => {
      const probe = measure(line, { family: P.fontFamily, size: 200, weight: P.fontWeight, letterSpacing: 0 });
      const size = Math.min(200 * ((W * P.fitWidth) / 100 / Math.max(1, probe)), P.maxFontSize * (H / 1080));
      const font = { family: P.fontFamily, size, weight: P.fontWeight, letterSpacing: 0 };
      const lineW = measure(line, font);
      // the effect's box on screen: the plate (frame wide, or the line's width at 1 / ZOOM if wider) × ZOOM; the band
      // travels its extent along the sweep axis
      const boxW = ZOOM * Math.max(W, lineW / ZOOM), boxH = ZOOM * H;
      const S = Math.abs(Math.cos(ang)) * boxW + Math.abs(Math.sin(ang)) * boxH;
      // the effect's px fields count in its box (box height / 1080 per px); MotionFast's in the frame (H / 1080)
      const fxPx = (v, max) => r4(Math.min(max, (v * (H / 1080)) / (boxH / 1080), RING_FREE / (boxH / 1080)));
      // MotionFast's band: half-width R, its centre from (left − 0.85 R) to (right + 0.85 R) on a sine sweep
      const R = Math.max(8, (lineW * P.bandWidth) / 200);
      const xT = (u) => -lineW / 2 - OVERSHOOT * R + (lineW + 2 * OVERSHOOT * R) * sine(u);
      // the effect's band of the same half-width: bandWidth % of the box's extent, overshoot 1.15 R
      const fxBand = (200 * R) / S;
      const xE = (v, e) => -S / 2 - FX_OVER * R + (S + 2 * FX_OVER * R) * FX_EASES[e](v);
      // fit its start (s0, seconds before the line's start) and duration so its band follows MotionFast's while the
      // band is on the line (centre within the line ± R)
      const samples = [];
      for (let k = 0; k <= 60; k += 1) { const u = k / 60; const x = xT(u); if (Math.abs(x) <= lineW / 2 + R) samples.push([u * lineDur, x]); }
      const t0 = holdIn + i * step;
      let best = { err: Infinity, s0: 0, dur: lineDur, e: 0 };
      const tryFit = (s0, dur, e) => {
        if (s0 < 0 || s0 > t0 || dur < 0.4 || dur > 4) return;   // the layer cannot start before 0; the effect's range
        let err = 0;
        for (const [t, x] of samples) err = Math.max(err, Math.abs(xE((t + s0) / dur, e) - x));
        if (err < best.err) best = { err, s0, dur, e };
      };
      for (let e = 0; e < FX_EASES.length; e += 1) {
        for (let dur = 0.4; dur <= 4; dur += 0.05) for (let s0 = 0; s0 <= dur; s0 += dur / 80) tryFit(s0, dur, e);
      }
      for (let n = 0; n < 3; n += 1) {   // refine round the best
        const { s0: b0, dur: bd, e } = best;
        for (let dur = bd * 0.95; dur <= bd * 1.05; dur += bd / 400) for (let s0 = b0 - bd / 60; s0 <= b0 + bd / 60; s0 += bd / 1200) tryFit(s0, dur, e);
      }
      const start = t0 - best.s0;   // the layer (and the effect's clock) start here, hidden ahead of the band
      const lead = best.s0;
      const len = lead + lineDur;
      const shift = inkCentreShift(measure, line, font);
      return {
        key: `line${i + 1}`, type: 'text', name: line, freeStart: r4(start), trimEnd: r4(len),
        textContent: line, textColor: '#ffffff', textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: r4(size / ZOOM), textAlign: 'center', textNoWrap: true, zoom: ZOOM,
        panY: r4((-shift / H) * 100) || 0,
        effects: [{
          id: 'gradientSweep', eid: `sweep${i + 1}`, enabled: true, mix: 100,
          params: {
            mode: 1, colorCore: P.colorCore, colorWarm: P.colorWarm, colorHot: P.colorHot, colorCool: FX_COOL, colorDeep: P.colorDeep,
            angle: P.gradientAngle, bandWidth: r4(fxBand), coreWidth: FX_CORE, easing: best.e, duration: r4(best.dur), loop: 0,
            bandStrength: 100, coolFill: P.coolFill, leadBlur: fxPx(P.leadBlur, 120), trailBlur: fxPx(P.trailBlur, 60), glow: P.glow,
            glowRadius: fxPx(P.glowRadius, 120), strokeWidth: r4(P.strokeWidth / ZOOM), strokeOpacity: P.strokeOpacity,
            // MotionFast's outline lives 90 % of the LINE's width behind the band; the effect counts it in its box's span
            strokeFade: r4((P.strokeFade * lineW) / S), strokeColor: P.strokeColor,
          },
        }],
        propertyKeyframes: {
          scale: track(len, [[lead, 1, 'Sine Smooth'], [len, 1 + P.pushIn / 100, 'Linear']]),
          opacity: track(len, [[lead + (1 - EXIT_FADE) * lineDur, 1, 'Ease Out'], [len, 0, 'Linear']]),
        },
      };
    });
    const warnings = [];
    if (all.length > MAX_LINES) warnings.push(`Gradient Sweep Text shows the first ${MAX_LINES} lines.`);
    if (est.n) warnings.push('No text metrics from the host: each line is sized from an estimated width.');
    return { duration: D, layers, warnings };
  },
};
