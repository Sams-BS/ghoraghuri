/* Counts page visits with Vercel Web Analytics. It only ever gets the page address, without
   anything after a ? or #. Nothing from the Timeline file, the map or the videos goes to it. */
window.va = (...message) => {
  (window.vaq ||= []).push(message);
};
window.va('beforeSend', (visit) => (visit.type === 'pageview' ? { ...visit, url: location.origin + location.pathname } : null));
