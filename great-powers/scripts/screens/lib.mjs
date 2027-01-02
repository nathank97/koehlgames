/**
 * Drives the real screens in Chrome. Start the game first, on a throwaway database:
 *   npm run build && DATABASE_URL=postgres://… GP_INSECURE_COOKIE=1 npx next start -p 3100
 * then: node scripts/screens/<name>.mjs     Pictures land in /tmp/gp-screens.
 */
import { chromium } from 'playwright-core'; import { mkdirSync } from 'fs';
export const B = process.env.GP_URL ?? 'http://localhost:3100/great-powers', OUT = '/tmp/gp-screens'; mkdirSync(OUT, { recursive: true });
export const launch=()=>chromium.launch({executablePath:process.env.CHROME??'/usr/bin/google-chrome',args:['--no-sandbox']});
export async function person(browser,opts={}){ const c=await browser.newContext({viewport:{width:1440,height:860},...opts}); const p=await c.newPage(); p.errs=[]; p.asks=[]; p.on('dialog',d=>{p.asks.push(d.message()); d.accept().catch(()=>{});}); p.on('pageerror',e=>p.errs.push('PAGE '+e.message)); p.on('console',m=>{if(m.type()==='error')p.errs.push('CON '+m.text().slice(0,200))}); return p; }
export const phone={viewport:{width:412,height:870},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36'};
export const api=(p,path,body)=>p.evaluate(async([u,b])=>{const r=await fetch(u,b?{method:'POST',headers:{'Content-Type':'application/json','x-gp':'1'},body:JSON.stringify(b)}:{});return r.json()},[B+path,body]);
/** A point on the screen that belongs to a province, with as much room around it as possible. */
export const at=(pg,prov)=>pg.evaluate((prov)=>{const el=document.querySelector(`.hit[data-p="${prov}"]`),r=el.getBoundingClientRect();const is=(x,y)=>{const e=document.elementFromPoint(x,y);return e===el||e?.closest?.('.unit')?.dataset.p===prov};let best=null,bs=-1;for(let i=0;i<900;i++){const x=r.x+r.width*((i*0.7548776)%1),y=r.y+r.height*((i*0.5698403)%1);if(!is(x,y))continue;let n=0;for(let k=0;k<12;k++){const t=k*Math.PI/6,d=k%2?15:9;if(is(x+Math.cos(t)*d,y+Math.sin(t)*d))n++;}if(n>bs){bs=n;best=[x,y];if(n===12)break;}}return best},prov);
export const unitAt=(pg,prov)=>pg.evaluate((prov)=>{const u=[...document.querySelectorAll('.unit')].find(x=>x.dataset.p===prov);if(!u)return null;const r=u.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]},prov);
let bad=0; export const check=(what,ok,more='')=>{ if(!ok) bad++; console.log(ok?'ok  ':'FAIL',what,more); }; export const done=()=>{ process.exitCode=bad?1:0; };
