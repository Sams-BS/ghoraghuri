/* Starts the page: loads the built-in map, shows the example, and connects each part. */
import { cancelMaking, initCreate } from './app/create.js';
import { initBrowser } from './app/browser.js';
import { $ } from './app/dom.js';
import { initOptions, resetOptions, showData } from './app/options.js';
import { initPreview, setFilm } from './app/preview.js';
import { clearResult, initResults } from './app/results.js';
import { map, places, state } from './app/state.js';
import { goTo, initSteps } from './app/steps.js';
import { initTransport } from './app/transport.js';
import { initUpload, showProblem, stopReading } from './app/upload.js';
import { demo } from './data/demo.js';
import { Film } from './film/draw.js';
import { nameLegs, plan } from './film/story.js';
import { loadBase } from './map/map.js';

function showExample() {
  const F = plan({
    ...demo(),
    zones: [],
    from: -1e9,
    to: 1e9,
    max: 30,
    shape: 'tall',
    title: 'Spring in Japan',
    places,
    names: true,
    miles: false,
  });
  nameLegs(F);
  setFilm(new Film(F, map, places));
}

function clearEverything() {
  cancelMaking();
  stopReading();
  clearResult();
  state.data = null;
  state.clusters = [];
  state.hidden.clear();
  state.busy = false;
  map.clear();
  places.clear();
  showProblem('');
  resetOptions();
  $('clearbar').hidden = true;
  showExample();
  goTo(1);
}

const loaded = Promise.all([loadBase(), places.load(), document.fonts.load('800 20px "Red Hat Display"')]);

initBrowser();
initSteps();
initOptions();
initTransport();
initCreate();
initResults();
initUpload(async (data) => {
  await loaded;
  clearResult();
  showData(data);
  goTo(2);
});
$('clear').onclick = clearEverything;

try {
  await loaded;
  if (!state.data) showExample();
  initPreview();
} catch (error) {
  console.error(error);
  showProblem('Part of this page didn’t load. Check your connection, then reload.');
}
