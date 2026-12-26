/* Screen size and phones. During a match a phone held upright gets the whole game turned sideways,
 * so it can be played sideways even when the phone's rotation lock is on. */
const $ = id => document.getElementById(id);
export const SCR = { w: innerWidth, h: innerHeight, rot: false, touch: matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches, l: 0, r: 0, t: 0, b: 0 };
/* work out the size to draw at. Returns true when something changed */
export function fit(inMatch) {
  const W = innerWidth, H = innerHeight, rot = SCR.touch && inMatch && H > W, w = rot ? H : W, h = rot ? W : H, s = getComputedStyle($('safe')), n = k => SCR.touch ? parseFloat(s['padding' + k]) || 0 : 0, [t, r, b, l] = [n('Top'), n('Right'), n('Bottom'), n('Left')], a = $('root'), c = document.body.classList;
  const now = [w, h, rot, SCR.touch, t, r, b, l].join(); c.toggle('touch', SCR.touch); c.toggle('rot', rot); c.toggle('land', w > h); if (fit.was === now) return false; fit.was = now;
  /* turned a quarter: the top of the phone is the left edge of the game */
  Object.assign(SCR, { w, h, rot }, rot ? { l: t, r: b, t: r, b: l } : { l, r, t, b }); a.style.width = w + 'px'; a.style.height = h + 'px'; a.style.left = rot ? W + 'px' : '0'; for (const k of 'lrtb') a.style.setProperty('--' + k, SCR[k] + 'px'); return true;
}
/* where a finger is, in game pixels */
export const spot = t => SCR.rot ? { x: t.clientY, y: innerWidth - t.clientX } : { x: t.clientX, y: t.clientY };
