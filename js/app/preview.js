/* The picture on the stage: a live drawing of the film, the finished video, or a still. */
import { clamp } from '../lib/geo.js';
import { $, calm } from './dom.js';
import { map, places, state } from './state.js';

const canvas = $('live');
const video = $('video');
const still = $('still');
const seek = $('seek');
const play = $('play');
export const context = canvas.getContext('2d', { alpha: false });

const live = { time: 0, playing: !calm, lastTick: 0, lastLabels: 0, dirty: true };

export function sizeCanvas() {
  if (!state.film) return;
  const { W, H } = state.film.F;
  const shown = canvas.getBoundingClientRect().width;
  const scale = clamp((shown * Math.min(2, devicePixelRatio || 1)) / W, 0.25, 0.7);
  const w = Math.round(W * scale);
  const h = Math.round(H * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  live.dirty = true;
}

export function setShape(ratio) {
  $('frame').parentElement.style.setProperty('--r', ratio);
}

export function setFilm(film, keepTime) {
  state.film = film;
  setShape(film.F.W / film.F.H);
  if (!keepTime) live.time = 0;
  if (calm && !live.playing) live.time = film.F.end - 0.1;
  sizeCanvas();
}

/* what: 'live', 'video' or 'still' */
export function show(what, stillUrl) {
  canvas.hidden = what !== 'live';
  video.hidden = what !== 'video';
  still.hidden = what !== 'still';
  $('player').hidden = what === 'still' || state.busy;
  if (stillUrl) still.src = stillUrl;
  if (what === 'video') showVideoTime();
  else video.pause();
  live.dirty = true;
}

export function note(text) {
  let line = text;
  if (line === undefined) {
    if (!state.data) line = 'Made-up example trip around Japan';
    else if (map.down) line = 'The street map couldn’t load, so you’re seeing a simpler one.';
    else line = 'Live preview of your video';
  }
  $('stagenote').textContent = line;
}

function tick(now) {
  requestAnimationFrame(tick);
  const elapsed = Math.min(0.1, (now - live.lastTick) / 1000 || 0);
  live.lastTick = now;
  if (!video.paused) showVideoTime();
  const { film } = state;
  if (!film || canvas.hidden || document.hidden || state.busy) return;
  if (live.playing) {
    live.time += elapsed;
    if (live.time > film.F.T + 1) live.time = 0;
  } else if (!live.dirty) return;
  if (places.version !== places.done && now - live.lastLabels > 1500) {
    live.lastLabels = now;
    film.labels();
  }
  const missing = film.draw(context, Math.min(live.time, film.F.T), canvas.width / film.F.W);
  live.dirty = missing > 0;
  showTime(live.time, film.F.T, !live.playing);
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function showTime(time, total, paused) {
  const t = Math.min(time, total);
  if (!seek.matches(':active')) seek.value = Math.round((t / total) * 1000);
  seek.style.setProperty('--p', `${(t / total) * 100}%`);
  const text = `${clock(t)} / ${clock(total)}`;
  if ($('clock').textContent !== text) {
    $('clock').textContent = text;
    seek.setAttribute('aria-valuetext', `${clock(t)} of ${clock(total)}`);
  }
  if (play.classList.contains('paused') !== paused) {
    play.classList.toggle('paused', paused);
    play.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  }
}

function showVideoTime() {
  if (!video.hidden && video.duration) showTime(video.currentTime, video.duration, video.paused);
}

function togglePlay() {
  if (!video.hidden) {
    if (video.paused) video.play();
    else video.pause();
    return;
  }
  if (!state.film) return;
  live.playing = !live.playing;
  if (live.playing && live.time >= state.film.F.T) live.time = 0;
  live.dirty = true;
  showTime(live.time, state.film.F.T, !live.playing);
}

export function initPreview() {
  play.onclick = togglePlay;
  video.onclick = togglePlay;
  seek.oninput = () => {
    const part = seek.value / 1000;
    if (!video.hidden) video.currentTime = part * (video.duration || 0);
    else if (state.film) {
      live.time = part * state.film.F.T;
      live.dirty = true;
    }
  };
  for (const type of ['timeupdate', 'play', 'pause', 'seeked', 'loadedmetadata', 'ended']) {
    video.addEventListener(type, showVideoTime);
  }
  new ResizeObserver(sizeCanvas).observe($('frame'));
  requestAnimationFrame(tick);
}
