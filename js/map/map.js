/* The dark map. Wide views are drawn from a small world map that ships with
   the app. Close views use OpenFreeMap vector tiles, repainted in our colours.
   If those tiles can't load, the built-in map is used at every zoom. */
import { LOOKS } from '../film/looks.js';
import { clamp } from '../lib/geo.js';

const HOST = 'https://tiles.openfreemap.org/';
const LOCAL_MAX = 6; // up to this zoom, nothing is requested from outside
const TOP = 13;

let base = null;
export async function loadBase() {
  if (base) return base;
  const b = new Uint8Array(await (await fetch('data/basemap.bin')).arrayBuffer());
  const n = new DataView(b.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)));
  let i = 4 + n;
  base = {};
  const vu = () => {
    let r = 0,
      m = 1,
      c;
    do {
      c = b[i++];
      r += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    return r;
  };
  const vz = () => {
    const u = vu();
    return u % 2 ? -(u + 1) / 2 : u / 2;
  };
  for (const h of head) {
    const out = [];
    let x = 0,
      y = 0;
    for (let k = 0; k < h.c; k++) {
      const a = b[i++],
        m = vu(),
        p = new Float64Array(m * 2);
      let x0 = 2,
        y0 = 2,
        x1 = -1,
        y1 = -1;
      for (let j = 0; j < m; j++) {
        x += vz();
        y += vz();
        const u = x / 1048576,
          v = y / 1048576;
        p[j * 2] = u;
        p[j * 2 + 1] = v;
        if (u < x0) x0 = u;
        if (u > x1) x1 = u;
        if (v < y0) y0 = v;
        if (v > y1) y1 = v;
      }
      out.push({ a, p, x0, y0, x1, y1 });
    }
    base[h.k] = out;
  }
  return base;
}

function paintLocal(g, C, z, x, y, s) {
  const n = 2 ** z,
    ox = x / n,
    oy = y / n,
    k = n * s,
    w = 1 / n,
    pad = w * 0.02;
  g.fillStyle = C.water;
  g.fillRect(0, 0, s, s);
  const path = (list, close, max) => {
    g.beginPath();
    let any = false;
    for (const f of list) {
      if (f.x1 < ox - pad || f.x0 > ox + w + pad || f.y1 < oy - pad || f.y0 > oy + w + pad) continue;
      if (max !== undefined && f.a > max) continue;
      if (close && (f.x1 - f.x0) * k < 1 && (f.y1 - f.y0) * k < 1) continue;
      const p = f.p;
      let lx = (p[0] - ox) * k,
        ly = (p[1] - oy) * k;
      g.moveTo(lx, ly);
      any = true;
      for (let j = 2; j < p.length; j += 2) {
        const u = (p[j] - ox) * k,
          v = (p[j + 1] - oy) * k;
        if (Math.abs(u - lx) + Math.abs(v - ly) < 0.9 && j < p.length - 2) continue;
        g.lineTo(u, v);
        lx = u;
        ly = v;
      }
      if (close) g.closePath();
    }
    return any;
  };
  g.lineJoin = g.lineCap = 'round';
  if (path(base.land, true)) {
    g.fillStyle = C.land;
    g.fill('evenodd');
  }
  if (z >= 5 && path(base.urban, true)) {
    g.fillStyle = C.town;
    g.fill();
  }
  g.strokeStyle = C.river;
  g.lineWidth = clamp((z - 2) * 0.5, 0.5, 5);
  if (path(base.rivers, false, z < 4 ? 2 : z < 6 ? 6 : 12)) g.stroke();
  if (path(base.lakes, true)) {
    g.fillStyle = C.water;
    g.fill('evenodd');
  }
  if (z >= 5) {
    if (path(base.roads, false, z < 6 ? 4 : z < 7 ? 6 : 12)) {
      g.strokeStyle = C.road3;
      g.lineWidth = clamp((z - 4) * 0.6, 0.8, 5);
      g.stroke();
    }
    if (z >= 7 && path(base.roads, false, 5)) {
      g.strokeStyle = C.road2;
      g.lineWidth = clamp((z - 5) * 0.7, 1, 7);
      g.stroke();
    }
  }
  if (path(base.borders, false)) {
    g.strokeStyle = C.border;
    g.lineWidth = clamp(z * 0.28, 0.8, 2);
    g.globalAlpha = 0.75;
    g.stroke();
    g.globalAlpha = 1;
  }
}

/* ---- Vector tile reading ---- */
class Pbf {
  constructor(b, s = 0, e = b.length) {
    this.b = b;
    this.i = s;
    this.e = e;
  }
  v() {
    let r = 0,
      m = 1,
      c;
    do {
      c = this.b[this.i++];
      r += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    return r;
  }
  sub() {
    const n = this.v(),
      s = this.i;
    this.i += n;
    return new Pbf(this.b, s, this.i);
  }
  str() {
    const n = this.v();
    this.i += n;
    return td.decode(this.b.subarray(this.i - n, this.i));
  }
  skip(w) {
    if (w === 0) this.v();
    else if (w === 1) this.i += 8;
    else if (w === 2) {
      const n = this.v();
      this.i += n;
    } else if (w === 5) this.i += 4;
    else throw new Error('tile');
  }
}
const td = new TextDecoder();
const WANT = new Set(['water', 'waterway', 'landuse', 'landcover', 'park', 'transportation', 'boundary', 'place']);
function decode(buf) {
  const out = {},
    r = new Pbf(buf);
  while (r.i < r.e) {
    const t = r.v();
    if (t >> 3 !== 3) {
      r.skip(t & 7);
      continue;
    }
    const l = r.sub(),
      L = { name: '', ext: 4096, keys: [], vals: [], raw: [] };
    while (l.i < l.e) {
      const u = l.v();
      switch (u >> 3) {
        case 1:
          L.name = l.str();
          break;
        case 2:
          L.raw.push(l.sub());
          break;
        case 3:
          L.keys.push(l.str());
          break;
        case 4: {
          const q = l.sub();
          let val = null;
          while (q.i < q.e) {
            const f = q.v();
            if (f >> 3 === 1) val = q.str();
            else if (f >> 3 === 6) {
              const n = q.v();
              val = n % 2 ? -(n + 1) / 2 : n / 2;
            } else if ((f & 7) === 0) val = q.v();
            else q.skip(f & 7);
          }
          L.vals.push(val);
          break;
        }
        case 5:
          L.ext = l.v();
          break;
        default:
          l.skip(u & 7);
      }
    }
    if (!WANT.has(L.name)) continue;
    out[L.name] = {
      ext: L.ext,
      f: L.raw.map((q) => {
        const f = { p: {}, type: 0, g: null };
        while (q.i < q.e) {
          const u = q.v();
          if (u >> 3 === 2) {
            const s = q.sub();
            while (s.i < s.e) {
              const k = L.keys[s.v()];
              f.p[k] = L.vals[s.v()];
            }
          } else if (u >> 3 === 3) f.type = q.v();
          else if (u >> 3 === 4) f.g = q.sub();
          else q.skip(u & 7);
        }
        return f;
      }),
    };
  }
  return out;
}
function trace(g, f, k) {
  const r = new Pbf(f.g.b, f.g.i, f.g.e);
  let x = 0,
    y = 0;
  while (r.i < r.e) {
    const c = r.v(),
      id = c & 7,
      n = c >> 3;
    if (id === 7) {
      g.closePath();
      continue;
    }
    for (let j = 0; j < n; j++) {
      const a = r.v(),
        b = r.v();
      x += a % 2 ? -(a + 1) / 2 : a / 2;
      y += b % 2 ? -(b + 1) / 2 : b / 2;
      if (id === 1) g.moveTo(x * k, y * k);
      else g.lineTo(x * k, y * k);
    }
  }
}
function paintRemote(g, C, z, s, T) {
  g.fillStyle = C.land;
  g.fillRect(0, 0, s, s);
  g.lineJoin = g.lineCap = 'round';
  const run = (name, test, fn) => {
    const L = T[name];
    if (!L) return;
    g.beginPath();
    let any = false;
    for (const f of L.f)
      if (f.g && test(f.p, f.type)) {
        trace(g, f, s / L.ext);
        any = true;
      }
    if (any) fn();
  };
  const fill = (c) => () => {
    g.fillStyle = c;
    g.fill();
  };
  const stroke = (c, w) => () => {
    g.strokeStyle = c;
    g.lineWidth = (w * s) / 512;
    g.stroke();
  };
  run('landcover', (p) => p.class === 'wood' || p.class === 'grass', fill(C.green));
  run('landuse', (p) => /residential|suburb|neighbourhood|commercial|industrial|retail/.test(p.class), fill(C.town));
  run('park', (p, t) => t === 3, fill(C.green));
  run('waterway', () => true, stroke(C.river, z < 9 ? 1 : 1.8));
  run('water', (p) => p.brunnel !== 'tunnel', fill(C.water));
  const cl = (re) => (p, t) => t === 2 && re.test(p.class) && p.ramp !== 1;
  if (z >= 9) run('transportation', cl(/^rail$/), stroke(C.rail, 1));
  if (z >= 12) run('transportation', cl(/^(minor|service|street)$/), stroke(C.road3, z > 12 ? 1.6 : 1));
  if (z >= 9) run('transportation', cl(/^(tertiary|secondary)$/), stroke(C.road3, z < 11 ? 1.1 : 2.2));
  run('transportation', cl(/^primary$/), stroke(C.road2, z < 9 ? 1.1 : z < 11 ? 1.8 : 3));
  run('transportation', cl(/^(motorway|trunk)$/), stroke(C.road1, z < 9 ? 1.4 : z < 11 ? 2.2 : 3.6));
  run(
    'boundary',
    (p) => p.admin_level <= 2 && p.maritime !== 1,
    () => {
      g.strokeStyle = C.border;
      g.lineWidth = (1.6 * s) / 512;
      g.globalAlpha = 0.75;
      g.stroke();
      g.globalAlpha = 1;
    },
  );
}

export class TileMap {
  constructor(onPlaces) {
    this.look = LOOKS.midnight;
    this.onPlaces = onPlaces || (() => {});
    this.bytes = new Map();
    this.pics = new Map();
    this.flying = new Map();
    this.queue = [];
    this.active = 0;
    this.tpl = null;
    this.fails = 0;
    this.down = false;
    this.max = 90;
  }
  /* Chooses the map style for whatever is drawn next. */
  wear(look) {
    this.look = look;
    return this;
  }
  async template() {
    if (!this.tpl)
      this.tpl = (async () => {
        const j = await (await this.get(HOST + 'planet')).json();
        const u = j.tiles && j.tiles[0];
        if (typeof u !== 'string' || !u.startsWith(HOST)) throw new Error('template');
        return u;
      })();
    return this.tpl;
  }
  async get(u) {
    const a = new AbortController(),
      t = setTimeout(() => a.abort(), 12000);
    try {
      const r = await fetch(u, { signal: a.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok && r.status !== 204 && r.status !== 404) throw new Error('http ' + r.status);
      return r;
    } finally {
      clearTimeout(t);
    }
  }
  /* Resolves to the decoded tile, or null if the built-in map must be used. */
  load(z, x, y) {
    if (z <= LOCAL_MAX || this.down) return Promise.resolve(null);
    const n = 2 ** z;
    x = ((x % n) + n) % n;
    if (y < 0 || y >= n) return Promise.resolve(null);
    const k = `${z}/${x}/${y}`;
    if (this.bytes.has(k)) {
      const v = this.bytes.get(k);
      this.bytes.delete(k);
      this.bytes.set(k, v);
      return Promise.resolve(v);
    }
    if (this.flying.has(k)) return this.flying.get(k);
    const p = new Promise((res) => {
      this.queue.push({ k, z, x, y, res });
    }).finally(() => this.flying.delete(k));
    this.flying.set(k, p);
    this.pump();
    return p;
  }
  async pump() {
    if (this.active >= 6 || !this.queue.length) return;
    this.active++;
    const q = this.queue.shift();
    let v = null;
    try {
      if (!this.down) {
        const u = (await this.template()).replace('{z}', q.z).replace('{x}', q.x).replace('{y}', q.y);
        let r;
        try {
          r = await this.get(u);
        } catch {
          r = await this.get(u);
        }
        if (r.status === 200) {
          const b = new Uint8Array(await r.arrayBuffer());
          if (b.length) {
            decode(b);
            v = b;
          }
        }
        this.fails = 0;
      }
    } catch {
      if (
        ++this.fails >= 4 ||
        !(
          this.tpl &&
          (await this.tpl.then(
            () => 1,
            () => 0,
          ))
        )
      )
        this.down = true;
    }
    if (v) {
      this.bytes.set(q.k, v);
      if (this.bytes.size > 700) this.bytes.delete(this.bytes.keys().next().value);
      if (q.z >= 9) this.places(q.z, q.x, q.y, decode(v));
    }
    q.res(v);
    this.active--;
    this.pump();
  }
  places(z, x, y, T) {
    const L = T.place;
    if (!L) return;
    const n = 2 ** z,
      out = [];
    for (const f of L.f) {
      if (f.type !== 1 || !f.g || !/^(suburb|quarter|neighbourhood|village|town|city|hamlet)$/.test(f.p.class)) continue;
      const nm = f.p['name:latin'] || f.p.name_en || f.p.name;
      if (typeof nm !== 'string') continue;
      const r = new Pbf(f.g.b, f.g.i, f.g.e);
      r.v();
      const a = r.v(),
        b = r.v();
      out.push({
        n: nm.slice(0, 40),
        c: f.p.class,
        r: +f.p.rank || 20,
        x: (x + (a % 2 ? -(a + 1) / 2 : a / 2) / L.ext) / n,
        y: (y + (b % 2 ? -(b + 1) / 2 : b / 2) / L.ext) / n,
      });
    }
    if (out.length) this.onPlaces(out);
  }
  /* A painted picture of one tile. Kept in a small cache. */
  async pic(z, x, y, s) {
    const n = 2 ** z,
      look = this.look,
      k = `${look.name}/${s}/${z}/${((x % n) + n) % n}/${y}`;
    const have = this.pics.get(k);
    if (have) {
      this.pics.delete(k);
      this.pics.set(k, have);
      return have;
    }
    const v = await this.load(z, x, y);
    if (this.pics.has(k)) return this.pics.get(k);
    let e = null;
    if (this.pics.size >= this.max) {
      const o = this.pics.keys().next().value;
      e = this.pics.get(o);
      this.pics.delete(o);
      if (e.width !== s) e.width = e.height = s;
    }
    if (!e) {
      e = document.createElement('canvas');
      e.width = e.height = s;
    }
    const g = e.getContext('2d', { alpha: false });
    if (v) paintRemote(g, look.map, z, s, decode(v));
    else paintLocal(g, look.map, z, ((x % n) + n) % n, y, s);
    this.pics.set(k, e);
    return e;
  }
  /* Which tiles a camera needs: [{z,x,y,a}] bottom layer first. */
  static need(cam, W, H, cap = TOP) {
    const f = clamp(cam.z, 1, cap + 0.99),
      lo = Math.min(cap, Math.floor(f)),
      t = f - lo,
      out = [];
    const layer = (z, a) => {
      const n = 2 ** z,
        px = 512 * 2 ** (cam.z - z);
      const x0 = Math.floor(cam.x * n - (cam.ax * W) / px),
        x1 = Math.floor(cam.x * n + ((1 - cam.ax) * W) / px),
        y0 = Math.floor(cam.y * n - (cam.ay * H) / px),
        y1 = Math.floor(cam.y * n + ((1 - cam.ay) * H) / px);
      for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (let x = x0; x <= x1; x++) out.push({ z, x, y, a });
    };
    const a = lo < cap ? clamp((t - 0.4) / 0.3, 0, 1) : 0;
    if (a < 1) layer(lo, 1);
    if (a > 0) layer(lo + 1, a);
    return out;
  }
  /* Draws what is ready, asks for what is not. */
  draw(g, cam, W, H, s) {
    g.fillStyle = this.look.map.water;
    g.fillRect(0, 0, W, H);
    let missing = 0;
    for (const t of TileMap.need(cam, W, H)) {
      const n = 2 ** t.z,
        px = 512 * 2 ** (cam.z - t.z),
        k = `${this.look.name}/${s}/${t.z}/${((t.x % n) + n) % n}/${t.y}`;
      const X = (t.x - cam.x * n) * px + cam.ax * W,
        Y = (t.y - cam.y * n) * px + cam.ay * H;
      let e = this.pics.get(k),
        sx = 0,
        sy = 0,
        sw = s;
      if (e) {
        this.pics.delete(k);
        this.pics.set(k, e);
      } else {
        missing++;
        this.pic(t.z, t.x, t.y, s);
        for (let u = 1; u < 5 && !e; u++) {
          const m = 2 ** (t.z - u),
            x = ((t.x % n) + n) % n;
          if (t.z - u < 0) break;
          e = this.pics.get(`${this.look.name}/${s}/${t.z - u}/${Math.floor(x / 2 ** u) % m}/${t.y >> u}`);
          if (e) {
            sw = s / 2 ** u;
            sx = (x % 2 ** u) * sw;
            sy = (t.y % 2 ** u) * sw;
          }
        }
        if (!e) continue;
      }
      g.globalAlpha = t.a;
      g.drawImage(e, sx, sy, sw, sw, X, Y, px + 0.6, px + 0.6);
    }
    g.globalAlpha = 1;
    return missing;
  }
  async ready(cam, W, H, s) {
    await Promise.all(TileMap.need(cam, W, H).map((t) => this.pic(t.z, t.x, t.y, s)));
  }
  async bytesFor(cam, W, H) {
    await Promise.all(TileMap.need(cam, W, H).map((t) => this.load(t.z, t.x, t.y)));
  }
  clear() {
    this.pics.clear();
    this.bytes.clear();
    for (const q of this.queue.splice(0)) q.res(null);
  }
}
