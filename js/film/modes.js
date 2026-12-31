/* The kinds of transport: names, colours, and small drawn icons on a 24-unit grid. */
export const MODES = {
  walk: { name: 'Walking', color: '#FFD166', deep: '#8F6300' },
  cycle: { name: 'Cycling', color: '#86E58B', deep: '#3C772A' },
  moto: { name: 'Motorcycle', color: '#FF9A3D', deep: '#AD520D' },
  car: { name: 'Car', color: '#FF6B5E', deep: '#B0372B' },
  bus: { name: 'Bus', color: '#4DB8FF', deep: '#1C68A3' },
  train: { name: 'Train', color: '#B28DFF', deep: '#6046A4' },
  subway: { name: 'Subway', color: '#F47AD0', deep: '#9E3975' },
  ferry: { name: 'Ferry', color: '#2FE0C6', deep: '#12766A' },
  flight: { name: 'Flight', color: '#F4F7FF', deep: '#161B19' },
  unknown: { name: 'Unknown', color: '#93A1CC', deep: '#5A6466' },
};
export const MODE_IDS = Object.keys(MODES);

const line = (c, ...p) => {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
};
const disc = (c, x, y, r) => {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
};
const ring = (c, x, y, r) => {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.stroke();
};
const box = (c, x, y, w, h, r) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
function wheel(c, x, y, r, a) {
  ring(c, x, y, r);
  const l = c.lineWidth;
  c.lineWidth = l * 0.55;
  line(c, x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r);
  line(c, x + Math.sin(a) * r, y - Math.cos(a) * r, x - Math.sin(a) * r, y + Math.cos(a) * r);
  c.lineWidth = l;
}

/* Draws facing right (the plane faces up). ink = icon colour, bg = colour behind it, p = animation phase in radians. */
export function drawIcon(c, id, ink, bg, p = 0) {
  c.save();
  c.fillStyle = c.strokeStyle = ink;
  c.lineCap = c.lineJoin = 'round';
  c.lineWidth = 2;
  const s = Math.sin(p),
    bob = Math.abs(Math.sin(p)) * 0.6;
  switch (id) {
    case 'walk': {
      c.translate(0, -bob);
      disc(c, 13, 4, 2.2);
      c.lineWidth = 2.6;
      line(c, 12.4, 8, 11.6, 13.6);
      c.lineWidth = 2;
      const L = (k) => {
        const a = k * 0.62;
        line(
          c,
          11.6,
          13.6,
          11.6 + Math.sin(a) * 4 + 0.6,
          13.6 + Math.cos(a) * 3.8,
          11.6 + Math.sin(a) * 7 - (k < 0 ? 1.2 : 0),
          13.6 + Math.cos(a) * 7.6,
        );
      };
      const k = p ? s : 0.85;
      L(k);
      L(-k);
      line(c, 12.3, 8.6, 12.3 - k * 3.2, 11.8, 12.6 - k * 4 + 1, 13.6);
      line(c, 12.3, 8.6, 12.3 + k * 3.4, 11.4, 12.6 + k * 4.8 + 0.6, 12.6);
      break;
    }
    case 'cycle':
      c.lineWidth = 1.7;
      wheel(c, 5.6, 16.4, 3.9, p);
      wheel(c, 18.4, 16.4, 3.9, p);
      c.lineWidth = 1.8;
      line(c, 5.6, 16.4, 9.4, 10.6, 15.4, 10.6, 18.4, 16.4);
      line(c, 9.4, 10.6, 11.6, 16.4, 15.4, 10.6, 14.6, 8.2, 16.8, 8.2);
      line(c, 8, 9.4, 10.6, 9.4);
      disc(c, 13.4, 3.6, 1.9);
      c.lineWidth = 2;
      line(c, 9.8, 8.8, 12.4, 6.4, 15.8, 8.2);
      break;
    case 'moto':
      c.translate(0, -bob * 0.5);
      c.lineWidth = 2;
      wheel(c, 5.4, 16.8, 3.4, p);
      wheel(c, 18.8, 16.8, 3.4, p);
      c.beginPath();
      c.moveTo(4.6, 11.4);
      c.lineTo(10.4, 11.4);
      c.quadraticCurveTo(12.5, 9.4, 16, 10.4);
      c.lineTo(14.6, 15.6);
      c.lineTo(8.6, 15.6);
      c.closePath();
      c.fill();
      line(c, 18.8, 16.8, 15.6, 8.6, 17.8, 8.2);
      disc(c, 11.8, 3.4, 2.1);
      c.lineWidth = 2.3;
      line(c, 8.8, 10.6, 10.8, 6.8, 15, 8.8);
      break;
    case 'car':
      c.translate(0, -bob * 0.5);
      c.beginPath();
      c.moveTo(1.8, 16.6);
      c.lineTo(1.8, 12.4);
      c.quadraticCurveTo(2, 11, 4, 10.8);
      c.lineTo(6.8, 6.8);
      c.quadraticCurveTo(7.2, 6.2, 8.2, 6.2);
      c.lineTo(13.4, 6.2);
      c.quadraticCurveTo(14.4, 6.2, 15, 7);
      c.lineTo(18, 10.8);
      c.lineTo(20.6, 11.6);
      c.quadraticCurveTo(22.2, 12, 22.2, 13.6);
      c.lineTo(22.2, 16.6);
      c.closePath();
      c.fill();
      c.fillStyle = bg;
      c.beginPath();
      c.moveTo(6.9, 10.6);
      c.lineTo(8.6, 8);
      c.lineTo(10.6, 8);
      c.lineTo(10.6, 10.6);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(12, 8);
      c.lineTo(13.4, 8);
      c.lineTo(15.6, 10.6);
      c.lineTo(12, 10.6);
      c.closePath();
      c.fill();
      disc(c, 6.8, 16.6, 3.2);
      disc(c, 17.2, 16.6, 3.2);
      c.fillStyle = ink;
      disc(c, 6.8, 16.6, 2.1);
      disc(c, 17.2, 16.6, 2.1);
      break;
    case 'bus':
      c.translate(0, -bob * 0.5);
      box(c, 1.6, 5, 20.8, 12.4, 2.6);
      c.fillStyle = bg;
      for (const x of [3.6, 8, 12.4]) box(c, x, 7.2, 3.4, 3.8, 0.7);
      box(c, 17, 7.2, 3.6, 6.6, 0.7);
      disc(c, 6.8, 17.4, 3);
      disc(c, 17, 17.4, 3);
      c.fillStyle = ink;
      disc(c, 6.8, 17.4, 2);
      disc(c, 17, 17.4, 2);
      break;
    case 'train':
      c.beginPath();
      c.moveTo(1, 6);
      c.lineTo(13.5, 6);
      c.quadraticCurveTo(20, 6.4, 23, 13);
      c.quadraticCurveTo(23.4, 16, 20.6, 16);
      c.lineTo(1, 16);
      c.closePath();
      c.fill();
      c.fillStyle = bg;
      for (const x of [2.6, 7.2]) box(c, x, 8.2, 3.4, 3.2, 0.6);
      c.beginPath();
      c.moveTo(12.4, 8.2);
      c.lineTo(14.4, 8.2);
      c.quadraticCurveTo(17.6, 8.8, 19.2, 11.4);
      c.lineTo(12.4, 11.4);
      c.closePath();
      c.fill();
      c.fillStyle = ink;
      c.lineWidth = 1.7;
      c.setLineDash([3, 2.6]);
      c.lineCap = 'butt';
      c.lineDashOffset = p * 1.6;
      line(c, 1, 19.2, 23, 19.2);
      break;
    case 'subway':
      box(c, 4.6, 2.4, 14.8, 15.4, 4.4);
      c.fillStyle = bg;
      box(c, 7, 6, 10, 5.4, 1.2);
      disc(c, 8.4, 14.4, 1.2);
      disc(c, 15.6, 14.4, 1.2);
      c.lineWidth = 1.9;
      line(c, 7.6, 18.6, 5.2, 21.6);
      line(c, 16.4, 18.6, 18.8, 21.6);
      break;
    case 'ferry':
      c.save();
      c.translate(12, 14);
      c.rotate(s * 0.06);
      c.translate(-12, -14);
      c.beginPath();
      c.moveTo(1.4, 12.4);
      c.lineTo(22.6, 12.4);
      c.lineTo(19.4, 17.6);
      c.lineTo(4.6, 17.6);
      c.closePath();
      c.fill();
      box(c, 5, 7.4, 11, 4, 1);
      box(c, 7.4, 3, 3, 4, 0.5);
      c.fillStyle = bg;
      for (const x of [6.6, 9.6, 12.6]) box(c, x, 8.7, 1.7, 1.5, 0.3);
      c.restore();
      c.lineWidth = 1.7;
      c.beginPath();
      for (let x = 1.6; x <= 22.4; x += 0.8) c.lineTo(x, 20.6 + Math.sin(x * 1.1 - p) * 0.9);
      c.stroke();
      break;
    case 'flight':
      c.beginPath();
      c.moveTo(12, 0.8);
      c.quadraticCurveTo(13.8, 1.6, 13.8, 5);
      c.lineTo(13.8, 8.6);
      c.lineTo(23, 14.6);
      c.lineTo(23, 17);
      c.lineTo(13.8, 14.2);
      c.lineTo(13.5, 19);
      c.lineTo(16.4, 21.2);
      c.lineTo(16.4, 23);
      c.lineTo(12, 21.8);
      c.lineTo(7.6, 23);
      c.lineTo(7.6, 21.2);
      c.lineTo(10.5, 19);
      c.lineTo(10.2, 14.2);
      c.lineTo(1, 17);
      c.lineTo(1, 14.6);
      c.lineTo(10.2, 8.6);
      c.lineTo(10.2, 5);
      c.quadraticCurveTo(10.2, 1.6, 12, 0.8);
      c.fill();
      break;
    default:
      c.lineWidth = 2.8;
      c.beginPath();
      c.arc(12, 8.4, 4.4, Math.PI * 1.02, Math.PI * 2.32);
      c.quadraticCurveTo(12, 12.6, 12, 14.8);
      c.stroke();
      disc(c, 12, 19.6, 1.8);
  }
  c.restore();
}
export function iconCanvas(id, size = 28) {
  const e = document.createElement('canvas'),
    d = 2;
  e.width = e.height = size * d;
  e.className = 'mi';
  e.style.width = e.style.height = size + 'px';
  e.setAttribute('aria-hidden', 'true');
  const c = e.getContext('2d');
  c.scale((d * size) / 38, (d * size) / 38);
  c.fillStyle = MODES[id].color;
  c.beginPath();
  c.arc(19, 19, 18, 0, 7);
  c.fill();
  c.strokeStyle = 'rgba(20,25,27,.35)';
  c.stroke();
  c.translate(7, 7);
  drawIcon(c, id, '#0B1330', MODES[id].color);
  return e;
}
