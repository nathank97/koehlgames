/**
 * The two playing pieces, drawn for this game. Each is about 48 x 40 around (0, 0).
 * "currentColor" is the country's color; the rest is shading that works on any color.
 */
const edge = `stroke="#17120b" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round"`;

const wheel = (x: number, y: number, r: number) => {
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="#3a2a18" ${edge}/><circle cx="${x}" cy="${y}" r="${r - 2}" fill="currentColor"/><circle cx="${x}" cy="${y}" r="${r - 2}" fill="url(#gp-round)"/>`;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 6, c = Math.cos(a) * (r - 1.6), q = Math.sin(a) * (r - 1.6);
    s += `<path d="M${(x - c).toFixed(1)} ${(y - q).toFixed(1)}L${(x + c).toFixed(1)} ${(y + q).toFixed(1)}" stroke="#2a1d0f" stroke-width="1.15"/>`;
  }
  return s + `<circle cx="${x}" cy="${y}" r="2.5" fill="#c9a24a" ${edge}/>`;
};

/** A field gun: long barrel, shield, trail and spoked wheels. */
export const ARMY = `
<ellipse cx="1" cy="17" rx="25" ry="4.6" fill="#000" opacity=".34"/>
<path d="M-4 3L-25 14.5L-23.5 17.5L0 8.5z" fill="#4a3620" ${edge}/>
<path d="M-9-8.5L17-17.6L20.5-19.2L22.4-14.6L18.8-13.2L-6 1.2z" fill="currentColor" ${edge}/>
<path d="M-8.6-7.6L18-17L18.8-15L-7.8-4.6z" fill="#fff" opacity=".42"/>
<path d="M-7-1.4L19.4-13.9L19-13L-6 1z" fill="#000" opacity=".3"/>
<path d="M19.6-19.6L22.4-20.4L25-14L22.2-13z" fill="#c9a24a" ${edge}/>
<path d="M-12.5-8.6L-8.6-10.2L-5.4 .8L-9.4 2.4z" fill="#c9a24a" ${edge}/>
<path d="M1.8-19.5Q6.4-20.5 8.4-17L9.5 4.5L1.5 6.2L-.4-15z" fill="currentColor" ${edge}/>
<path d="M1.8-19.5Q6.4-20.5 8.4-17L9.5 4.5L1.5 6.2L-.4-15z" fill="url(#gp-side)"/>
<path d="M2.6-13.4L6.4-14.2L6.6-11.6L2.8-10.8z" fill="#1b140b"/>
${wheel(1, 7, 10.6)}`;

/** A battleship of about 1906: ram bow, two funnels, gun turrets and a fighting mast. */
export const FLEET = `
<ellipse cx="0" cy="13.5" rx="28" ry="4.4" fill="#000" opacity=".3"/>
<path d="M-28 2.5L-24.5 2.5L-22 2L22 1.4L29-.6L25 11.5Q0 15.5-22.5 12.2z" fill="currentColor" ${edge}/>
<path d="M-27 3.6L28 .8L26.8 4.2L-25.6 7z" fill="#fff" opacity=".34"/>
<path d="M-24.6 9.4Q0 12.6 25.6 9.2L25 11.5Q0 15.5-22.5 12.2z" fill="#7d241b"/>
<path d="M-15-2.4L14-3.2L16 1.7L-17 2z" fill="#cdbf9c" ${edge}/>
<path d="M-15-2.4L14-3.2L14.6-1.6L-15.6-.8z" fill="#fff" opacity=".5"/>
<path d="M-7.6-14.5L-2.8-14.8L-2.2-2.6L-8-2.4z" fill="currentColor" ${edge}/><path d="M-7.6-14.5L-2.8-14.8L-2.7-12L-7.7-11.7z" fill="#17120b"/>
<path d="M2-14.2L6.6-14.5L7.4-3L1.8-2.8z" fill="currentColor" ${edge}/><path d="M2-14.2L6.6-14.5L6.8-11.7L2-11.4z" fill="#17120b"/>
<path d="M-5.2-15Q-7-19.5-11.5-19.2Q-16-20.8-19-18" fill="none" stroke="#6d675c" stroke-width="2.6" opacity=".5" stroke-linecap="round"/>
<path d="M11.4-3.2L11.9-19.5M-11.9-2.5L-12.2-16" stroke="#2b2013" stroke-width="1.3"/><path d="M9.2-14.4L14.4-14.6L13.8-11.8L9.8-11.6z" fill="#c9a24a" ${edge}/>
<path d="M15.2 1.6Q15.4-2.6 18.8-2.6Q21.8-2.5 22 1.3z" fill="currentColor" ${edge}/><path d="M20.6-1.2L29-3.6" stroke="#17120b" stroke-width="2"/>
<path d="M-22.5 2Q-22.3-2-19-2Q-16-2-15.8 1.9z" fill="currentColor" ${edge}/><path d="M-21-.6L-29.2-2.6" stroke="#17120b" stroke-width="2"/>`;

export const DEFS = `
<radialGradient id="gp-round" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>
<linearGradient id="gp-side" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>`;
