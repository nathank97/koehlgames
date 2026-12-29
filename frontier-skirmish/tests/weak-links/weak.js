// A friend on an imitated phone connection joins a running battle and fights in it: good, cell, lossy, slow, drop, awful.
//   node weak.js cell,slow 30000      (see imitate.js for what it needs)
const I=require('./imitate.js');(async()=>{await I.open();for(const kind of (process.argv[2]||'good,cell,lossy,awful,slow,drop').split(',')){I.use('good');const h=await I.host(8,false);await I.start(h);await h.waitForTimeout(2000);I.use(kind);
 const t0=Date.now(),g=await I.page('Friend','#room-'+h.code,true);let up=0;while(Date.now()-t0<40000){if(await g.evaluate(()=>!!(FS.net&&FS.net.ready))){up=Date.now()-t0;break}await g.waitForTimeout(100)}
 if(!up){console.log(kind,'NOT IN after 40 s:',await g.evaluate(()=>FS.G.phase+' '+document.querySelector('#toast').textContent));await h.context().close();await g.context().close();continue}
 await I.busy(h);await I.busy(g);if(I.C.drop){await g.waitForTimeout(8000);I.C.outUntil=Date.now()+I.C.drop}
 const seat=await g.evaluate(()=>FS.net.seat);await g.waitForTimeout(+process.argv[3]||30000);const [x,y]=await Promise.all([h,g].map(p=>p.evaluate(()=>({...FS.readout(),seat:FS.net.seat,brains:[...FS.net.sim.brain].join('')}))));
 console.log(`${kind.padEnd(6)} joined in ${(up/1000).toFixed(1)} s | host step ${x.tick} linked ${x.linked} checks ${x.checks} drifts ${x.drifts} computers ${x.brains} | friend step ${y.tick} army ${seat}${y.seat===seat?'':' then '+y.seat} order delay ${y.delay}/${y.delay95} turn gaps 95% ${y.gap95} max ${y.gapMax} rtt ${y.link&&y.link.rtt} | packets lost ${(I.n.lost/Math.max(1,I.n.sent)*100).toFixed(1)}%`);await h.context().close();await g.context().close()}
await I.close();process.exit(0)})();
