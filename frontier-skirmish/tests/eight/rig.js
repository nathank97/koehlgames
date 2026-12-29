// serves the repo, stands in for the connection service (with real-life delays), and compares every window's checksums
const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');const R=path.join(__dirname,'../../..'),T={html:'text/html',js:'text/javascript',json:'application/json',css:'text/css',woff2:'font/woff2'};
const LAG=+process.env.LAG||35,JIT=+process.env.JIT||40,HARM=process.env.HARM!=='0',t0=Date.now(),sums=new Map(),stat={},bad=[],cmds={};let agree=0,full=0;
const el=()=>(Date.now()-t0)/1000;
http.createServer((q,r)=>{const u=new URL(q.url,'http://x');
 if(q.method==='POST'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{const d=JSON.parse(b);
  if(u.pathname==='/sum'){for(const [t,h] of d.l){let m=sums.get(t);if(!m)sums.set(t,m={});m[d.i]=h;const v=Object.values(m);if(v.length===8){full++;if(new Set(v).size===1)agree++;else{const c={};v.forEach(x=>c[x]=(c[x]||0)+1);bad.push({tick:t,odd:Object.entries(m).filter(([k,x])=>c[x]<4).map(e=>+e[0]),groups:Object.keys(c).length})}}}}
  if(u.pathname==='/stat')stat[d.i]=d;
  const c=cmds[d.i];delete cmds[d.i];r.end(c||'')});return}
 if(u.pathname==='/report'){r.setHeader('content-type','application/json');return r.end(JSON.stringify({at:Math.round(el()),full,agree,bad:bad.slice(0,60),nbad:bad.length,stat,bytes}))}
 if(u.pathname==='/do'){cmds[u.searchParams.get('i')]=u.searchParams.get('c');return r.end('ok')}
 if(u.pathname==='/shared/koehl-room.js'){r.setHeader('content-type','text/javascript');return r.end(fs.readFileSync(__dirname+'/relayroom.js'))}
 if(u.pathname.endsWith('/'))u.pathname+='index.html';
 const blind=/draw=0/.test(q.headers.referer||'')&&u.pathname.endsWith('/src/view.js');
 let f=blind?path.join(__dirname,'noview.js'):u.pathname==='/_w/harness.js'?path.join(__dirname,'harness.js'):path.join(R,path.normalize(u.pathname));
 fs.readFile(f,(e,d)=>{if(e){r.statusCode=404;return r.end('no')}r.setHeader('Content-Type',T[f.split('.').pop()]||'application/octet-stream');if(f.endsWith('frontier-skirmish/index.html'))d=d.toString().replace('<head>',`<head><script>addEventListener('error',e=>{window.__err=(window.__err||'')+e.message+' '});localStorage.setItem('koehl-device-name','P'+new URLSearchParams(location.search).get('i'));localStorage.setItem('fs-seen','1')</script>`).replace('</body>','<script src="/_w/harness.js"></script></body>');r.end(d)})}).listen(8091,'127.0.0.1');
const wss=new WebSocketServer({port:8092,host:'127.0.0.1'}),cl=new Map(),bytes={};let host=null;
function later(c,s){const now=Date.now();let at=now+LAG+Math.random()*JIT+(Math.random()<0.004?250:0);if(at<c.next)at=c.next;c.next=at;bytes[c.i]=(bytes[c.i]||0)+s.length;setTimeout(()=>{if(c.ws.readyState===1)c.ws.send(s)},at-now)}
wss.on('connection',(ws,q)=>{const u=new URL(q.url,'http://x'),id='p'+u.searchParams.get('i'),c={ws,id,i:u.searchParams.get('i'),next:0};cl.set(id,c);if(u.searchParams.get('role')==='host')host=c;
 ws.send(JSON.stringify({you:id}));const ros=()=>{const l=[...cl.keys()];for(const k of cl.values())later(k,JSON.stringify({roster:l}))};ros();
 ws.on('message',m=>{const d=JSON.parse(m);d.from=id;/* guest -> host -> everybody else, like the real one */const s=JSON.stringify(d);if(c===host){for(const k of cl.values())if(k!==c)later(k,s)}else if(host){const now=Date.now();let at=now+LAG+Math.random()*JIT;if(at<(c.up||0))at=c.up;c.up=at;setTimeout(()=>{if(host.ws.readyState===1)host.ws.send(s);for(const k of cl.values())if(k!==c&&k!==host)later(k,s)},at-now)}});
 ws.on('close',()=>{cl.delete(id);ros()})});
