/* Small helpers for finding and building page elements. */

export const $ = (id) => document.getElementById(id);

/* Text always goes in through textContent, so nothing from a file can become markup. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/* The value of the chosen radio button in a group. */
export const chosen = (name) => document.querySelector(`input[name=${name}]:checked`).value;

/* "1 night", "2 nights" */
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

const agent = navigator.userAgent;
// An iPad says it is a Mac, but no Mac has a touch screen.
export const isApple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
export const isPhone = isApple || /Android/.test(agent);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
