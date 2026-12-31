/* "Check how you travelled": correcting transport for a whole group or one journey. */
import { MODES, MODE_IDS, iconCanvas } from '../film/modes.js';
import { day, dist, fmtDate } from '../lib/geo.js';
import { $, count, el } from './dom.js';
import { dateRange, rebuild } from './options.js';
import { places, state } from './state.js';

const FIRST = 12;
let limit = FIRST;

function modeSelect(value, label, onPick) {
  const options = MODE_IDS.map((id) => el('option', { value: id, textContent: MODES[id].name }));
  const select = el('select', {}, ...options);
  select.setAttribute('aria-label', label);
  select.value = value;
  select.onchange = () => {
    onPick(select.value);
    showGroups();
    rebuild(true);
  };
  return select;
}

function row(mode, heading, detail, select) {
  const text = el('span', {}, el('b', { textContent: heading }), el('small', { textContent: detail }));
  return el('div', { className: 'trip' }, iconCanvas(mode), text, select);
}

export function showGroups() {
  const { legs } = state.data;
  const miles = $('miles').checked;
  const groups = new Map();
  for (const leg of legs) {
    if (!groups.has(leg.was)) groups.set(leg.was, { mode: leg.was, trips: 0, km: 0, now: {} });
    const group = groups.get(leg.was);
    group.trips++;
    group.km += leg.km;
    group.now[leg.mode] = (group.now[leg.mode] || 0) + 1;
  }
  const sorted = [...groups.values()].sort((a, b) => b.km - a.km);
  $('groups').replaceChildren(
    ...sorted.map(({ mode, trips, km, now }) => {
      const { name } = MODES[mode];
      const current = Object.entries(now).sort((a, b) => b[1] - a[1])[0][0];
      const select = modeSelect(current, `Change all ${name} journeys to`, (picked) => {
        for (const leg of legs) if (leg.was === mode) leg.mode = picked;
      });
      return row(current, name, `${count(trips, 'journey')}, ${dist(km, miles)}`, select);
    }),
  );

  const filter = $('showmode');
  const before = filter.value;
  const used = MODE_IDS.filter((id) => legs.some((leg) => leg.mode === id));
  filter.replaceChildren(
    el('option', { value: '', textContent: 'All kinds' }),
    ...used.map((id) => el('option', { value: id, textContent: MODES[id].name })),
  );
  filter.value = used.includes(before) ? before : '';
}

export function showJourneys() {
  if (!$('fix').open || !state.data) return;
  const [from, to] = dateRange();
  const only = $('showmode').value;
  const exact = !$('hide').checked;
  const inRange = (leg) => {
    const d = day(leg.t0 + leg.off);
    return d >= from && d <= to;
  };
  const list = state.data.legs.filter((leg) => inRange(leg) && (!only || leg.mode === only)).sort((a, b) => b.km - a.km);
  $('trips').replaceChildren(
    ...list.slice(0, limit).map((leg) => {
      const start = places.name(leg.pts[0], leg.pts[1], exact).n;
      const end = places.name(leg.pts.at(-2), leg.pts.at(-1), exact).n;
      let where = `${start} to ${end}`;
      if (!start || !end) where = start || end || 'Unnamed place';
      else if (start === end) where = `Around ${start}`;
      const date = fmtDate(leg.t0 + leg.off);
      const select = modeSelect(leg.mode, `Transport for ${where}, ${date}`, (picked) => {
        leg.mode = picked;
      });
      return row(leg.mode, where, `${date}, ${dist(leg.km, $('miles').checked)}`, select);
    }),
  );
  if (!list.length) $('trips').append(el('p', { className: 'small', textContent: 'No journeys of this kind on these dates.' }));
  $('more').hidden = list.length <= limit;
}

export function resetJourneys() {
  limit = FIRST;
}

export function initTransport() {
  $('fix').ontoggle = showJourneys;
  $('showmode').onchange = () => {
    limit = FIRST;
    showJourneys();
  };
  $('more').onclick = () => {
    limit += 20;
    showJourneys();
  };
}
