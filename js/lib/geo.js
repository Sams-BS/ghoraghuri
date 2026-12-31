const Q = Math.PI / 180;
export const mx = (lng) => (lng + 180) / 360;
export const my = (lat) => {
  const s = Math.sin(lat * Q);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const latOf = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / Q;
export const lngOf = (x) => (((x % 1) + 1) % 1) * 360 - 180;
export function km(a, b, c, d) {
  const x = Math.sin(((c - a) * Q) / 2),
    y = Math.sin(((d - b) * Q) / 2);
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a * Q) * Math.cos(c * Q) * y * y)));
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const outCubic = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
export const day = (l) => Math.floor(l / 864e5);
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const monthName = (m) => MONTHS[m];
export const fmtDate = (l) => {
  const d = new Date(l);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
};
export const isoDate = (l) => new Date(l).toISOString().slice(0, 10);
export const num = (n, dp = 0) => n.toLocaleString('en-GB', { maximumFractionDigits: dp, minimumFractionDigits: dp });
export function dist(k, miles) {
  const v = miles ? k * 0.621371 : k;
  return `${num(v, v < 10 ? 1 : 0)} ${miles ? 'mi' : 'km'}`;
}
