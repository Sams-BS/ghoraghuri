/* Step 1: choosing the file, reading it in a worker, and the export guide. */
import { $, isApple } from './dom.js';
import { goTo } from './steps.js';
import { state } from './state.js';

const SIZE_LIMIT = 600 * 1024 * 1024;

const PROBLEMS = {
  notjson: 'This isn’t a Timeline file. Choose the .json file you exported from your phone.',
  broken: 'This file is damaged or isn’t valid JSON. Export it again from your phone, then try the new copy.',
  empty:
    'Your browser found nothing inside this file. Save a copy to your Downloads folder, then choose that copy. If that doesn’t help, export your Timeline again.',
  unreadable: 'Your browser couldn’t open this file. Save a copy to your Downloads folder, then choose that copy.',
  cut: 'This file is incomplete, as if a download stopped early. Copy it again from your phone, then retry.',
  other: 'This is a JSON file, but not a Timeline export. Look for Timeline.json (Android) or location-history.json (iPhone).',
  none: 'We couldn’t find any visits or journeys in this file. Check it’s the Timeline export from your phone, not Google Takeout.',
  nomoves: 'This file has places but no journeys to draw. Check that Timeline was turned on while you travelled.',
  big: 'This file is over 600 MB, which is more than this page can read.',
};

let worker = null;
let turn = 0; // goes up with every new file or cancel, so an older one can't finish late

export function showProblem(text) {
  $('error').textContent = text;
  $('error').hidden = !text;
}

function showReading(on) {
  $('busy').hidden = !on;
  $('drop').hidden = on;
  $('busybar').value = 0;
  $('busytext').textContent = 'Reading your file';
}

export function stopReading() {
  turn++;
  worker?.terminate();
  worker = null;
  showReading(false);
  $('file').value = '';
}

const readers = [
  (file) =>
    new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = () => fail(reader.error);
      reader.readAsArrayBuffer(file);
    }),
  (file) => new Response(file.stream()).arrayBuffer(),
];

/* Android can report 0 bytes for a file that belongs to another app, such as Drive or a chat.
   So read it before calling it empty. The second round gives a file still arriving more time. */
async function rescue(file) {
  let failed = false;
  for (const wait of [0, 1000]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    for (const attempt of readers) {
      try {
        const bytes = await attempt(file);
        if (bytes.byteLength) return new Blob([bytes]);
      } catch {
        failed = true;
      }
    }
  }
  throw new Error(failed ? 'unreadable' : 'empty');
}

async function read(file, onData) {
  showProblem('');
  if (!file) return;
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') return showProblem(PROBLEMS.notjson);
  if (file.size > SIZE_LIMIT) return showProblem(PROBLEMS.big);
  stopReading();
  showReading(true);
  let content = file;
  if (!file.size) {
    const mine = turn;
    try {
      content = await rescue(file);
      if (content.size > SIZE_LIMIT) throw new Error('big');
    } catch (error) {
      if (mine !== turn) return;
      stopReading();
      showProblem(PROBLEMS[error.message] || PROBLEMS.unreadable);
      return;
    }
    if (mine !== turn) return;
  }
  worker = new Worker('js/data/timeline.worker.js');
  worker.onmessage = ({ data: message }) => {
    if (message.type === 'progress') {
      $('busybar').value = message.p;
      $('busytext').textContent = `Reading your file, ${Math.round(message.p * 100)}%`;
    } else if (message.type === 'sorting') {
      $('busytext').textContent = 'Tidying up GPS errors';
    } else if (message.type === 'error') {
      stopReading();
      showProblem(PROBLEMS[message.code] || PROBLEMS.broken);
    } else if (message.type === 'done') {
      stopReading();
      onData(message.data);
    }
  };
  worker.onerror = () => {
    stopReading();
    showProblem(PROBLEMS.broken);
  };
  worker.postMessage(content);
}

function initDrop(onFile) {
  let depth = 0;
  const mark = (on) => $('drop').classList.toggle('over', on);
  addEventListener('dragenter', (e) => {
    e.preventDefault();
    depth++;
    mark(true);
  });
  addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) mark(false);
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    mark(false);
    if (state.busy) return;
    if (state.step !== 1) goTo(1, false);
    onFile(e.dataTransfer.files[0]);
  });
}

function initGuide() {
  const tabs = [$('tabA'), $('tabI')];
  const pick = (index, focus) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', i === index);
      tab.tabIndex = i === index ? 0 : -1;
      $(tab.getAttribute('aria-controls')).hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  };
  tabs.forEach((tab, i) => {
    tab.onclick = () => pick(i);
    tab.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') pick(1 - i, true);
    };
  });
  if (isApple) pick(1);
}

export function initUpload(onData) {
  $('file').onchange = (e) => read(e.target.files[0], onData);
  $('stopread').onclick = stopReading;
  initDrop((file) => read(file, onData));
  initGuide();
}
