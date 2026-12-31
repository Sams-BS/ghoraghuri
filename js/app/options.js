/* Step 2: title, dates, length, shape and privacy. Every change redraws the preview. */
import { Film } from '../film/draw.js';
import { LOOKS } from '../film/looks.js';
import { cluster, nameLegs, plan, zone } from '../film/story.js';
import { day, fmtDate, isoDate, mx, my, num } from '../lib/geo.js';
import { $, chosen, count, el } from './dom.js';
import { note, setFilm } from './preview.js';
import { map, places, state } from './state.js';
import { showGroups, showJourneys, resetJourneys } from './transport.js';

const DAY = 864e5;
const DEFAULT_TITLE = 'My Travel Timeline';
let titleEdited = false;
let timer = 0;

/* ---- Reading the form ---- */
export const title = () => ($('title').value.trim() || DEFAULT_TITLE).slice(0, 60);

export function dateRange() {
  const { data } = state;
  const value = $('dates').value;
  if (value === 'all') return [data.firstDay, data.lastDay];
  if (value === 'pick') return ['d0', 'd1'].map((id) => Math.floor(Date.parse(`${$(id).value}T00:00:00Z`) / DAY));
  return [day(Date.UTC(+value, 0, 1)), day(Date.UTC(+value, 11, 31))];
}

const labelled = () => state.clusters.filter((c) => c.home || c.work);

export function planFilm(shape = chosen('shape')) {
  const { data, clusters, hidden } = state;
  const [from, to] = dateRange();
  const homes = clusters.filter((c) => c.home);
  const zones = $('hide').checked ? [...labelled(), ...clusters.filter((_, i) => hidden.has(i))].map(zone) : [];
  const F = plan({
    legs: data.legs,
    visits: data.visits,
    zones,
    bases: homes.length ? homes : clusters.slice(0, 1),
    from,
    to,
    max: +chosen('len'),
    shape,
    look: chosen('look'),
    title: title(),
    places,
    names: $('names').checked,
    miles: $('miles').checked,
  });
  if (!F.empty) nameLegs(F);
  return F;
}

/* ---- Keeping the preview in step with the form ---- */
export function rebuild(keepTime) {
  clearTimeout(timer);
  if (!state.data) return false;
  suggestTitle();
  const [from, to] = dateRange();
  const stop = (text) => {
    $('warn').textContent = text;
    $('warn').hidden = false;
    enableMake(false);
    return false;
  };
  $('warn').hidden = true;
  if (!Number.isFinite(from) || !Number.isFinite(to)) return stop('Choose both a start and an end date.');
  if (from > to) return stop('The start date is after the end date.');
  const F = planFilm();
  if (F.empty && F.stats.trips)
    return stop('All journeys on these dates are inside your hidden areas. Choose more dates, or hide fewer places.');
  if (F.empty) return stop('There are no journeys on these dates. Choose different dates.');
  enableMake(true);
  setFilm(new Film(F, map, places), keepTime);
  showJourneys();
  note();
  return true;
}

function enableMake(on) {
  $('make').disabled = !on;
  $('makepics').disabled = !on;
}

function suggestTitle() {
  if (titleEdited) return;
  const [from, to] = dateRange();
  if (!Number.isFinite(from + to)) return;
  const [a, b] = [from, to].map((d) => new Date(d * DAY).getUTCFullYear());
  $('title').value = `${DEFAULT_TITLE} ${a === b ? a : `${a} to ${b}`}`;
}

/* ---- A new file ---- */
export function showData(data) {
  data.legs.forEach((leg) => {
    leg.was = leg.mode;
  });
  const first = data.legs[0];
  const last = data.legs.at(-1);
  data.firstDay = day(first.t0 + first.off);
  data.lastDay = day(last.t0 + last.off);
  state.data = data;
  state.clusters = cluster(data.visits);
  state.hidden.clear();
  titleEdited = false;
  resetJourneys();

  const years = [...new Set(data.legs.map((l) => new Date(l.t0 + l.off).getUTCFullYear()))].sort((a, b) => b - a);
  const option = (value, textContent) => el('option', { value, textContent });
  $('dates').replaceChildren(...years.map((y) => option(y, y)), option('all', 'Everything'), option('pick', 'Choose dates'));
  $('dates').value = years[0];
  $('range').hidden = true;
  for (const [id, value] of [
    ['d0', data.firstDay],
    ['d1', data.lastDay],
  ]) {
    $(id).min = isoDate(data.firstDay * DAY);
    $(id).max = isoDate(data.lastDay * DAY);
    $(id).value = isoDate(value * DAY);
  }

  const errors = data.fixed ? ` ${count(data.fixed, 'GPS error')} removed.` : '';
  $('found').textContent =
    `Found ${count(data.legs.length, 'journey')} from ${fmtDate(data.firstDay * DAY)} to ${fmtDate(data.lastDay * DAY)}.${errors}`;
  $('makenote').hidden = true;
  $('clearbar').hidden = false;
  $('fix').hidden = false;
  showHiding();
  showGroups();
  rebuild();
}

/* ---- Hiding home, work and other places ---- */
function hidingNote() {
  const home = state.clusters.some((c) => c.home);
  const work = state.clusters.some((c) => c.work);
  if (!$('hide').checked) return 'Off. Your video may show where you live and work.';
  if (home && work) return 'Routes stop about 1 km away, so nobody can see where you live or work.';
  if (home) return 'Routes stop about 1 km away. We found home but not work, which you can choose below.';
  if (work) return 'We found work but not home. Choose your home below.';
  return 'Your file doesn’t say which place is home. Choose places to hide below.';
}

function stayRow(place, index) {
  const toggle = el('input', { type: 'checkbox', checked: state.hidden.has(index) });
  toggle.setAttribute('role', 'switch');
  toggle.onchange = () => {
    if (toggle.checked) state.hidden.add(index);
    else state.hidden.delete(index);
    showSuggestion();
    rebuild(true);
  };
  const picture = el('canvas', { width: 144, height: 144 });
  if ($('hidemore').open) drawThumbnail(picture, place);
  const time = place.nights ? count(place.nights, 'night') : `${num(Math.round(place.ms / 36e5))} hours`;
  const name = places.name(place.lat, place.lng).full || 'Unnamed place';
  const text = el(
    'span',
    {},
    el('b', { textContent: name }),
    el('small', { textContent: `${time}, ${count(place.visits, 'visit')}` }),
  );
  return el('label', { className: 'stay' }, picture, text, toggle);
}

const unlabelled = () => state.clusters.map((c, i) => [c, i]).filter(([c]) => !c.home && !c.work);

/* Google often labels only one home. Point out other places with many nights. */
function showSuggestion() {
  const found = $('hide').checked && unlabelled().find(([c, i]) => c.nights >= 20 && !state.hidden.has(i));
  $('suggest').hidden = !found;
  if (!found) return;
  const [place, index] = found;
  $('suggesttext').textContent =
    `You also spent ${count(place.nights, 'night')} at a place in ${places.name(place.lat, place.lng, false).n || 'another area'}. Hide it too?`;
  $('suggestyes').onclick = () => {
    state.hidden.add(index);
    showHiding();
    rebuild(true);
  };
}

export function showHiding() {
  if (!state.data) return;
  const on = $('hide').checked;
  $('hidenote').textContent = hidingNote();
  $('hidemore').hidden = !on;
  if (on && !state.clusters.some((c) => c.home)) $('hidemore').open = true;
  $('stays').replaceChildren(
    ...unlabelled()
      .slice(0, 8)
      .map(([place, index]) => stayRow(place, index)),
  );
  showSuggestion();
}

async function drawThumbnail(picture, place) {
  const cam = { x: mx(place.lng), y: my(place.lat), z: 12.3, ax: 0.5, ay: 0.5 };
  await map.wear(LOOKS.midnight).ready(cam, 300, 300, 320);
  const g = picture.getContext('2d', { alpha: false });
  g.scale(0.48, 0.48);
  map.wear(LOOKS.midnight).draw(g, cam, 300, 300, 320);
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.arc(150, 150, 16, 0, 7);
  g.fill();
}

/* ---- Wiring ---- */
export function resetOptions() {
  $('opts').reset();
  titleEdited = false;
  $('title').value = DEFAULT_TITLE;
  $('dates').replaceChildren(el('option', { value: 'all', textContent: 'Everything' }));
  for (const id of ['stays', 'groups', 'trips']) $(id).replaceChildren();
  for (const id of ['range', 'fix', 'hidemore', 'suggest', 'warn']) $(id).hidden = true;
  $('fix').open = false;
  $('hidemore').open = false;
  $('makenote').hidden = false;
  enableMake(false);
  $('found').textContent = 'Add your Timeline file first, then choose how the video looks.';
  $('hidenote').textContent = 'Routes stop about 1 km away, so the video doesn’t show where you live.';
}

export function initOptions() {
  $('title').oninput = () => {
    titleEdited = !!$('title').value.trim();
    clearTimeout(timer);
    timer = setTimeout(() => rebuild(true), 250);
  };
  $('dates').onchange = () => {
    $('range').hidden = $('dates').value !== 'pick';
    rebuild();
  };
  $('d0').onchange = () => rebuild();
  $('d1').onchange = () => rebuild();
  for (const radio of document.querySelectorAll('input[name=len], input[name=shape]')) radio.onchange = () => rebuild();
  for (const radio of document.querySelectorAll('input[name=look]')) radio.onchange = () => rebuild(true);
  $('names').onchange = () => rebuild(true);
  $('miles').onchange = () => {
    if (state.data) showGroups();
    rebuild(true);
  };
  $('hide').onchange = () => {
    showHiding();
    rebuild(true);
  };
  $('hidemore').ontoggle = () => $('hidemore').open && showHiding();
}
