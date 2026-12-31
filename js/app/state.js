/* Everything the page remembers. It lives in memory only and is gone when the page closes. */
import { Places } from '../data/places.js';
import { TileMap } from '../map/map.js';
import { isPhone } from './dom.js';

export const places = new Places();
export const map = new TileMap((list) => places.add(list));
if (isPhone) map.max = 72;

export const state = {
  step: 1,
  data: null, // journeys and stays read from the file
  clusters: [], // places where time was spent, longest first
  hidden: new Set(), // indexes of clusters the person chose to hide
  film: null, // what the preview is showing
  result: null, // the finished video and pictures
  busy: false, // true while a video is being made
};
