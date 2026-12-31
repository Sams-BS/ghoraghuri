/* Turns cleaned journeys into a film plan: what moves when, where the camera
   looks, and the numbers for the recap. Nothing here touches the screen. */
import { mx, my, km, clamp, ease, day, fmtDate } from '../lib/geo.js';

/* ---- Hiding home, work and other chosen places ---- */
export function cluster(visits, r = 0.35) {
  const out = [];
  for (const v of visits) {
    let c = out.find((o) => Math.abs(o.lat - v.lat) < 0.02 && km(o.lat, o.lng, v.lat, v.lng) < r);
    if (!c) out.push((c = { lat: v.lat, lng: v.lng, ms: 0, nights: 0, visits: 0, home: 0, work: 0, jit: null }));
    c.ms += v.t1 - v.t0;
    c.visits++;
    if (v.kind) c[v.kind]++;
    c.nights += Math.max(0, day(v.t1 + v.off - 3 * 36e5) - day(v.t0 + v.off - 3 * 36e5));
  }
  return out.sort((a, b) => b.ms - a.ms);
}
/* The circle is shifted by a random amount so its edge doesn't point back at
   the exact address. Every route still ends at least 1 km away. */
export function zone(c) {
  if (!c.jit) {
    const u = crypto.getRandomValues(new Uint32Array(2));
    const a = (u[0] / 2 ** 32) * 6.2832,
      d = 0.1 + (u[1] / 2 ** 32) * 0.2;
    c.jit = [c.lat + (Math.cos(a) * d) / 111.2, c.lng + (Math.sin(a) * d) / 111.2 / Math.cos((c.lat * Math.PI) / 180)];
  }
  return { lat: c.jit[0], lng: c.jit[1], r: 1.32, place: c };
}
const inside = (z, a, b) => Math.abs(z.lat - a) < 0.05 && km(z.lat, z.lng, a, b) < z.r;
function clip(pts, zones) {
  let near = false;
  const n = pts.length / 2;
  let a0 = 90,
    a1 = -90,
    b0 = 180,
    b1 = -180;
  for (let i = 0; i < n; i++) {
    const a = pts[i * 2],
      b = pts[i * 2 + 1];
    if (a < a0) a0 = a;
    if (a > a1) a1 = a;
    if (b < b0) b0 = b;
    if (b > b1) b1 = b;
  }
  const Z = zones.filter((z) => z.lat > a0 - 0.03 && z.lat < a1 + 0.03 && z.lng > b0 - 0.08 && z.lng < b1 + 0.08);
  near = Z.length > 0;
  if (!near) return [{ p: Array.from(pts), cutA: false, cutB: false }];
  const out = [];
  let cur = null;
  const hit = (a, b) => Z.some((z) => inside(z, a, b));
  for (let i = 0; i < n; i++) {
    const a = pts[i * 2],
      b = pts[i * 2 + 1];
    if (i) {
      const pa = pts[i * 2 - 2],
        pb = pts[i * 2 - 1];
      // Step finely enough along the straight part that no circle can be jumped over.
      const st = Math.min(6000, Math.max(1, Math.ceil(km(pa, pb, a, b) / 0.12)));
      for (let s = 1; s <= st; s++) {
        const t = s / st,
          x = pa + (a - pa) * t,
          y = pb + (b - pb) * t,
          h = hit(x, y);
        if (h) {
          if (cur) {
            cur.cutB = true;
            if (cur.p.length > 2) out.push(cur);
            cur = null;
          }
        } else if (!cur) cur = { p: [x, y], cutA: true, cutB: false };
        else if (s === st) cur.p.push(x, y);
        else cur.last = [x, y];
        if (h || s === st) continue;
        const nx = pa + ((a - pa) * (s + 1)) / st,
          ny = pb + ((b - pb) * (s + 1)) / st;
        if (cur && hit(nx, ny)) cur.p.push(x, y);
      }
    } else if (!hit(a, b)) cur = { p: [a, b], cutA: false, cutB: false };
  }
  if (cur && cur.p.length > 2) out.push(cur);
  return out;
}

/* ---- One leg as a line on the map ---- */
function shape(p, mode) {
  let x = [],
    y = [];
  for (let i = 0; i < p.length; i += 2) {
    let u = mx(p[i + 1]);
    if (x.length) u += Math.round(x[x.length - 1] - u);
    x.push(u);
    y.push(my(p[i]));
  }
  if (mode === 'flight') {
    const ax = x[0],
      ay = y[0],
      bx = x[x.length - 1],
      by = y[y.length - 1],
      dx = bx - ax,
      dy = by - ay;
    const sgn = dx >= 0 ? 1 : -1,
      cx = (ax + bx) / 2 + dy * 0.22 * sgn,
      cy = (ay + by) / 2 - dx * 0.22 * sgn;
    x = [];
    y = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60,
        u = 1 - t;
      x.push(u * u * ax + 2 * u * t * cx + t * t * bx);
      y.push(u * u * ay + 2 * u * t * cy + t * t * by);
    }
  }
  const d = [0];
  for (let i = 1; i < x.length; i++) d.push(d[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  return { x, y, d };
}
export function along(s, f) {
  const n = s.d.length,
    D = s.d[n - 1] * f;
  let a = 0,
    b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (s.d[m] <= D) a = m;
    else b = m;
  }
  const l = s.d[b] - s.d[a],
    t = l ? clamp((D - s.d[a]) / l, 0, 1) : 0;
  return { x: s.x[a] + (s.x[b] - s.x[a]) * t, y: s.y[a] + (s.y[b] - s.y[a]) * t, i: a };
}

export function layout(shape, W, H) {
  if (shape === 'land') return { ax: 0.5, ay: 0.42, uw: 0.62, uh: 0.5, rx: 0.74, ry: 0.5, rw: 0.42, rh: 0.72 };
  if (shape === 'square') return { ax: 0.5, ay: 0.44, uw: 0.62, uh: 0.42, rx: 0.5, ry: 0.5, rw: 0.8, rh: 0.8 };
  return { ax: 0.5, ay: 0.45, uw: 0.66, uh: 0.46, rx: 0.5, ry: 0.225, rw: 0.76, rh: 0.29 };
}
export const SIZE = { tall: [1080, 1920], square: [1080, 1080], land: [1920, 1080] };

/* Kilometres per calendar month, oldest first, with empty months kept. */
function monthTotals() {
  const list = [];
  const add = (l) => {
    const d = new Date(l.t0 + l.off);
    const id = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const from = list.length ? list.at(-1).id + 1 : id;
    for (let i = from; i <= id; i++) list.push({ id: i, m: i % 12, y: Math.floor(i / 12), km: 0 });
    (list.find((e) => e.id === id) || list.at(-1)).km += l.km;
  };
  return { list, add };
}

/* o: {legs, visits, zones, bases, from, to (local days), max, shape, title, places, names, miles} */
export function plan(o) {
  const { list: months12, add: addMonth } = monthTotals();
  const [W, H] = SIZE[o.shape],
    lay = layout(o.shape, W, H);
  const inR = (l) => {
    const d = day(l);
    return d >= o.from && d <= o.to;
  };
  const src = o.legs.filter((l) => inR(l.t0 + l.off));
  const legs = [],
    byMode = {},
    daysOn = new Set();
  let cum = 0,
    px = null,
    held = 0;
  for (const l of src) {
    byMode[l.mode] = (byMode[l.mode] || 0) + l.km;
    addMonth(l);
    daysOn.add(day(l.t0 + l.off));
    held += l.km;
    let parts = [{ p: l.pts, cutA: false, cutB: false }];
    if (o.zones.length) parts = clip(l.pts, o.zones);
    if (!parts.length) continue;
    const L = parts.map((q) => {
        let k = 0;
        for (let i = 2; i < q.p.length; i += 2) k += km(q.p[i - 2], q.p[i - 1], q.p[i], q.p[i + 1]);
        return k;
      }),
      S = L.reduce((a, b) => a + b, 0) || 1;
    parts.forEach((q, i) => {
      if (L[i] < 0.03) return;
      const s = shape(q.p, l.mode);
      if (px !== null) {
        const w = Math.round(px - s.x[0]);
        if (w) s.x = s.x.map((v) => v + w);
      }
      px = s.x[s.x.length - 1];
      const a = cum;
      cum += held * (parts.length === 1 ? 1 : L[i] / S);
      if (parts.length > 1 && i === parts.length - 1) cum = Math.max(cum, a);
      legs.push({
        s,
        mode: l.mode,
        km: L[i],
        a,
        b: cum,
        local: l.t0 + l.off,
        day: day(l.t0 + l.off),
        dash: l.gap || l.sparse,
        p: q.p,
        cutA: q.cutA,
        cutB: q.cutB,
      });
    });
    held = 0;
  }
  const total = Object.values(byMode).reduce((a, b) => a + b, 0);
  if (legs.length) {
    const f = total / (legs[legs.length - 1].b || 1);
    for (const l of legs) {
      l.a *= f;
      l.b *= f;
    }
  }
  const stats = {
    total,
    byMode,
    days: daysOn.size,
    first: src.length ? src[0].t0 + src[0].off : 0,
    last: src.length ? src[src.length - 1].t0 + src[src.length - 1].off : 0,
    trips: src.length,
  };
  stats.months = months12;
  stats.top = topPlaces(o);
  stats.trip = longestTrip(o, src);
  if (!legs.length) return { empty: true, stats, W, H, lay, legs, o };

  /* Choose the days that get screen time. */
  const intro = o.max >= 40 ? 1.8 : 1.4,
    recap = o.max >= 40 ? 6 : o.max >= 30 ? 5 : 4;
  const days = new Map();
  for (const l of legs) {
    const d = days.get(l.day) || days.set(l.day, { d: l.day, km: 0, legs: [] }).get(l.day);
    d.km += l.km;
    d.legs.push(l);
  }
  const want = (l) => clamp(0.4 + 0.13 * Math.sqrt(l.km), 0.45, l.mode === 'flight' ? 2.8 : 3.2);
  for (const d of days.values()) {
    d.show = d.legs
      .filter((l) => l.km >= Math.max(0.25, d.km * 0.06))
      .sort((a, b) => b.km - a.km)
      .slice(0, 5)
      .sort((a, b) => legs.indexOf(a) - legs.indexOf(b));
    if (!d.show.length) d.show = [d.legs.reduce((a, b) => (b.km > a.km ? b : a))];
    d.want = d.show.reduce((a, l) => a + want(l) + 0.22, 0);
  }
  const body = o.max - intro - recap,
    months = new Map(),
    pick = new Set();
  let sum = 0;
  const take = (d) => {
    if (!pick.has(d)) {
      pick.add(d);
      sum += d.want;
    }
  };
  // Prefer long days, and days that go somewhere the film hasn't shown yet.
  for (const d of days.values()) {
    d.cells = new Set();
    for (const l of d.show)
      for (let i = 0; i <= 12; i++) {
        const p = along(l.s, i / 12);
        d.cells.add(Math.floor(p.x * 9000) + ',' + Math.floor(p.y * 9000));
      }
  }
  const seen = new Set(),
    fresh = (d) => {
      let n = 0;
      for (const c of d.cells) if (!seen.has(c)) n++;
      return d.km ** 0.75 * (0.12 + n / d.cells.size);
    };
  const best = (a) => {
    let b = null,
      s = -1;
    for (const d of a)
      if (!pick.has(d)) {
        const v = fresh(d);
        if (v > s) {
          s = v;
          b = d;
        }
      }
    return b;
  };
  const see = (d) => {
    take(d);
    for (const c of d.cells) seen.add(c);
  };
  for (const d of days.values()) {
    const m = fmtDate(d.d * 864e5).slice(-8);
    (months.get(m) || months.set(m, []).get(m)).push(d);
  }
  const tight = months.size * 1.6 > body,
    first = days.values().next().value;
  if (!tight) see(first);
  for (const a of months.values()) {
    const d = best(a);
    if (!d) continue;
    if (tight) {
      d.show = d.show
        .slice()
        .sort((a, b) => b.km - a.km)
        .slice(0, 1);
      d.want = want(d.show[0]) + 0.2;
    }
    see(d);
  }
  let pool = [...days.values()].sort((a, b) => b.km - a.km).slice(0, 400);
  for (;;) {
    pool = pool.filter((d) => !pick.has(d) && sum + d.want <= body * 1.5);
    const d = best(pool);
    if (!d) break;
    see(d);
  }
  const scale = clamp(body / sum, 0.05, 1.5);

  /* Lay the chosen journeys on the film's clock. */
  let t = intro;
  const moves = [],
    chosen = new Set();
  for (const d of pick) d.show.forEach((l) => chosen.add(l));
  let prev = null,
    lastMonth = '';
  const cards = [];
  const waiting = [];
  for (const l of legs) {
    if (!chosen.has(l)) {
      waiting.push(l);
      continue;
    }
    const jump = prev ? Math.hypot(prev.s.x.at(-1) - l.s.x[0], prev.s.y.at(-1) - l.s.y[0]) : 0;
    const g = prev ? (jump > 3e-5 ? 0.22 : 0.04) * scale : 0;
    waiting.forEach((w, i) => {
      w.done = t + (g * (i + 1)) / (waiting.length + 1);
    });
    waiting.length = 0;
    t += g;
    l.t0 = t;
    t += (want(l) + (prev ? 0.22 - g / scale : 0.2)) * scale;
    l.t1 = t;
    l.done = t;
    const d = new Date(l.local),
      m = d.getUTCFullYear() * 12 + d.getUTCMonth();
    if (m !== lastMonth) {
      cards.push({ t: l.t0 - g, m: d.getUTCMonth(), y: d.getUTCFullYear() });
      lastMonth = m;
    }
    moves.push(l);
    prev = l;
  }
  waiting.forEach((w) => {
    w.done = t;
  });
  cards.forEach((c, i) => {
    c.d = Math.min(1.5, (i + 1 < cards.length ? cards[i + 1].t : t) - c.t);
  });
  const end = t,
    T = Math.min(o.max, Math.round((t + recap) * 30) / 30);
  const F = { W, H, lay, legs, moves, cards, stats, intro, end, T, o };
  F.done = legs.slice().sort((a, b) => a.done - b.done);
  camera(F);
  return F;
}

function camera(F) {
  const { W, H, lay, legs, moves } = F,
    HZ = 30,
    N = Math.ceil(F.T * HZ) + 2;
  /* Overview: every visible route in frame. */
  let x0 = 9,
    y0 = 9,
    x1 = -9,
    y1 = -9;
  for (const l of legs)
    for (let i = 0; i < l.s.x.length; i++) {
      const x = l.s.x[i],
        y = l.s.y[i];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  F.box = [x0, y0, x1, y1];
  const fit = (w, h, uw, uh, max) =>
    clamp(Math.log2(Math.min((uw * W) / Math.max(w, 1e-7), (uh * H) / Math.max(h, 1e-7)) / 512), 1.2, max);
  F.over = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: fit(x1 - x0, y1 - y0, lay.rw, lay.rh, 12) };
  const X = new Float64Array(N),
    Y = new Float64Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const t = i / HZ;
    while (j < moves.length - 1 && t > moves[j].t1) j++;
    const m = moves[j];
    let p;
    if (t >= m.t0 || j === 0) p = along(m.s, clamp((t - m.t0) / (m.t1 - m.t0), 0, 1));
    else {
      const q = moves[j - 1],
        k = ease((t - q.t1) / (m.t0 - q.t1));
      p = { x: q.s.x.at(-1) + (m.s.x[0] - q.s.x.at(-1)) * k, y: q.s.y.at(-1) + (m.s.y[0] - q.s.y.at(-1)) * k };
    }
    X[i] = p.x;
    Y[i] = p.y;
  }
  const cx = new Float64Array(N),
    cy = new Float64Array(N),
    cz = new Float64Array(N),
    A = Math.round(1.25 * HZ);
  for (let i = 0; i < N; i++) {
    let a = 9,
      b = 9,
      c = -9,
      d = -9;
    for (let k = Math.max(0, i - A); k <= Math.min(N - 1, i + A); k++) {
      if (X[k] < a) a = X[k];
      if (X[k] > c) c = X[k];
      if (Y[k] < b) b = Y[k];
      if (Y[k] > d) d = Y[k];
    }
    cx[i] = (a + c) / 2;
    cy[i] = (b + d) / 2;
    cz[i] = fit((c - a) * 1.12, (d - b) * 1.12, lay.uw, lay.uh, 12.6);
  }
  const M = (v, r, f) => {
    const o = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let m = v[i];
      for (let k = Math.max(0, i - r); k <= Math.min(N - 1, i + r); k++) m = f(m, v[k]);
      o[i] = m;
    }
    return o;
  };
  let z = M(cz, Math.round(0.9 * HZ), Math.min);
  const S = (v, r, n) => {
    for (let q = 0; q < n; q++) {
      const o = new Float64Array(N);
      let s = 0;
      const at = (i) => v[clamp(i, 0, N - 1)];
      for (let k = -r; k <= r; k++) s += at(k);
      for (let i = 0; i < N; i++) {
        o[i] = s / (2 * r + 1);
        s += at(i + r + 1) - at(i - r);
      }
      v = o;
    }
    return v;
  };
  F.cz = S(z, 13, 3);
  F.cx = S(cx, 9, 3);
  F.cy = S(cy, 9, 3);
  F.HZ = HZ;
  F.X = X;
  F.Y = Y;
}
export function camAt(F, t) {
  const f = clamp(t, 0, F.T) * F.HZ,
    i = Math.floor(f),
    u = f - i,
    L = (a) => a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * u;
  const c = { x: L(F.cx), y: L(F.cy), z: L(F.cz), ax: F.lay.ax, ay: F.lay.ay };
  const mix = (k, ax, ay) => {
    // Blend by zoom first and keep the target steady on screen, so wide pull-backs feel natural.
    const o = F.over,
      z = c.z + (o.z - c.z) * k,
      a = 2 ** -c.z,
      b = 2 ** -o.z,
      m = 2 ** -z,
      w = Math.abs(b - a) < a * 0.02 ? k : clamp((m - a) / (b - a), 0, 1);
    c.x += (o.x - c.x) * w;
    c.y += (o.y - c.y) * w;
    c.z = z;
    c.ax += (ax - c.ax) * k;
    c.ay += (ay - c.ay) * k;
  };
  const a = 1 - ease((t - F.intro * 0.45) / (F.intro * 0.95));
  if (a > 0) mix(a, F.lay.ax, F.lay.ay);
  const b = ease((t - F.end) / 1.6);
  if (b > 0) mix(b, F.lay.rx, F.lay.ry);
  return c;
}

/* Towns first. Someone who stayed around one town gets its neighbourhoods instead. */
function topPlaces(o) {
  if (!o.names) return [];
  const towns = rankPlaces(o, false);
  return towns.length > 2 ? towns : rankPlaces(o, true);
}
function rankPlaces(o, exact) {
  const m = new Map();
  for (const v of o.visits) {
    const d = day(v.t0 + v.off);
    if (d < o.from || d > o.to || o.zones.some((z) => km(z.place.lat, z.place.lng, v.lat, v.lng) < z.r)) continue;
    const p = o.places.name(v.lat, v.lng, exact && !o.zones.some((z) => km(z.place.lat, z.place.lng, v.lat, v.lng) < 3));
    if (!p.n) continue;
    const e = m.get(p.n) || m.set(p.n, { n: p.n, days: new Set() }).get(p.n);
    for (let k = d; k <= Math.min(o.to, day(v.t1 + v.off)); k++) e.days.add(k);
  }
  return [...m.values()]
    .map((e) => ({ n: e.n, days: e.days.size }))
    .sort((a, b) => b.days - a.days)
    .slice(0, 5);
}
function longestTrip(o, src) {
  const far = (a, b) => (o.bases.length ? Math.min(...o.bases.map((h) => km(h.lat, h.lng, a, b))) : 0);
  let cur = null,
    best = null;
  const close = () => {
    if (cur && cur.away && (!best || cur.km > best.km)) best = cur;
    cur = null;
  };
  for (const l of src) {
    const n = l.pts.length,
      da = far(l.pts[0], l.pts[1]),
      db = far(l.pts[n - 2], l.pts[n - 1]),
      d = Math.max(da, db);
    if (d < 40) {
      close();
      continue;
    }
    if (cur && l.t0 - cur.t1 > 30 * 864e5) close();
    if (!cur) cur = { km: 0, t0: l.t0 + l.off, t1: 0, d: 0, away: true };
    cur.km += l.km;
    cur.t1 = l.t1 + l.off;
    if (d > cur.d) {
      cur.d = d;
      cur.at = da > db ? [l.pts[0], l.pts[1]] : [l.pts[n - 2], l.pts[n - 1]];
    }
    if (db < 40) close();
  }
  close();
  if (!best) {
    const D = new Map();
    for (const l of src) {
      const k = day(l.t0 + l.off),
        e = D.get(k) || D.set(k, { km: 0, t0: l.t0 + l.off, t1: l.t1 + l.off }).get(k);
      e.km += l.km;
      e.t1 = l.t1 + l.off;
      if (!e.big || l.km > e.big) {
        e.big = l.km;
        e.at = [l.pts.at(-2), l.pts.at(-1)];
      }
    }
    for (const e of D.values()) if (!best || e.km > best.km) best = e;
  }
  if (!best) return null;
  const hidden = best.at && o.zones.some((z) => km(z.lat, z.lng, best.at[0], best.at[1]) < 3);
  return {
    km: best.km,
    days: day(best.t1) - day(best.t0) + 1,
    from: best.t0,
    until: best.t1,
    to: o.names && best.at ? o.places.name(best.at[0], best.at[1], !hidden && best.km < 60).n : '',
  };
}

/* The place written on the card while a leg plays. Computed once so it never flickers. */
export function nameLegs(F) {
  const { places, names } = F.o;
  if (!names) return;
  for (const l of F.moves) {
    const n = l.mode === 'flight' ? 2 : clamp(Math.round(l.km / 25) + 2, 2, 9);
    l.names = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1),
        s = along({ x: [], y: [], ...ll(l) }, f),
        edge = (i === 0 && l.cutA) || (i === n - 1 && l.cutB) || F.o.zones.some((z) => km(z.lat, z.lng, s.y, s.x) < 2.6);
      l.names.push(places.name(s.y, s.x, !edge).full);
    }
    for (let i = 1; i < n; i++) if (!l.names[i]) l.names[i] = l.names[i - 1];
  }
}
function ll(l) {
  const x = [],
    y = [],
    d = [0];
  for (let i = 0; i < l.p.length; i += 2) {
    x.push(l.p[i + 1]);
    y.push(l.p[i]);
    const n = x.length;
    if (n > 1) d.push(d[n - 2] + km(y[n - 2], x[n - 2], y[n - 1], x[n - 1]));
  }
  return { x, y, d };
}
