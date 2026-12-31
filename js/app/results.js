/* Step 3, second half: looking at the finished files, saving and sharing them. */
import { insideApp, showLeaveApp } from './browser.js';
import { $, chosen, el, isApple, isPhone } from './dom.js';
import { note, setShape, show } from './preview.js';
import { map, state } from './state.js';
import { goTo } from './steps.js';

const KINDS = {
  video: { label: 'video', ending: '.mp4', type: 'video/mp4' },
  poster: { label: 'poster', ending: '-poster.png', type: 'image/png' },
  map: { label: 'map picture', ending: '-map.png', type: 'image/png' },
  cards: { label: 'story card', ending: '-story', type: 'image/png' },
};
const NO_SHARE = 'This browser can’t share files directly. Save the file, then share it from your gallery or files.';
const WHERE =
  'Look in your Downloads folder, in the Files app or in Gallery under Download. If nothing was saved, press Share and choose Files, Drive or a chat.';

let card = 0; // which story card is on show

const cardItem = (index) => ({
  ...KINDS.cards,
  made: state.result.cards[index],
  name: `${state.result.name}${KINDS.cards.ending}-${index + 1}.png`,
});

/* The file on show. */
function current() {
  const which = chosen('which');
  if (which === 'cards') return cardItem(card);
  return { ...KINDS[which], made: state.result[which], name: state.result.name + KINDS[which].ending };
}
const allCards = () => state.result.cards.map((_, i) => cardItem(i));
/* Sharing sends every story card together, and one file for anything else. */
const toShare = () => (chosen('which') === 'cards' ? allCards() : [current()]);

const asFile = ({ made, name, type }) => new File([made.blob], name, { type });
const size = (bytes) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

const SHARE_LIMIT = 50 * 1048576; // Chrome refuses bigger files, but only after the menu should have opened

function canShare(items) {
  if (!isApple && items.some(({ made }) => made.blob.size > SHARE_LIMIT)) return false;
  try {
    return !!navigator.canShare?.({ files: items.map(asFile) });
  } catch {
    return false;
  }
}

export function showResult() {
  const item = current();
  const { made, label } = item;
  setShape(made.w / made.h);
  if (label === 'video') show('video');
  else show('still', made.url);
  $('still').alt = `Your ${label}`;
  const facts = [
    ['Resolution', `${made.w} × ${made.h}`],
    label === 'video' ? ['Length', `${Math.round(made.T)} seconds`] : ['Format', 'PNG'],
    ['File size', size(made.blob.size)],
  ];
  $('facts').replaceChildren(
    ...facts.map(([name, value]) => el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value }))),
  );
  if (map.down) note('The street map couldn’t load, so this uses a simpler one.');
  else note(label === 'video' ? 'Press play to watch your video' : '');
  $('save').textContent = `Save ${label}`;
  const cards = label === 'story card';
  $('cardnav').hidden = !cards;
  $('cardcount').textContent = `Card ${card + 1} of ${state.result.cards.length}`;
  $('saveall').hidden = !cards;
  $('share').textContent = cards ? 'Share all story cards' : `Share ${label}`;
  $('share').hidden = !canShare(toShare());
  $('sharenote').textContent = $('share').hidden ? NO_SHARE : '';
  if (savesBySharing([item])) {
    // Saving and sharing are the same menu here, so one button is enough.
    $('share').hidden = true;
    $('sharenote').textContent =
      label === 'video'
        ? 'In the menu that opens, choose Save Video to put it in Photos.'
        : 'In the menu that opens, choose Save Image to put it in Photos.';
    if (!isApple) $('sharenote').textContent = 'In the menu that opens, choose Files, Drive or a chat.';
  }
}

/* On iPhone and iPad the share sheet is what puts a video in Photos. It also helps in apps that block downloads. */
const savesBySharing = (items) => (isApple || insideApp) && canShare(items);

/* Returns false if the file wasn't saved. */
async function saveFile(item) {
  const { made, name } = item;
  // Inside a Claude page, saving goes through the page's own save dialog.
  const host = window.claude?.use ? await window.claude.use('downloads') : null;
  if (host) {
    try {
      await host.save({ filename: name, data: made.blob });
      return true;
    } catch {
      $('sharenote').textContent = 'The file wasn’t saved. Press the button to try again.';
      return false;
    }
  }
  if (savesBySharing([item])) return shareFiles([item]);
  if (insideApp) {
    showLeaveApp();
    return false;
  }
  const link = el('a', { href: made.url, download: name });
  document.body.append(link);
  link.click();
  setTimeout(() => link.remove(), 1000);
  if (isPhone) $('sharenote').textContent = $('share').hidden ? WHERE.split(' If')[0] : WHERE;
  return true;
}

async function saveAll() {
  if (savesBySharing(allCards())) return shareFiles(allCards());
  for (const item of allCards()) {
    if (!(await saveFile(item))) return;
    await new Promise((next) => setTimeout(next, isPhone ? 1000 : 400)); // browsers skip downloads that start together
  }
}

function turnCard(step) {
  const total = state.result.cards.length;
  card = (card + step + total) % total;
  showResult();
}

async function shareFiles(items) {
  try {
    await navigator.share({ files: items.map(asFile) });
    return true;
  } catch (error) {
    if (error.name !== 'AbortError')
      $('sharenote').textContent = isApple
        ? 'The share menu didn’t open. Press the button once more.'
        : 'Sharing didn’t work here. Save the file, then share it from your gallery or files.';
    return false;
  }
}

export function clearResult() {
  const { result } = state;
  if (result)
    for (const made of [result.video, result.poster, result.map, ...result.cards]) if (made) URL.revokeObjectURL(made.url);
  state.result = null;
  card = 0;
  $('video').removeAttribute('src');
  $('video').load();
  $('still').removeAttribute('src');
  $('facts').replaceChildren();
  $('go3').disabled = true;
}

export function initResults() {
  for (const radio of document.querySelectorAll('input[name=which]')) radio.onchange = showResult;
  $('save').onclick = () => saveFile(current());
  $('saveall').onclick = saveAll;
  $('cardback').onclick = () => turnCard(-1);
  $('cardnext').onclick = () => turnCard(1);
  $('share').onclick = () => shareFiles(toShare());
  $('again').onclick = () => goTo(2);
}
