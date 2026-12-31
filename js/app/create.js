/* Step 3, first half: making the video, the poster and the map picture. */
import { Film } from '../film/draw.js';
import { storyCards } from '../film/cards.js';
import { makeVideo } from '../film/export.js';
import { mx, my } from '../lib/geo.js';
import { $, isPhone } from './dom.js';
import { planFilm, rebuild, title } from './options.js';
import { context, note, setFilm, show, sizeCanvas } from './preview.js';
import { clearResult, showResult } from './results.js';
import { map, places, state } from './state.js';
import { goTo } from './steps.js';

const NO_MP4 =
  'This browser can’t save MP4 video, but your pictures are ready. For the video, open this page in an up-to-date Chrome, Edge or Safari.';
const NO_ROOM =
  'The video couldn’t be finished, probably because this device ran low on memory. Your pictures are ready. Close other apps, then try again with a shorter length.';
const OTHER_KIND =
  'This phone can’t make the most common kind of MP4, so your video uses a newer kind. It plays here, but a few apps may not accept it.';
let job = 0;

export function cancelMaking() {
  job++;
}

const toPng = (canvas) =>
  new Promise((done, fail) => {
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('png'))), 'image/png');
  });

/* Neighbourhood names come with map tiles, so load the tiles around the places on screen. */
async function loadNames(F) {
  const tiles = new Set();
  const add = (lat, lng) => tiles.add(`${Math.floor(mx(lng) * 4096)}/${Math.floor(my(lat) * 4096)}`);
  for (const leg of F.moves) {
    if (!leg.cutA) add(leg.p[0], leg.p[1]);
    if (!leg.cutB) add(leg.p.at(-2), leg.p.at(-1));
  }
  // Never ask for the area around a hidden place.
  const near = (c) => F.o.zones.some((z) => Math.abs(z.lat - c.lat) < 0.03 && Math.abs(z.lng - c.lng) < 0.03);
  for (const c of state.clusters.slice(0, 40)) if (!near(c)) add(c.lat, c.lng);
  await Promise.all([...tiles].slice(0, 90).map((tile) => map.load(12, ...tile.split('/').map(Number))));
}

function showProgress() {
  let started = performance.now();
  let last = 0;
  return (part, frame) => {
    if (part < last) started = performance.now(); // a new try starts from the beginning
    last = part;
    $('mbar').value = part;
    const seconds = (performance.now() - started) / 1000;
    const left = (seconds / part) * (1 - part);
    const time = left > 90 ? `${Math.round(left / 60)} minutes` : `${Math.max(5, Math.ceil(left / 5) * 5)} seconds`;
    $('mtext').textContent = `${Math.round(part * 100)}% done${seconds > 4 && part < 1 ? `, about ${time} left` : ''}`;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.drawImage(frame, 0, 0, context.canvas.width, context.canvas.height);
  };
}

/* A phone short of memory gets a smaller picture, or none, but never loses its video. */
async function picture(draw, scale, stopped) {
  for (const k of new Set([scale, 1, 0.5])) {
    try {
      return await drawPicture(draw, k, stopped);
    } catch (error) {
      if (error.message === 'stopped') throw error;
      console.warn('A picture could not be made', error);
    }
  }
  return null;
}

async function drawPicture(draw, scale, stopped) {
  const canvas = await draw(scale, () => !stopped());
  if (stopped()) throw new Error('stopped');
  const blob = await toPng(canvas);
  const made = { blob, w: canvas.width, h: canvas.height, url: URL.createObjectURL(blob) };
  canvas.width = canvas.height = 1; // hands the memory back on phones
  return made;
}

const fileName = () =>
  title()
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-') || 'travel-timeline';

function start(withVideo) {
  clearResult();
  state.busy = true;
  $('stop').disabled = false;
  $('go3').disabled = false;
  $('exhead').textContent = withVideo ? 'Making your video' : 'Making your pictures';
  $('making').hidden = false;
  $('ready').hidden = true;
  $('exerr').hidden = true;
  $('mbar').value = 0;
  $('mtext').textContent = 'Loading the map';
  show('live');
  goTo(3);
  note(withVideo ? 'This is your video being drawn' : '');
}

export async function make(withVideo) {
  if (state.busy || !rebuild(true)) return;
  const id = ++job;
  const stopped = () => id !== job;
  start(withVideo);
  let screen = null;
  try {
    screen = await navigator.wakeLock?.request('screen');
  } catch {
    // The screen may go to sleep. Nothing else depends on this.
  }
  try {
    if ($('names').checked) await loadNames(state.film.F);
    if (stopped()) throw new Error('stopped');
    const F = planFilm();
    setFilm(new Film(F, map, places), true);
    context.canvas.width = Math.round(F.W * 0.5);
    context.canvas.height = Math.round(F.H * 0.5);

    let video = null;
    let problem = '';
    if (withVideo) {
      try {
        video = await makeVideo(state.film, {
          stopped,
          onProgress: showProgress(),
          onRetry: () => {
            $('mtext').textContent = 'Trying a setting that suits this phone better';
          },
        });
        video.url = URL.createObjectURL(video.blob);
        if (video.codec !== 'avc') problem = OTHER_KIND;
      } catch (error) {
        if (error.message === 'stopped') throw error;
        problem = error.message === 'unsupported' ? NO_MP4 : NO_ROOM;
        if (problem === NO_ROOM) console.error(error);
      }
    }
    $('mtext').textContent = 'Drawing your pictures';
    const { film } = state;
    const scale = isPhone ? 1.5 : 2;
    const poster = await picture((k, keep) => film.poster(k, keep), scale, stopped);
    const mapPicture = await picture((k, keep) => film.picture(k, keep), scale, stopped);
    // Story cards are always tall, whatever shape the video is.
    const tall = F.o.shape === 'tall' ? film : new Film(planFilm('tall'), map, places);
    const cards = [];
    for (const draw of storyCards(tall)) cards.push(await picture(draw, 1, stopped));
    if (!video && !poster && !mapPicture) throw new Error('no memory');
    state.result = { video, poster, map: mapPicture, cards: cards.filter(Boolean), name: fileName() };
    state.busy = false;
    finish(problem);
  } catch (error) {
    state.busy = false;
    $('go3').disabled = true;
    sizeCanvas();
    goTo(2);
    if (error.message !== 'stopped') {
      console.error(error);
      $('warn').textContent = 'Something went wrong. Try again, or choose a shorter length.';
      $('warn').hidden = false;
    }
  } finally {
    screen?.release().catch(() => {});
  }
}

function finish(problem) {
  const { video, poster, map: mapPicture, cards } = state.result;
  $('making').hidden = true;
  $('ready').hidden = false;
  $('exhead').textContent = video ? 'Your video is ready' : 'Your pictures are ready';
  $('exerr').textContent = problem;
  $('exerr').hidden = !problem;
  $('tabvideo').hidden = !video;
  $('tabposter').hidden = !poster;
  $('tabmap').hidden = !mapPicture;
  $('tabcards').hidden = !cards.length;
  if (video) $('video').src = video.url;
  document.querySelector(`input[name=which][value=${video ? 'video' : poster ? 'poster' : 'map'}]`).checked = true;
  showResult();
  $('exhead').focus({ preventScroll: true });
}

export function initCreate() {
  $('opts').onsubmit = (e) => {
    e.preventDefault();
    make(true);
  };
  $('makepics').onclick = () => make(false);
  $('stop').onclick = () => {
    cancelMaking();
    $('stop').disabled = true;
  };
  addEventListener('beforeunload', (e) => {
    if (state.busy) e.preventDefault();
  });
}
