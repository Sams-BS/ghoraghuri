/* "Year in review" story cards: five tall pictures, each with one thing to say. */
import { clamp, dist, monthName, num } from '../lib/geo.js';
import { drawIcon, MODES } from './modes.js';
import { cut, fitText, font, rr, wrap } from './text.js';

const LEFT = 84;
const EARTH = 40075;
const HOW = {
  walk: 'on foot',
  cycle: 'by bicycle',
  moto: 'by motorcycle',
  car: 'by car',
  bus: 'by bus',
  train: 'by train',
  subway: 'by subway',
  ferry: 'by ferry',
  flight: 'by plane',
  unknown: 'in ways Google didn’t record',
};
const days = (n) => `${num(n)} ${n === 1 ? 'day' : 'days'}`;

/* A camera that fits a box of the map into part of the card. */
function frameBox([x0, y0, x1, y1], W, H, wide, high, ay) {
  const zoom = Math.log2(Math.min((W * wide) / Math.max(x1 - x0, 1e-7), (H * high) / Math.max(y1 - y0, 1e-7)) / 512);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: clamp(zoom, 1.2, 12), ax: 0.5, ay };
}
const around = (legs) =>
  legs.reduce(
    ([a, b, c, d], { bb }) => [Math.min(a, bb[0]), Math.min(b, bb[1]), Math.max(c, bb[2]), Math.max(d, bb[3])],
    [9, 9, -9, -9],
  );

function worldLine(km) {
  const part = km / EARTH;
  if (part >= 1.05) return `That’s ${num(part, 1)} times around the world.`;
  if (part >= 0.95) return 'That’s all the way around the world.';
  if (part >= 0.01) return `That’s ${num(part * 100)}% of the way around the world.`;
  return '';
}

/* Each card draws between the title at the top and the names at the bottom. */
const CARDS = [
  {
    shows: () => true,
    map: (film) => ({ box: film.F.box, legs: null }),
    draw(g, film, W, H) {
      const { stats, o } = film.F;
      this.heading(g, film, 'I travelled', 1290);
      g.fillStyle = film.look.ink;
      const total = dist(stats.total, o.miles);
      fitText(g, total, 900, 190, W - LEFT * 2);
      g.fillText(total, LEFT, 1470);
      this.lines(g, film, `In ${days(stats.days)} on the move. ${worldLine(stats.total)}`, 1560, W);
    },
  },
  {
    shows: ({ stats }) => stats.months.filter((m) => m.km > 0).length > 1,
    draw(g, film, W) {
      const { stats, o } = film.F;
      const { look } = film;
      const best = stats.months.reduce((a, b) => (b.km > a.km ? b : a));
      this.heading(g, film, 'My busiest month was', 420);
      g.fillStyle = look.ink;
      const name = monthName(best.m);
      fitText(g, name, 900, 170, W - LEFT * 2);
      g.fillText(name, LEFT, 590);
      this.lines(g, film, `${dist(best.km, o.miles)} in ${best.y}`, 680, W);
      // One bar per month. Long histories show the latest 12 that include the best one.
      const at = stats.months.indexOf(best);
      const from = Math.max(0, Math.min(stats.months.length - 12, at));
      const list = stats.months.slice(from, from + 12);
      const step = (W - LEFT * 2) / list.length;
      const wide = Math.min(56, step * 0.7);
      list.forEach((m, i) => {
        const x = LEFT + (list.length > 1 ? (i * (W - LEFT * 2 - wide)) / (list.length - 1) : 0);
        const high = Math.max(8, (m.km / best.km) * 700);
        g.fillStyle = m === best ? look.sign : look.track;
        rr(g, x, 1560 - high, wide, high, 10);
        g.fill();
        font(g, m === best ? 800 : 600, 30);
        g.fillStyle = m === best ? look.ink : look.soft;
        g.textAlign = 'center';
        g.fillText(monthName(m.m).slice(0, 3), x + wide / 2, 1612);
        g.textAlign = 'left';
      });
    },
  },
  {
    shows: ({ stats }) => stats.top.length > 0,
    draw(g, film, W) {
      const { top } = film.F.stats;
      const { look } = film;
      this.heading(g, film, 'Places I went most', 420);
      const right = W - LEFT;
      top.forEach((place, i) => {
        const y = 590 + i * 210;
        const size = i ? 68 : 104;
        font(g, 600, 38);
        const amount = days(place.days);
        const room = right - LEFT - g.measureText(amount).width - 40;
        g.fillStyle = look.soft;
        g.textAlign = 'right';
        g.fillText(amount, right, y);
        g.textAlign = 'left';
        g.fillStyle = look.ink;
        fitText(g, place.n, i ? 800 : 900, size, room, 44);
        g.fillText(cut(g, place.n, room), LEFT, y);
        const full = right - LEFT;
        g.fillStyle = look.track;
        rr(g, LEFT, y + 40, full, 14, 7);
        g.fill();
        g.fillStyle = look.sign;
        rr(g, LEFT, y + 40, Math.max(14, (full * place.days) / top[0].days), 14, 7);
        g.fill();
      });
    },
  },
  {
    shows: ({ stats, legs }) => !!stats.trip && tripLegs(stats.trip, legs).length > 0,
    map(film) {
      const legs = tripLegs(film.F.stats.trip, film.F.legs);
      return { box: around(legs), legs };
    },
    draw(g, film, W) {
      const { trip } = film.F.stats;
      const { miles } = film.F.o;
      this.heading(g, film, 'My longest trip', 1290);
      g.fillStyle = film.look.ink;
      const main = trip.to || dist(trip.km, miles);
      fitText(g, main, 900, 160, W - LEFT * 2);
      g.fillText(cut(g, main, W - LEFT * 2), LEFT, 1450);
      this.lines(g, film, trip.to ? `${dist(trip.km, miles)} in ${days(trip.days)}` : `In ${days(trip.days)}`, 1540, W);
    },
  },
  {
    shows: ({ stats }) => stats.total > 0,
    draw(g, film, W) {
      const { stats, o } = film.F;
      const { look } = film;
      const list = Object.entries(stats.byMode)
        .filter(([, km]) => km > 0.2)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 9);
      const known = list.find(([id]) => id !== 'unknown') || list[0];
      this.heading(g, film, 'I mostly went', 420);
      g.fillStyle = look.ink;
      const rows = wrap(g, HOW[known[0]], 900, 150, W - LEFT * 2, 2);
      rows.forEach((row, i) => g.fillText(row, LEFT, 580 + i * rows.s));
      const top = 740 + (rows.length - 1) * rows.s;
      const step = Math.min(120, (1640 - top) / list.length);
      list.forEach(([id, km], i) => {
        const y = top + i * step;
        g.fillStyle = film.color(id);
        g.beginPath();
        g.arc(LEFT + 32, y, 32, 0, 7);
        g.fill();
        g.save();
        g.translate(LEFT + 11, y - 21);
        g.scale(1.75, 1.75);
        drawIcon(g, id, look.icon, film.color(id));
        g.restore();
        font(g, 700, 42);
        g.fillStyle = look.ink;
        g.fillText(MODES[id].name, LEFT + 90, y + 15);
        const start = LEFT + 370;
        const full = W - LEFT - 220 - start;
        g.fillStyle = look.track;
        rr(g, start, y - 9, full, 18, 9);
        g.fill();
        g.fillStyle = film.color(id);
        rr(g, start, y - 9, Math.max(18, (full * km) / list[0][1]), 18, 9);
        g.fill();
        g.fillStyle = look.ink;
        g.textAlign = 'right';
        g.fillText(dist(km, o.miles), W - LEFT, y + 15);
        g.textAlign = 'left';
      });
    },
  },
];

const shared = {
  heading(g, film, text, y) {
    font(g, 700, 52);
    g.fillStyle = film.look.mark;
    g.fillText(text, LEFT, y);
  },
  lines(g, film, text, y, W) {
    g.fillStyle = film.look.soft;
    const rows = wrap(g, text, 600, 44, W - LEFT * 2, 2);
    rows.forEach((row, i) => g.fillText(row, LEFT, y + i * 58));
  },
};

const tripLegs = (trip, legs) => legs.filter((l) => l.local >= trip.from - 6e4 && l.local <= trip.until);

/* film must be in the tall shape. Returns one canvas-drawing job per card. */
export function storyCards(film) {
  const { W, H } = film.F;
  return CARDS.filter((card) => card.shows(film.F)).map((card) => async (scale, keep) => {
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = H * scale;
    const g = canvas.getContext('2d', { alpha: false });
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.fillStyle = film.look.card;
    g.fillRect(0, 0, W, H);
    if (card.map) {
      const { box, legs } = card.map(film);
      const cam = frameBox(box, W, H, 0.7, 0.44, 0.37);
      await film.map.wear(film.look).ready(cam, W, H, 1024);
      if (!keep()) return canvas;
      film.scene(g, cam, scale, legs, 215);
      const top = g.createLinearGradient(0, 0, 0, 330);
      top.addColorStop(0, `rgba(${film.look.fade},.95)`);
      top.addColorStop(1, `rgba(${film.look.fade},0)`);
      g.fillStyle = top;
      g.fillRect(0, 0, W, 330);
      const fade = g.createLinearGradient(0, H * 0.5, 0, H * 0.68);
      fade.addColorStop(0, `rgba(${film.look.fade},0)`);
      fade.addColorStop(1, `rgba(${film.look.fade},.96)`);
      g.fillStyle = fade;
      g.fillRect(0, H * 0.5, W, H * 0.5);
    }
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = film.look.ink;
    fitText(g, film.F.o.title, 800, 44, W - LEFT * 2);
    g.fillText(film.F.o.title, LEFT, 180);
    card.draw.call(shared, g, film, W, H);
    film.marks(g);
    return canvas;
  });
}
