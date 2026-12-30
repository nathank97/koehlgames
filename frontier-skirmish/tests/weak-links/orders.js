// Orders given while the connection is down must still count, and the readings must survive a change of host.   (see imitate.js for what it needs)
const I=require('./imitate.js');(async()=>{await I.open();let bad=0;const ok=(n,v,x='')=>{if(!v)bad++;console.log(v?'ok  ':'BAD ',n,x)};
for(const secs of [3,9]){I.use('good');const h=await I.host(5,false);I.use('cell');const w=await I.page('Weak','#room-'+h.code,true);await h.waitForFunction(()=>FS.G.seats.filter(s=>s.who).length===2,null,{timeout:40000});await I.start(h);await w.waitForFunction(()=>FS.net&&FS.net.ready,null,{timeout:40000});await h.waitForTimeout(2500);
const send=(p,x,y)=>p.evaluate(([x,y])=>{const n=FS.net,s=n.sim,f=[];for(let g=s.base[n.seat];g<s.base[n.seat+1];g++)if(s.fN[g])f.push(g);n.order([[n.seat,1,f,x,y,-1]])},[x,y]);
for(let i=0;i<4;i++){await send(w,1500+i*20,1500);await h.waitForTimeout(400)}const a=await w.evaluate(()=>FS.readout());await I.change(w,secs);await h.waitForTimeout(secs*1000-700);await send(w,1111,1222);
await w.waitForFunction(()=>FS.net.ready&&!FS.net.host&&FS.readout().log.filter(l=>/caught up/.test(l)).length>1,null,{timeout:40000});await h.waitForTimeout(1500);
const goal=p=>p.evaluate(()=>{const s=FS.net.sim,o=5,l=[];for(let g=s.base[o];g<s.base[o+1];g++)if(s.fN[g])l.push([s.ford[g],s.fdx[g]>>6,s.fdy[g]>>6]);return l});const l=await goal(h);
ok(`${secs} s without a network: the order given meanwhile reached the host`,l.some(q=>q[0]===1&&Math.abs(q[1]-1111)<260&&Math.abs(q[2]-1222)<260),JSON.stringify(l.slice(0,3)));
const b=await w.evaluate(()=>FS.readout());ok('the readings were kept',b.orders>=a.orders&&a.orders>=3&&b.delay>50,`before ${a.orders} orders ${a.delay} ms, after ${b.orders} orders ${b.delay} ms, ${b.log.length} lines`);for(const p of [h,w])await p.context().close()}
console.log(bad?bad+' PROBLEMS':'all good');await I.close();process.exit(0)})().catch(e=>{console.log('STOPPED',e.message.slice(0,300));process.exit(1)});
