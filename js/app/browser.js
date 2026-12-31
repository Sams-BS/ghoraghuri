/* Browsers inside other apps, such as Facebook and Instagram, can't save files from a page.
   This spots them and helps people move to their real browser. */
import { $, isApple } from './dom.js';

const agent = navigator.userAgent;
const NAMED = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Snapchat|musical_ly|TikTok|Bytedance|LinkedInApp|Pinterest|Line\/|Twitter/i;
const isWebView = /; wv\)/.test(agent) || (isApple && /AppleWebKit/.test(agent) && !/Safari\//.test(agent));

/* A page shown inside another page, like a preview, has its own way of saving. */
export const insideApp = window.top === window && (NAMED.test(agent) || isWebView);

const address = location.origin + location.pathname;

function copyAddress() {
  const done = () => {
    $('inappcopy').textContent = 'Link copied';
  };
  const byHand = () => {
    const box = document.createElement('input');
    box.value = address;
    document.body.append(box);
    box.select();
    const copied = document.execCommand('copy');
    box.remove();
    if (copied) done();
    else $('inappcopy').textContent = address;
  };
  if (navigator.clipboard) navigator.clipboard.writeText(address).then(done, byHand);
  else byHand();
}

export function showLeaveApp() {
  $('inapp').hidden = false;
  $('inapp').scrollIntoView({ block: 'center' });
}

export function initBrowser() {
  $('inappcopy').onclick = copyAddress;
  if (!insideApp) return;
  $('inapp').hidden = false;
  if (isApple) {
    $('inapptext').textContent =
      'Tap the menu button in this app and choose “Open in Safari” or “Open in external browser”. You can also copy the link and paste it into Safari.';
    $('inappopen').hidden = true;
  } else {
    const { host, pathname } = location;
    $('inappopen').href =
      `intent://${host}${pathname}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  }
}
