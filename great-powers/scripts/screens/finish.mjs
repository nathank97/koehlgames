import {launch,person,B,phone,api,at,unitAt,check,done,OUT} from './lib.mjs'; const b=await launch(); const log=(...x)=>console.log(...x);
const n=await person(b), a=await person(b,phone);
await n.goto(B); await api(n,'/api/me',{name:'Nathan'}); await a.goto(B); await api(a,'/api/me',{name:'Andrew'});
const mk=await api(n,'/api/games',{name:'Short war',config:{speed:'free',endYear:1902,ai:'easy'}}); log(mk); const g=await api(n,'/api/games/'+mk.id); log(g.game.status,g.game.code,g.game.config.endYear);
await api(a,'/api/join',{code:g.game.code}); await api(a,'/api/games/'+mk.id,{type:'ready',ready:true}); log(await api(n,'/api/games/'+mk.id,{type:'start'}).then(x=>x.error??'started'));
await n.goto(B+'/play#'+mk.id); await a.goto(B+'/play#'+mk.id); await n.waitForSelector('.mapsvg'); await a.waitForSelector('.mapsvg');
for(let i=0;i<14;i++){ const s=await api(n,'/api/games/'+mk.id); if(s.game.status==='over'){log('over after',i);break;} const t=await api(a,'/api/games/'+mk.id);
 for(const [p,q] of [[n,s],[a,t]]) if(q.game.acting?.length!==0){ const o=Object.fromEntries(q.mine.powers.map(x=>[x,[]])); const r=await api(p,'/api/games/'+mk.id,{type:'finalize',phaseNo:q.game.phaseNo,orders:o}); if(r.error&&i<3) log(r.error); } await n.waitForTimeout(300); }
await n.waitForTimeout(6500); for(const p of [n,a]){ const x=p.locator('.replay .main'); if(await x.count()) await x.click(); } await n.waitForTimeout(800);
await n.screenshot({path:OUT+'/o_n.png',fullPage:true}); await a.screenshot({path:OUT+'/o_a.png',fullPage:true});
log(await n.locator('h2').allTextContents());
await n.click('text=Yes, open them'); await a.click('text=Yes, open them'); await n.waitForTimeout(22000); check('everybody agreed to open the talks', await n.locator('text=Everybody agreed').count()>0); if(await n.locator('text=Read them').count()){ await n.click('text=Read them'); await n.waitForTimeout(700); await n.screenshot({path:OUT+'/o_r.png',fullPage:true}); }
await n.click('button:text-is("Rematch")'); await n.waitForTimeout(1500); check('a rematch opens', /again/.test(await n.locator('h1').first().textContent())); await a.waitForTimeout(3000); await a.click('button:text-is("Rematch")'); await a.waitForTimeout(1500); log(await a.locator('.people').innerText().catch(()=>'none'));
// device link
await n.goto(B); await n.click('text=My devices'); await n.click('text=Show a one-time code'); await n.waitForSelector('.qr'); await n.waitForTimeout(300); await n.screenshot({path:OUT+'/o_q.png'}); const c=(await n.textContent('.qr .code')).trim();
const z=await person(b,phone); await z.goto(B+'#link='+c); await z.waitForTimeout(600); await z.screenshot({path:OUT+'/o_z.png'}); await z.click('text=Get my games back'); await z.waitForTimeout(1500); await z.screenshot({path:OUT+'/o_z2.png'}); check('the other device has the same player and matches', /Nathan/.test(await z.locator('.who').last().textContent())&&await z.locator('.gcard').count()>0);
await z.goto(B+'#link='+c); await z.reload(); await z.waitForTimeout(500);
const z3=await person(b); await z3.goto(B+'#link='+c); await z3.waitForTimeout(500); await z3.click('text=Get my games back'); await z3.waitForTimeout(600); check('a used code is refused', /used/.test((await z3.locator('.bad').allTextContents()).join()));
check('no page errors',![...n.errs,...a.errs,...z.errs].filter(x=>x.startsWith('PAGE')).length); await b.close(); done();
