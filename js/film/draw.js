/* Paints one moment of the film, or the poster, onto a canvas. */
import { TileMap } from '../map/map.js';
import { MODES, MODE_IDS, drawIcon } from './modes.js';
import { along, camAt } from './story.js';
import { LOOKS } from './looks.js';
import { cut, fitText, font, rr, wrap } from './text.js';
import { clamp, ease, outCubic, fmtDate, monthName, num, dist } from '../lib/geo.js';

const INSTA = '@sams.jpeg__',
  FACE = 'Sams Bin Shahadat';
const CREDIT = '© OpenStreetMap contributors, OpenMapTiles, OpenFreeMap. Natural Earth, GeoNames.';
const U = 2 ** 22;

// Figures drawn on a fixed pitch, so a counting number doesn't wobble.
function digits(g, s, x, y, right) {
  const p = g.measureText('0').width;
  let w = 0;
  for (const c of s) w += c >= '0' && c <= '9' ? p : g.measureText(c).width;
  let u = right ? x - w : x;
  const a = g.textAlign;
  g.textAlign = 'left';
  for (const c of s) {
    const d = c >= '0' && c <= '9',
      cw = g.measureText(c).width;
    g.fillText(c, d ? u + (p - cw) / 2 : u, y);
    u += d ? p : cw;
  }
  g.textAlign = a;
  return w;
}

function path(l, O) {
  if (l.path) return l.path;
  // Long straight jumps between two GPS fixes are guesses, so they go in a separate dotted line.
  const p = new Path2D(),
    dot = new Path2D(),
    s = l.s,
    X = (i) => (s.x[i] - O.x) * U,
    Y = (i) => (s.y[i] - O.y) * U;
  let pen = false,
    dots = false;
  for (let i = 1; i < s.x.length; i++) {
    const far = l.mode !== 'flight' && (l.dash || ((s.d[i] - s.d[i - 1]) * 40075) / Math.cosh(Math.PI * (1 - 2 * s.y[i])) > 9);
    if (far) {
      dot.moveTo(X(i - 1), Y(i - 1));
      dot.lineTo(X(i), Y(i));
      dots = true;
      pen = false;
    } else {
      if (!pen) p.moveTo(X(i - 1), Y(i - 1));
      p.lineTo(X(i), Y(i));
      pen = true;
    }
  }
  l.dot = dots ? dot : null;
  let x0 = 9,
    y0 = 9,
    x1 = -9,
    y1 = -9;
  for (let i = 0; i < s.x.length; i++) {
    x0 = Math.min(x0, s.x[i]);
    x1 = Math.max(x1, s.x[i]);
    y0 = Math.min(y0, s.y[i]);
    y1 = Math.max(y1, s.y[i]);
  }
  l.bb = [x0, y0, x1, y1];
  return (l.path = p);
}
/* Finished journeys, bundled so thousands of them stay quick to draw. */
function bundles(F) {
  if (F.bundles) return F.bundles;
  const O = (F.O = { x: (F.box[0] + F.box[2]) / 2, y: (F.box[1] + F.box[3]) / 2 }),
    out = [];
  for (let i = 0; i < F.done.length; i += 60) {
    const part = F.done.slice(i, i + 60),
      by = {};
    let last = 0;
    for (const l of part) {
      (by[l.mode] ||= new Path2D()).addPath(path(l, O));
      if (l.dot) (by[l.mode + '-'] ||= new Path2D()).addPath(l.dot);
      last = Math.max(last, l.done);
    }
    out.push({ part, by, last });
  }
  return (F.bundles = out);
}

export class Film {
  constructor(F, map, places) {
    this.F = F;
    this.look = LOOKS[F.o.look] || LOOKS.midnight;
    this.map = map;
    this.places = places;
    bundles(F);
    this.labels();
    this.ramp();
  }
  /* The colour for a kind of transport, darker on light maps. */
  color(id) {
    return this.look.light ? MODES[id].deep : MODES[id].color;
  }
  labels() {
    const F = this.F,
      b = [];
    const pad = 0.004;
    const cell = new Set();
    for (const l of F.legs)
      for (let i = 0; i < l.s.x.length; i += 3) {
        const k = Math.floor(l.s.x[i] / 0.006) + ',' + Math.floor(l.s.y[i] / 0.006);
        cell.add(k);
        if (cell.size > 160) break;
      }
    for (const k of cell) {
      const [x, y] = k.split(',').map((v) => v * 0.006);
      const u = ((x % 1) + 1) % 1;
      b.push([u - pad, y - pad, u + 0.006 + pad, y + 0.006 + pad]);
    }
    this.places.prepare(b, document.createElement('canvas').getContext('2d'));
  }
  ramp() {
    // Progress bar coloured by how you were travelling.
    const F = this.F,
      e = document.createElement('canvas');
    e.width = 1000;
    e.height = 1;
    const g = e.getContext('2d'),
      T = F.legs.at(-1).b || 1;
    for (const l of F.legs) {
      g.fillStyle = this.color(l.mode);
      g.fillRect((l.a / T) * 1000, 0, Math.max(0.6, ((l.b - l.a) / T) * 1000 + 0.5), 1);
    }
    this.bar = e;
  }
  mapS(k) {
    return k > 0.75 ? 640 : k > 0.45 ? 448 : 320;
  }
  need(t) {
    return this.map.wear(this.look).ready(camAt(this.F, t), this.F.W, this.F.H, this.mapS(1));
  }
  ahead(t) {
    return this.map.bytesFor(camAt(this.F, t), this.F.W, this.F.H);
  }

  /* k = pixels per design unit. Everything below is laid out at 1080 wide. */
  draw(g, t, k = 1) {
    const F = this.F,
      { W, H } = F,
      cam = camAt(F, t),
      fin = ease((t - F.end) / 1.2);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.textBaseline = 'alphabetic';
    const missing = this.map.wear(this.look).draw(g, cam, W, H, this.mapS(k));
    this.trails(g, cam, t, k, 1);
    this.names(g, cam, 1, ease((t - F.intro * 0.8) / 0.5));
    this.head(g, cam, t);
    this.shade(g, fin);
    const a = 1 - ease((t - F.end) / 0.5);
    if (a > 0) this.card(g, t, a * ease((t - F.intro * 0.85) / 0.4));
    this.titles(g, t);
    if (t > F.end) this.recap(g, t - F.end - 0.35);
    this.marks(g);
    return missing;
  }
  view(g, cam, k) {
    const { W, H, O } = this.F,
      S = 512 * 2 ** cam.z;
    g.setTransform((k * S) / U, 0, 0, (k * S) / U, k * ((O.x - cam.x) * S + cam.ax * W), k * ((O.y - cam.y) * S + cam.ay * H));
    return S / U;
  }
  /* only: a list of journeys to draw by themselves, used by the story cards. */
  trails(g, cam, t, k, thick, still, only) {
    const F = this.F,
      { W, H } = F,
      S = 512 * 2 ** cam.z,
      x0 = cam.x - (cam.ax * W) / S,
      x1 = cam.x + ((1 - cam.ax) * W) / S,
      y0 = cam.y - (cam.ay * H) / S,
      y1 = cam.y + ((1 - cam.ay) * H) / S;
    const see = (l) => l.bb[2] >= x0 && l.bb[0] <= x1 && l.bb[3] >= y0 && l.bb[1] <= y1;
    g.save();
    const q = this.view(g, cam, k);
    g.lineJoin = g.lineCap = 'round';
    const fin = ease((t - F.end) / 1.2);
    const pen = (p, md, a, dash) => {
      g.strokeStyle = this.color(md);
      g.setLineDash(dash ? [2 / q, 11 / q] : []);
      if (!dash) {
        // A soft glow around the line, twice: wide and faint, then narrow.
        for (const [width, strength] of [
          [15, 0.16],
          [8, 0.3],
        ]) {
          g.globalAlpha = a * strength;
          g.lineWidth = (width * thick) / q;
          g.stroke(p);
        }
      }
      g.globalAlpha = a;
      g.lineWidth = ((dash ? 3.4 : 3.6) * thick) / q;
      g.stroke(p);
    };
    const rest = 0.42 + 0.48 * fin;
    for (const l of only || []) {
      pen(l.path, l.mode, 1);
      if (l.dot) pen(l.dot, l.mode, 0.6, true);
    }
    for (const b of only ? [] : bundles(F)) {
      if (b.part[0].done > t) break;
      if (b.last < t - 2.5) {
        if (b.part.some(see))
          for (const m in b.by) pen(b.by[m], m.replace('-', ''), rest * (m.endsWith('-') ? 0.6 : 1), m.endsWith('-'));
        continue;
      }
      for (const l of b.part)
        if (l.done <= t && see(l)) {
          const a = Math.max(rest, 1 - ((t - l.done) / 2.5) * (1 - rest));
          pen(l.path, l.mode, a);
          if (l.dot) pen(l.dot, l.mode, a * 0.6, true);
        }
    }
    if (!still) {
      const m = F.moves.find((l) => t >= l.t0 && t < l.t1);
      if (m) {
        const f = this.f(m, t),
          s = m.s,
          e = along(s, f),
          p = new Path2D(),
          O = F.O;
        p.moveTo((s.x[0] - O.x) * U, (s.y[0] - O.y) * U);
        for (let i = 1; i <= e.i; i++) p.lineTo((s.x[i] - O.x) * U, (s.y[i] - O.y) * U);
        p.lineTo((e.x - O.x) * U, (e.y - O.y) * U);
        g.setLineDash([]);
        g.strokeStyle = this.color(m.mode);
        if (!this.look.light) g.globalCompositeOperation = 'lighter';
        for (const [w, a] of [
          [34, 0.1],
          [20, 0.18],
          [11, 0.4],
        ]) {
          g.globalAlpha = a;
          g.lineWidth = w / q;
          g.stroke(p);
        }
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.lineWidth = 6 / q;
        g.stroke(p);
        g.strokeStyle = '#fff';
        g.globalAlpha = 0.8;
        g.lineWidth = 2.2 / q;
        g.stroke(p);
      }
    }
    g.restore();
  }
  f(m, t) {
    return clamp((t - m.t0) / (m.t1 - m.t0), 0, 1);
  }
  head(g, cam, t) {
    const F = this.F,
      { W, H } = F,
      S = 512 * 2 ** cam.z;
    if (t > F.end + 0.5 || t < F.intro * 0.85) return;
    let j = F.moves.findIndex((l) => t < l.t1);
    if (j < 0) j = F.moves.length - 1;
    const m = F.moves[j],
      glide = t < m.t0 && j > 0,
      f = this.f(m, t),
      i = clamp(t, 0, F.T) * F.HZ,
      a = Math.floor(i),
      u = i - a;
    const X = F.X[a] + (F.X[Math.min(a + 1, F.X.length - 1)] - F.X[a]) * u,
      Y = F.Y[a] + (F.Y[Math.min(a + 1, F.Y.length - 1)] - F.Y[a]) * u;
    const x = (X - cam.x) * S + cam.ax * W,
      y = (Y - cam.y) * S + cam.ay * H;
    // Heading looks a little ahead and behind, so GPS wiggles don't spin the arrow.
    const len = m.s.d.at(-1),
      w = Math.max(0.03, Math.min(0.5, 26 / S / (len || 1))),
      p = along(m.s, clamp(f - w, 0, 1)),
      q = along(m.s, clamp(f + w, 0, 1)),
      ang = Math.atan2(q.y - p.y, q.x - p.x);
    const alpha = Math.min(ease((t - F.intro * 0.85) / 0.4), 1 - ease((t - F.end) / 0.5)) * (glide ? 0.55 : 1),
      col = this.color(m.mode),
      R = m.mode === 'flight' ? 40 : 34;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    const gl = g.createRadialGradient(0, 0, 10, 0, 0, 110);
    gl.addColorStop(0, col);
    gl.addColorStop(1, col + '00');
    g.globalAlpha = alpha * (0.42 + 0.08 * Math.sin(t * 6));
    g.fillStyle = gl;
    g.beginPath();
    g.arc(0, 0, 110, 0, 7);
    g.fill();
    g.globalAlpha = alpha;
    g.save();
    g.rotate(ang);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(R + 17, 0);
    g.lineTo(R - 5, -15);
    g.lineTo(R - 5, 15);
    g.closePath();
    g.fill();
    g.restore();
    g.fillStyle = col;
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = this.look.solid;
    g.beginPath();
    g.arc(0, 0, R - 4, 0, 7);
    g.stroke();
    if (m.mode === 'flight') g.rotate(ang + Math.PI / 2);
    else if (Math.cos(ang) < 0) g.scale(-1, 1);
    const z = R / 17;
    g.scale(z, z);
    g.translate(-12, -12);
    drawIcon(g, m.mode, this.look.icon, col, t * 11 + 0.01);
    g.restore();
    return true;
  }
  names(g, cam, size, show = 1, top) {
    const F = this.F;
    if (!F.o.names || show <= 0) return;
    const { W, H } = F,
      S = 512 * 2 ** cam.z;
    const TOPY = top ?? (F.o.shape === 'tall' ? 170 : 90);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    for (const l of this.places.labels) {
      const a = clamp((cam.z - l.z) * 3.2, 0, 1);
      if (a <= 0) continue;
      let dx = l.x - cam.x;
      dx -= Math.round(dx);
      const x = dx * S + cam.ax * W,
        y = (l.y - cam.y) * S + cam.ay * H;
      if (x < -150 || x > W + 150 || y < TOPY || y > H - (F.o.shape === 'tall' ? 190 : 100)) continue;
      font(g, l.cls ? 600 : 700, l.s * size);
      g.globalAlpha = show * a * (l.cls ? 0.75 : 0.92);
      g.strokeStyle = `rgba(${this.look.fade},.85)`;
      g.lineWidth = 5;
      g.strokeText(l.n, x, y + 34);
      g.fillStyle = l.cls ? this.look.soft : this.look.ink;
      g.fillText(l.n, x, y + 34);
    }
    g.globalAlpha = 1;
    g.textAlign = 'left';
  }
  shade(g, fin) {
    const { W, H } = this.F;
    let q = g.createLinearGradient(0, 0, 0, H * 0.2);
    q.addColorStop(0, `rgba(${this.look.fade},.85)`);
    q.addColorStop(1, `rgba(${this.look.fade},0)`);
    g.fillStyle = q;
    g.fillRect(0, 0, W, H * 0.2);
    q = g.createLinearGradient(0, H * 0.68, 0, H);
    q.addColorStop(0, `rgba(${this.look.fade},0)`);
    q.addColorStop(1, `rgba(${this.look.fade},.92)`);
    g.fillStyle = q;
    g.fillRect(0, H * 0.68, W, H * 0.32);
    if (fin > 0 && this.F.o.shape === 'square') {
      g.globalAlpha = fin * 0.8;
      g.fillStyle = this.look.solid;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
  }
  titles(g, t) {
    const F = this.F,
      { W, H } = F,
      tall = F.o.shape === 'tall',
      y = tall ? 150 : 84,
      big = 1 - ease((t - F.intro * 0.7) / (F.intro * 0.5));
    // Opening title, then month signs in the same place.
    if (big > 0) {
      g.globalAlpha = big;
      g.textAlign = 'center';
      g.fillStyle = this.look.ink;
      const lines = wrap(g, F.o.title, 800, tall ? 108 : 100, W * 0.84, 3),
        s = lines.s;
      let u = H * (tall ? 0.44 : 0.46) - (lines.length - 1) * s * 0.52;
      const q = g.createRadialGradient(W / 2, u + s * 0.4, 20, W / 2, u + s * 0.4, W * 0.62);
      q.addColorStop(0, `rgba(${this.look.fade},.88)`);
      q.addColorStop(1, `rgba(${this.look.fade},0)`);
      g.fillStyle = q;
      g.fillRect(0, 0, W, H);
      g.fillStyle = this.look.ink;
      for (const l of lines) {
        g.fillText(l, W / 2, u);
        u += s * 1.04;
      }
      font(g, 600, 38);
      g.fillStyle = this.look.soft;
      g.fillText(span(F.stats), W / 2, u + 10);
      g.textAlign = 'left';
      g.globalAlpha = 1;
    }
    const c = F.cards.findLast((c) => t >= c.t);
    if (!c || t > c.t + c.d || t > F.end) {
      if (big < 0.05) this.small(g, y, 1 - ease((t - F.end) / 0.4));
      return;
    }
    const p = (t - c.t) / c.d,
      a = Math.min(ease(p / 0.16), ease((1 - p) / 0.2));
    this.small(g, y, 1 - a * 2.5);
    font(g, 800, 58);
    const s = `${monthName(c.m)} ${c.y}`,
      w = g.measureText(s).width + 76;
    g.save();
    g.globalAlpha = a;
    g.translate(W / 2, y - 16 - (1 - a) * 40);
    g.fillStyle = this.look.sign;
    rr(g, -w / 2, -48, w, 96, 14);
    g.fill();
    g.fillStyle = this.look.solid;
    g.textAlign = 'center';
    g.fillText(s, 0, 20);
    g.restore();
  }
  small(g, y, a) {
    if (a <= 0) return;
    const { W, o } = this.F;
    g.globalAlpha = a;
    g.textAlign = 'center';
    g.fillStyle = this.look.ink;
    fitText(g, o.title, 700, 40, W * 0.8);
    g.fillText(o.title, W / 2, y);
    g.textAlign = 'left';
    g.globalAlpha = 1;
  }
  modes() {
    return MODE_IDS.filter((m) => this.F.stats.byMode[m] > 0.2);
  }
  card(g, t, a) {
    if (a <= 0) return;
    const F = this.F,
      { W, H } = F,
      land = F.o.shape === 'land',
      x = 48,
      w = land ? 960 : W - 96;
    let m = F.moves.find((l) => t < l.t1) || F.moves.at(-1);
    const f = this.f(m, t);
    const ms = this.modes(),
      cols = ms.length > 5 ? Math.ceil(ms.length / 2) : Math.max(3, ms.length),
      rows = Math.ceil(ms.length / cols),
      h = 200 + rows * 42,
      y = H - (land || F.o.shape === 'square' ? 66 : 150) - h + (1 - a) * 60;
    g.save();
    g.globalAlpha = a;
    g.fillStyle = `rgba(${this.look.panel},.95)`;
    rr(g, x, y, w, h, 28);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = this.look.track;
    g.stroke();
    const total = dist(m.a + (m.b - m.a) * f, F.o.miles),
      pad = 34;
    g.fillStyle = this.look.ink;
    font(g, 800, 62);
    const tw = digits(g, total, x + w - pad, y + 76, true);
    font(g, 800, 40);
    g.fillText(fmtDate(m.local), x + pad, y + 62);
    if (m.names) {
      const n = m.names[Math.min(m.names.length - 1, Math.floor(f * m.names.length))] || '';
      font(g, 600, 30);
      g.fillStyle = this.look.soft;
      g.fillText(cut(g, n, w - pad * 2 - Math.max(tw, 60) - 24), x + pad, y + 106);
    }
    const by = y + 136,
      bw = w - pad * 2,
      pr = clamp((m.a + (m.b - m.a) * f) / (F.legs.at(-1).b || 1), 0, 1);
    g.save();
    rr(g, x + pad, by, bw, 14, 7);
    g.clip();
    g.fillStyle = this.look.track;
    g.fillRect(x + pad, by, bw, 14);
    g.imageSmoothingEnabled = false;
    if (pr > 0) g.drawImage(this.bar, 0, 0, 1000 * pr, 1, x + pad, by, bw * pr, 14);
    g.restore();
    g.fillStyle = this.look.ink;
    g.beginPath();
    g.arc(x + pad + bw * pr, by + 7, 12, 0, 7);
    g.fill();
    this.legend(g, ms, x + pad, by + 34, bw, cols, m.mode, 25);
    g.restore();
  }
  legend(g, ms, x, y, w, cols, on, size) {
    // Columns are as wide as their longest name, with equal gaps between them.
    font(g, 800, size);
    const wide = Array(cols).fill(0);
    ms.forEach((id, i) => {
      wide[i % cols] = Math.max(wide[i % cols], 38 + g.measureText(MODES[id].name).width);
    });
    const used = wide.reduce((a, b) => a + b, 0),
      gap = cols > 1 ? Math.min(60, (w - used) / (cols - 1)) : 0,
      A = g.globalAlpha;
    const left = wide.map((_, i) => wide.slice(0, i).reduce((a, b) => a + b + gap, 0));
    ms.forEach((id, i) => {
      const u = x + left[i % cols],
        v = y + Math.floor(i / cols) * 42 + 18;
      g.globalAlpha = A * (!on || on === id ? 1 : 0.72);
      g.fillStyle = this.color(id);
      g.beginPath();
      g.arc(u + 14, v, 15, 0, 7);
      g.fill();
      g.save();
      g.translate(u + 4.4, v - 9.6);
      g.scale(0.8, 0.8);
      drawIcon(g, id, this.look.icon, this.color(id));
      g.restore();
      font(g, on === id ? 800 : 600, size);
      g.fillStyle = on === id ? this.look.ink : this.look.soft;
      g.fillText(MODES[id].name, u + 38, v + size * 0.34);
    });
    g.globalAlpha = A;
  }
  marks(g) {
    // Both names and the map credit share one small size, on the same margins as the card.
    const { W, H, o } = this.F,
      tall = o.shape === 'tall',
      z = o.shape === 'square' ? 15 : 17,
      y = H - (tall ? 62 : 24);
    g.save();
    g.textAlign = 'left';
    font(g, 600, z);
    const wi = g.measureText(INSTA).width,
      wf = g.measureText(FACE).width,
      all = 22 + wi + 26 + 20 + wf;
    let x = tall ? (W - all) / 2 : 48;
    const v = tall ? y - 30 : y;
    g.fillStyle = g.strokeStyle = this.look.ink;
    g.globalAlpha = 0.85;
    g.lineWidth = 1.6;
    g.lineJoin = g.lineCap = 'round';
    rr(g, x + 0.8, v - 13.2, 14.4, 14.4, 4.4);
    g.stroke();
    g.beginPath();
    g.arc(x + 8, v - 6, 3.4, 0, 7);
    g.stroke();
    g.beginPath();
    g.arc(x + 12, v - 10, 0.9, 0, 7);
    g.fill();
    g.fillText(INSTA, x + 22, v);
    x += 22 + wi + 26;
    g.beginPath();
    g.arc(x + 7.5, v - 6, 7.8, 0, 7);
    g.fill();
    g.strokeStyle = this.look.solid;
    g.lineWidth = 2;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(x + 8, v + 1.6);
    g.lineTo(x + 8, v - 7);
    g.quadraticCurveTo(x + 8, v - 10, x + 11.4, v - 9.8);
    g.moveTo(x + 5, v - 5.2);
    g.lineTo(x + 11, v - 5.2);
    g.stroke();
    g.fillStyle = this.look.ink;
    g.fillText(FACE, x + 20 + 2, v);
    g.fillStyle = this.look.soft;
    font(g, 500, z);
    g.textAlign = tall ? 'center' : 'right';
    g.fillText(CREDIT, tall ? W / 2 : W - 48, y);
    g.restore();
  }
  recap(g, t) {
    const { W, H, o } = this.F;
    if (o.shape === 'tall') this.panel(g, 48, H * 0.41, W - 96, H * 0.59 - 150, t);
    else if (o.shape === 'square') this.panel(g, 60, 40, W - 120, H - 100, t);
    else this.panel(g, 48, 60, 860, H - 130, t);
  }
  /* The numbers, used by both the recap and the poster. */
  panel(g, x, y, w, h, t) {
    const F = this.F,
      s = F.stats,
      mi = F.o.miles,
      P = 40,
      sq = F.o.shape === 'square',
      step = (i) => outCubic((t - i * 0.16) / 0.6);
    const row = (i, fn) => {
      const a = step(i);
      if (a <= 0) return;
      g.save();
      g.globalAlpha = a;
      g.translate(0, (1 - a) * 26);
      fn(a);
      g.restore();
    };
    const a0 = step(0);
    if (a0 <= 0) return;
    g.save();
    g.globalAlpha = a0;
    g.fillStyle = `rgba(${this.look.panel},.95)`;
    rr(g, x, y, w, h, 32);
    g.fill();
    g.restore();
    const X = x + P,
      IW = w - P * 2;
    let v = y + (sq ? 58 : 66);
    g.textAlign = 'left';
    row(0, () => {
      g.fillStyle = this.look.soft;
      fitText(g, F.o.title, 700, 34, IW);
      g.fillText(F.o.title, X, v);
    });
    v += sq ? 112 : 128;
    const big = sq ? 118 : 136;
    row(1, (a) => {
      const q = dist(s.total * outCubic((t - 0.16) / 1.1), mi);
      g.fillStyle = this.look.ink;
      fitText(g, dist(s.total, mi), 900, big, IW);
      g.fillText(q, X, v);
    });
    v += 52;
    row(2, () => {
      font(g, 600, 32);
      g.fillStyle = this.look.soft;
      g.fillText(`${num(s.days)} ${s.days === 1 ? 'day' : 'days'} travelled, ${span(s)}`, X, v, IW);
    });
    v += sq ? 56 : 74;
    const ms = Object.entries(s.byMode)
      .filter((e) => e[1] > 0.2)
      .sort((a, b) => b[1] - a[1]);
    // Distance by transport.
    const maxM = ms.length ? ms[0][1] : 1,
      left = y + h - v,
      tripH = s.trip ? 112 : 0,
      topH = s.top.length ? 128 : 0,
      room = left - tripH - topH - 6,
      n = Math.min(ms.length, 10),
      two = room / n < 40 && n > 4,
      lines = two ? Math.ceil(n / 2) : n,
      rh = clamp(room / Math.max(1, lines), 30, 58);
    ms.slice(0, n).forEach(([id, d], i) =>
      row(3 + i * 0.45, (a) => {
        const cw = two ? (IW - 40) / 2 : IW,
          u = X + (two ? Math.floor(i / lines) * (cw + 40) : 0),
          q = v + (two ? i % lines : i) * rh,
          c = this.color(id);
        g.fillStyle = c;
        g.beginPath();
        g.arc(u + 17, q - 9, 17, 0, 7);
        g.fill();
        g.save();
        g.translate(u + 6, q - 20);
        g.scale(0.92, 0.92);
        drawIcon(g, id, this.look.icon, c);
        g.restore();
        font(g, 700, 27);
        g.fillStyle = this.look.ink;
        g.fillText(MODES[id].name, u + 48, q);
        g.textAlign = 'right';
        g.fillText(dist(d, mi), u + cw, q);
        g.textAlign = 'left';
        if (!two) {
          const bx = u + 230,
            bw = cw - 230 - 175;
          g.fillStyle = this.look.track;
          rr(g, bx, q - 15, bw, 12, 6);
          g.fill();
          g.fillStyle = c;
          rr(g, bx, q - 15, Math.max(12, ((bw * d) / maxM) * a), 12, 6);
          g.fill();
        }
      }),
    );
    let b = y + h - P - topH + (topH ? 24 : 0);
    const after = 3 + n * 0.45;
    if (s.trip)
      row(after, () => {
        const q = b - (topH ? 78 : 40);
        g.fillStyle = this.look.mark;
        font(g, 700, 27);
        g.fillText('Longest trip', X, q);
        g.fillStyle = this.look.ink;
        font(g, 800, 38);
        const tail = `${dist(s.trip.km, mi)} in ${s.trip.days} ${s.trip.days === 1 ? 'day' : 'days'}`;
        g.fillText(cut(g, s.trip.to ? `${s.trip.to}, ${tail}` : tail, IW), X, q + 44);
      });
    if (topH)
      row(after + 1, () => {
        const q = b + 22;
        g.fillStyle = this.look.mark;
        font(g, 700, 27);
        g.fillText('Top places', X, q);
        font(g, 700, 32);
        g.fillStyle = this.look.ink;
        let line = '',
          k = 0;
        const o = [];
        for (const p of s.top) {
          const m = o.concat(p.n).join(', ');
          if (g.measureText(m).width > IW) break;
          o.push(p.n);
        }
        line = o.join(', ') || cut(g, s.top[0].n, IW);
        g.fillText(line, X, q + 42);
      });
  }
  /* The map with routes and names, without any panels. */
  scene(g, cam, k, only, namesFrom = 0) {
    const { W, H, T } = this.F;
    g.setTransform(k, 0, 0, k, 0, 0);
    this.map.wear(this.look).draw(g, cam, W, H, 1024);
    this.trails(g, cam, T + 9, k, 1.25, true, only);
    this.names(g, cam, 1, 1, namesFrom);
  }
  /* Only the map, the routes and the names. */
  async picture(k, keep) {
    const F = this.F,
      { W, H } = F,
      e = document.createElement('canvas');
    e.width = W * k;
    e.height = H * k;
    const g = e.getContext('2d', { alpha: false });
    const [a, b, c, d] = F.box,
      fit = Math.log2(Math.min((W * 0.76) / Math.max(c - a, 1e-7), (H * 0.74) / Math.max(d - b, 1e-7)) / 512),
      cam = { x: (a + c) / 2, y: (b + d) / 2, z: clamp(fit, 1.2, 12), ax: 0.5, ay: 0.48 };
    await this.map.wear(this.look).ready(cam, W, H, 1024);
    if (keep && !keep()) return null;
    this.scene(g, cam, k);
    this.foot(g);
    this.marks(g);
    return e;
  }
  foot(g) {
    const { W, H } = this.F,
      q = g.createLinearGradient(0, H - 190, 0, H);
    q.addColorStop(0, `rgba(${this.look.fade},0)`);
    q.addColorStop(1, `rgba(${this.look.fade},.92)`);
    g.fillStyle = q;
    g.fillRect(0, H - 190, W, 190);
  }
  /* A still picture of everything. */
  async poster(k, keep) {
    const F = this.F,
      { W, H } = F,
      e = document.createElement('canvas');
    e.width = W * k;
    e.height = H * k;
    const g = e.getContext('2d', { alpha: false });
    const cam = this.posterCam();
    await this.map.wear(this.look).ready(cam, W, H, 1024);
    if (keep && !keep()) return null;
    g.setTransform(k, 0, 0, k, 0, 0);
    this.map.wear(this.look).draw(g, cam, W, H, 1024);
    this.trails(g, cam, F.T + 9, k, 1.15, true);
    this.names(g, cam, 1);
    const sq = F.o.shape === 'square';
    if (!sq) this.shade(g, 0);
    if (sq) {
      this.stats1(g);
    } else this.recap(g, 99);
    this.marks(g);
    return e;
  }
  posterCam() {
    const F = this.F;
    if (F.o.shape !== 'square') return camAt(F, F.T);
    const o = F.over;
    return { x: o.x, y: o.y, z: o.z - 0.35, ax: 0.5, ay: 0.4 };
  }
  stats1(g) {
    // Square poster: the map stays visible, numbers sit in a strip underneath.
    const F = this.F,
      { W, H } = F,
      s = F.stats,
      y = H - 300;
    this.shade(g, 0);
    g.fillStyle = `rgba(${this.look.panel},.95)`;
    rr(g, 48, y, W - 96, 240, 28);
    g.fill();
    g.fillStyle = this.look.ink;
    g.textAlign = 'center';
    fitText(g, F.o.title, 800, 52, W * 0.86);
    g.fillText(F.o.title, W / 2, 86);
    g.textAlign = 'left';
    font(g, 900, 76);
    g.fillText(dist(s.total, F.o.miles), 82, y + 84);
    font(g, 600, 27);
    g.fillStyle = this.look.soft;
    g.fillText(`${num(s.days)} ${s.days === 1 ? 'day' : 'days'} travelled`, 82, y + 126);
    if (s.trip) {
      g.textAlign = 'right';
      g.fillStyle = this.look.mark;
      font(g, 700, 25);
      g.fillText('Longest trip', W - 82, y + 48);
      g.fillStyle = this.look.ink;
      font(g, 700, 32);
      g.fillText(cut(g, `${s.trip.to ? s.trip.to + ', ' : ''}${dist(s.trip.km, F.o.miles)}`, 440), W - 82, y + 88);
      g.fillStyle = this.look.soft;
      font(g, 600, 25);
      g.fillText(
        cut(
          g,
          s.top
            .slice(0, 3)
            .map((p) => p.n)
            .join(', '),
          460,
        ),
        W - 82,
        y + 126,
      );
      g.textAlign = 'left';
    }
    const ms = this.modes();
    this.legend(g, ms, 82, y + 142, W - 164, ms.length > 5 ? Math.ceil(ms.length / 2) : Math.max(3, ms.length), null, 25);
  }
}
export const span = (s) => {
  const a = fmtDate(s.first),
    b = fmtDate(s.last);
  if (a === b) return a;
  return a.slice(-4) === b.slice(-4) ? `${a.slice(0, -5)} to ${b}` : `${a} to ${b}`;
};
