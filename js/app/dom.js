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

export const isPhone = /iPhone|iPad|Android/.test(navigator.userAgent);
export const isApple = /iPhone|iPad/.test(navigator.userAgent);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
