/* Place names: a built-in list of towns, plus neighbourhoods read from map tiles. */
import { mx, my, clamp } from '../lib/geo.js';

const RANK = { city: 0, town: 1, suburb: 2, quarter: 3, village: 3, neighbourhood: 4, hamlet: 5 };
let regions;
const country = (cc) => {
  try {
    regions ||= new Intl.DisplayNames(['en'], { type: 'region' });
    return regions.of(cc);
  } catch {
    return cc;
  }
};

export class Places {
  constructor() {
    this.grid = new Map();
    this.cities = [];
    this.local = new Map();
    this.lgrid = new Map();
    this.labels = [];
    this.version = 0;
  }
  async load() {
    const t = await (await fetch('data/cities.txt')).text();
    for (const l of t.split('\n')) {
      const [n, cc, a, b, p, q] = l.split('\t');
      const lat = a / 1000,
        lng = b / 1000;
      const c = { n, cc, lat, lng, x: mx(lng), y: my(lat), pop: 10 ** (p / 100), q: +q };
      this.cities.push(c);
      const k = Math.floor(lat) + ',' + Math.floor(lng);
      (this.grid.get(k) || this.grid.set(k, []).get(k)).push(c);
    }
  }
  add(list) {
    let fresh = false;
    for (const p of list) {
      const k = p.n + '|' + Math.round(p.x * 6000) + '|' + Math.round(p.y * 6000);
      if (this.local.has(k)) continue;
      this.local.set(k, p);
      fresh = true;
      const g = Math.floor(p.x * 4096) + ',' + Math.floor(p.y * 4096);
      (this.lgrid.get(g) || this.lgrid.set(g, []).get(g)).push(p);
    }
    if (fresh) this.version++;
  }
  city(lat, lng) {
    let best = null,
      bs = 9e9;
    const cs = Math.cos((lat * Math.PI) / 180);
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const c of this.grid.get(Math.floor(lat) + i + ',' + (Math.floor(lng) + j)) || []) {
          if (c.q) continue;
          const d = Math.hypot(c.lat - lat, (c.lng - lng) * cs) * 111,
            s = d / (1.3 * (c.pop / 1e4) ** 0.34);
          if (d < 70 && s < bs) {
            bs = s;
            best = c;
          }
        }
    return best;
  }
  sub(lat, lng) {
    const x = mx(lng),
      y = my(lat),
      km = 40075 * Math.cos((lat * Math.PI) / 180);
    let best = null,
      bs = 9e9;
    const gx = Math.floor(x * 4096),
      gy = Math.floor(y * 4096);
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const p of this.lgrid.get(gx + i + ',' + (gy + j)) || []) {
          const d = Math.hypot(p.x - x, p.y - y) * km,
            lim = { city: 5, town: 4, suburb: 2.5, village: 2.5 }[p.c] || 1.6;
          if (d < lim && d / lim < bs) {
            bs = d / lim;
            best = p;
          }
        }
    return best;
  }
  /* exact=false keeps to town level, used next to hidden places. */
  name(lat, lng, exact = true) {
    const c = this.city(lat, lng),
      s = exact ? this.sub(lat, lng) : null;
    const big = c && c.pop > 4e5;
    if (s && (!c || (big && s.c !== 'city')))
      return { n: s.n, full: c && c.n !== s.n ? `${s.n}, ${c.n}` : s.n, cc: c ? c.cc : '' };
    if (c) return { n: c.n, full: `${c.n}, ${country(c.cc)}`, cc: c.cc };
    return s ? { n: s.n, full: s.n, cc: '' } : { n: '', full: '', cc: '' };
  }
  /* Picks labels near the route and works out, once, from which zoom each one
     fits without touching a bigger place. Names then never flicker or overlap. */
  prepare(bounds, g) {
    const inB = (p) => bounds.some((b) => p.x > b[0] && p.x < b[2] && p.y > b[1] && p.y < b[3]);
    const base = this.cities
      .filter((c) => c.pop > 2.5e6 || inB(c))
      .slice(0, 1400)
      .map((c) => ({
        n: c.n,
        x: c.x,
        y: c.y,
        cls: 0,
        min: c.q ? 10.5 : clamp(10.6 - (Math.log10(c.pop) - 3) * 2.05, 2.2, 9.5),
        s: c.pop > 1e6 ? 25 : c.pop > 1e5 ? 22 : 20,
      }));
    const near = (p) =>
      base.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 4e-5 || (b.n === p.n && Math.hypot(b.x - p.x, b.y - p.y) < 4e-4));
    const extra = [...this.local.values()]
      .filter((p) => p.c !== 'hamlet' && inB(p))
      .sort((a, b) => RANK[a.c] - RANK[b.c] || a.r - b.r)
      .slice(0, 900)
      .filter((p) => !near(p))
      .map((p) => ({
        n: p.n,
        x: p.x,
        y: p.y,
        cls: 1,
        min: p.c === 'town' || p.c === 'city' ? 9 : p.c === 'suburb' ? 10.6 : 11.6,
        s: 19,
      }));
    const L = [...base, ...extra],
      old = this.zcache || new Map(),
      wid = (this.wcache ||= new Map());
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      let w = wid.get(a.n + a.s);
      if (!w) {
        g.font = `700 ${a.s}px ${FONT}`;
        w = g.measureText(a.n).width;
        wid.set(a.n + a.s, w);
      }
      a.w = w;
      const k = a.n + a.x;
      let z = a.min;
      for (let j = 0; j < i; j++) {
        const b = L[j];
        const dx = Math.abs(a.x - b.x),
          dy = Math.abs(a.y - b.y);
        if (dx > 0.02 || dy > 0.02) {
          if (dx > 0.2 || dy > 0.1) continue;
        }
        const need = Math.min(((a.w + b.w) / 2 + 26) / dx, (a.s + 22) / dy) / 512;
        if (need > 0) {
          const q = Math.log2(need);
          if (q > z && b.z <= q) z = q;
        }
      }
      a.z = old.has(k) ? Math.max(z, old.get(k)) : z;
      old.set(k, a.z);
    }
    this.zcache = old;
    this.labels = L.filter((l) => l.z < 14);
    this.done = this.version;
  }
  clear() {
    this.local.clear();
    this.lgrid.clear();
    this.labels = [];
    this.zcache = null;
    this.version++;
  }
}
export const FONT = '"Red Hat Display", "Noto Sans Bengali", system-ui, sans-serif';
