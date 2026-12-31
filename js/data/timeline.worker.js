/* Reads a Google Timeline export inside this browser tab, a chunk at a time.
   Only the journeys and stays are ever turned into objects, so a file with
   years of raw GPS signals does not fill the phone's memory. */
'use strict';

const MODE = {
  walking: 'walk',
  running: 'walk',
  hiking: 'walk',
  'on foot': 'walk',
  cycling: 'cycle',
  'in bicycle': 'cycle',
  motorcycling: 'moto',
  'in motorcycle': 'moto',
  'in passenger vehicle': 'car',
  'in vehicle': 'car',
  'in car': 'car',
  'in taxi': 'car',
  driving: 'car',
  'in bus': 'bus',
  'in train': 'train',
  'in tram': 'train',
  'in cable car': 'train',
  'in funicular': 'train',
  'in gondola lift': 'train',
  'in subway': 'subway',
  'in ferry': 'ferry',
  boating: 'ferry',
  sailing: 'ferry',
  'in boat': 'ferry',
  flying: 'flight',
  'in airplane': 'flight',
};
// Fastest believable speed per kind of transport, in km/h.
const VMAX = {
  walk: 18,
  cycle: 60,
  moto: 150,
  car: 190,
  bus: 150,
  train: 380,
  subway: 140,
  ferry: 110,
  flight: 1250,
  unknown: 400,
};

class FileProblem extends Error {}

const raw = { visits: [], acts: [], pt: [], pla: [], plo: [], pof: [], n: 0, bad: 0 };

const mode = (s) =>
  MODE[
    String(s || '')
      .toLowerCase()
      .replace(/_/g, ' ')
      .trim()
  ] || 'unknown';

function point(s) {
  if (s && typeof s === 'object') s = s.latLng;
  if (typeof s !== 'string' || s.length > 90) return null;
  const m = s.match(/-?\d+(?:\.\d+)?/g);
  if (!m || m.length < 2) return null;
  const a = +m[0],
    b = +m[1];
  if (!(Math.abs(a) <= 85 && Math.abs(b) <= 180) || (Math.abs(a) < 0.01 && Math.abs(b) < 0.01)) return null;
  return [a, b];
}
function when(s, offMin) {
  if (typeof s !== 'string') return null;
  const t = Date.parse(s);
  if (!(t > 9e11 && t < 4e12)) return null;
  const m = s.match(/([+-])(\d\d):?(\d\d)$/);
  let off;
  if (m) off = (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]);
  else if (Number.isFinite(offMin)) off = offMin;
  else off = -new Date(t).getTimezoneOffset();
  return { t, off: off * 60000 };
}

function segment(s) {
  if (!s || typeof s !== 'object') return;
  const a = when(s.startTime, s.startTimeTimezoneUtcOffsetMinutes);
  const b = when(s.endTime, s.endTimeTimezoneUtcOffsetMinutes) || a;
  if (!a || b.t < a.t) return;
  raw.n++;
  if (s.visit) {
    if (+s.visit.hierarchyLevel > 0) return;
    const c = s.visit.topCandidate || {};
    const p = point(c.placeLocation);
    if (!p) return void raw.bad++;
    const k = String(c.semanticType || '').toLowerCase();
    raw.visits.push({
      t0: a.t,
      t1: b.t,
      off: a.off,
      lat: p[0],
      lng: p[1],
      kind: k.includes('home') ? 'home' : k.includes('work') ? 'work' : '',
    });
  } else if (s.activity) {
    const p = point(s.activity.start),
      q = point(s.activity.end);
    if (!p || !q) return void raw.bad++;
    raw.acts.push({
      t0: a.t,
      t1: b.t,
      off: a.off,
      p,
      q,
      mode: mode((s.activity.topCandidate || {}).type),
      m: +s.activity.distanceMeters || 0,
    });
  } else if (Array.isArray(s.timelinePath)) {
    for (const e of s.timelinePath) {
      if (!e) continue;
      const p = point(e.point);
      let t = e.time ? (when(e.time) || {}).t : a.t + (+e.durationMinutesOffsetFromStartTime || 0) * 60000;
      if (!p || !t) {
        raw.bad++;
        continue;
      }
      raw.pt.push(t);
      raw.pla.push(p[0]);
      raw.plo.push(p[1]);
      raw.pof.push(a.off);
    }
  }
}

/* A small streaming JSON walker. It checks that brackets and strings match
   through the whole file, and hands over one list entry at a time. */
async function read(file) {
  const reader = file.stream().getReader();
  const dec = new TextDecoder('utf-8', { fatal: false });
  const stack = [];
  let inStr = false,
    esc = false,
    root = 0,
    want = false,
    listDepth = -1,
    found = false,
    done = false;
  let key = '',
    keyOn = false,
    keyStart = -1,
    start = -1,
    carry = [],
    seen = 0,
    last = 0;
  const bad = (m) => {
    throw new FileProblem(m || 'broken');
  };
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    const u = r.value,
      n = u.length;
    let i = 0;
    if (!seen && u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) i = 3;
    if (start >= 0) start = 0;
    if (keyStart >= 0) keyStart = 0;
    for (; i < n; i++) {
      const c = u[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === 92) esc = true;
        else if (c === 34) {
          inStr = false;
          if (keyOn) {
            key += String.fromCharCode.apply(null, u.subarray(keyStart, Math.min(i, keyStart + 64)));
            keyOn = false;
            keyStart = -1;
          }
        } else if (c < 32) bad();
        continue;
      }
      if (c <= 32) continue;
      if (done) bad();
      if (!root) {
        if (c !== 123 && c !== 91) bad('notjson');
        root = c;
        if (c === 91) {
          listDepth = 1;
          found = true;
        }
      }
      switch (c) {
        case 34:
          inStr = true;
          if (root === 123 && stack.length === 1) {
            key = '';
            keyOn = true;
            keyStart = i + 1;
          }
          break;
        case 58:
          if (root === 123 && stack.length === 1) want = key === 'semanticSegments';
          break;
        case 123:
        case 91:
          if (c === 91 && want && stack.length === 1) {
            listDepth = 2;
            found = true;
            want = false;
          }
          if (c === 123 && stack.length === listDepth && stack[listDepth - 1] === 91) {
            start = i;
            carry = [];
          }
          stack.push(c);
          if (stack.length > 400) bad();
          break;
        case 125:
        case 93: {
          const o = stack.pop();
          if ((c === 125 && o !== 123) || (c === 93 && o !== 91)) bad();
          if (start >= 0 && stack.length === listDepth) {
            let s = '';
            for (const q of carry) s += dec.decode(q, { stream: true });
            s += dec.decode(u.subarray(start, i + 1));
            start = -1;
            carry = [];
            let v;
            try {
              v = JSON.parse(s);
            } catch {
              bad();
            }
            segment(v);
          }
          if (root === 123 && stack.length === 1 && listDepth === 2) listDepth = -1;
          if (!stack.length) done = true;
          break;
        }
      }
    }
    if (start >= 0) carry.push(u.slice(start));
    if (keyOn) {
      key += String.fromCharCode.apply(null, u.subarray(keyStart, Math.min(n, keyStart + 64)));
    }
    seen += n;
    if (seen - last > 2e6 || seen === file.size) {
      last = seen;
      postMessage({ type: 'progress', p: seen / file.size });
    }
  }
  if (!seen) bad('empty');
  if (!done || inStr) bad('cut');
  if (!found) bad('other');
  if (!raw.n) bad('none');
}

const R = 6371;
function km(a, b, c, d) {
  const q = Math.PI / 180,
    x = Math.sin(((c - a) * q) / 2),
    y = Math.sin(((d - b) * q) / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a * q) * Math.cos(c * q) * y * y)));
}
// p: [lat, lng, time]
const speed = (p, q) => km(p[0], p[1], q[0], q[1]) / (Math.max(45e3, Math.abs(q[2] - p[2])) / 36e5);

function clean(pts, vmax, tally) {
  let again = true,
    rounds = 0;
  while (again && rounds++ < 6) {
    again = false;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1],
        b = pts[i],
        c = pts[i + 1];
      const d1 = km(a[0], a[1], b[0], b[1]),
        d2 = km(b[0], b[1], c[0], c[1]),
        d = km(a[0], a[1], c[0], c[1]);
      const s1 = speed(a, b),
        s2 = speed(b, c);
      const spike =
        (s1 > vmax && s2 > vmax * 0.6) ||
        (s2 > vmax && s1 > vmax * 0.6) ||
        (Math.min(d1, d2) > 0.4 && d1 + d2 > 5 * d + 0.4 && Math.max(s1, s2) > vmax * 0.45);
      if (spike) {
        pts.splice(i, 1);
        i--;
        tally.n++;
        again = true;
      }
    }
  }
  return pts;
}
function simplify(pts, tol) {
  const n = pts.length;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const st = [[0, n - 1]],
    cs = Math.cos((pts[0][0] * Math.PI) / 180);
  while (st.length) {
    const [a, b] = st.pop();
    const ax = pts[a][1] * cs,
      ay = pts[a][0],
      dx = pts[b][1] * cs - ax,
      dy = pts[b][0] - ay,
      L = dx * dx + dy * dy;
    let m = 0,
      mi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][1] * cs - ax,
        py = pts[i][0] - ay;
      const t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > m) {
        m = d;
        mi = i;
      }
    }
    if (m > tol) {
      keep[mi] = 1;
      st.push([a, mi], [mi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function build() {
  const tally = { n: 0 };
  const order = Array.from(raw.pt.keys()).sort((a, b) => raw.pt[a] - raw.pt[b]);
  const P = order.map((i) => [raw.pla[i], raw.plo[i], raw.pt[i], raw.pof[i]]);
  const from = (t) => {
    let a = 0,
      b = P.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (P[m][2] < t) a = m + 1;
      else b = m;
    }
    return a;
  };
  const between = (t0, t1) => {
    const o = [];
    for (let i = from(t0); i < P.length && P[i][2] < t1; i++) if (P[i][2] > t0) o.push(P[i]);
    return o;
  };
  raw.visits.sort((a, b) => a.t0 - b.t0);
  raw.acts.sort((a, b) => a.t0 - b.t0);

  const legs = [];
  const add = (t0, t1, off, md, a, b, hint, madeUp) => {
    let pts = [[a[0], a[1], t0], ...between(t0, t1), [b[0], b[1], t1]];
    const before = pts.length;
    pts = clean(pts, VMAX[md], tally);
    // A first or last fix that jumps away from every other fix is an error too.
    if (pts.length > 3) {
      if (speed(pts[0], pts[1]) > VMAX[md] * 1.5 && km(...pts[0].slice(0, 2), ...pts[1].slice(0, 2)) > 2) {
        pts.shift();
        tally.n++;
      }
      const n = pts.length;
      if (speed(pts[n - 1], pts[n - 2]) > VMAX[md] * 1.5 && km(...pts[n - 1].slice(0, 2), ...pts[n - 2].slice(0, 2)) > 2) {
        pts.pop();
        tally.n++;
      }
    }
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += km(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    const f = pts[0],
      l = pts[pts.length - 1],
      direct = km(f[0], f[1], l[0], l[1]);
    const h = Math.max(1 / 60, (t1 - t0) / 36e5),
      v = direct / h;
    if (d < 0.05) return false;
    if (v > 1250 || (v > 320 && direct < 150)) {
      tally.n++;
      return false;
    }
    if (md !== 'flight') {
      if (v > 230 && direct > 200) md = 'flight';
      else if (v > VMAX[md] || (md === 'walk' && d > 45) || (md === 'cycle' && v > 45)) md = 'unknown';
    }
    if (md === 'flight') pts = [f, l];
    else pts = simplify(pts, 0.00012);
    if (md === 'flight') d = direct;
    if (hint) {
      const g = hint / 1000;
      if (g > d * 0.75 && g < d * 1.6) d = g;
    }
    const c = new Float64Array(pts.length * 2);
    pts.forEach((p, i) => {
      c[i * 2] = p[0];
      c[i * 2 + 1] = p[1];
    });
    legs.push({ t0, t1, off, mode: md, km: d, pts: c, gap: !!madeUp, sparse: before < 4 && d > 15 });
    return true;
  };

  // Walk through stays and journeys in order; if the position moved in between
  // with nothing recorded, keep that stretch as "Unknown".
  const ev = [...raw.visits.map((v) => ({ v, t0: v.t0, t1: v.t1 })), ...raw.acts.map((a) => ({ a, t0: a.t0, t1: a.t1 }))].sort(
    (x, y) => x.t0 - y.t0 || x.t1 - y.t1,
  );
  let pos = null;
  for (const e of ev) {
    const s = e.a ? e.a.p : [e.v.lat, e.v.lng];
    if (pos && e.t1 <= pos.t) continue;
    if (pos) {
      const g = km(pos.p[0], pos.p[1], s[0], s[1]);
      if (g > 1.2) {
        const t0 = Math.min(pos.t, e.t0 - 6e4);
        const ok = add(t0, e.t0, pos.off, 'unknown', pos.p, s, 0, true);
        if (!ok && e.v && !e.v.kind) {
          e.v.skip = true;
          continue;
        }
      }
    }
    if (e.a) {
      const ok = add(e.a.t0, e.a.t1, e.a.off, e.a.mode, e.a.p, e.a.q, e.a.m);
      pos = { p: ok || km(...e.a.p, ...e.a.q) < 1 ? e.a.q : e.a.p, t: e.t1, off: e.a.off };
    } else pos = { p: s, t: e.t1, off: e.v.off };
  }
  // Files with only position lists (no journeys at all) still work.
  if (!raw.acts.length && P.length > 1) {
    let s = 0;
    for (let i = 1; i <= P.length; i++) {
      if (i === P.length || P[i][2] - P[i - 1][2] > 45 * 6e4) {
        if (i - s > 1) add(P[s][2], P[i - 1][2], P[s][3], 'unknown', P[s], P[i - 1], 0, true);
        s = i;
      }
    }
    legs.sort((a, b) => a.t0 - b.t0);
  }
  return { legs, visits: raw.visits.filter((v) => !v.skip), fixed: tally.n };
}

onmessage = async (e) => {
  try {
    await read(e.data);
    postMessage({ type: 'sorting' });
    const out = build();
    if (!out.legs.length) throw new FileProblem('nomoves');
    postMessage(
      { type: 'done', data: out },
      out.legs.map((l) => l.pts.buffer),
    );
  } catch (err) {
    // The browser throws a DOMException when it can't get at the file itself.
    const code = err instanceof FileProblem ? err.message : err instanceof DOMException ? 'unreadable' : 'broken';
    postMessage({ type: 'error', code });
  }
};
