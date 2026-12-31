/* Fitting words into a drawing. */
import { FONT } from '../data/places.js';

export const font = (g, w, s) => {
  g.font = `${w} ${s}px ${FONT}`;
};

export function fitText(g, s, w, size, max, min = 18) {
  do {
    font(g, w, size);
    if (g.measureText(s).width <= max) return size;
    size -= 1;
  } while (size > min);
  return size;
}

export function cut(g, s, max) {
  if (g.measureText(s).width <= max) return s;
  while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

export function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function wrap(g, s, w, size, max, rows) {
  for (; ; size -= 4) {
    font(g, w, size);
    const out = [];
    let l = '';
    for (const q of s.split(/\s+/)) {
      const n = l ? l + ' ' + q : q;
      if (g.measureText(n).width > max && l) {
        out.push(l);
        l = q;
      } else l = n;
    }
    out.push(l);
    if ((out.length <= rows && out.every((r) => g.measureText(r).width <= max)) || size < 34) {
      const r = out.slice(0, rows).map((q) => cut(g, q, max));
      r.s = size;
      return r;
    }
  }
}
