// The address after the # says which screen is open: #start, #tutorial, #learn, #learn/optic-section, #cases, #procedures/gonioscopy, #practice.
export const PLACES = {
  start: 'Start',
  tutorial: 'Learn the lamp',
  learn: 'Learn the exam',
  cases: 'Cases',
  procedures: 'Procedures',
  practice: 'Free practice',
};
export const ONE_SCREEN = ['start', 'tutorial', 'practice']; // no list, so no second part in the address
export const HOME = 'learn';
export const SITE = 'Slit Lamp Simulator';

/** Reads an address. Anything it doesn't know goes to the lessons, with `known: false`. An empty address is fine: it is the start. */
export function parse(hash) {
  let raw = String(hash || '').replace(/^#\/?/, '').replace(/\/$/, '');
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  if (!raw) return { place: HOME, id: null, known: true };
  const [place, id = null, ...rest] = raw.split('/');
  const known = Object.hasOwn(PLACES, place) && !rest.length && (id === null || (!ONE_SCREEN.includes(place) && /^[\w-]+$/.test(id)));
  return known ? { place, id, known } : { place: HOME, id: null, known: false };
}

export const address = ({ place, id }) => `#${place}${id ? `/${id}` : ''}`;

/** Text for the browser tab, the most specific part first. */
export const pageTitle = ({ place, id }, name) => [id ? name : null, PLACES[place], SITE].filter(Boolean).join(' · ');

/** Calls onRoute(route, first) now and whenever the address changes, including the back button. */
export function startRouter(onRoute) {
  let shown = null;
  function read(first) {
    const route = parse(location.hash);
    // Swap a wrong address for the right one, so the back button doesn't return to it
    if (!route.known) history.replaceState(null, '', address(route));
    const here = address(route);
    if (here === shown) return;
    shown = here;
    onRoute(route, first);
  }
  window.addEventListener('hashchange', () => read(false));
  read(true);
}
