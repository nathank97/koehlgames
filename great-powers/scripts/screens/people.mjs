import {launch,person,B,phone,api,at,unitAt,check,done,OUT} from './lib.mjs'; const b=await launch(); const N=['Nathan','Andrew','Kaleb']; const P=[]; for(let i=0;i<3;i++){ P.push(await person(b,i===1?phone:{})); }
const [n,a,k]=P, log=(...x)=>console.log(...x), W=(ms)=>n.waitForTimeout(ms);
await n.goto(B); await n.click('text=Create a multiplayer game'); await n.waitForTimeout(300); await n.screenshot({path:OUT+'/u_create.png'}); await n.fill('input[autocomplete=nickname]','Nathan'); await n.fill('input[placeholder="Cousins at war"]','Cousins at war'); await n.click('text=Open the lobby'); await n.waitForURL(/play#/); await n.waitForSelector('.lobby'); const code=(await n.textContent('.code.big')).trim(); check('a room code',/^[A-Z0-9]{6}$/.test(code),code);
await a.goto(B+'#join='+code); await a.waitForTimeout(700); check('the code is wiped from the address',await a.evaluate(()=>location.hash==='')); await a.screenshot({path:OUT+'/u_join.png'}); await a.fill('input[autocomplete=nickname]','Andrew'); await a.click('.sheet .btn:has-text("Join")'); await a.waitForSelector('.lobby');
await k.goto(B); await k.click('text=Join a game'); await k.fill('input[autocomplete=nickname]','Kaleb'); await k.fill('.code',code); await k.click('.sheet .btn:has-text("Join")'); await k.waitForSelector('.lobby');
await a.click("text=I'm ready"); await k.click("text=I'm ready"); await W(4500); await n.screenshot({path:OUT+'/u_lobby.png'}); await a.screenshot({path:OUT+'/u_lobbym.png'});
await n.click('text=Start the game'); for(const p of P) await p.waitForSelector('.mapsvg',{timeout:20000}); check('the match starts for everybody',true); await W(1500);
const id=n.url().split('#')[1]; const S=await Promise.all(P.map(p=>api(p,'/api/games/'+id))); const pw=S.map(s=>s.mine.powers[0]); log(pw, S[0].game.deadline-S[0].now, S[0].game.stage);
const NM={england:'England',france:'France',germany:'Germany',austria:'Austria-Hungary',italy:'Italy',russia:'Russia',turkey:'Turkey'};
// private note n -> a
const nb=n.locator('.tabs button:has-text("Diplomacy")'); await nb.click(); await n.click(`.convs b:text-is("${NM[pw[1]]}")`); await n.fill('.compose textarea','Secret for Andrew only'); await n.click('.send'); await W(500);
await W(6000); check('an unread badge shows up by itself',!!await a.locator('.tabs .count').textContent().catch(()=>null)); await a.click('.tabs button:has-text("Diplomacy")'); await a.click(`.convs b:text-is("${NM[pw[0]]}")`); await W(300); check('the other person reads it',(await a.locator('article p').allTextContents()).includes('Secret for Andrew only')); await a.fill('.compose textarea','Got it'); await a.click('.send'); await W(200);
const ks=JSON.stringify(await api(k,'/api/games/'+id)); check('a third player gets nothing of it',!ks.includes('Secret for')); await W(6000); check('the answer arrives by itself',(await n.locator('article p').allTextContents()).includes('Got it')); await a.screenshot({path:OUT+'/u_chatm.png'});
// orders: everyone uses UI End
for(const p of P){ const g=p.locator('.tabs button[aria-pressed=true]'); if(await g.count()) await g.click(); } 
log('bar buttons', await Promise.all(P.map(p=>p.locator('.barhand').textContent().catch(()=>'-'))), await n.locator('.season').textContent());
await n.click('.tabs button:has-text("Orders")'); await W(300); await n.screenshot({path:OUT+'/u_orders.png'}); log(await n.locator('.panel').innerText());
check('no page errors',P.every(p=>!p.errs.length),JSON.stringify(P.map(p=>p.errs))); await b.close(); done();
