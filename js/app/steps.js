/* Moving between Upload, Customise and Export. */
import { $, calm } from './dom.js';
import { note, show } from './preview.js';
import { showResult } from './results.js';
import { state } from './state.js';

export function goTo(step, focus = true) {
  state.step = step;
  document.body.dataset.step = step;
  for (const n of [1, 2, 3]) {
    $(`s${n}`).hidden = n !== step;
    const button = $(`go${n}`);
    button.classList.toggle('past', n < step);
    if (n === step) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  if (step !== 3) {
    show('live');
    note();
  } else if (state.result) showResult();
  if (focus) {
    $(`s${step}`).querySelector('h1').focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  }
}

export function initSteps() {
  $('go1').onclick = () => !state.busy && goTo(1);
  $('go2').onclick = () => !state.busy && goTo(2);
  $('go3').onclick = () => (state.result || state.busy) && goTo(3);
}
