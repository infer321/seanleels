// Signs of disease in the drawn eye: what they are, how to see them, and the painter that draws them (see /slitlamp/js/view2d.js).
import { setEye } from '../optics.js';
import { getFlags, setFlags } from '../state.js';
import { FINDINGS } from './data.js';
import { eyePatches } from './model.js';
import { isVisible, howToSee as how } from './visibility.js';
import { createPainter, needsAnimation } from './painters.js';

export { FINDINGS, isVisible, needsAnimation };

// The view needs a page. Without one (tests of plain logic) the signs still answer questions; they just draw nothing
const { setPainter } = typeof document === 'undefined' ? { setPainter() {} } : await import('../view2d.js');

/** `flags` gives the eye and the size of the sign. Left out, it uses the eye on the lamp now. */
export const howToSee = (id, flags = getFlags()) => how(id, flags);

/** Puts these signs in the eye: [{id, ...params}]. An empty list is a healthy eye. */
export function applyFindings(list = []) {
  for (const f of list) if (!FINDINGS[f.id]) throw new TypeError(`Unknown finding: ${f.id}`);
  setEye(eyePatches(list));
  // The healthy eye keeps the painter too: the dye film and the red reflex are normal, so they must not give a sign away
  setPainter(createPainter(list));
  setFlags({ findings: list });
}
